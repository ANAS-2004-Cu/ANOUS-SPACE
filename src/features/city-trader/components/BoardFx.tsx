import React from 'react';
import { tr } from '../../../shared/i18n';
import { currentCard } from '../lib/engine';
import { GameState } from '../lib/types';
import { Avatar } from './Avatar';
import { Dice } from './Dice';
import { colorIndex, txt } from './shared';

export interface BoardFxProps {
  game: GameState;
  rolling: boolean;
  busy: boolean;
  stepsLeft: number;
}

/** Everything that happens on top of the board: the throw, the count and the cards. */
export const BoardFx: React.FC<BoardFxProps> = ({ game, rolling, busy, stepsLeft }) => {
  const card = !busy && (game.phase === 'card' || game.phase === 'choice') ? currentCard(game) : null;

  return (
    <>
      {game.phase === 'roll' && !busy && (
        <div key={`banner-${game.current}-${game.rolls}`} className="ct-banner">
          <Avatar player={game.current} color={colorIndex(game, game.current)} size={28} />
          <span>
            <small>{tr('Now playing', 'الدور على')}</small>
            {game.players[game.current].name}
          </span>
        </div>
      )}

      {game.dice.length > 0 && !card && (
        // A new key per throw restarts the flight across the board.
        <div key={`throw-${game.rolls}`} className="ct-throw" data-rolling={rolling || undefined}>
          <Dice values={game.dice} rolling={rolling} />
        </div>
      )}

      {stepsLeft > 0 && !rolling && (
        <span key={`step-${stepsLeft}`} className="ct-steps" aria-hidden="true">
          {stepsLeft}
        </span>
      )}

      {card && (
        <div key={`card-${game.card!.deck}-${game.card!.index}`} className="ct-flight" data-deck={game.card!.deck}>
          <div className="ct-flight__inner">
            <div className="ct-flight__back">{game.card!.deck === 'luck' ? tr('Luck', 'حظك') : tr('Court', 'محاكمة')}</div>
            <div className="ct-flight__front">
              <small>{game.card!.deck === 'luck' ? tr('Luck', 'حظك') : tr('Court', 'محاكمة')}</small>
              <strong>{txt(card.text)}</strong>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
