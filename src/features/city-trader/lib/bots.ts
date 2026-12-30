import { BOARD, groupTiles } from './board.js';
import {
  actingPlayer,
  buildBlock,
  buildCost,
  cardOptions,
  currentCard,
  freeCities,
  netWorth,
  ownedBy,
  unmortgageCost,
} from './engine.js';
import { RULES } from './rules.js';
import { Action, BotLevel, GameState } from './types.js';

/** Cash each level tries to keep in hand. */
const RESERVE: Record<BotLevel, number> = { easy: 0, normal: 150, hard: 250 };

/** What a city is worth to a player: more when it completes or blocks a colour. */
function value(s: GameState, player: number, tile: number): number {
  const t = BOARD[tile];
  if (!t.group) return t.price!;
  const rest = groupTiles(t.group).filter((i) => i !== tile);
  if (rest.length && rest.every((i) => s.owner[i] === player)) return t.price! * 2;
  const rival = rest.length && rest.every((i) => s.owner[i] !== null && s.owner[i] === s.owner[rest[0]]);
  return Math.floor(t.price! * (rival ? 1.5 : 1));
}

function manage(s: GameState, level: BotLevel): Action | null {
  const me = s.current;
  const cash = s.players[me].cash;
  const reserve = RESERVE[level];

  const mortgaged = ownedBy(s, me).find((i) => s.mortgaged[i] && cash - unmortgageCost(i) >= reserve);
  if (mortgaged !== undefined && level !== 'easy') return { type: 'UNMORTGAGE', tile: mortgaged };

  const targets = ownedBy(s, me).filter((i) => !buildBlock(s, me, i) && s.level[i] < 3);
  // Hard spreads levels evenly and starts with the best rent.
  targets.sort((a, b) =>
    level === 'hard' ? s.level[a] - s.level[b] || BOARD[b].rent![0] - BOARD[a].rent![0] : 0
  );
  for (const tile of targets) {
    const next = s.level[tile] + 1;
    if (cash - buildCost(s, tile, next) >= reserve) return { type: 'BUILD', tile, level: next };
  }
  return null;
}

/** The move a computer player makes, or null when a human has to act. */
export function botAction(s: GameState): Action | null {
  const index = actingPlayer(s);
  const p = s.players[index];
  const level = p.bot;
  if (!level || s.phase === 'over') return null;
  const reserve = RESERVE[level];

  switch (s.phase) {
    case 'roll':
      if (p.jailed && level !== 'easy' && p.cash - RULES.jailFine >= reserve) return { type: 'PAY_JAIL_FINE' };
      if (p.jailed || p.skipTurn) return { type: 'SIT_OUT' };
      return manage(s, level) ?? { type: 'ROLL' };
    case 'buy': {
      const price = BOARD[p.position].price!;
      const keen = level !== 'easy' && value(s, index, p.position) > price;
      return p.cash - price >= (keen ? 0 : reserve) ? { type: 'BUY' } : { type: 'DECLINE' };
    }
    case 'club':
      return p.cash - RULES.clubFee >= reserve ? { type: 'JOIN_CLUB' } : { type: 'PAY_VISIT' };
    case 'card':
      return { type: 'ACCEPT_CARD' };
    case 'choice': {
      const effect = currentCard(s)!.effect;
      if (effect.kind === 'cashOrCity') {
        const cities = freeCities(s, effect.maxPrice);
        const best = cities.findIndex((i) => value(s, index, i) > effect.amount);
        return { type: 'CHOOSE', option: best + 1 };
      }
      if (effect.kind === 'payOrJail') return { type: 'CHOOSE', option: p.cash >= effect.amount + reserve ? 0 : 1 };
      // Prefer a city that is free to land on.
      const free = cardOptions(s).findIndex((_, i) => {
        if (effect.kind !== 'chooseCity') return true;
        const owner = s.owner[effect.tiles[i]];
        return owner === null || owner === index;
      });
      return { type: 'CHOOSE', option: Math.max(0, free) };
    }
    case 'debt':
      return { type: 'LIQUIDATE' };
    case 'end':
      return manage(s, level) ?? { type: 'END_TURN' };
    case 'offer': {
      const { tile, price } = s.offer!;
      const fair = level === 'easy' ? BOARD[tile].price! * 1.2 : value(s, index, tile);
      return { type: 'ANSWER_OFFER', accept: price <= fair && p.cash - price >= reserve };
    }
    case 'auction': {
      const auction = s.auction!;
      if (auction.waiting.length) {
        const share = level === 'easy' ? 0.5 : level === 'normal' ? 0.8 : 1;
        const bid = Math.floor(value(s, index, auction.tile) * share);
        return { type: 'BID', amount: Math.max(0, Math.min(bid, p.cash - reserve)) };
      }
      const best = [...auction.bids].sort((a, b) => b.amount - a.amount)[0];
      const floor = BOARD[auction.tile].price! * RULES.sellToBankRate;
      const leader = best && netWorth(s, best.player) > netWorth(s, index) * 1.5;
      return {
        type: 'CLOSE_AUCTION',
        winner: best && best.amount > floor && !(level === 'hard' && leader) ? best.player : null,
      };
    }
    default:
      return null;
  }
}
