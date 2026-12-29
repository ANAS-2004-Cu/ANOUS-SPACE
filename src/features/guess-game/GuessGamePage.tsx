import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiRotateCcw,
  FiCheck,
  FiArrowUp,
  FiArrowDown,
  FiHome,
  FiHash,
  FiBookOpen,
  FiChevronDown,
  FiChevronUp,
} from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { Surface } from '../../shared/ui/Surface';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Badge, BadgeTone } from '../../shared/ui/Badge';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { GuessFeedback, HintLevel, MAX_TRIES, useGuessGame } from './hooks/useGuessGame';
import { count, tr } from '../../shared/i18n';

export interface GuessGamePageProps {
  onOpenCommandPalette: () => void;
}

const GUESS_GAME_RULES = [
  {
    step: '01',
    get title() {
      return tr('0–99 Secret Number & 10 Tries', 'رقم سري من 0 إلى 99 و10 محاولات');
    },
    get desc() {
      return tr('A random whole number from 0 to 99 is locked in at the start of each round. You have up to 10 attempts to find it.', 'يُختار رقم صحيح عشوائي من 0 إلى 99 في بداية كل جولة، ولديك حتى 10 محاولات لمعرفته.');
    },
  },
  {
    step: '02',
    get title() {
      return tr('Directional & Proximity Hints', 'تلميحات الاتجاه والقرب');
    },
    get desc() {
      return tr('Every guess tells you whether the target is Higher (↑) or Lower (↓), plus how close you are: Very Close (within 10), Getting Close (within 25), or Far (> 25).', 'كل تخمين يخبرك هل الرقم أعلى (↑) أم أقل (↓)، ومدى قربك: قريب جدًا (خلال 10)، تقترب (خلال 25)، أو بعيد (أكثر من 25).');
    },
  },
  {
    step: '03',
    get title() {
      return tr('Live Possible Range Tracker', 'تتبع النطاق الممكن');
    },
    get desc() {
      return tr('The Possible Range bar automatically narrows the valid 00–99 window based on your previous high and low guesses so you never waste a try.', 'شريط النطاق يضيّق المجال من 00 إلى 99 تلقائيًا حسب تخميناتك السابقة حتى لا تضيّع محاولة.');
    },
  },
];

function getFeedbackCopy(
  feedback: GuessFeedback,
  tries: number,
  target: number
): { title: string; detail: string } {
  switch (feedback) {
    case 'victory':
      return {
        title: tr('You Got It!', 'أصبت!'),
        detail: tr(`Matched in ${count(tries, ['try', 'tries'], ['محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة'])}. The secret number was ${target}.`, `عرفته في ${count(tries, ['try', 'tries'], ['محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة'])}. الرقم السري كان ${target}.`),
      };
    case 'limit':
      return {
        title: tr('Out of Tries', 'انتهت المحاولات'),
        detail: tr(`You used all ${MAX_TRIES} tries. The secret number was ${target}.`, `استخدمت كل المحاولات (${MAX_TRIES}). الرقم السري كان ${target}.`),
      };
    case 'so-lower':
      return {
        title: tr('Very Close — Too High', 'قريب جدًا، لكنه أعلى'),
        detail: tr('You are within 10 of the secret number. Try a slightly lower number.', 'أنت على بعد 10 أو أقل. جرّب رقمًا أصغر قليلًا.'),
      };
    case 'so-higher':
      return {
        title: tr('Very Close — Too Low', 'قريب جدًا، لكنه أقل'),
        detail: tr('You are within 10 of the secret number. Try a slightly higher number.', 'أنت على بعد 10 أو أقل. جرّب رقمًا أكبر قليلًا.'),
      };
    case 'lower':
      return {
        title: tr('Too High', 'أعلى من اللازم'),
        detail: tr('The secret number is lower than your guess.', 'الرقم السري أقل من تخمينك.'),
      };
    case 'higher':
      return {
        title: tr('Too Low', 'أقل من اللازم'),
        detail: tr('The secret number is higher than your guess.', 'الرقم السري أكبر من تخمينك.'),
      };
    case 'empty':
      return {
        title: tr('Enter a Number', 'أدخل رقمًا'),
        detail: tr('Type a whole number from 0 to 99 to make a guess.', 'اكتب رقمًا صحيحًا من 0 إلى 99.'),
      };
    case 'out-of-range':
      return {
        title: tr('Out of Range', 'خارج النطاق'),
        detail: tr('Please choose a whole number between 0 and 99.', 'اختر رقمًا صحيحًا بين 0 و99.'),
      };
    default:
      return {
        title: tr('Pick a Number (0–99)', 'اختر رقمًا (0–99)'),
        detail:
          tr('You have 10 tries to find the hidden number. Each guess tells you whether to go higher or lower.', 'لديك 10 محاولات لمعرفة الرقم المخفي، وكل تخمين يخبرك هل تصعد أم تنزل.'),
      };
  }
}

