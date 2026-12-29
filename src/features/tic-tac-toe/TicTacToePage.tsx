import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FiRotateCcw,
  FiCpu,
  FiUsers,
  FiBookOpen,
  FiChevronDown,
  FiChevronUp,
} from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { Surface } from '../../shared/ui/Surface';
import { SegmentedControl } from '../../shared/ui/SegmentedControl';
import { Button } from '../../shared/ui/Button';
import { Badge } from '../../shared/ui/Badge';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { GameBoard } from './components/GameBoard';
import { AiDifficulty } from './lib/gameEngine';
import { useClassicTicTacToe } from './hooks/useClassicTicTacToe';
import { useThreeMarkerTicTacToe } from './hooks/useThreeMarkerTicTacToe';
import { tr } from '../../shared/i18n';

type GameVariant = 'classic' | '3-marker';

const DIFFICULTY_OPTIONS: { value: AiDifficulty; label: string; hint: string }[] = [
  { value: 'easy', get label() {
      return tr('Easy', 'سهل');
    }, get hint() {
      return tr('Casual · Random openings', 'عادي · بدايات عشوائية');
    } },
  { value: 'medium', get label() {
      return tr('Medium', 'متوسط');
    }, get hint() {
      return tr('Balanced · Tactical blocks', 'متوازن · يصد الهجمات');
    } },
  { value: 'hard', get label() {
      return tr('Hard', 'صعب');
    }, get hint() {
      return tr('Master · Deep lookahead AI', 'محترف · ذكاء يحسب للأمام');
    } },
];

const CLASSIC_RULES = [
  {
    step: '01',
    get title() {
      return tr('3×3 Grid Objective', 'هدف اللوحة 3×3');
    },
    get desc() {
      return tr('Players take turns placing X and O on the 3×3 grid. The first player to align 3 matching symbols horizontally, vertically, or diagonally wins.', 'يتناوب اللاعبان على وضع X و O. أول من يصف 3 رموز متطابقة أفقيًا أو رأسيًا أو قطريًا يفوز.');
    },
  },
  {
    step: '02',
    get title() {
      return tr('1P AI & 2P Pass-and-Play', 'ضد الكمبيوتر أو لاعبين');
    },
    get desc() {
      return tr('Play against the computer in 1 Player mode or locally with a friend in 2 Players mode. Switching between 1P and 2P preserves both boards.', 'العب ضد الكمبيوتر أو مع صديق على نفس الجهاز. التبديل بين الوضعين يحفظ اللوحتين.');
    },
  },
  {
    step: '03',
    get title() {
      return tr('AI Difficulty Levels', 'مستويات الكمبيوتر');
    },
    get desc() {
      return tr('In 1 Player mode, choose Easy (casual moves), Medium (blocks & immediate wins), or Hard (unbeatable full-depth Minimax).', 'في وضع اللاعب الواحد اختر سهل (حركات عادية) أو متوسط (يصد ويستغل الفوز) أو صعب (لا يُهزم).');
    },
  },
];

const THREE_MARKER_RULES = [
  {
    step: '01',
    get title() {
      return tr('3-Piece Limit Per Player', '3 قطع كحد أقصى لكل لاعب');
    },
    get desc() {
      return tr('Each player can hold at most 3 active markers on the board at any time (tracked by the X: 3/3 and O: 3/3 counters).', 'لكل لاعب 3 قطع نشطة على الأكثر في أي وقت (يظهرها العدّادان X: 3/3 و O: 3/3).');
    },
  },
  {
    step: '02',
    get title() {
      return tr('4th Move Removes Oldest (FIFO)', 'الحركة الرابعة تزيل الأقدم');
    },
    get desc() {
      return tr('Once you have 3 pieces on the grid, your oldest piece is highlighted with a dashed border and NEXT OUT tag. Placing your 4th piece immediately removes that oldest piece.', 'عندما تكون لك 3 قطع تظهر أقدمها بإطار متقطع وعلامة «التالية للخروج»، ووضع القطعة الرابعة يزيلها فورًا.');
    },
  },
  {
    step: '03',
    get title() {
      return tr('No Draws — Pure Tactics', 'لا تعادل، تكتيك خالص');
    },
    get desc() {
      return tr('Because the board never fills up, draws are impossible. Plan ahead so removing your oldest marker does not open a winning line for your opponent.', 'اللوحة لا تمتلئ أبدًا فلا يوجد تعادل. خطط حتى لا تفتح إزالة أقدم قطعة خطًا رابحًا لخصمك.');
    },
  },
];

