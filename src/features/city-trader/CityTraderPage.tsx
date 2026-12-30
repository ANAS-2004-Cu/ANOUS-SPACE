import React, { useEffect, useState } from 'react';
import { FiBookOpen, FiLogOut } from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { tr } from '../../shared/i18n';
import { GameTable } from './components/GameTable';
import { SetupScreen } from './components/SetupScreen';
import { useCityTrader } from './hooks/useCityTrader';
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
  const { match, msLeft, dispatch, start, quit } = useCityTrader();
  const [showRules, setShowRules] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);

  useEffect(() => {
    recordRecentProject('city-trader');
  }, []);

  const title = tr('City Trader', 'تاجر المدن');
  const rulesButton = (
    <Button size="sm" onClick={() => setShowRules(true)}>
      <FiBookOpen size={13} />
      <span>{tr('How to Play', 'طريقة اللعب')}</span>
    </Button>
  );

  return (
    <WorkspaceLayout onOpenCommandPalette={onOpenCommandPalette} subtitle={title} accent="ochre" width="medium">
      {!match ? (
        <>
          <ToolBanner
            toolId="city-trader"
            accent="ochre"
            eyebrow={tr('Board Game · 2 to 6 Players', 'لعبة لوحية · من 2 لـ 6 لاعبين')}
            title={title}
            description={tr(
              'Buy cities, build, collect rent and stay out of jail, on one device or against the computer.',
              'اشتري مدن وابني وحصّل إيجارات وابعد عن السجن، مع صحابك على نفس الجهاز أو ضد الكمبيوتر.'
            )}
            actions={rulesButton}
          />
          <SetupScreen onStart={start} />
        </>
      ) : (
        <>
          <div className="ct-actions">
            {rulesButton}
            <Button
              size="sm"
              variant={confirmQuit ? 'danger' : 'secondary'}
              onBlur={() => setConfirmQuit(false)}
              onClick={() => {
                if (!confirmQuit && match.game.phase !== 'over') return setConfirmQuit(true);
                setConfirmQuit(false);
                quit();
              }}
            >
              <FiLogOut size={13} />
              <span>{confirmQuit ? tr('End this game?', 'تنهي الجيم؟') : tr('New game', 'جيم جديد')}</span>
            </Button>
          </div>
          <GameTable key={match.id} game={match.game} msLeft={msLeft} dispatch={dispatch} onPlayAgain={quit} />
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