const HINT_META: Record<
  HintLevel,
  { tone: BadgeTone; color: string; tileClass: string; label: string }
> = {
  idle: {
    tone: 'ochre',
    color: 'var(--tone-ochre)',
    tileClass: 'guess-number-tile--idle',
    get label() {
      return tr('Range 00–99', 'النطاق 00–99');
    },
  },
  far: {
    tone: 'slate',
    color: 'var(--tone-slate)',
    tileClass: 'guess-number-tile--idle',
    get label() {
      return tr('More than 25 away', 'الفرق أكثر من 25');
    },
  },
  close: {
    tone: 'ochre',
    color: 'var(--tone-ochre)',
    tileClass: 'guess-number-tile--close',
    get label() {
      return tr('Getting close (within 25)', 'تقترب (خلال 25)');
    },
  },
  'very-close': {
    tone: 'danger',
    color: 'var(--status-danger)',
    tileClass: 'guess-number-tile--danger',
    get label() {
      return tr('Very close (within 10)', 'قريب جدًا (خلال 10)');
    },
  },
  won: {
    tone: 'sage',
    color: 'var(--tone-sage)',
    tileClass: 'guess-number-tile--won',
    get label() {
      return tr('Solved', 'تم الحل');
    },
  },
  lost: {
    tone: 'danger',
    color: 'var(--status-danger)',
    tileClass: 'guess-number-tile--danger',
    get label() {
      return tr('Game Over', 'انتهت اللعبة');
    },
  },
};

