import React, { useEffect, useRef, useState } from 'react';
import { FiVolume2, FiVolumeX, FiZap, FiZapOff } from 'react-icons/fi';
import { Button } from '../../../shared/ui/Button';
import { tr } from '../../../shared/i18n';
import { useBot } from '../hooks/useCityTrader';
import { useTableMotion } from '../hooks/useTableMotion';
import { BOARD } from '../lib/board';
import { actingPlayer, netWorth, ownedBy } from '../lib/engine';
import { readMotion, saveMotion, systemReducesMotion } from '../lib/motion';
import { isMuted, play, setMuted } from '../lib/sound';
import { Action, GameState } from '../lib/types';
import { Board } from './Board';
import { DeedModal } from './DeedModal';
import { Players } from './Players';
import { StartWheel } from './StartWheel';
import { TurnPanel } from './TurnPanel';
import { AVATARS, PLAYER_COLORS, money, txt } from './shared';

export interface GameTableProps {
  game: GameState;
  msLeft: number | null;
  dispatch: (action: Action) => void;
  onPlayAgain: () => void;
}

const Confetti: React.FC = () => (
  <div className="ct-confetti" aria-hidden="true">
    {Array.from({ length: 40 }, (_, i) => (
      <span
        key={i}
        style={{
          left: `${(i * 37) % 100}%`,
          background: PLAYER_COLORS[i % PLAYER_COLORS.length],
          animationDelay: `${(i % 10) * 0.18}s`,
        }}
      />
    ))}
  </div>
);

export const GameTable: React.FC<GameTableProps> = ({ game, msLeft, dispatch, onPlayAgain }) => {
  const [selected, setSelected] = useState<number | null>(null);
  const [muted, setMutedState] = useState(isMuted);
  const [motion, setMotion] = useState(readMotion);
  // Only a game nobody has moved in yet gets the opening wheel.
  const [spinning, setSpinning] = useState(() => (game.rolls ?? 0) === 0 && game.log.length === 1);
  const { positions, rolling, busy } = useTableMotion(game, motion);
  useBot(game, dispatch, busy || spinning);

  const humanTurn = game.phase !== 'over' && !game.players[actingPlayer(game)].bot;
  const deeds = game.owner.filter((o) => o !== null).length;
  const jailed = game.players.filter((p) => p.jailed).length;
  const seen = useRef({ deeds, jailed });

  useEffect(() => {
    if (busy) return;
    if (jailed > seen.current.jailed) play('jail');
    else if (deeds > seen.current.deeds) play('buy');
    seen.current = { deeds, jailed };
  }, [busy, deeds, jailed]);

  useEffect(() => {
    if (!busy && game.card) play('card');
  }, [busy, game.card?.deck, game.card?.index]);

  useEffect(() => {
    if (game.phase === 'over') play('win');
  }, [game.phase]);

  const clock =
    msLeft === null
      ? null
      : `${Math.floor(msLeft / 60000)}:${String(Math.floor(msLeft / 1000) % 60).padStart(2, '0')}`;

  return (
    <div className="ct-table" data-motion={motion ? 'on' : 'off'}>
      {spinning && (
        <StartWheel names={game.players.map((p) => p.name)} starter={game.current} onDone={() => setSpinning(false)} />
      )}

      <Players game={game} busy={busy} />

      <div className="ct-bar">
        {clock && game.phase !== 'over' ? <span className="ct-clock mono">⏱ {clock}</span> : <span />}
        <span className="ct-actions">
          <button
            type="button"
            className="ct-mute"
            aria-pressed={motion}
            aria-label={motion ? tr('Turn animation off', 'اقفل الحركة') : tr('Turn animation on', 'شغّل الحركة')}
            onClick={() => {
              saveMotion(!motion);
              setMotion(!motion);
            }}
          >
            {motion ? <FiZap size={15} /> : <FiZapOff size={15} />}
          </button>
        <button
          type="button"
          className="ct-mute"
          aria-pressed={muted}
          aria-label={muted ? tr('Turn sound on', 'شغّل الصوت') : tr('Turn sound off', 'اقفل الصوت')}
          onClick={() => {
            setMuted(!muted);
            setMutedState(!muted);
          }}
        >
          {muted ? <FiVolumeX size={15} /> : <FiVolume2 size={15} />}
        </button>
        </span>
      </div>

      {!motion && systemReducesMotion() && (
        <button
          type="button"
          className="ct-motion-note"
          onClick={() => {
            saveMotion(true);
            setMotion(true);
          }}
        >
          {tr(
            'Animation is off because your device reduces motion. Tap to turn it on.',
            'الحركة مقفولة عشان جهازك قافل تأثيرات الحركة. دوس هنا عشان تشغّلها.'
          )}
        </button>
      )}

      {game.phase === 'over' && !busy && (
        <div className="ct-result">
          <Confetti />
          <div className="ct-result__cup" aria-hidden="true">🏆</div>
          <h2>{tr(`${game.players[game.winner!].name} wins!`, `${game.players[game.winner!].name} كسب!`)}</h2>
          <ol>
            {game.players
              .map((p, i) => ({ p, i, worth: p.bankrupt ? 0 : netWorth(game, i) }))
              .sort((a, b) => b.worth - a.worth)
              .map(({ p, i, worth }) => (
                <li key={i}>
                  <span>{AVATARS[i]} {p.name}</span>
                  <span>{money(worth)}</span>
                </li>
              ))}
          </ol>
          <Button variant="primary" onClick={onPlayAgain}>{tr('Play again', 'العب تاني')}</Button>
        </div>
      )}

      <Board game={game} positions={positions} onSelect={setSelected}>
        <div className="ct-logo" aria-hidden="true">{tr('City Trader', 'تاجر المدن')}</div>
        {game.phase !== 'over' && (
          <TurnPanel game={game} humanTurn={humanTurn && !spinning} dispatch={dispatch} rolling={rolling} busy={busy} />
        )}
        {!busy && game.log[0] && <p key={game.log[0].en} className="ct-last">{txt(game.log[0])}</p>}
      </Board>

      {ownedBy(game, game.current).length > 0 && humanTurn && (
        <div className="ct-mine">
          <span className="ct-label">{tr('My cities', 'ممتلكاتي')}</span>
          {ownedBy(game, game.current).map((i) => (
            <button key={i} type="button" className="ct-chip" data-group={BOARD[i].group} onClick={() => setSelected(i)}>
              {txt(BOARD[i].name)}
            </button>
          ))}
        </div>
      )}

      <details className="ct-log">
        <summary>{tr('Game log', 'سجل الجيم')}</summary>
        <ul>
          {game.log.map((entry, i) => (
            <li key={i}>{txt(entry)}</li>
          ))}
        </ul>
      </details>

      <DeedModal
        game={game}
        tile={selected}
        myTurn={humanTurn && !busy && !spinning && actingPlayer(game) === game.current}
        dispatch={dispatch}
        onClose={() => setSelected(null)}
      />
    </div>
  );
};
