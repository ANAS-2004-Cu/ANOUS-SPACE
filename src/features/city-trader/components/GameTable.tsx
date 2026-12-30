import React, { useEffect, useRef, useState } from 'react';
import { FiBookOpen, FiHome, FiList, FiSettings } from 'react-icons/fi';
import { FaMoneyBillWave } from 'react-icons/fa6';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { tr } from '../../../shared/i18n';
import { useBot } from '../hooks/useCityTrader';
import { useTableMotion } from '../hooks/useTableMotion';
import { BOARD } from '../lib/board';
import { actingPlayer, netWorth, ownedBy } from '../lib/engine';
import { play } from '../lib/sound';
import { Action, GameState } from '../lib/types';
import { Avatar } from './Avatar';
import { Banknote, breakdown } from './Banknote';
import { Board } from './Board';
import { BoardFx } from './BoardFx';
import { CenterArt } from './CenterArt';
import { DeedModal } from './DeedModal';
import { Players } from './Players';
import { StartWheel } from './StartWheel';
import { TurnPanel } from './TurnPanel';
import { PLAYER_COLORS, colorIndex, money, txt } from './shared';

export interface GameTableProps {
  game: GameState;
  msLeft: number | null;
  /** This screen's seat in an online game; the server then plays the computers. */
  seat?: number;
  motion: boolean;
  dispatch: (action: Action) => void;
  onPlayAgain: () => void;
  onRules: () => void;
  onSettings: () => void;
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

export const GameTable: React.FC<GameTableProps> = ({
  game,
  msLeft,
  seat,
  motion,
  dispatch,
  onPlayAgain,
  onRules,
  onSettings,
}) => {
  const [selected, setSelected] = useState<number | null>(null);
  const [panel, setPanel] = useState<'cities' | 'cash' | 'log' | null>(null);
  // Only a game nobody has moved in yet gets the opening wheel.
  const [spinning, setSpinning] = useState(() => (game.rolls ?? 0) === 0 && game.log.length === 1);
  const { positions, rolling, busy, mover, stepsLeft } = useTableMotion(game, motion);
  const online = seat !== undefined;
  useBot(game, dispatch, online || busy || spinning);

  const acting = actingPlayer(game);
  const humanTurn = game.phase !== 'over' && (online ? acting === seat : !game.players[acting].bot);
  // The tabs show the person in front of the device, even while a computer plays.
  const viewer = seat ?? (humanTurn ? acting : Math.max(0, game.players.findIndex((p) => !p.bot)));
  const mine = ownedBy(game, viewer);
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
    <div className="ct-table">
      {spinning && (
        <StartWheel
          names={game.players.map((p) => p.name)}
          colors={game.players.map((_, i) => colorIndex(game, i))}
          starter={game.current} onDone={() => setSpinning(false)} />
      )}

      <div className="ct-stage">
        <Board game={game} positions={positions} mover={mover} onSelect={setSelected}>
          <CenterArt />
          <BoardFx game={game} rolling={rolling} busy={busy || spinning} stepsLeft={stepsLeft} />
          {!busy && game.log[0] && <p key={game.log[0].en} className="ct-last">{txt(game.log[0])}</p>}
        </Board>
      </div>

      <aside className="ct-side">
      <Players game={game} busy={busy} seat={seat} />
      {clock && game.phase !== 'over' && <span className="ct-clock mono">⏱ {clock}</span>}

      {game.phase === 'over' && !busy ? (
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
                  <Avatar player={i} color={colorIndex(game, i)} size={28} />
                  <span>{p.name}</span>
                  <span>{money(worth)}</span>
                </li>
              ))}
          </ol>
          <Button variant="primary" onClick={onPlayAgain}>{tr('Play again', 'العب تاني')}</Button>
        </div>
      ) : (
        <TurnPanel game={game} online={online} humanTurn={humanTurn && !spinning} dispatch={dispatch} rolling={rolling} busy={busy} />
      )}

      <nav className="ct-tabs">
        <button type="button" onClick={() => setPanel('cities')}>
          <FiHome />
          <span>{tr('Cities', 'مدني')}</span>
          {mine.length > 0 && <em>{mine.length}</em>}
        </button>
        <button type="button" onClick={() => setPanel('cash')}>
          <FaMoneyBillWave />
          <span>{tr('Money', 'فلوسي')}</span>
        </button>
        <button type="button" onClick={() => setPanel('log')}>
          <FiList />
          <span>{tr('Log', 'السجل')}</span>
        </button>
        <button type="button" onClick={onRules}>
          <FiBookOpen />
          <span>{tr('Rules', 'القواعد')}</span>
        </button>
        <button type="button" onClick={onSettings}>
          <FiSettings />
          <span>{tr('Settings', 'الإعدادات')}</span>
        </button>
      </nav>
      </aside>

      <Modal
        open={panel !== null}
        onClose={() => setPanel(null)}
        title={
          panel === 'cities'
            ? tr(`${game.players[viewer].name}'s cities`, `مدن ${game.players[viewer].name}`)
            : panel === 'cash'
              ? money(game.players[viewer].cash)
              : tr('Game log', 'سجل الجيم')
        }
      >
        <div className="ui-modal-body ct-panel">
          {panel === 'cities' &&
            (mine.length ? (
              <div className="ct-mine">
                {mine.map((i) => (
                  <button
                    key={i}
                    type="button"
                    className="ct-chip"
                    data-group={BOARD[i].group}
                    onClick={() => {
                      setPanel(null);
                      setSelected(i);
                    }}
                  >
                    {txt(BOARD[i].name)}
                  </button>
                ))}
              </div>
            ) : (
              <p>{tr('No cities yet.', 'لسه ما اشتريتش حاجة.')}</p>
            ))}
          {panel === 'cash' && (
            <div className="ct-wallet">
              {breakdown(game.players[viewer].cash).map(([value, n]) => (
                <span key={value} className="ct-wallet__stack">
                  <Banknote value={value} />
                  <em>×{n}</em>
                </span>
              ))}
            </div>
          )}
          {panel === 'log' && (
            <ul className="ct-log">
              {game.log.map((entry, i) => (
                <li key={i}>{txt(entry)}</li>
              ))}
            </ul>
          )}
        </div>
      </Modal>

      <DeedModal
        game={game}
        tile={selected}
        myTurn={humanTurn && !busy && !spinning && acting === game.current}
        dispatch={dispatch}
        onClose={() => setSelected(null)}
      />
    </div>
  );
};