export const GuessGamePage: React.FC<GuessGamePageProps> = ({ onOpenCommandPalette }) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [inputValue, setInputValue] = useState('');
  const [showRules, setShowRules] = useState(false);

  const {
    target,
    tries,
    remaining,
    active,
    feedback,
    guessHistory,
    lastGuess,
    minBound,
    maxBound,
    hintLevel,
    submitGuess,
    reset,
  } = useGuessGame();

  useEffect(() => {
    recordRecentProject('guess-game');
  }, []);

  const handleCheckPress = () => {
    submitGuess(inputValue);
    setInputValue('');
    inputRef.current?.focus();
  };

  const handleReset = () => {
    reset();
    setInputValue('');
    inputRef.current?.focus();
  };

  const hint = HINT_META[hintLevel];
  const statusInfo = getFeedbackCopy(feedback, tries, target);
  const progressRatio = remaining / MAX_TRIES;
  const progressBarColor =
    progressRatio > 0.5
      ? 'var(--tone-sage)'
      : progressRatio > 0.25
      ? 'var(--tone-ochre)'
      : 'var(--status-danger)';

  const isGameEnded = feedback === 'victory' || feedback === 'limit';

  const directionIcon =
    feedback === 'victory' ? (
      <FiCheck size={12} strokeWidth={1.7} />
    ) : feedback === 'higher' || feedback === 'so-higher' ? (
      <FiArrowUp size={12} strokeWidth={1.7} />
    ) : feedback === 'lower' || feedback === 'so-lower' ? (
      <FiArrowDown size={12} strokeWidth={1.7} />
    ) : (
      <FiHash size={12} strokeWidth={1.7} />
    );

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle={tr('Number Guess (0–99)', 'خمّن الرقم (0–99)')}
      accent="ochre"
      width="narrow"
    >
      <ToolBanner
        toolId="guess-game"
        accent="ochre"
        eyebrow={tr('Puzzle · 10 Tries', 'ألغاز · 10 محاولات')}
        title={tr('Number Guess (0–99)', 'خمّن الرقم (0–99)')}
        description={tr('Guess the hidden number between 0 and 99 within 10 tries using higher/lower hints and narrowed range tracking.', 'خمّن الرقم المخفي بين 0 و99 في 10 محاولات بمساعدة تلميحات أعلى/أقل وتضييق النطاق.')}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowRules((prev) => !prev)}
            aria-expanded={showRules}
          >
            <FiBookOpen size={13} />
            <span>{showRules ? tr('Hide Rules', 'إخفاء القواعد') : tr('How to Play', 'طريقة اللعب')}</span>
          </Button>
        }
      />

      {/* Collapsible How to Play / Rules Guide */}
      <div
        className="game-rules-card animate-enter"
        data-open={showRules}
        style={{ ['--stagger-index' as string]: 1 }}
      >
        <button
          type="button"
          className="game-rules-toggle"
          onClick={() => setShowRules((prev) => !prev)}
          aria-expanded={showRules}
        >
          <span className="game-rules-toggle__title">
            <span className="game-rules-toggle__icon">
              <FiBookOpen size={14} />
            </span>
            <span>{tr('How to Play · Number Guess (0–99) Rules', 'طريقة اللعب · قواعد خمّن الرقم (0–99)')}</span>
          </span>
          <span className="game-rules-toggle__meta">
            <span>{showRules ? tr('Hide', 'إخفاء') : tr('Show guide', 'عرض الشرح')}</span>
            {showRules ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
          </span>
        </button>

        {showRules && (
          <div className="game-rules-body">
            <div className="game-rules-grid">
              {GUESS_GAME_RULES.map((rule) => (
                <div key={rule.step} className="game-rule-item">
                  <div className="game-rule-item__header">
                    <span className="game-rule-item__step">{rule.step}</span>
                    <span>{rule.title}</span>
                  </div>
                  <p className="game-rule-item__desc">{rule.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Status & Narrowed Range Card */}
      <Surface
        variant="elevated"
        accent="ochre"
        padded
        className="animate-enter"
        style={{ ['--stagger-index' as string]: 2 }}
      >
        <div className="ui-row--between ui-row--lg">
          <div className="ui-stack ui-stack--sm ui-flex-1">
            <div>
              <Badge tone={hint.tone}>
                {directionIcon}
                <span>{hint.label}</span>
              </Badge>
            </div>

            <h2 className="guess-copy-title">{statusInfo.title}</h2>
            <p className="ui-section-subtitle">{statusInfo.detail}</p>
          </div>

          <div className={`guess-number-tile ${hint.tileClass}`}>
            <span className="guess-number-tile__caption">
              {isGameEnded ? tr('ANSWER', 'الإجابة') : lastGuess ? tr('LAST', 'الأخير') : tr('SECRET', 'سري')}
            </span>
            <span className="guess-number-tile__value">
              {isGameEnded
                ? String(target).padStart(2, '0')
                : lastGuess
                ? String(lastGuess.value).padStart(2, '0')
                : '??'}
            </span>
          </div>
        </div>

        {/* Dynamic 0-99 Possible Range Indicator */}
        <div className="guess-range-section">
          <div className="guess-range-label-row">
            <span className="guess-range-label">{tr('Possible Range', 'النطاق الممكن')}</span>
            <span className="mono guess-range-value">
              {minBound === maxBound
                ? String(minBound).padStart(2, '0')
                : `${String(minBound).padStart(2, '0')} – ${String(maxBound).padStart(2, '0')}`}
            </span>
          </div>
          <div
            className="guess-range-track"
            role="img"
            aria-label={tr(`Possible numbers from ${minBound} to ${maxBound}`, `الأرقام الممكنة من ${minBound} إلى ${maxBound}`)}
          >
            <div
              className="guess-range-window"
              style={{
                left: `${minBound}%`,
                width: `${Math.max(2, maxBound - minBound + 1)}%`,
                backgroundColor: hint.color,
              }}
            />
          </div>
          <div className="mono guess-range-ticks">
            <span>00</span>
            <span>50</span>
            <span>99</span>
          </div>
        </div>
      </Surface>

      {/* Input & Guess History Card */}
      <Surface
        accent="ochre"
        padded
        className="animate-enter"
        style={{ ['--stagger-index' as string]: 3 }}
      >
        <div className="ui-stack ui-stack--lg">
          <div className="ui-row--between">
            <label htmlFor="guess-number-input" className="ui-field__label">{tr('Your Guess (0 – 99)', 'تخمينك (0 – 99)')}</label>
            <span className="mono ui-meta-label">
              {tr(`${count(remaining, ['try', 'tries'], ['محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة'])} left`, `المتبقي: ${count(remaining, ['try', 'tries'], ['محاولة واحدة', 'محاولتان', 'محاولات', 'محاولة'])}`)}</span>
          </div>

          <div className="ui-row ui-row--md">
            <div className="ui-flex-1">
              <Input
                id="guess-number-input"
                ref={inputRef}
                type="text"
                inputMode="numeric"
                maxLength={2}
                mono
                value={inputValue}
                placeholder="00 – 99"
                disabled={!active || tries >= MAX_TRIES}
                onChange={(e) => {
                  const numericText = e.target.value.replace(/[^0-9]/g, '');
                  setInputValue(numericText);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCheckPress();
                  }
                }}
                className="guess-input-field"
              />
            </div>

            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleCheckPress}
              disabled={!active || tries >= MAX_TRIES}
            >
              <FiCheck size={15} strokeWidth={1.6} />
              <span>{tr('Guess', 'خمّن')}</span>
            </Button>
          </div>

          <div className="ui-stack ui-stack--xs">
            <div className="guess-range-label-row">
              <span className="ui-section-subtitle">{tr('Remaining Tries', 'المحاولات المتبقية')}</span>
              <span className="mono guess-range-value">
                {remaining} / {MAX_TRIES}
              </span>
            </div>
            <div className="guess-progress-track">
              <div
                className="guess-progress-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, progressRatio * 100))}%`,
                  backgroundColor: progressBarColor,
                }}
              />
            </div>
          </div>

          {guessHistory.length > 0 && (
            <div className="ui-stack ui-stack--sm ui-divider-top">
              <div className="ui-row--between">
                <span className="guess-range-label">{tr('Previous Guesses', 'التخمينات السابقة')}</span>
                <span className="mono ui-meta-label">
                  {count(guessHistory.length, ['guess', 'guesses'], ['تخمين واحد', 'تخمينان', 'تخمينات', 'تخمينًا'])}
                </span>
              </div>

              <div className="ui-row ui-row--wrap">
                {guessHistory.map((item, idx) => {
                  const isCorrect = item.result === 'correct';
                  const isLow = item.result === 'low';
                  const isVeryClose = !isCorrect && item.distance <= 10;
                  const isClose = !isCorrect && item.distance > 10 && item.distance <= 25;

                  const tone: BadgeTone = isCorrect
                    ? 'sage'
                    : isVeryClose
                    ? 'danger'
                    : isClose
                    ? 'ochre'
                    : 'slate';

                  return (
                    <Badge
                      key={`${idx}-${item.value}`}
                      tone={tone}
                      pill
                      className="guess-history-chip"
                      title={
                        isCorrect
                          ? tr('Correct guess', 'تخمين صحيح')
                          : isLow
                          ? tr('Too low — go higher', 'أقل، اصعد')
                          : tr('Too high — go lower', 'أعلى، انزل')
                      }
                    >
                      <span>{String(item.value).padStart(2, '0')}</span>
                      {isCorrect ? (
                        <FiCheck size={12} strokeWidth={1.6} />
                      ) : isLow ? (
                        <FiArrowUp size={12} strokeWidth={1.6} />
                      ) : (
                        <FiArrowDown size={12} strokeWidth={1.6} />
                      )}
                    </Badge>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Surface>

      {/* Bottom Actions */}
      <div
        className="ui-row--between animate-enter"
        style={{ ['--stagger-index' as string]: 4 }}
      >
        <Button variant="secondary" onClick={() => navigate('/')}>
          <FiHome size={14} strokeWidth={1.6} />
          <span>{tr('Back to Hub', 'العودة للرئيسية')}</span>
        </Button>
        <Button variant="secondary" onClick={handleReset}>
          <FiRotateCcw size={14} strokeWidth={1.6} />
          <span>{tr('New Number', 'رقم جديد')}</span>
        </Button>
      </div>
    </WorkspaceLayout>
  );
};
