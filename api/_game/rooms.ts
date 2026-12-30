/**
 * Online rooms for Bank El Haz. The server owns the game: it throws the dice,
 * plays the computer seats and only accepts a move from the player whose turn
 * it is. Clients poll for the state.
 */
import { botAction } from '../../src/features/city-trader/lib/bots.js';
import { actingPlayer, createGame, reduce } from '../../src/features/city-trader/lib/engine.js';
import { Action, BotLevel, GameState } from '../../src/features/city-trader/lib/types.js';

export interface RoomStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  setNx(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  incrWithExpiry(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
}

interface Seat {
  name: string;
  color: number;
  /** Secret that proves a request comes from this seat; null for computers. */
  token: string | null;
  bot: BotLevel | null;
  seen: number;
}

interface Room {
  code: string;
  seats: Seat[];
  diceCount: 1 | 2;
  minutes: number | null;
  game: GameState | null;
  endsAt: number | null;
  /** When the game last moved, and how long the table needs to show that move. */
  actedAt: number;
  pause: number;
  version: number;
}

export interface RoomResult {
  status: number;
  body: unknown;
}

const ROOM_TTL_SECONDS = 6 * 60 * 60;
const SEATS = 6;
const COLORS = 8;
/** A player who stops polling for this long has their turns played for them. */
const AWAY_MS = 45_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const BOT_LEVELS: BotLevel[] = ['easy', 'normal', 'hard'];

const key = (code: string) => `bh:room:${code}`;
const ok = (body: unknown): RoomResult => ({ status: 200, body });
const fail = (status: number, error: string): RoomResult => ({ status, body: { error } });

function randomBytes(n: number) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

const newCode = () => Array.from(randomBytes(5), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
const newToken = () => Array.from(randomBytes(24), (b) => b.toString(16).padStart(2, '0')).join('');

const cleanName = (raw: unknown, fallback: string) =>
  (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 20) : '') || fallback;

/** The wanted colour if nobody has it, otherwise the first free one. */
function freeColor(seats: Seat[], wanted: unknown) {
  const taken = new Set(seats.map((s) => s.color));
  if (Number.isInteger(wanted) && (wanted as number) >= 0 && (wanted as number) < COLORS && !taken.has(wanted as number)) {
    return wanted as number;
  }
  return Array.from({ length: COLORS }, (_, i) => i).find((i) => !taken.has(i))!;
}

/** Rejects anything that is not a well-formed move before the engine sees it. */
function parseAction(raw: unknown): Action | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  switch (a.type) {
    case 'ROLL':
    case 'BUY':
    case 'DECLINE':
    case 'JOIN_CLUB':
    case 'PAY_VISIT':
    case 'ACCEPT_CARD':
    case 'PAY_JAIL_FINE':
    case 'SIT_OUT':
    case 'PAY_DEBT':
    case 'LIQUIDATE':
    case 'END_TURN':
      return { type: a.type };
    case 'CHOOSE':
      return int(a.option, 40) ? { type: a.type, option: a.option } : null;
    case 'BUILD':
      return int(a.tile, 33) && int(a.level, 3) ? { type: a.type, tile: a.tile, level: a.level } : null;
    case 'SELL_BUILDING':
    case 'MORTGAGE':
    case 'UNMORTGAGE':
    case 'SELL_TO_BANK':
    case 'START_AUCTION':
      return int(a.tile, 33) ? { type: a.type, tile: a.tile } : null;
    case 'OFFER':
      return int(a.tile, 33) && int(a.to, SEATS - 1) && int(a.price, 1e9)
        ? { type: a.type, tile: a.tile, to: a.to, price: a.price }
        : null;
    case 'ANSWER_OFFER':
      return typeof a.accept === 'boolean' ? { type: a.type, accept: a.accept } : null;
    case 'BID':
      return int(a.amount, 1e9) ? { type: a.type, amount: a.amount } : null;
    case 'CLOSE_AUCTION':
      return a.winner === null || int(a.winner, SEATS - 1) ? { type: a.type, winner: a.winner as number | null } : null;
    default:
      return null;
  }
}

