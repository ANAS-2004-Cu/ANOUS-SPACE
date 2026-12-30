import React, { useLayoutEffect, useRef, useState } from 'react';
import { tr } from '../../../shared/i18n';
import { BOARD } from '../lib/board';
import { GameState } from '../lib/types';
import { Car } from './Car';
import { TileArt } from './TileArt';
import { PLAYER_COLORS, money, txt } from './shared';

type Side = 'bottom' | 'left' | 'top' | 'right';

/**
 * Grid cell on the 11×8 ring and the edge it sits on. Play starts bottom-left
 * and runs clockwise: up, across the top, down, and back along the bottom.
 */
function cell(i: number): { row: number; col: number; side: Side } {
  if (i < 7) return { row: 8 - i, col: 1, side: 'left' };
  if (i < 17) return { row: 1, col: i - 6, side: 'top' };
  if (i < 24) return { row: i - 16, col: 11, side: 'right' };
  return { row: 8, col: 35 - i, side: 'bottom' };
}

const CORNERS = [0, 7, 17, 24];

/** Play runs up the left, then right, down and back left. */
const HEADING: Record<Side, number> = { left: 270, top: 0, right: 90, bottom: 180 };

/** Pixel centres of the squares, measured so the cars can glide between them. */
function useTileSpots(board: React.RefObject<HTMLDivElement>) {
  const [spots, setSpots] = useState<{ x: number; y: number }[]>([]);

  useLayoutEffect(() => {
    const el = board.current!;
    const measure = () =>
      setSpots(
        Array.from(el.querySelectorAll<HTMLElement>('.ct-tile'), (t) => ({
          x: t.offsetLeft + t.offsetWidth / 2,
          y: t.offsetTop + t.offsetHeight / 2,
        }))
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [board]);

  return spots;
}

export interface BoardProps {
  game: GameState;
  onSelect: (tile: number) => void;
  /** Where each car is drawn right now, which trails the engine while driving. */
  positions: number[];
  /** Index of the car that is driving, or -1. */
  mover: number;
  children: React.ReactNode;
}

export const Board: React.FC<BoardProps> = ({ game, onSelect, positions, mover, children }) => {
  const board = useRef<HTMLDivElement>(null);
  const spots = useTileSpots(board);

  return (
    <div ref={board} className="ct-board" dir="ltr">
      {BOARD.map((t, i) => {
        const { row, col, side } = cell(i);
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
            data-side={side}
            data-corner={CORNERS.includes(i) || undefined}
            data-group={t.group}
            data-mortgaged={game.mortgaged[i] || undefined}
            data-owned={owner !== null || undefined}
            data-passing={(mover >= 0 && positions[mover] === i) || undefined}
            data-here={here.length > 0 || undefined}
            aria-label={label}
            onClick={() => onSelect(i)}
            style={
              {
                gridRow: row,
                gridColumn: col,
                '--owner': owner !== null ? PLAYER_COLORS[owner] : undefined,
              } as React.CSSProperties
            }
          >
            <span className="ct-tile__body">
              <TileArt type={t.type} />
              <span className="ct-tile__name">{txt(t.name)}</span>
              {t.price && (
                <span className="ct-tile__price">
                  {t.price} {tr('EGP', 'جنيه')}
                </span>
              )}
            </span>
            {game.level[i] > 0 && (
              <span key={game.level[i]} className="ct-tile__level">
                {['🏚️', '🏠', '🏬'][game.level[i] - 1]}
              </span>
            )}
            {owner !== null && <span key={owner} className="ct-tile__owner" />}
          </button>
        );
      })}
      {spots.length > 0 &&
        game.players.map((p, j) => {
          if (p.bankrupt) return null;
          const at = positions[j];
          // Cars sharing a square stand side by side.
          const mates = game.players.flatMap((q, k) => (!q.bankrupt && positions[k] === at ? [k] : []));
          const shift = (mates.indexOf(j) - (mates.length - 1) / 2) * (mates.length > 3 ? 5 : 9);
          return (
            <span
              key={j}
              className="ct-token"
              data-active={j === game.current || undefined}
              data-moving={j === mover || undefined}
              style={{ transform: `translate(${spots[at].x + shift}px, ${spots[at].y}px)` }}
            >
              <span className="ct-token__body">
                {/* The stretch being driven belongs to the square just left. */}
                <Car player={j} heading={HEADING[cell((at + BOARD.length - 1) % BOARD.length).side]} />
              </span>
            </span>
          );
        })}
      <div className="ct-center" dir={tr('ltr', 'rtl')}>
        {children}
      </div>
    </div>
  );
};
