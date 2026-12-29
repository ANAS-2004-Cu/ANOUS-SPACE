import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AiDifficulty,
  CellValue,
  calculateWinner,
  findBestThreeMarkerMove,
  getWinningIndices,
  getWinningLine,
} from '../lib/gameEngine';
import { tr } from '../../../shared/i18n';

export function useThreeMarkerTicTacToe(activeVariant: 'classic' | '3-marker') {
  const [tmBoard, setTmBoard] = useState<CellValue[]>(Array(9).fill(null));
  const [tmIsXNext, setTmIsXNext] = useState(true);
  const [xPositions, setXPositions] = useState<number[]>([]);
  const [oPositions, setOPositions] = useState<number[]>([]);
  const [tmMode, setTmMode] = useState<'2-player' | 'vs-computer'>('vs-computer');
  const [tmDifficulty, setTmDifficulty] = useState<AiDifficulty>('medium');

  const executeTmMove = useCallback(
    (index: number, player: 'X' | 'O', currentPositions: number[]) => {
      const newBoard = [...tmBoard];
      const updatedPositions = [...currentPositions];

      if (updatedPositions.length === 3) {
        const oldestPosition = updatedPositions.shift();
        if (oldestPosition !== undefined) {
          newBoard[oldestPosition] = null;
        }
      }

      updatedPositions.push(index);
      newBoard[index] = player;

      setTmBoard(newBoard);
      if (player === 'X') {
        setXPositions(updatedPositions);
      } else {
        setOPositions(updatedPositions);
      }

      if (!calculateWinner(newBoard)) {
        setTmIsXNext(player === 'O');
      }
    },
    [tmBoard, tmMode]
  );

  useEffect(() => {
    if (
      activeVariant === '3-marker' &&
      tmMode === 'vs-computer' &&
      !tmIsXNext &&
      !calculateWinner(tmBoard)
    ) {
      const timeout = window.setTimeout(() => {
        const bestMoveIndex = findBestThreeMarkerMove(
          tmBoard,
          tmDifficulty,
          oPositions,
          xPositions
        );
        if (bestMoveIndex !== -1) {
          executeTmMove(bestMoveIndex, 'O', oPositions);
        }
      }, 700);
      return () => window.clearTimeout(timeout);
    }
  }, [
    activeVariant,
    tmIsXNext,
    tmMode,
    tmDifficulty,
    tmBoard,
    oPositions,
    xPositions,
    executeTmMove,
  ]);

  const handleTmSquareClick = (index: number) => {
    if (tmBoard[index] || calculateWinner(tmBoard)) {
      return;
    }
    if (tmMode === 'vs-computer' && !tmIsXNext) {
      return;
    }

    const player: 'X' | 'O' = tmIsXNext ? 'X' : 'O';
    const positions = tmIsXNext ? xPositions : oPositions;
    executeTmMove(index, player, positions);
  };

  const resetTmGame = () => {
    setTmBoard(Array(9).fill(null));
    setTmIsXNext(true);
    setXPositions([]);
    setOPositions([]);
  };

  const handleTmModeSelect = (nextMode: '2-player' | 'vs-computer') => {
    setTmMode(nextMode);
    resetTmGame();
  };

  const handleTmDifficultySelect = (nextDifficulty: AiDifficulty) => {
    setTmDifficulty(nextDifficulty);
  };

  const tmWinningLine = useMemo(() => getWinningLine(tmBoard), [tmBoard]);
  const tmWinningIndices = useMemo(() => getWinningIndices(tmBoard), [tmBoard]);
  const tmWinner = calculateWinner(tmBoard);
  const tmHasWinner = Boolean(tmWinner);
  // Derived on every render so the text follows the active language.
  const nextPlayer = tmIsXNext ? 'X' : 'O';
  const tmStatus = tmWinner
    ? tmMode === 'vs-computer' && tmWinner === 'O'
      ? tr('Computer wins', 'فاز الكمبيوتر')
      : tr(`Player ${tmWinner} wins`, `فاز اللاعب ${tmWinner}`)
    : tmMode === 'vs-computer'
      ? tmIsXNext
        ? tr('Your turn (X)', 'دورك (X)')
        : tr('Computer thinking...', 'الكمبيوتر يفكر...')
      : tr(`Player ${nextPlayer}'s turn`, `دور اللاعب ${nextPlayer}`);
  const tmOldestIndex =
    !tmHasWinner && tmIsXNext && xPositions.length === 3
      ? xPositions[0]
      : !tmHasWinner && !tmIsXNext && oPositions.length === 3
      ? oPositions[0]
      : null;

  const tmPreviewPlayer: 'X' | 'O' | null =
    !tmHasWinner && !(tmMode === 'vs-computer' && !tmIsXNext)
      ? tmIsXNext
        ? 'X'
        : 'O'
      : null;

  return {
    tmBoard,
    tmStatus,
    tmIsXNext,
    xPositions,
    oPositions,
    tmMode,
    tmDifficulty,
    tmWinningLine,
    tmWinningIndices,
    tmHasWinner,
    tmOldestIndex,
    tmPreviewPlayer,
    handleTmSquareClick,
    resetTmGame,
    handleTmModeSelect,
    handleTmDifficultySelect,
  };
}
