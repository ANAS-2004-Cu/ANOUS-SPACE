import React, { useEffect, useState } from 'react';
import { FiBookOpen, FiLogOut } from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { Surface } from '../../shared/ui/Surface';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { tr } from '../../shared/i18n';
import { Board } from './components/Board';
import { DeedModal } from './components/DeedModal';
import { SetupScreen } from './components/SetupScreen';
import { TurnPanel } from './components/TurnPanel';
import { PLAYER_COLORS, money, txt } from './components/shared';
import { useCityTrader } from './hooks/useCityTrader';
import { BOARD } from './lib/board';
import { actingPlayer, netWorth, ownedBy } from './lib/engine';
import { RULES } from './lib/rules';

const howToPlay = (): string[] => [
  tr(
    `Everyone starts with ${RULES.startCash} and collects ${RULES.passStart} for passing Start.`,
    `كل لاعب بيبدأ بـ ${RULES.startCash} جنيه، وبيقبض ${RULES.passStart} كل ما يعدي على البداية.`
  ),
  tr('Buy the city you land on; others pay you rent there.', 'اشتري المدينة اللي تقف عليها، واللي يقف عندك يدفع لك إيجار.'),
  tr(
    'Own every city of a colour to build: garage, rest house, then market. Luxor stands alone.',
    'لما تملك كل مدن اللون تقدر تبني: جراج، استراحة، سوق. الأقصر لوحدها.'
  ),
  tr(
    'Mortgaging a city returns every building of its colour for nothing.',
    'رهن مدينة بيرجّع كل مباني لونها للبنك من غير مقابل.'
  ),
  tr('Tap any square to see its deed, build, mortgage or sell.', 'دوس على أي خانة تشوف السند، وتبني أو ترهن أو تبيع.'),
  tr(
    'The last player standing wins. In a timed game the richest wins (cash plus property).',
    'آخر واحد يفضل هو اللي يكسب. وفي الجيم اللي بوقت الأغنى يكسب (الكاش + الأملاك).'
  ),
];

export interface CityTraderPageProps {
  onOpenCommandPalette: () => void;
}

export const CityTraderPage: React.FC<CityTraderPageProps> = ({ onOpenCommandPalette }) => {
  const { game, msLeft, humanTurn, dispatch, start, quit } = useCityTrader();
  const [selected, setSelected] = useState<number | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);

  useEffect(() => {
    recordRecentProject('city-trader');
  }, []);

  const clock = msLeft === null ? null : `${Math.floor(msLeft / 60000)}:${String(Math.floor(msLeft / 1000) % 60).padStart(2, '0')}`;
  const title = tr('City Trader', 'تاجر المدن');

  return (
    <WorkspaceLayout onOpenCommandPalette={onOpenCommandPalette} subtitle={title} accent="ochre" width="medium">
      <ToolBanner
        toolId="city-trader"
        accent="ochre"
        eyebrow={tr('Board Game · 2 to 6 Players', 'لعبة لوحية · من 2 لـ 6 لاعبين')}
        title={title}
        description={tr(
          'Buy cities, build, collect rent and stay out of jail, on one device or against the computer.',
          'اشتري مدن وابني وحصّل إيجارات وابعد عن السجن، مع صحابك على نفس الجهاز أو ضد الكمبيوتر.'
        )}
        actions={
          <>
            <Button size="sm" onClick={() => setShowRules(true)}>
              <FiBookOpen size={13} />
              <span>{tr('How to Play', 'طريقة اللعب')}</span>
            </Button>
            {game && (
              <Button
                size="sm"
                variant={confirmQuit ? 'danger' : 'secondary'}
                onBlur={() => setConfirmQuit(false)}
                onClick={() => {
                  if (!confirmQuit && game.phase !== 'over') return setConfirmQuit(true);
                  setConfirmQuit(false);
                  setSelected(null);
                  quit();
                }}
              >
                <FiLogOut size={13} />
                <span>{confirmQuit ? tr('End this game?', 'تنهي الجيم؟') : tr('New game', 'جيم جديد')}</span>
              </Button>
            )}
          </>
        }
      />

      {!game ? (
        <SetupScreen onStart={start} />
      ) : (
        <>
          <ul className="ct-players">
            {game.players.map((p, i) => (
              <li
                key={i}
                className="ct-player"
                data-active={i === actingPlayer(game) && game.phase !== 'over'}
                data-out={p.bankrupt || undefined}
                style={{ '--owner': PLAYER_COLORS[i] } as React.CSSProperties}
              >
                <span className="ct-player__name ui-truncate">{p.name}</span>
                <span className="ct-player__cash">{money(p.cash)}</span>
                <span className="ct-player__meta">
                  {tr(`${ownedBy(game, i).length} deeds`, `${ownedBy(game, i).length} سندات`)}
                  {p.jailed && ` · ${tr('jail', 'سجن')}`}
                  {p.clubMember && ` · ${tr('club', 'نادي')}`}
                  {p.safetyCards > 0 && ` · ${tr('pass', 'أمان')}`}
                  {p.shieldCards > 0 && ` · ${tr('bank pays', 'واسطة')}`}
                </span>
              </li>
            ))}
          </ul>

          {clock && game.phase !== 'over' && <div className="ct-clock mono">{clock}</div>}

          {game.phase === 'over' && (
            <Surface className="ct-result">
              <h2>{tr(`${game.players[game.winner!].name} wins!`, `${game.players[game.winner!].name} كسب!`)}</h2>
              <ol>
                {game.players
                  .map((p, i) => ({ p, i, worth: p.bankrupt ? 0 : netWorth(game, i) }))
                  .sort((a, b) => b.worth - a.worth)
                  .map(({ p, i, worth }) => (
                    <li key={i}>
                      <span>{p.name}</span>
                      <span>{money(worth)}</span>
                    </li>
                  ))}
              </ol>
              <Button variant="primary" onClick={quit}>{tr('Play again', 'العب تاني')}</Button>
            </Surface>
          )}

          <Board game={game} onSelect={setSelected}>
            {game.phase !== 'over' && <TurnPanel game={game} humanTurn={humanTurn} dispatch={dispatch} />}
            {game.log[0] && <p className="ct-last">{txt(game.log[0])}</p>}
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
            myTurn={humanTurn && actingPlayer(game) === game.current}
            dispatch={dispatch}
            onClose={() => setSelected(null)}
          />
        </>
      )}

      <Modal open={showRules} onClose={() => setShowRules(false)} title={tr('How to Play', 'طريقة اللعب')}>
        <ul className="ct-rules">
          {howToPlay().map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </Modal>
    </WorkspaceLayout>
  );
};