function play(room: Room, action: Action, now: number): boolean {
  const next = reduce(room.game!, action);
  if (next === room.game) return false;
  room.game = next;
  room.actedAt = now;
  room.pause = action.type === 'ROLL' ? 4500 : next.phase === 'card' ? 3500 : 1500;
  room.version += 1;
  return true;
}

/** The move the server owes the table right now: time up, a computer, or someone who left. */
function due(room: Room, now: number): Action | null {
  const game = room.game;
  if (!game || game.phase === 'over') return null;
  if (room.endsAt && now >= room.endsAt) return { type: 'TIME_UP' };
  const index = actingPlayer(game);
  const seat = room.seats[index];
  if (now - room.actedAt < room.pause) return null;
  if (seat.bot) return botAction(game);
  if (now - seat.seen < AWAY_MS || now - room.actedAt < AWAY_MS) return null;
  const players = game.players.map((p, i) => (i === index ? { ...p, bot: 'normal' as const } : p));
  return botAction({ ...game, players });
}

/** What one seat may see: no tokens, no deck order, no sealed bids before they are all in. */
function view(room: Room, seat: number, now: number) {
  const game = room.game;
  return {
    code: room.code,
    seat,
    version: room.version,
    diceCount: room.diceCount,
    minutes: room.minutes,
    msLeft: room.endsAt ? Math.max(0, room.endsAt - now) : null,
    seats: room.seats.map((s) => ({ name: s.name, color: s.color, bot: s.bot })),
    game: game && {
      ...game,
      rng: 0,
      decks: { luck: [], court: [] },
      auction: game.auction && {
        ...game.auction,
        bids: game.auction.waiting.length ? [] : game.auction.bids,
      },
    },
  };
}

async function load(store: RoomStore, code: string): Promise<Room | null> {
  const raw = await store.get(key(code));
  return raw ? (JSON.parse(raw) as Room) : null;
}

const save = (store: RoomStore, room: Room) => store.set(key(room.code), JSON.stringify(room), ROOM_TTL_SECONDS);

