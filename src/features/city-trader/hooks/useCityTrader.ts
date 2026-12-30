import { useCallback, useEffect, useState } from 'react';
import { botAction } from '../lib/bots';
import { createGame, reduce } from '../lib/engine';
import { Action, BotLevel, GameState } from '../lib/types';

const STORAGE_KEY = 'anous-space:city-trader';
const BOT_DELAY_MS = 1000;
/** Long enough to read the computer's card. */
const BOT_CARD_DELAY_MS = 2600;

export interface Match {
  /** The seed, which also tells one match from the next. */
  id: number;
  game: GameState;
}

export interface NewMatch {
  seats: { name: string; bot: BotLevel | null; color: number }[];
  diceCount: 1 | 2;
}

function load(): Match | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Match | null;
    return saved?.game?.players?.length && saved.game.owner ? saved : null;
  } catch {
    return null;
  }
}

export function useCityTrader() {
  const [match, setMatch] = useState<Match | null>(load);

  useEffect(() => {
    try {
      if (match) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(match));
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Without storage the game just won't survive a reload.
    }
  }, [match]);

  const dispatch = useCallback((action: Action) => {
    setMatch((m) => (m ? { ...m, game: reduce(m.game, action) } : m));
  }, []);

  const start = useCallback(({ seats, diceCount }: NewMatch) => {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    setMatch({
      id: seed,
      game: createGame(seed, seats, diceCount),
    });
  }, []);

  const quit = useCallback(() => setMatch(null), []);

  return { match, dispatch, start, quit };
}

/** Plays the computer seats, waiting while the table is still animating. */
export function useBot(game: GameState, dispatch: (action: Action) => void, paused: boolean) {
  useEffect(() => {
    if (paused) return;
    const action = botAction(game);
    if (!action) return;
    const timer = window.setTimeout(
      () => dispatch(action),
      game.phase === 'card' ? BOT_CARD_DELAY_MS : BOT_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [game, dispatch, paused]);
}
