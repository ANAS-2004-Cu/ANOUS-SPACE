import { BOARD, BUILDING_NAMES, JAIL_TILE, groupTiles } from './board.js';
import { CARDS } from './cards.js';
import { RULES } from './rules.js';
import { Action, BotLevel, GameState, Player, Text } from './types.js';

const LOG_LIMIT = 40;

/** mulberry32. The seed lives in the state, so a game can be replayed exactly. */
function random(s: GameState): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffled(s: GameState, length: number): number[] {
  const out = Array.from({ length }, (_, i) => i);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function createGame(
  seed: number,
  seats: { name: string; bot: BotLevel | null; color?: number }[],
  diceCount: 1 | 2 = 2
): GameState {
  if (seats.length < RULES.minPlayers || seats.length > RULES.maxPlayers) {
    throw new Error(`A game needs ${RULES.minPlayers}-${RULES.maxPlayers} players`);
  }
  const s: GameState = {
    rng: seed >>> 0,
    diceCount,
    players: seats.map((seat) => ({
      ...seat,
      cash: RULES.startCash,
      position: 0,
      jailed: false,
      skipTurn: false,
      safetyCards: 0,
      shieldCards: 0,
      clubMember: false,
      doubleNext: false,
      bankrupt: false,
    })),
    current: 0,
    phase: 'roll',
    resume: 'roll',
    dice: [],
    rolls: 0,
    owner: BOARD.map(() => null),
    level: BOARD.map(() => 0),
    mortgaged: BOARD.map(() => false),
    decks: { luck: [], court: [] },
    draws: [],
    card: null,
    debts: [],
    offer: null,
    auction: null,
    rentFactor: 1,
    winner: null,
    log: [],
  };
  s.decks = { luck: shuffled(s, CARDS.luck.length), court: shuffled(s, CARDS.court.length) };
  s.current = Math.floor(random(s) * seats.length);
  log(s, `${name(s, s.current)} starts`, `${name(s, s.current)} هيبدأ`);
  return s;
}

const name = (s: GameState, i: number) => s.players[i].name;

function log(s: GameState, en: string, ar: string) {
  s.log = [{ en, ar }, ...s.log].slice(0, LOG_LIMIT);
}

// ---- Queries (also used by the UI and the bots) ----

export const mortgageValue = (tile: number) => Math.floor(BOARD[tile].price! * RULES.mortgageRate);

export function unmortgageCost(tile: number): number {
  const { low, high, threshold } = RULES.unmortgageFee;
  return mortgageValue(tile) + (BOARD[tile].price! <= threshold ? low : high);
}

export function sellValue(s: GameState, tile: number): number {
  const full = Math.floor(BOARD[tile].price! * RULES.sellToBankRate);
  return s.mortgaged[tile] ? full - mortgageValue(tile) : full;
}

export const buildingRefund = (tile: number, level: number) =>
  level ? Math.floor(BOARD[tile].cost![level - 1] * RULES.buildingRefundRate) : 0;

export function buildCost(s: GameState, tile: number, level: number): number {
  const cost = BOARD[tile].cost!;
  return cost[level - 1] - (s.level[tile] ? cost[s.level[tile] - 1] : 0);
}

export function rentFor(s: GameState, tile: number): number {
  const t = BOARD[tile];
  const rent = s.level[tile] ? t.rent![s.level[tile] - 1] : t.toll!;
  return s.mortgaged[tile] ? Math.floor(rent * RULES.mortgagedRentRate) : rent;
}

export const ownedBy = (s: GameState, player: number): number[] =>
  s.owner.flatMap((o, i) => (o === player ? [i] : []));

/** Why the player cannot build on a city, or null when they can. */
export function buildBlock(s: GameState, player: number, tile: number): Text | null {
  const t = BOARD[tile];
  if (t.type !== 'city' || s.owner[tile] !== player) return { en: 'Not your city', ar: 'مش مدينتك' };
  if (s.players[player].jailed) return { en: 'You are in jail', ar: 'أنت في السجن' };
  const group = groupTiles(t.group!);
  if (group.some((i) => s.owner[i] !== player)) {
    return { en: 'Own every city of this colour first', ar: 'لازم تملك كل مدن اللون ده الأول' };
  }
  if (group.some((i) => s.mortgaged[i])) {
    return { en: 'A city of this colour is mortgaged', ar: 'فيه مدينة مرهونة في اللون ده' };
  }
  return null;
}

export function netWorth(s: GameState, player: number): number {
  return ownedBy(s, player).reduce((sum, i) => {
    const land = BOARD[i].price! - (s.mortgaged[i] ? mortgageValue(i) : 0);
    const building = s.level[i] ? BOARD[i].cost![s.level[i] - 1] : 0;
    return sum + land + building;
  }, s.players[player].cash);
}

/** Whether the current player may manage property right now. */
export const canManage = (s: GameState) => ['roll', 'buy', 'end', 'debt'].includes(s.phase);

// ---- Money and property ----

function sellBuilding(s: GameState, tile: number) {
  const owner = s.owner[tile]!;
  const refund = buildingRefund(tile, s.level[tile]);
  s.players[owner].cash += refund;
  s.level[tile] = 0;
}

/** Sells a whole colour group's buildings back before a city changes hands. */
function clearGroup(s: GameState, tile: number) {
  const group = BOARD[tile].group;
  if (!group) return;
  for (const i of groupTiles(group)) if (s.level[i]) sellBuilding(s, i);
}

const BANKRUPT: Text = { en: 'is bankrupt', ar: 'فلس وخرج من اللعبة' };
const RESIGNED: Text = { en: 'withdrew', ar: 'انسحب من اللعبة' };

/** Whether selling everything to the bank would settle what the current player owes. */
export function bankCovers(state: GameState): boolean {
  if (!state.debts.length) return true;
  const s = structuredClone(state);
  liquidate(s, s.current, s.debts[0].amount);
  return s.players[s.current].cash >= s.debts[0].amount;
}

/** A player gives up: their cities go back to the bank and the rest play on. */
function resign(s: GameState, player: number): boolean {
  if (!s.players[player] || s.players[player].bankrupt) return false;
  const current = player === s.current;
  s.debts = s.debts.map((d) => (d.to === player ? { ...d, to: null } : d));
  if (s.offer && (current || s.offer.to === player)) {
    s.offer = null;
    s.phase = s.resume;
  }
  if (s.auction) {
    if (current) {
      s.auction = null;
      s.phase = s.resume;
    } else {
      s.auction.waiting = s.auction.waiting.filter((i) => i !== player);
      s.auction.bids = s.auction.bids.filter((b) => b.player !== player);
    }
  }
  goBankrupt(s, player, null, RESIGNED);
  if ((s.phase as GameState['phase']) === 'over') return true;
  // With only computers left there is nobody to play for: the richest one takes it.
  const alive = s.players.flatMap((x, i) => (x.bankrupt ? [] : [i]));
  if (alive.every((i) => s.players[i].bot)) finish(s, alive.sort((a, b) => netWorth(s, b) - netWorth(s, a))[0]);
  else if (current) nextTurn(s);
  return true;
}

function release(s: GameState, tile: number) {
  s.owner[tile] = null;
  s.level[tile] = 0;
  s.mortgaged[tile] = false;
}

/** The bank sells buildings, then cities, until the player holds `target` cash. */
function liquidate(s: GameState, player: number, target: number) {
  const p = s.players[player];
  for (const i of ownedBy(s, player)) {
    if (p.cash >= target) return;
    if (s.level[i]) sellBuilding(s, i);
  }
  const cheapestFirst = ownedBy(s, player).sort((a, b) => sellValue(s, a) - sellValue(s, b));
  for (const i of cheapestFirst) {
    if (p.cash >= target) return;
    clearGroup(s, i);
    p.cash += sellValue(s, i);
    release(s, i);
  }
}

function transfer(s: GameState, from: number, to: number | null, amount: number) {
  s.players[from].cash -= amount;
  if (to !== null) s.players[to].cash += amount;
}

function goBankrupt(s: GameState, player: number, creditor: number | null, reason: Text = BANKRUPT) {
  const p = s.players[player];
  transfer(s, player, creditor, p.cash);
  for (const i of ownedBy(s, player)) release(s, i);
  p.bankrupt = true;
  p.clubMember = false;
  log(s, `${p.name} ${reason.en}`, `${p.name} ${reason.ar}`);
  const alive = s.players.flatMap((x, i) => (x.bankrupt ? [] : [i]));
  if (alive.length === 1) finish(s, alive[0]);
}

function finish(s: GameState, winner: number) {
  s.winner = winner;
  s.phase = 'over';
  s.debts = [];
  s.draws = [];
  log(s, `${name(s, winner)} wins`, `${name(s, winner)} كسب اللعبة`);
}

/**
 * Takes money from a player. The current player raises it themselves (debt
 * phase); anyone else is liquidated by the bank on the spot.
 */
function charge(s: GameState, from: number, to: number | null, amount: number) {
  const p = s.players[from];
  if (p.bankrupt || amount <= 0 || s.phase === 'over') return;
  if (p.shieldCards > 0) {
    p.shieldCards--;
    if (to !== null) s.players[to].cash += amount;
    log(s, `The bank paid ${amount} for ${p.name}`, `البنك دفع ${amount} عن ${p.name}`);
    return;
  }
  if (p.cash >= amount) {
    transfer(s, from, to, amount);
    return;
  }
  if (from === s.current) {
    s.debts.push({ to, amount });
    return;
  }
  liquidate(s, from, amount);
  if (p.cash >= amount) transfer(s, from, to, amount);
  else goBankrupt(s, from, to);
}

// ---- Movement ----

function sendToJail(s: GameState) {
  const p = s.players[s.current];
  p.position = JAIL_TILE;
  if (p.safetyCards > 0) {
    p.safetyCards--;
    log(s, `${p.name} used a safety pass`, `${p.name} استخدم بطاقة الأمان`);
    return;
  }
  p.jailed = true;
  log(s, `${p.name} is in jail`, `${p.name} دخل سجن الحظ`);
}

function moveForward(s: GameState, steps: number) {
  const p = s.players[s.current];
  const target = p.position + steps;
  if (target >= BOARD.length) {
    p.cash += RULES.passStart;
    log(s, `${p.name} passed Start: +${RULES.passStart}`, `${p.name} عدى على البداية: +${RULES.passStart}`);
  }
  p.position = target % BOARD.length;
  land(s);
}

function land(s: GameState) {
  const p = s.players[s.current];
  const tile = p.position;
  const t = BOARD[tile];
  log(s, `${p.name} → ${t.name.en}`, `${p.name} ← ${t.name.ar}`);
  switch (t.type) {
    case 'city':
    case 'petrol': {
      const owner = s.owner[tile];
      if (owner === null) {
        s.phase = 'buy';
      } else if (owner !== s.current) {
        const rent = Math.floor(rentFor(s, tile) * s.rentFactor);
        log(s, `${p.name} owes ${name(s, owner)} ${rent}`, `${p.name} عليه ${rent} لـ ${name(s, owner)}`);
        charge(s, s.current, owner, rent);
      }
      break;
    }
    case 'jail':
      sendToJail(s);
      break;
    case 'bus':
      p.doubleNext = true;
      log(s, `${p.name}'s next roll counts double`, `رمية ${p.name} الجاية هتتضاعف`);
      break;
    case 'club':
      if (!p.clubMember) {
        const members = s.players.filter((x) => x.clubMember).length;
        if (members < RULES.clubSlots && p.cash >= RULES.clubFee) s.phase = 'club';
        else charge(s, s.current, null, RULES.clubVisit);
      }
      break;
    case 'luck':
    case 'court':
      s.draws.push(t.type);
      break;
    case 'either':
      s.draws.push('luck', 'court');
      break;
    default:
      break;
  }
}

/** Picks the next phase once the current one has been resolved. */
function settle(s: GameState) {
  if (s.phase === 'over') return;
  if (s.players[s.current].bankrupt) return nextTurn(s);
  if (s.debts.length) {
    // Nothing left to sell and not enough cash: out, without being asked.
    const debt = s.debts[0];
    if (s.players[s.current].cash < debt.amount && !ownedBy(s, s.current).length) {
      goBankrupt(s, s.current, debt.to);
      return settle(s);
    }
    s.phase = 'debt';
    return;
  }
  if (s.phase === 'buy' || s.phase === 'club' || s.phase === 'choice') return;
  const deck = s.draws.shift();
  if (deck) {
    const index = s.decks[deck].shift()!;
    s.decks[deck].push(index);
    s.card = { deck, index };
    s.phase = 'card';
    return;
  }
  s.phase = 'end';
}

function nextTurn(s: GameState) {
  s.debts = [];
  s.draws = [];
  s.card = null;
  s.rentFactor = 1;
  s.dice = [];
  do {
    s.current = (s.current + 1) % s.players.length;
  } while (s.players[s.current].bankrupt);
  s.phase = 'roll';
}

// ---- Cards ----

export function currentCard(s: GameState) {
  return s.card ? CARDS[s.card.deck][s.card.index] : null;
}

/** The labelled options of a card that asks for a decision. */
export function cardOptions(s: GameState): Text[] {
  const effect = currentCard(s)?.effect;
  if (!effect) return [];
  switch (effect.kind) {
    case 'chooseCity':
      return effect.tiles.map((i) => BOARD[i].name);
    case 'cashOrCity':
      return [
        { en: `Take ${effect.amount}`, ar: `خد ${effect.amount}` },
        ...freeCities(s, effect.maxPrice).map((i) => BOARD[i].name),
      ];
    case 'payOrJail':
      return [
        { en: `Pay ${effect.amount}`, ar: `ادفع ${effect.amount}` },
        { en: 'Go to jail', ar: 'روح السجن' },
      ];
    default:
      return [];
  }
}

export const freeCities = (s: GameState, maxPrice: number): number[] =>
  BOARD.flatMap((t, i) => (t.type === 'city' && s.owner[i] === null && t.price! <= maxPrice ? [i] : []));

function applyCard(s: GameState, option: number) {
  const { effect } = currentCard(s)!;
  const me = s.current;
  const p = s.players[me];
  const others = s.players.flatMap((x, i) => (i !== me && !x.bankrupt ? [i] : []));
  const buildings = (amounts: number[]) =>
    ownedBy(s, me).reduce((sum, i) => sum + (s.level[i] ? amounts[s.level[i] - 1] : 0), 0);

  s.phase = 'end';
  switch (effect.kind) {
    case 'gain':
      p.cash += effect.amount;
      break;
    case 'pay':
      charge(s, me, null, effect.amount);
      break;
    case 'fromEach':
      for (const i of others) charge(s, i, me, effect.amount);
      break;
    case 'moveTo':
      moveForward(s, (effect.tile - p.position + BOARD.length) % BOARD.length);
      break;
    case 'advance':
      s.rentFactor = effect.rentFactor ?? 1;
      moveForward(s, effect.steps);
      s.rentFactor = 1;
      break;
    case 'back':
      p.cash += effect.bonus;
      p.position = (p.position - effect.steps + BOARD.length) % BOARD.length;
      land(s);
      break;
    case 'chooseCity':
      p.cash += effect.bonus;
      moveForward(s, (effect.tiles[option] - p.position + BOARD.length) % BOARD.length);
      break;
    case 'cashOrCity':
      if (option === 0) p.cash += effect.amount;
      else {
        const tile = freeCities(s, effect.maxPrice)[option - 1];
        s.owner[tile] = me;
      }
      break;
    case 'shield':
      p.shieldCards++;
      break;
    case 'safety':
      p.safetyCards++;
      break;
    case 'jail':
      charge(s, me, null, effect.fine);
      sendToJail(s);
      break;
    case 'payOrJail':
      if (option === 0) charge(s, me, null, effect.amount);
      else sendToJail(s);
      break;
    case 'skip':
      p.skipTurn = true;
      charge(s, me, null, effect.fine);
      break;
    case 'perBuilding':
      p.cash += buildings(effect.amounts);
      break;
    case 'repairs':
      charge(s, me, null, buildings(effect.amounts));
      break;
    case 'fromOwners':
      for (const tile of effect.tiles) {
        const owner = s.owner[tile];
        if (owner !== null && owner !== me) charge(s, owner, me, effect.amount);
      }
      break;
  }
}

// ---- Reducer ----

/** Applies one action. Returns the same object when the action is not allowed. */
export function reduce(state: GameState, action: Action): GameState {
  if (state.phase === 'over') return state;
  const s = structuredClone(state);
  return apply(s, action) ? s : state;
}

function apply(s: GameState, a: Action): boolean {
  const me = s.current;
  const p: Player = s.players[me];
  const tile = 'tile' in a ? a.tile : -1;
  const mine = s.owner[tile] === me;

  switch (a.type) {
    case 'ROLL': {
      if (s.phase !== 'roll' || p.jailed || p.skipTurn) return false;
      s.dice = Array.from({ length: s.diceCount }, () => 1 + Math.floor(random(s) * 6));
      s.rolls = (s.rolls ?? 0) + 1;
      let steps = s.dice.reduce((x, y) => x + y, 0);
      if (p.doubleNext) {
        steps *= 2;
        p.doubleNext = false;
      }
      s.phase = 'end';
      moveForward(s, steps);
      break;
    }
    case 'BUY': {
      const at = p.position;
      const price = BOARD[at].price!;
      if (s.phase !== 'buy' || p.cash < price) return false;
      p.cash -= price;
      s.owner[at] = me;
      log(s, `${p.name} bought ${BOARD[at].name.en}`, `${p.name} اشترى ${BOARD[at].name.ar}`);
      s.phase = 'end';
      break;
    }
    case 'DECLINE':
      if (s.phase !== 'buy') return false;
      s.phase = 'end';
      break;
    case 'JOIN_CLUB':
      if (s.phase !== 'club' || p.cash < RULES.clubFee) return false;
      p.cash -= RULES.clubFee;
      p.clubMember = true;
      log(s, `${p.name} joined the club`, `${p.name} اشترك في النادي`);
      s.phase = 'end';
      break;
    case 'PAY_VISIT':
      if (s.phase !== 'club') return false;
      s.phase = 'end';
      charge(s, me, null, RULES.clubVisit);
      break;
    case 'ACCEPT_CARD': {
      if (s.phase !== 'card') return false;
      const { effect, text } = currentCard(s)!;
      log(s, `${p.name}: ${text.en}`, `${p.name}: ${text.ar}`);
      if (['chooseCity', 'cashOrCity', 'payOrJail'].includes(effect.kind)) {
        s.phase = 'choice';
        return true;
      }
      applyCard(s, 0);
      break;
    }
    case 'CHOOSE':
      if (s.phase !== 'choice' || !cardOptions(s)[a.option]) return false;
      applyCard(s, a.option);
      break;
    case 'PAY_JAIL_FINE':
      if (s.phase !== 'roll' || !p.jailed || p.cash < RULES.jailFine) return false;
      p.cash -= RULES.jailFine;
      p.jailed = false;
      return true;
    case 'SIT_OUT':
      if (s.phase !== 'roll' || (!p.jailed && !p.skipTurn)) return false;
      // One missed turn covers both a skip card and a jail stay.
      p.jailed = false;
      p.skipTurn = false;
      log(s, `${p.name} misses this turn`, `${p.name} فوّت الدور`);
      nextTurn(s);
      return true;
    case 'BUILD': {
      if (!canManage(s) || s.phase === 'debt' || ![1, 2, 3].includes(a.level)) return false;
      if (buildBlock(s, me, tile) || a.level <= s.level[tile]) return false;
      const cost = buildCost(s, tile, a.level);
      if (p.cash < cost) return false;
      p.cash -= cost;
      s.level[tile] = a.level;
      const b = BUILDING_NAMES[a.level - 1];
      log(s, `${p.name} built a ${b.en} in ${BOARD[tile].name.en}`, `${p.name} بنى ${b.ar} في ${BOARD[tile].name.ar}`);
      return true;
    }
    case 'SELL_BUILDING':
      if (!canManage(s) || !mine || !s.level[tile]) return false;
      sellBuilding(s, tile);
      return true;
    case 'MORTGAGE': {
      if (!canManage(s) || !mine || s.mortgaged[tile]) return false;
      // Mortgaging returns every building of the colour group, unpaid.
      const group = BOARD[tile].group;
      if (group) for (const i of groupTiles(group)) s.level[i] = 0;
      s.mortgaged[tile] = true;
      p.cash += mortgageValue(tile);
      log(s, `${p.name} mortgaged ${BOARD[tile].name.en}`, `${p.name} رهن ${BOARD[tile].name.ar}`);
      return true;
    }
    case 'UNMORTGAGE':
      if (!canManage(s) || !mine || !s.mortgaged[tile] || p.cash < unmortgageCost(tile)) return false;
      p.cash -= unmortgageCost(tile);
      s.mortgaged[tile] = false;
      return true;
    case 'SELL_TO_BANK':
      if (!canManage(s) || !mine) return false;
      clearGroup(s, tile);
      p.cash += sellValue(s, tile);
      release(s, tile);
      log(s, `${p.name} sold ${BOARD[tile].name.en} to the bank`, `${p.name} باع ${BOARD[tile].name.ar} للبنك`);
      return true;
    case 'OFFER': {
      const buyer = s.players[a.to];
      if (!canManage(s) || !mine || a.to === me || !buyer || buyer.bankrupt) return false;
      if (!Number.isInteger(a.price) || a.price < 1 || a.price > buyer.cash) return false;
      s.resume = s.phase;
      s.phase = 'offer';
      s.offer = { tile, to: a.to, price: a.price };
      return true;
    }
    case 'ANSWER_OFFER': {
      if (s.phase !== 'offer' || !s.offer) return false;
      const { tile: sold, to, price } = s.offer;
      if (a.accept) sellToPlayer(s, sold, to, price);
      s.offer = null;
      s.phase = s.resume;
      return true;
    }
    case 'START_AUCTION': {
      if (!canManage(s) || !mine) return false;
      const n = s.players.length;
      const waiting = Array.from({ length: n - 1 }, (_, i) => (me + i + 1) % n).filter(
        (i) => !s.players[i].bankrupt
      );
      s.resume = s.phase;
      s.phase = 'auction';
      s.auction = { tile, waiting, bids: [] };
      return true;
    }
    case 'BID': {
      if (s.phase !== 'auction' || !s.auction?.waiting.length) return false;
      const bidder = s.auction.waiting[0];
      if (!Number.isInteger(a.amount) || a.amount < 0 || a.amount > s.players[bidder].cash) return false;
      s.auction.waiting.shift();
      if (a.amount > 0) s.auction.bids.push({ player: bidder, amount: a.amount });
      return true;
    }
    case 'CLOSE_AUCTION': {
      if (s.phase !== 'auction' || !s.auction || s.auction.waiting.length) return false;
      if (a.winner !== null) {
        const bid = s.auction.bids.find((b) => b.player === a.winner);
        if (!bid) return false;
        sellToPlayer(s, s.auction.tile, bid.player, bid.amount);
      }
      s.auction = null;
      s.phase = s.resume;
      return true;
    }
    case 'PAY_DEBT': {
      const debt = s.debts[0];
      if (s.phase !== 'debt' || p.cash < debt.amount) return false;
      transfer(s, me, debt.to, debt.amount);
      s.debts.shift();
      s.phase = 'end';
      break;
    }
    case 'LIQUIDATE': {
      if (s.phase !== 'debt') return false;
      const debt = s.debts.shift()!;
      liquidate(s, me, debt.amount);
      s.phase = 'end';
      if (p.cash >= debt.amount) transfer(s, me, debt.to, debt.amount);
      else goBankrupt(s, me, debt.to);
      break;
    }
    case 'END_TURN':
      if (s.phase !== 'end') return false;
      nextTurn(s);
      return true;
    case 'RESIGN':
      return resign(s, a.player);
  }
  settle(s);
  return true;
}

function sellToPlayer(s: GameState, tile: number, to: number, price: number) {
  const seller = s.owner[tile]!;
  clearGroup(s, tile);
  transfer(s, to, seller, price);
  s.owner[tile] = to;
  log(
    s,
    `${name(s, seller)} sold ${BOARD[tile].name.en} to ${name(s, to)} for ${price}`,
    `${name(s, seller)} باع ${BOARD[tile].name.ar} لـ ${name(s, to)} بـ ${price}`
  );
}

/** The player who has to act now: not always the one whose turn it is. */
export function actingPlayer(s: GameState): number {
  if (s.phase === 'offer' && s.offer) return s.offer.to;
  if (s.phase === 'auction' && s.auction?.waiting.length) return s.auction.waiting[0];
  return s.current;
}


