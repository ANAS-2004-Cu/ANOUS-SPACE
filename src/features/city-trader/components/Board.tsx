import React, { useEffect, useRef, useState } from 'react';
import { FaCarSide } from 'react-icons/fa6';
import { tr } from '../../../shared/i18n';
import { BOARD } from '../lib/board';
import { GameState } from '../lib/types';
import { PLAYER_COLORS, money, txt } from './shared';

const STEP_MS = 110;

/** Grid cell of a square on a cols×rows ring, starting bottom-right and going left first. */
function cell(i: number, cols: number, rows: number): [number, number] {
  if (i < cols) return [rows, cols - i];
  if (i < cols + rows - 1) return [rows - (i - cols + 1), 1];
  if (i < 2 * cols + rows - 2) return [1, i - (cols + rows - 2) + 1];
  return [i - (2 * cols + rows - 3) + 1, cols];
}

/** Walks each car square by square towards where the engine says it is. */
function useWalkingPositions(targets: number[]): number[] {
  const [shown, setShown] = useState(targets);
  const reduced = useRef(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const key = targets.join();

  useEffect(() => {
    if (shown.length !== targets.length || reduced.current) {
      setShown(targets);
      return;
    }
    if (shown.every((p, i) => p === targets[i])) return;
    const timer = window.setTimeout(() => {
      setShown(
        shown.map((p, i) => {
          const ahead = (targets[i] - p + BOARD.length) % BOARD.length;
          if (!ahead) return p;
          // A short way back is a "go back" card; anything else drives forward.
          const step = ahead > BOARD.length - 6 ? -1 : 1;
          return (p + step + BOARD.length) % BOARD.length;
        })
      );
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [shown, key]);

  return shown.length === targets.length ? shown : targets;
}

export interface BoardProps {
  game: GameState;
  onSelect: (tile: number) => void;
  children: React.ReactNode;
}

export const Board: React.FC<BoardProps> = ({ game, onSelect, children }) => {
  const positions = useWalkingPositions(game.players.map((p) => p.position));

  return (
    <div className="ct-board" dir="ltr">
      {BOARD.map((t, i) => {
        const [pr, pc] = cell(i, 8, 11);
        const [lr, lc] = cell(i, 11, 8);
        const owner = game.owner[i];
        const here = game.players.flatMap((p, j) => (!p.bankrupt && positions[j] === i ? [j] : []));
        const label = [
          txt(t.name),
          t.price ? money(t.price) : '',
          owner !== null ? tr(`owned by ${game.players[owner].name}`, `ملك ${game.players[owner].name}`) : '',
          game.mortgaged[i] ? tr('mortgaged', 'مرهونة') : '',
          ...here.map((j) => game.players[j].name),
        ]
          .filter(Boolean)
          .join('، ');

        return (
          <button
            key={i}
            type="button"
            className="ct-tile"
            data-type={t.type}
            data-group={t.group}
            data-mortgaged={game.mortgaged[i] || undefined}
            aria-label={label}
            onClick={() => onSelect(i)}
            style={
              {
                '--pr': pr,
                '--pc': pc,
                '--lr': lr,
                '--lc': lc,
                '--owner': owner !== null ? PLAYER_COLORS[owner] : undefined,
              } as React.CSSProperties
            }
          >
            <span className="ct-tile__name">{txt(t.name)}</span>
            {t.price && <span className="ct-tile__price">{t.price}</span>}
            {game.level[i] > 0 && <span className="ct-tile__level">{'●'.repeat(game.level[i])}</span>}
            {owner !== null && <span className="ct-tile__owner" />}
            {here.length > 0 && (
              <span className="ct-tile__cars">
                {here.map((j) => (
                  <FaCarSide key={j} color={PLAYER_COLORS[j]} />
                ))}
              </span>
            )}
          </button>
        );
      })}
      <div className="ct-center" dir={tr('ltr', 'rtl')}>
        {children}
      </div>
    </div>
  );
};
