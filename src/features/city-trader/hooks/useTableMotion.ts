import { useEffect, useState } from 'react';
import { BOARD } from '../lib/board';
import { play } from '../lib/sound';
import { GameState } from '../lib/types';

export const DICE_MS = 1700;
const STEP_MS = 300;

/**
 * The engine resolves a roll at once. This replays it for the eye: the dice
 * tumble first, then each car drives square by square to where it now is.
 */
export function useTableMotion(game: GameState, animate: boolean) {
  const reduced = !animate;
  const rolls = game.rolls ?? 0;
  const targets = game.players.map((p) => p.position);
  const [landedRolls, setLandedRolls] = useState(rolls);
  const [positions, setPositions] = useState(targets);
  const rolling = !reduced && landedRolls !== rolls;
  const walking = !reduced && positions.some((p, i) => p !== targets[i]);
  const key = targets.join();

  useEffect(() => {
    if (!rolling) return;
    play('dice');
    const timer = window.setTimeout(() => setLandedRolls(rolls), DICE_MS);
    return () => window.clearTimeout(timer);
  }, [rolls, rolling]);

  useEffect(() => {
    if (rolling || !walking) return;
    const timer = window.setTimeout(() => {
      play('step');
      setPositions(
        positions.map((p, i) => {
          const ahead = (targets[i] - p + BOARD.length) % BOARD.length;
          if (!ahead) return p;
          // A short way back is a "go back" card; anything else drives forward.
          const step = ahead > BOARD.length - 6 ? -1 : 1;
          return (p + step + BOARD.length) % BOARD.length;
        })
      );
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [positions, key, rolling, walking]);

  // The car on the move and how many squares it still has to drive.
  const mover = walking && !rolling ? positions.findIndex((p, i) => p !== targets[i]) : -1;
  const ahead = mover < 0 ? 0 : (targets[mover] - positions[mover] + BOARD.length) % BOARD.length;
  const stepsLeft = ahead > BOARD.length - 6 ? BOARD.length - ahead : ahead;

  // With motion off, keep the replay state current so turning it on replays nothing.
  useEffect(() => {
    if (!reduced) return;
    setLandedRolls(rolls);
    setPositions(targets);
  }, [reduced, rolls, key]);

  return { positions: reduced ? targets : positions, rolling, busy: rolling || walking, mover, stepsLeft };
}
