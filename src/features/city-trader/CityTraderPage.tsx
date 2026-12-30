import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiBookOpen } from 'react-icons/fi';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { tr } from '../../shared/i18n';
import { GameTable } from './components/GameTable';
import { SetupScreen } from './components/SetupScreen';
import { useCityTrader } from './hooks/useCityTrader';
import { readMotion, saveMotion, systemReducesMotion } from './lib/motion';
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

export const CityTraderPage: React.FC = () => {
  const navigate = useNavigate();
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
    <div className="ct-app" data-motion={motion ? 'on' : 'off'}>
      <header className="ct-top">
        <button type="button" className="ct-round" onClick={() => navigate('/')} aria-label={tr('Back to hub', 'العودة للرئيسية')}>
          <FiArrowLeft className="flip-rtl" />
        </button>
        <h1>{title}</h1>
        <button type="button" className="ct-round" onClick={() => setDialog('rules')} aria-label={tr('How to Play', 'طريقة اللعب')}>
          <FiBookOpen />
        </button>
      </header>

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
        <SetupScreen onStart={start} />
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
  );
};