export interface TicTacToePageProps {
  onOpenCommandPalette: () => void;
}

export const TicTacToePage: React.FC<TicTacToePageProps> = ({ onOpenCommandPalette }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialVariant: GameVariant =
    searchParams.get('variant') === '3-marker' ? '3-marker' : 'classic';
  const [activeVariant, setActiveVariant] = useState<GameVariant>(initialVariant);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    recordRecentProject('tic-tac-toe');
  }, []);

  useEffect(() => {
    const paramVariant = searchParams.get('variant');
    if (paramVariant === '3-marker' && activeVariant !== '3-marker') {
      setActiveVariant('3-marker');
    } else if (paramVariant === 'classic' && activeVariant !== 'classic') {
      setActiveVariant('classic');
    }
  }, [searchParams, activeVariant]);

  const handleVariantSwitch = (variant: GameVariant) => {
    setActiveVariant(variant);
    if (variant === '3-marker') {
      setSearchParams({ variant: '3-marker' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const classic = useClassicTicTacToe();
  const threeMarker = useThreeMarkerTicTacToe(activeVariant);

  const classicStatusModifier = classic.winner
    ? 'ttt-status-banner--win'
    : classic.isClassicDraw
    ? 'ttt-status-banner--draw'
    : classic.currentPlayer === 'X'
    ? 'ttt-status-banner--x'
    : 'ttt-status-banner--o';

  const tmStatusModifier = threeMarker.tmHasWinner
    ? 'ttt-status-banner--win'
    : threeMarker.tmIsXNext
    ? 'ttt-status-banner--x'
    : 'ttt-status-banner--o';

  const activeRules = activeVariant === 'classic' ? CLASSIC_RULES : THREE_MARKER_RULES;
  const activeClassicDiffMeta =
    DIFFICULTY_OPTIONS.find((opt) => opt.value === classic.classicDifficulty) ||
    DIFFICULTY_OPTIONS[1];
  const activeTmDiffMeta =
    DIFFICULTY_OPTIONS.find((opt) => opt.value === threeMarker.tmDifficulty) ||
    DIFFICULTY_OPTIONS[1];

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle="Tic-Tac-Toe"
      accent="ochre"
      width="narrow"
    >
      <ToolBanner
        toolId="tic-tac-toe"
        accent="ochre"
        eyebrow={tr('Board Game · 1 or 2 Players', 'لعبة لوحية · لاعب أو لاعبان')}
        title="Tic-Tac-Toe"
        description={tr('Play Classic 3×3 or 3-Marker mode, where each player keeps at most 3 pieces on the board.', 'العب الكلاسيك 3×3 أو وضع 3 قطع حيث لكل لاعب 3 قطع على الأكثر.')}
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

      <div className="animate-enter" style={{ ['--stagger-index' as string]: 1 }}>
        <SegmentedControl<GameVariant>
          equalWidth
          accentActive
          ariaLabel={tr('Tic-Tac-Toe game variant', 'نوع لعبة إكس أو')}
          value={activeVariant}
          onChange={handleVariantSwitch}
          options={[
            { value: 'classic', label: tr('Classic 3×3', 'كلاسيك 3×3') },
            { value: '3-marker', label: tr('3-Marker Mode', 'وضع 3 قطع') },
          ]}
        />
      </div>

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
            <span>{tr('How to Play · ', 'طريقة اللعب · ')}{activeVariant === 'classic' ? tr('Classic 3×3 Rules', 'قواعد الكلاسيك 3×3') : tr('3-Marker FIFO Rules', 'قواعد وضع 3 قطع')}
            </span>
          </span>
          <span className="game-rules-toggle__meta">
            <span>{showRules ? tr('Hide', 'إخفاء') : tr('Show guide', 'عرض الشرح')}</span>
            {showRules ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
          </span>
        </button>

        {showRules && (
          <div className="game-rules-body">
            <div className="game-rules-grid">
              {activeRules.map((rule) => (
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

      {activeVariant === 'classic' ? (
        <Surface
          key="classic-surface"
          variant="elevated"
          accent="ochre"
          padded
          className="animate-enter"
          style={{ ['--stagger-index' as string]: 2 }}
        >
          <div className="ttt-board-stack">
            <div className="ttt-header-row">
              <div className="ui-row ui-row--md">
                <h2 className="ui-section-title">{tr('Classic 3×3', 'كلاسيك 3×3')}</h2>
                <div className="mono ttt-legend">
                  <span className="ttt-legend-x">X</span>
                  <span className="ui-meta-label">{tr('vs', 'ضد')}</span>
                  <span className="ttt-legend-o">O</span>
                </div>
              </div>

              <div className="ui-row ui-row--sm">
                <Button
                  size="sm"
                  variant={classic.typeBoard === 1 ? 'primary' : 'secondary'}
                  onClick={() => classic.switchClassicMode(1)}
                >
                  <FiCpu size={13} />
                  <span>{tr('1 Player', 'لاعب واحد')}</span>
                </Button>
                <Button
                  size="sm"
                  variant={classic.typeBoard === 2 ? 'primary' : 'secondary'}
                  onClick={() => classic.switchClassicMode(2)}
                >
                  <FiUsers size={13} />
                  <span>{tr('2 Players', 'لاعبان')}</span>
                </Button>
              </div>
            </div>

            {classic.typeBoard === 1 && (
              <div className="ttt-difficulty-bar" role="group" aria-label={tr('AI Difficulty', 'مستوى الكمبيوتر')}>
                <div className="ttt-difficulty-meta">
                  <span className="ttt-difficulty-label">{tr('AI Difficulty', 'مستوى الكمبيوتر')}</span>
                  <span className="ttt-difficulty-hint">{activeClassicDiffMeta.hint}</span>
                </div>
                <div className="ttt-difficulty-group">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className="ttt-difficulty-pill"
                      data-active={classic.classicDifficulty === opt.value}
                      onClick={() => classic.handleClassicDifficultyChange(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Surface
              as="div"
              variant="recessed"
              padded={false}
              className={`mono ttt-status-banner ${classicStatusModifier}`}
            >
              {classic.winner
                ? classic.typeBoard === 1 && classic.winner === 'O'
                  ? tr(`Winner: Computer (${activeClassicDiffMeta.label})`, `الفائز: الكمبيوتر (${activeClassicDiffMeta.label})`)
                  : tr(`Winner: Player ${classic.winner}`, `الفائز: اللاعب ${classic.winner}`)
                : classic.isClassicDraw
                ? tr('Draw — No moves remaining', 'تعادل، لا توجد حركات')
                : classic.typeBoard === 1 && classic.currentPlayer === 'O'
                ? tr('Computer thinking...', 'الكمبيوتر يفكر...')
                : classic.typeBoard === 1
                ? tr('Your turn (X)', 'دورك (X)')
                : tr(`Player ${classic.currentPlayer}'s turn`, `دور اللاعب ${classic.currentPlayer}`)}
            </Surface>

            <GameBoard
              board={classic.board}
              winningIndices={classic.classicWinningIndices}
              winningLine={classic.classicWinningLine}
              previewPlayer={classic.classicPreviewPlayer}
              onCellClick={classic.handleClassicSquareClick}
            />

            <div className="ttt-footer-row">
              <span className="mono ui-meta-label">{tr('1P and 2P boards stay saved when switching', 'تبقى اللوحتان محفوظتين عند التبديل')}</span>
              <Button variant="secondary" size="sm" onClick={classic.resetClassicGame}>
                <FiRotateCcw size={13} />
                <span>{tr('Reset Board', 'إعادة اللوحة')}</span>
              </Button>
            </div>
          </div>
        </Surface>
      ) : (
        <Surface
          key="3-marker-surface"
          variant="elevated"
          accent="ochre"
          padded
          className="animate-enter"
          style={{ ['--stagger-index' as string]: 2 }}
        >
          <div className="ttt-board-stack">
            <div className="ttt-header-row">
              <div>
                <h2 className="ui-section-title">{tr('3-Marker Mode', 'وضع 3 قطع')}</h2>
                <div className="ui-section-subtitle">{tr('Max 3 pieces per player — your 4th move removes your oldest piece.', '3 قطع لكل لاعب، والحركة الرابعة تزيل أقدم قطعة.')}</div>
              </div>

              <div className="ui-row ui-row--sm">
                <Button
                  size="sm"
                  variant={threeMarker.tmMode === 'vs-computer' ? 'primary' : 'secondary'}
                  onClick={() => threeMarker.handleTmModeSelect('vs-computer')}
                >
                  <FiCpu size={13} strokeWidth={1.6} />
                  <span>{tr('vs Computer', 'ضد الكمبيوتر')}</span>
                </Button>
                <Button
                  size="sm"
                  variant={threeMarker.tmMode === '2-player' ? 'primary' : 'secondary'}
                  onClick={() => threeMarker.handleTmModeSelect('2-player')}
                >
                  <FiUsers size={13} strokeWidth={1.6} />
                  <span>{tr('2 Players', 'لاعبان')}</span>
                </Button>
              </div>
            </div>

            {threeMarker.tmMode === 'vs-computer' && (
              <div className="ttt-difficulty-bar" role="group" aria-label={tr('AI Difficulty', 'مستوى الكمبيوتر')}>
                <div className="ttt-difficulty-meta">
                  <span className="ttt-difficulty-label">{tr('AI Difficulty', 'مستوى الكمبيوتر')}</span>
                  <span className="ttt-difficulty-hint">{activeTmDiffMeta.hint}</span>
                </div>
                <div className="ttt-difficulty-group">
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className="ttt-difficulty-pill"
                      data-active={threeMarker.tmDifficulty === opt.value}
                      onClick={() => threeMarker.handleTmDifficultySelect(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <Surface
              as="div"
              variant="recessed"
              padded={false}
              className={`mono ttt-status-banner ${tmStatusModifier}`}
            >
              {threeMarker.tmStatus}
            </Surface>

            <GameBoard
              board={threeMarker.tmBoard}
              winningIndices={threeMarker.tmWinningIndices}
              winningLine={threeMarker.tmWinningLine}
              oldestIndex={threeMarker.tmOldestIndex}
              previewPlayer={threeMarker.tmPreviewPlayer}
              onCellClick={threeMarker.handleTmSquareClick}
            />

            <div className="ttt-footer-row">
              <div className="ui-row">
                <Badge tone="accent">
                  {threeMarker.tmMode === 'vs-computer' ? tr('You (X)', 'أنت (X)') : tr('Player X', 'اللاعب X')}:{' '}
                  {threeMarker.xPositions.length}/3
                </Badge>
                <Badge tone="ochre">
                  {threeMarker.tmMode === 'vs-computer' ? tr('Computer (O)', 'الكمبيوتر (O)') : tr('Player O', 'اللاعب O')}:{' '}
                  {threeMarker.oPositions.length}/3
                </Badge>
              </div>

              <Button variant="secondary" size="sm" onClick={() => threeMarker.resetTmGame()}>
                <FiRotateCcw size={13} strokeWidth={1.6} />
                <span>{tr('Reset Board', 'إعادة اللوحة')}</span>
              </Button>
            </div>
          </div>
        </Surface>
      )}
    </WorkspaceLayout>
  );
};
