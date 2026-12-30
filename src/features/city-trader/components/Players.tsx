import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../../shared/i18n';
import { BOARD } from '../lib/board';
import { actingPlayer, ownedBy } from '../lib/engine';
import { play } from '../lib/sound';
import { GameState } from '../lib/types';
import { Avatar } from './Avatar';
import { Banknote, noteFor } from './Banknote';
import { colorIndex, colorOf, money, txt } from './shared';

interface Change {
  player: number;
  amount: number;
}

interface Flight {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * The money strip. Cash changes are held back until the cars have arrived, then
 * shown as floating amounts and banknotes flying from payer to payee.
 */
export const Players: React.FC<{ game: GameState; busy: boolean; seat?: number }> = ({ game, busy, seat }) => {
  const cash = game.players.map((p) => p.cash);
  const [shown, setShown] = useState(cash);
  const [changes, setChanges] = useState<{ id: number; list: Change[]; flight: Flight | null }>({
    id: 0,
    list: [],
    flight: null,
  });
  const list = useRef<HTMLUListElement>(null);
  const key = cash.join();

  useEffect(() => {
    if (busy) return;
    const diff = cash.flatMap((value, player) =>
      value === shown[player] ? [] : [{ player, amount: value - shown[player] }]
    );
    if (!diff.length) return;
    const from = diff.find((c) => c.amount < 0);
    const to = diff.find((c) => c.amount > 0);
    let flight: Flight | null = null;
    if (from && to && list.current) {
      const cards = list.current.children as HTMLCollectionOf<HTMLElement>;
      const centre = (i: number) => ({
        x: cards[i].offsetLeft + cards[i].offsetWidth / 2,
        y: cards[i].offsetTop + cards[i].offsetHeight / 2,
      });
      const a = centre(from.player);
      const b = centre(to.player);
      flight = { x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y };
    }
    play('coin');
    setShown(cash);
    setChanges((c) => ({ id: c.id + 1, list: diff, flight }));
  }, [busy, key]);

  return (
    <div className="ct-bank">
      <ul className="ct-players" ref={list}>
        {game.players.map((p, i) => {
          const change = changes.list.find((c) => c.player === i);
          const active = i === actingPlayer(game) && game.phase !== 'over';
          const status = [
            p.bot && '🤖',
            p.jailed && '🔒',
            p.safetyCards > 0 && '🛡️',
            p.shieldCards > 0 && '🤝',
            p.clubMember && '🍹',
          ].filter(Boolean);
          return (
            <li
              key={i}
              className="ct-player"
              data-active={active}
              data-out={p.bankrupt || undefined}
              style={{ '--owner': colorOf(game, i) } as React.CSSProperties}
            >
              {active && <span className="ct-player__turn">{(seat === undefined ? p.bot : i !== seat) ? tr('Their turn', 'دوره') : tr('Your turn', 'دورك')}</span>}
              <span className="ct-player__face">
                <Avatar player={i} color={colorIndex(game, i)} size={48} />
                {status.length > 0 && <span className="ct-player__status">{status.join('')}</span>}
              </span>
              <span className="ct-player__name ui-truncate">{p.name}</span>
              <span key={shown[i]} className="ct-player__cash">{money(shown[i])}</span>
              <span className="ct-player__cities">
                {ownedBy(game, i).map((tile) => (
                  <span key={tile} data-group={BOARD[tile].group}>
                    {txt(BOARD[tile].name)}
                  </span>
                ))}
              </span>
              {change && (
                <span key={changes.id} className="ct-float" data-gain={change.amount > 0 || undefined} dir="ltr">
                  {change.amount > 0 ? '+' : ''}
                  {change.amount}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {changes.flight &&
        [0, 1, 2, 3].map((n) => (
          <span
            key={`${changes.id}-${n}`}
            className="ct-note"
            aria-hidden="true"
            style={
              {
                left: changes.flight!.x,
                top: changes.flight!.y,
                animationDelay: `${n * 110}ms`,
                '--dx': `${changes.flight!.dx}px`,
                '--dy': `${changes.flight!.dy}px`,
              } as React.CSSProperties
            }
          >
            <Banknote value={noteFor(changes.list[0].amount)} />
          </span>
        ))}
    </div>
  );
};
