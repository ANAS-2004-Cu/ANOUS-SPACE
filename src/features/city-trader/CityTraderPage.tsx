import React, { useEffect, useState } from 'react';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { tr } from '../../shared/i18n';
import { GameTable } from './components/GameTable';
import { SetupScreen } from './components/SetupScreen';
import { useCityTrader } from './hooks/useCityTrader';
import { readMotion, saveMotion } from './lib/motion';
import { isMuted, setMuted } from './lib/sound';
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

export const CityTraderPage: React.FC<{ onOpenCommandPalette: () => void }> = ({ onOpenCommandPalette }) => {
  const { match, msLeft, dispatch, start, quit } = useCityTrader();
  const [dialog, setDialog] = useState<'rules' | 'settings' | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [motion, setMotion] = useState(readMotion);
  const [muted, setMutedState] = useState(isMuted);

  useEffect(() => {
    recordRecentProject('city-trader');
  }, []);

  const close = () => {
    setDialog(null);
    setConfirmQuit(false);
  };
  const title = tr('City Trader', 'تاجر المدن');

  return (
    <WorkspaceLayout onOpenCommandPalette={onOpenCommandPalette} subtitle={title} accent="ochre" width="wide">
    <div className="ct-app" data-motion={motion ? 'on' : 'off'}>
      {match ? (
        <GameTable
          key={match.id}
          game={match.game}
          msLeft={msLeft}
          motion={motion}
          dispatch={dispatch}
          onPlayAgain={quit}
          onRules={() => setDialog('rules')}
          onSettings={() => setDialog('settings')}
        />
      ) : (
        <>
          <ToolBanner
            toolId="city-trader"
            accent="ochre"
            eyebrow={tr('Board game', 'لعبة طاولة')}
            title={title}
            description={tr('Buy cities, collect rent and outlast everyone.', 'اشتري المدن، حصّل الإيجار، وخليك آخر واحد واقف.')}
            actions={<Button onClick={() => setDialog('rules')}>{tr('How to Play', 'طريقة اللعب')}</Button>}
          />
          <SetupScreen onStart={start} />
        </>
      )}

      <Modal open={dialog === 'rules'} onClose={close} title={tr('How to Play', 'طريقة اللعب')}>
        <ul className="ui-modal-body ct-rules">
          {howToPlay().map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </Modal>

      <Modal open={dialog === 'settings'} onClose={close} title={tr('Settings', 'الإعدادات')}>
        <div className="ui-modal-body ct-settings">
          <Button
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            {muted ? tr('Sound: off', 'الصوت: مقفول') : tr('Sound: on', 'الصوت: شغال')}
          </Button>
          <Button
            onClick={() => {
              saveMotion(!motion);
              setMotion(!motion);
            }}
          >
            {motion ? tr('Animation: on', 'الحركة: شغالة') : tr('Animation: off', 'الحركة: مقفولة')}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (!confirmQuit) return setConfirmQuit(true);
              close();
              quit();
            }}
          >
            {confirmQuit ? tr('Sure? The game will be lost', 'متأكد؟ الجيم هيضيع') : tr('New game', 'جيم جديد')}
          </Button>
        </div>
      </Modal>
    </div>
    </WorkspaceLayout>
  );
};
