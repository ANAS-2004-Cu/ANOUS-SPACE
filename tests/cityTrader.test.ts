import { describe, expect, it } from 'vitest';
import { BOARD, JAIL_TILE, groupTiles } from '../src/features/city-trader/lib/board';
import { botAction } from '../src/features/city-trader/lib/bots';
import { CARDS } from '../src/features/city-trader/lib/cards';
import {
  buildBlock,
  createGame,
  reduce,
  rentFor,
  unmortgageCost,
} from '../src/features/city-trader/lib/engine';
import { RULES } from '../src/features/city-trader/lib/rules';
import { Action, GameState } from '../src/features/city-trader/lib/types';

const CAIRO = BOARD.findIndex((t) => t.name.en === 'Cairo');
const seats = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, bot: null }));

function game(patch: (s: GameState) => void = () => {}, players = 2): GameState {
  const s = createGame(7, seats(players));
  s.current = 0;
  patch(s);
  return s;
}

const run = (s: GameState, ...actions: Action[]) => actions.reduce(reduce, s);

/** Rolls once with the player placed so the dice end on `tile`. */
function landOn(s: GameState, tile: number): GameState {
  const probe = reduce(s, { type: 'ROLL' });
  const steps = probe.dice.reduce((a, b) => a + b, 0);
  const moved = structuredClone(s);
  moved.players[s.current].position = (tile - steps + BOARD.length) % BOARD.length;
  return reduce(moved, { type: 'ROLL' });
}

describe('board data', () => {
  it('has 34 squares, 23 cities and 24 deeds', () => {
    expect(BOARD).toHaveLength(34);
    expect(BOARD.filter((t) => t.type === 'city')).toHaveLength(23);
    expect(BOARD.filter((t) => t.price)).toHaveLength(24);
    expect(groupTiles('white')).toHaveLength(1);
    expect(CARDS.luck).toHaveLength(15);
    expect(CARDS.court).toHaveLength(15);
  });
});

