import React, { useLayoutEffect, useRef, useState } from 'react';
import { IconType } from 'react-icons';
import {
  FaBusSimple,
  FaClover,
  FaFlagCheckered,
  FaGasPump,
  FaGavel,
  FaLock,
  FaMartiniGlassCitrus,
  FaQuestion,
} from 'react-icons/fa6';
import { tr } from '../../../shared/i18n';
import { BOARD } from '../lib/board';
import { GameState, TileType } from '../lib/types';
import { Car } from './Car';
import { PLAYER_COLORS, money, txt } from './shared';

/** Grid cell of a square on a cols×rows ring, starting bottom-right and going left first. */
function cell(i: number, cols: number, rows: number): [number, number] {
  if (i < cols) return [rows, cols - i];
  if (i < cols + rows - 1) return [rows - (i - cols + 1), 1];
  if (i < 2 * cols + rows - 2) return [1, i - (cols + rows - 2) + 1];
  return [i - (2 * cols + rows - 3) + 1, cols];
}

const ICONS: Partial<Record<TileType, IconType>> = {
  start: FaFlagCheckered,
  petrol: FaGasPump,
  either: FaQuestion,
  luck: FaClover,
  court: FaGavel,
  club: FaMartiniGlassCitrus,
  bus: FaBusSimple,
  jail: FaLock,
};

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
  children: React.ReactNode;
}

export const Board: React.FC<BoardProps> = ({ game, onSelect, positions, children }) => {
  const board = useRef<HTMLDivElement>(null);
  const spots = useTileSpots(board);

  return (
    <div ref={board} className="ct-board" dir="ltr">
      {BOARD.map((t, i) => {
        const [pr, pc] = cell(i, 8, 11);
        const [lr, lc] = cell(i, 11, 8);
        const owner = game.owner[i];
        const here = game.players.flatMap((p, j) => (!p.bankrupt && positions[j] === i ? [j] : []));
        const Icon = ICONS[t.type];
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
            data-owned={owner !== null || undefined}
            data-here={here.length > 0 || undefined}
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
            {Icon && <Icon className="ct-tile__icon" aria-hidden="true" />}
            <span className="ct-tile__name">{txt(t.name)}</span>
            {t.price && <span className="ct-tile__price">{t.price}</span>}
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
          const shift = (mates.indexOf(j) - (mates.length - 1) / 2) * (mates.length > 3 ? 8 : 13);
          return (
            <span
              key={j}
              className="ct-token"
              data-active={j === game.current || undefined}
              style={{ transform: `translate(${spots[at].x + shift}px, ${spots[at].y}px)` }}
            >
              <span key={at} className="ct-token__hop">
                <Car player={j} />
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
