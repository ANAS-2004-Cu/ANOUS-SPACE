import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTheme } from '../../shared/context/ThemeContext';
import { FiArrowLeft, FiBookOpen, FiMoon, FiSun } from 'react-icons/fi';
import { Button } from '../../shared/ui/Button';
import { Modal } from '../../shared/ui/Modal';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { setLang, tr, useLang } from '../../shared/i18n';
import { GameTable } from './components/GameTable';
import { Lobby } from './components/Lobby';
import { SetupScreen } from './components/SetupScreen';
import { useCityTrader } from './hooks/useCityTrader';
import { useOnlineRoom } from './hooks/useOnlineRoom';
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
    'No time limit. Withdraw, or owe more than you can pay, and you are out. The last player standing wins.',
    'مفيش وقت محدد. اللي ينسحب أو يبقى عليه فلوس ومعهوش يسددها بيخرج، وآخر واحد يفضل هو اللي يكسب.'
  ),
];

export const CityTraderPage: React.FC = () => {
  const navigate = useNavigate();
  const lang = useLang();
  const { theme, toggleTheme } = useTheme();
  const online = useOnlineRoom();
  const [params, setParams] = useSearchParams();
  const invite = (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  const { match, dispatch, start, quit } = useCityTrader();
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
  const title = tr('Bank El Haz', 'بنك الحظ');
  const room = online.room;
  // Leaving also drops the invite, so the link doesn't pull the player back in.
  const leaveRoom = () => {
    online.leave();
    setParams({}, { replace: true });
  };

  return (
    <div className="ct-app" data-motion={motion ? 'on' : 'off'}>
      <header className="ct-top">
        <button type="button" className="ct-round" onClick={() => navigate('/')} aria-label={tr('Back to hub', 'العودة للرئيسية')}>
          <FiArrowLeft className="flip-rtl" />
        </button>
        <h1>{title}</h1>
        <div className="ct-top__actions">
          <button
            type="button"
            className="ct-round"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
          >
            {lang === 'ar' ? 'EN' : 'ع'}
          </button>
          <button
            type="button"
            className="ct-round"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? tr('Light mode', 'الوضع النهاري') : tr('Night mode', 'الوضع الليلي')}
          >
            {theme === 'dark' ? <FiSun /> : <FiMoon />}
          </button>
          <button type="button" className="ct-round" onClick={() => setDialog('rules')} aria-label={tr('How to Play', 'طريقة اللعب')}>
            <FiBookOpen />
          </button>
        </div>
      </header>

      {online.inRoom ? (
        !room ? (
          <p className="ct-or">{tr('Connecting…', 'بنوصلك بالغرفة…')}</p>
        ) : room.game ? (
          <GameTable
            key={room.code}
            game={room.game}
            seat={room.seat}
            motion={motion}
            dispatch={online.dispatch}
            onPlayAgain={leaveRoom}
            onResign={leaveRoom}
            onRules={() => setDialog('rules')}
            onSettings={() => setDialog('settings')}
          />
        ) : (
          <Lobby room={room} error={online.error} onSend={online.send} onLeave={leaveRoom} />
        )
      ) : match && !invite ? (
        <GameTable
          key={match.id}
          game={match.game}
          motion={motion}
          dispatch={dispatch}
          onPlayAgain={quit}
          onResign={(player) => dispatch({ type: 'RESIGN', player })}
          onRules={() => setDialog('rules')}
          onSettings={() => setDialog('settings')}
        />
      ) : (
        <SetupScreen
          onStart={(setup) => {
            setParams({}, { replace: true });
            start(setup);
          }}
          online={{ invite, error: online.error, pending: online.pending, onEnter: online.enter }}
        />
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
              if (online.inRoom) leaveRoom();
              else quit();
            }}
          >
            {confirmQuit ? tr('Sure? The game will be lost', 'متأكد؟ اللعبة هتضيع') : online.inRoom ? tr('Leave the game', 'اخرج من اللعبة') : tr('New game', 'لعبة جديدة')}
          </Button>
        </div>
      </Modal>
    </div>
  );
};