describe('rules', () => {
  it('buys a free city and collects rent from the next visitor', () => {
    let s = run(landOn(game(), CAIRO), { type: 'BUY' }, { type: 'END_TURN' });
    expect(s.owner[CAIRO]).toBe(0);
    const before = s.players[0].cash;
    s = landOn(s, CAIRO);
    expect(s.players[0].cash - before).toBe(55);
  });

  it('pays the salary when passing Start', () => {
    const s = landOn(game(), 1);
    const passed = s.log.some((l) => l.en.includes('passed Start'));
    expect(passed).toBe(true);
    expect(s.players[0].cash).toBe(RULES.startCash + RULES.passStart);
  });

  it('builds only on a complete, unmortgaged colour and charges the difference', () => {
    const [a, b] = groupTiles('navy');
    let s = game((x) => {
      x.owner[a] = 0;
    });
    expect(buildBlock(s, 0, a)).not.toBeNull();
    s.owner[b] = 0;
    s = reduce(s, { type: 'BUILD', tile: a, level: 1 });
    expect(s.players[0].cash).toBe(1200 - 250);
    s = reduce(s, { type: 'BUILD', tile: a, level: 2 });
    expect(s.players[0].cash).toBe(1200 - 750);
    expect(rentFor(s, a)).toBe(900);
  });

  it('returns the group buildings when one city is mortgaged', () => {
    const [a, b] = groupTiles('navy');
    let s = game((x) => {
      x.owner[a] = x.owner[b] = 0;
      x.level[a] = 2;
    });
    s = reduce(s, { type: 'MORTGAGE', tile: b });
    expect(s.level[a]).toBe(0);
    expect(s.players[0].cash).toBe(1200 + 125);
    expect(rentFor(s, b)).toBe(7);
    expect(unmortgageCost(b)).toBe(125 + 35);
    expect(unmortgageCost(a)).toBe(150 + 50);
  });

  it('jails for one turn, unless a safety pass is held', () => {
    let s = landOn(game(), JAIL_TILE);
    expect(s.players[0].jailed).toBe(true);
    s = run(s, { type: 'END_TURN' });
    s.current = 0;
    expect(reduce(s, { type: 'ROLL' })).toBe(s);
    expect(reduce(s, { type: 'SIT_OUT' }).players[0].jailed).toBe(false);
    const free = landOn(game((x) => (x.players[0].safetyCards = 1)), JAIL_TILE);
    expect(free.players[0].jailed).toBe(false);
  });

  it('lets two players join the club and charges visitors', () => {
    const club = BOARD.findIndex((t) => t.type === 'club');
    const joined = reduce(landOn(game(), club), { type: 'JOIN_CLUB' });
    expect(joined.players[0].clubMember).toBe(true);
    const full = game((x) => {
      x.players[1].clubMember = x.players[2].clubMember = true;
    }, 3);
    const visit = landOn(full, club);
    expect(visit.phase).toBe('end');
    expect(visit.players[0].cash).toBeLessThan(1200 + RULES.passStart);
  });

  it('doubles the roll after the express bus', () => {
    const s = reduce(game((x) => (x.players[0].doubleNext = true)), { type: 'ROLL' });
    expect(s.players[0].position).toBe((s.dice[0] + s.dice[1]) * 2);
  });

  it('asks for the debt, then bankrupts when selling is not enough', () => {
    let s = game((x) => {
      x.owner[CAIRO] = 1;
      x.level[CAIRO] = 3;
      x.players[0].cash = 10;
      x.owner[1] = 0;
    });
    s = landOn(s, CAIRO);
    expect(s.phase).toBe('debt');
    s = reduce(s, { type: 'LIQUIDATE' });
    expect(s.players[0].bankrupt).toBe(true);
    expect(s.owner[1]).toBeNull();
    expect(s.winner).toBe(1);
  });

  it('sells to a player by offer or by sealed bids', () => {
    const owned = game((x) => (x.owner[CAIRO] = 0), 3);
    const sold = run(owned, { type: 'OFFER', tile: CAIRO, to: 1, price: 500 }, { type: 'ANSWER_OFFER', accept: true });
    expect([sold.owner[CAIRO], sold.players[0].cash, sold.players[1].cash]).toEqual([1, 1700, 700]);
    const bid = run(
      owned,
      { type: 'START_AUCTION', tile: CAIRO },
      { type: 'BID', amount: 300 },
      { type: 'BID', amount: 400 },
      { type: 'CLOSE_AUCTION', winner: 2 }
    );
    expect([bid.owner[CAIRO], bid.players[0].cash, bid.phase]).toEqual([2, 1600, 'roll']);
  });

  it('lets a player withdraw, returning their cities to the bank', () => {
    const s = reduce(game((x) => (x.owner[CAIRO] = 1)), { type: 'RESIGN', player: 1 });
    expect([s.players[1].bankrupt, s.owner[CAIRO], s.winner, s.phase]).toEqual([true, null, 0, 'over']);
  });
});

describe('computer players', () => {
  it('play whole games without ever getting stuck', () => {
    let finished = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const n = 2 + (seed % 5);
      let s = createGame(
        seed,
        Array.from({ length: n }, (_, i) => ({ name: `B${i}`, bot: (['easy', 'normal', 'hard'] as const)[i % 3] })),
        seed % 2 ? 1 : 2
      );
      for (let turn = 0; turn < 1500 && s.phase !== 'over'; turn++) {
        const action = botAction(s);
        expect(action).not.toBeNull();
        const next = reduce(s, action!);
        expect(next, `seed ${seed}: ${s.phase} ${action!.type}`).not.toBe(s);
        expect(next.players.every((p) => p.cash >= 0)).toBe(true);
        s = next;
      }
      if (s.phase === 'over') finished++;
    }
    expect(finished).toBeGreaterThan(0);
  }, 30_000);
});
