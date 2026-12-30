import { describe, expect, it } from 'vitest';
import { handleRoomRequest, RoomStore } from '../api/_game/rooms';
import { botAction } from '../src/features/city-trader/lib/bots';
import { actingPlayer } from '../src/features/city-trader/lib/engine';

function memoryStore(): RoomStore {
  const data = new Map<string, string>();
  const counts = new Map<string, number>();
  return {
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => void data.set(k, v),
    setNx: async (k, v) => (data.has(k) ? false : (data.set(k, v), true)),
    del: async (...keys) => keys.forEach((k) => data.delete(k)),
    incrWithExpiry: async (k) => {
      counts.set(k, (counts.get(k) ?? 0) + 1);
      return { count: counts.get(k)!, ttlSeconds: 60 };
    },
  };
}

type Reply = { token: string; room: any; error?: string; unchanged?: boolean };

async function twoPlayers() {
  const store = memoryStore();
  let now = 1_000_000;
  const call = async (body: Record<string, unknown>) => {
    const res = await handleRoomRequest(store, body, '1.2.3.4', now);
    return { status: res.status, ...(res.body as Reply) };
  };
  const host = await call({ op: 'create', name: 'A', color: 2 });
  const code = host.room.code;
  const guest = await call({ op: 'join', code, name: 'B', color: 2 });
  return {
    call,
    code,
    tokens: [host.token, guest.token],
    host,
    guest,
    wait: (ms: number) => (now += ms),
  };
}

describe('online rooms', () => {
  it('seats two players with different colours and lets only the host start', async () => {
    const { call, code, tokens, guest } = await twoPlayers();
    expect(guest.room.seats.map((s: any) => s.color)).toEqual([2, 0]);
    expect((await call({ op: 'start', code, token: tokens[1] })).error).toBe('not_host');
    expect((await call({ op: 'start', code, token: tokens[0] })).room.game.players).toHaveLength(2);
    expect((await call({ op: 'join', code, name: 'C' })).error).toBe('started');
  });

  it('only takes a move from the player whose turn it is, and keeps secrets back', async () => {
    const { call, code, tokens } = await twoPlayers();
    const started = (await call({ op: 'start', code, token: tokens[0] })).room;
    const turn = actingPlayer(started.game);
    expect(started.game.rng).toBe(0);
    expect(started.game.decks).toEqual({ luck: [], court: [] });
    expect(JSON.stringify(started)).not.toContain(tokens[1]);
    const roll = { op: 'action', code, action: { type: 'ROLL' } };
    expect((await call({ ...roll, token: tokens[1 - turn] })).error).toBe('not_your_turn');
    expect((await call({ ...roll, token: 'guess' })).status).toBe(403);
    expect((await call({ op: 'action', code, token: tokens[turn], action: { type: 'TIME_UP' } })).status).toBe(400);
    expect((await call({ ...roll, token: tokens[turn] })).room.game.rolls).toBe(1);
  });

  it('plays for someone who stopped answering, and ends a timed game', async () => {
    const { call, code, tokens, wait } = await twoPlayers();
    const started = (await call({ op: 'start', code, token: tokens[0] })).room;
    const turn = actingPlayer(started.game);
    wait(60_000);
    const after = await call({ op: 'state', code, token: tokens[1 - turn], since: 0 });
    expect(after.room.game.rolls).toBe(1);
  });

  it('runs computer seats and turns a leaver into one', async () => {
    const { call, code, tokens, wait } = await twoPlayers();
    expect((await call({ op: 'addBot', code, token: tokens[0] })).room.seats).toHaveLength(3);
    await call({ op: 'start', code, token: tokens[0] });
    await call({ op: 'leave', code, token: tokens[1] });
    let state = (await call({ op: 'state', code, token: tokens[0], since: 0 })).room;
    expect(state.seats[1].bot).toBe('normal');
    for (let i = 0; i < 200 && state.game.phase !== 'over'; i++) {
      wait(5000);
      let reply = await call({ op: 'state', code, token: tokens[0], since: 0 });
      // The person left in the room still has to take their own turns.
      if (actingPlayer(reply.room.game) === 0) {
        const players = reply.room.game.players.map((p: any, j: number) => (j === 0 ? { ...p, bot: 'normal' } : p));
        const action = botAction({ ...reply.room.game, players });
        if (action) reply = await call({ op: 'action', code, token: tokens[0], action });
      }
      state = reply.room;
    }
    expect(state.game.rolls).toBeGreaterThan(10);
  });

  it('ignores unknown codes', async () => {
    const { call } = await twoPlayers();
    expect((await call({ op: 'join', code: 'ZZZZZ' })).error).toBe('not_found');
    expect((await call({ op: 'join', code: '../..' })).error).toBe('not_found');
  });
});