/** Runs `change` alone on a room, so two requests never write over each other. */
async function locked(store: RoomStore, code: string, change: (room: Room) => Promise<RoomResult>): Promise<RoomResult> {
  const lock = `bh:lock:${code}`;
  for (let attempt = 0; attempt < 20; attempt++) {
    if (await store.setNx(lock, '1', 5)) {
      try {
        const room = await load(store, code);
        return room ? await change(room) : fail(404, 'not_found');
      } finally {
        await store.del(lock);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return fail(503, 'busy');
}

async function limited(store: RoomStore, bucket: string, ip: string, max: number, seconds: number) {
  const safeIp = ip.replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 64) || 'unknown';
  return (await store.incrWithExpiry(`bh:rl:${bucket}:${safeIp}`, seconds)).count > max;
}

export async function handleRoomRequest(
  store: RoomStore,
  body: Record<string, unknown>,
  ip: string,
  now = Date.now()
): Promise<RoomResult> {
  const { op } = body;

  if (op === 'create') {
    if (await limited(store, 'create', ip, 20, 3600)) return fail(429, 'rate_limited');
    const token = newToken();
    const room: Room = {
      code: newCode(),
      seats: [],
      diceCount: body.diceCount === 1 ? 1 : 2,
      minutes: body.minutes === 30 || body.minutes === 60 ? body.minutes : null,
      game: null,
      endsAt: null,
      actedAt: now,
      pause: 0,
      version: 1,
    };
    room.seats.push({ name: cleanName(body.name, 'Player 1'), color: freeColor([], body.color), token, bot: null, seen: now });
    await save(store, room);
    return ok({ token, room: view(room, 0, now) });
  }

  const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
  if (!/^[A-Z2-9]{5}$/.test(code)) return fail(404, 'not_found');

  if (op === 'join') {
    if (await limited(store, 'join', ip, 60, 600)) return fail(429, 'rate_limited');
    return locked(store, code, async (room) => {
      if (room.game) return fail(409, 'started');
      if (room.seats.length >= SEATS) return fail(409, 'full');
      const token = newToken();
      const name = cleanName(body.name, `Player ${room.seats.length + 1}`);
      room.seats.push({ name, color: freeColor(room.seats, body.color), token, bot: null, seen: now });
      room.version += 1;
      await save(store, room);
      return ok({ token, room: view(room, room.seats.length - 1, now) });
    });
  }

  const token = typeof body.token === 'string' ? body.token : '';
  const seatOf = (room: Room) => (token ? room.seats.findIndex((s) => s.token === token) : -1);

  if (op === 'state') {
    const room = await load(store, code);
    if (!room) return fail(404, 'not_found');
    const seat = seatOf(room);
    if (seat < 0) return fail(403, 'not_seated');
    // Only take the lock when something has to be written.
    if (now - room.seats[seat].seen < 10_000 && !due(room, now)) {
      return ok(body.since === room.version ? { unchanged: true, version: room.version } : { room: view(room, seat, now) });
    }
    return locked(store, code, async (fresh) => {
      const mine = seatOf(fresh);
      if (mine < 0) return fail(403, 'not_seated');
      fresh.seats[mine].seen = now;
      const action = due(fresh, now);
      if (action) play(fresh, action, now);
      await save(store, fresh);
      return ok({ room: view(fresh, mine, now) });
    });
  }

  return locked(store, code, async (room) => {
    const seat = seatOf(room);
    if (seat < 0) return fail(403, 'not_seated');
    room.seats[seat].seen = now;
    const host = seat === 0;

    if (op === 'action') {
      const action = parseAction(body.action);
      if (!room.game || !action) return fail(400, 'bad_request');
      if (actingPlayer(room.game) !== seat) return fail(409, 'not_your_turn');
      if (!play(room, action, now)) return fail(409, 'not_allowed');
    } else if (op === 'addBot' || op === 'removeBot' || op === 'start') {
      if (!host) return fail(403, 'not_host');
      if (room.game) return fail(409, 'started');
      if (op === 'addBot') {
        if (room.seats.length >= SEATS) return fail(409, 'full');
        const level = BOT_LEVELS.includes(body.level as BotLevel) ? (body.level as BotLevel) : 'normal';
        const name = cleanName(body.name, `Computer ${room.seats.length + 1}`);
        room.seats.push({ name, color: freeColor(room.seats, null), token: null, bot: level, seen: now });
      } else if (op === 'removeBot') {
        const target = room.seats[body.seat as number];
        if (!target?.bot) return fail(400, 'bad_request');
        room.seats.splice(body.seat as number, 1);
      } else {
        if (room.seats.length < 2) return fail(409, 'need_players');
        const seed = new DataView(randomBytes(4).buffer).getUint32(0);
        const seats = room.seats.map(({ name, color, bot }) => ({ name, color, bot }));
        room.game = createGame(seed, seats, room.diceCount);
        room.endsAt = room.minutes ? now + room.minutes * 60_000 : null;
        room.actedAt = now;
        // Time for every screen to spin the starting wheel.
        room.pause = 5000;
        room.seats.forEach((s) => (s.seen = now));
      }
      room.version += 1;
    } else if (op === 'leave') {
      if (room.game) {
        // The car stays on the board and a computer drives it.
        room.seats[seat] = { ...room.seats[seat], token: null, bot: 'normal' };
        room.game.players[seat].bot = 'normal';
      } else {
        room.seats.splice(seat, 1);
      }
      const human = room.seats.findIndex((s) => !s.bot);
      if (human < 0) {
        await store.del(key(room.code));
        return ok({ left: true });
      }
      // The host is always seat 0 while the room is still waiting.
      if (!room.game && human > 0) room.seats.unshift(...room.seats.splice(human, 1));
      room.version += 1;
      await save(store, room);
      return ok({ left: true });
    } else {
      return fail(400, 'bad_request');
    }

    await save(store, room);
    return ok({ room: view(room, seat, now) });
  });
}
