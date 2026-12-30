import React, { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { tr } from '../../../shared/i18n';
import { BOARD } from '../lib/board';
import { actingPlayer, bankCovers, cardOptions, currentCard } from '../lib/engine';
import { RULES } from '../lib/rules';
import { Action, GameState } from '../lib/types';
import { Dice } from './Dice';
import { Avatar } from './Avatar';
import { colorIndex, money, txt } from './shared';

export interface TurnPanelProps {
  game: GameState;
  humanTurn: boolean;
  online: boolean;
  onResign: () => void;
  dispatch: (action: Action) => void;
  rolling: boolean;
  /** True while dice or cars are still moving. */
  busy: boolean;
}

const Bid: React.FC<{ max: number; hidden: boolean; dispatch: (a: Action) => void }> = ({ max, hidden, dispatch }) => {
  const [revealed, setRevealed] = useState(!hidden);
  const [value, setValue] = useState('');
  const amount = Number(value);

  if (!revealed) {
    return <Button variant="primary" onClick={() => setRevealed(true)}>{tr('I have the device', 'الموبايل معايا')}</Button>;
  }
  return (
    <div className="ct-actions">
      <input
        className="ct-input ct-input--amount"
        type="password"
        inputMode="numeric"
        autoFocus
        value={value}
        aria-label={tr('Your sealed bid', 'عرضك السري')}
        placeholder={tr('Bid', 'عرضك')}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
      />
      <Button variant="primary" disabled={!amount || amount > max} onClick={() => dispatch({ type: 'BID', amount })}>
        {tr('Bid', 'قدّم')}
      </Button>
      <Button onClick={() => dispatch({ type: 'BID', amount: 0 })}>{tr('Pass', 'مش عايز')}</Button>
    </div>
  );
};

export const TurnPanel: React.FC<TurnPanelProps> = ({ game, humanTurn, online, onResign, dispatch, rolling, busy }) => {
  const index = actingPlayer(game);
  const p = game.players[index];
  const here = BOARD[game.players[game.current].position];
  const card = currentCard(game);
  const humans = game.players.filter((x) => !x.bot && !x.bankrupt).length;

  const body = () => {
    switch (game.phase) {
      case 'roll':
        if (p.jailed || p.skipTurn) {
          return (
            <>
              <p>{p.jailed ? tr('You are in jail.', 'أنت في سجن الحظ.') : tr('You miss this turn.', 'دورك ده فايت.')}</p>
              <div className="ct-actions">
                <Button variant="primary" onClick={() => dispatch({ type: 'SIT_OUT' })}>{tr('Sit it out', 'فوّت الدور')}</Button>
                {p.jailed && (
                  <Button disabled={p.cash < RULES.jailFine} onClick={() => dispatch({ type: 'PAY_JAIL_FINE' })}>
                    {tr('Pay', 'ادفع')} {money(RULES.jailFine)}
                  </Button>
                )}
              </div>
            </>
          );
        }
        return null;
      case 'buy': {
        const price = here.price!;
        return (
          <>
            <div className="ct-deedcard" data-group={here.group}>
              <strong>{txt(here.name)}</strong>
              <span>{tr('Toll', 'المرور')} {money(here.toll!)}</span>
              {here.rent && (
                <span>
                  {here.rent.join(' · ')}
                </span>
              )}
            </div>
            <div className="ct-actions">
              <Button variant="primary" disabled={p.cash < price} onClick={() => dispatch({ type: 'BUY' })}>
                {tr('Buy', 'اشتري')} · {money(price)}
              </Button>
              <Button onClick={() => dispatch({ type: 'DECLINE' })}>{tr('Leave it', 'سيبها')}</Button>
            </div>
          </>
        );
      }
      case 'club':
        return (
          <>
            <p>{tr('Join the club once, or pay for this visit.', 'اشترك في النادي مرة واحدة، أو ادفع الزيارة.')}</p>
            <div className="ct-actions">
              <Button variant="primary" onClick={() => dispatch({ type: 'JOIN_CLUB' })}>
                {tr('Join', 'اشترك')} · {money(RULES.clubFee)}
              </Button>
              <Button onClick={() => dispatch({ type: 'PAY_VISIT' })}>
                {tr('Visit', 'زيارة')} · {money(RULES.clubVisit)}
              </Button>
            </div>
          </>
        );
      case 'card':
      case 'choice':
        return (
          <div className="ct-card" data-deck={game.card!.deck}>
            <span className="ct-card__deck">{game.card!.deck === 'luck' ? tr('Luck', 'حظك') : tr('Court', 'محاكمة')}</span>
            <strong>{txt(card!.text)}</strong>
            <span>{txt(card!.detail)}</span>
            {humanTurn && (
              <div className="ct-actions">
                {game.phase === 'card' ? (
                  <Button variant="primary" onClick={() => dispatch({ type: 'ACCEPT_CARD' })}>{tr('OK', 'تمام')}</Button>
                ) : (
                  cardOptions(game).map((option, i) => (
                    <Button key={option.en} onClick={() => dispatch({ type: 'CHOOSE', option: i })}>
                      {txt(option)}
                    </Button>
                  ))
                )}
              </div>
            )}
          </div>
        );
      case 'debt': {
        const debt = game.debts[0];
        const creditor = debt.to === null ? tr('the bank', 'البنك') : game.players[debt.to].name;
        return (
          <>
            <p>
              {tr(`You owe ${creditor} ${money(debt.amount)}.`, `عليك ${money(debt.amount)} لـ ${creditor}.`)}{' '}
              {tr('Sell or mortgage from the board, or let the bank do it.', 'بيع أو ارهن من اللوحة، أو سيب البنك يتصرف.')}
            </p>
            <div className="ct-actions">
              <Button variant="primary" disabled={p.cash < debt.amount} onClick={() => dispatch({ type: 'PAY_DEBT' })}>
                {tr('Pay', 'ادفع')}
              </Button>
              <Button variant="danger" onClick={() => dispatch({ type: 'LIQUIDATE' })}>
                {bankCovers(game) ? tr('Bank sells for me', 'البنك يسيّل') : tr('Declare bankruptcy', 'أعلن إفلاسك')}
              </Button>
            </div>
          </>
        );
      }
      case 'offer': {
        const { tile, price } = game.offer!;
        const seller = game.players[game.current].name;
        return (
          <>
            <p>
              {tr(
                `${seller} offers you ${BOARD[tile].name.en} for ${money(price)}.`,
                `${seller} بيعرض عليك ${BOARD[tile].name.ar} بـ ${money(price)}.`
              )}
            </p>
            <div className="ct-actions">
              <Button variant="primary" onClick={() => dispatch({ type: 'ANSWER_OFFER', accept: true })}>{tr('Accept', 'موافق')}</Button>
              <Button onClick={() => dispatch({ type: 'ANSWER_OFFER', accept: false })}>{tr('Refuse', 'لأ')}</Button>
            </div>
          </>
        );
      }
      case 'auction': {
        const auction = game.auction!;
        const city = txt(BOARD[auction.tile].name);
        if (auction.waiting.length) {
          return (
            <>
              <p>{tr(`Sealed bid for ${city}.`, `مزاد سري على ${city}.`)}</p>
              {humanTurn && <Bid key={index} max={p.cash} hidden={!online && humans > 1} dispatch={dispatch} />}
            </>
          );
        }
        return (
          <>
            <p>{auction.bids.length ? tr('Pick a bid.', 'اختار العرض.') : tr('Nobody bid.', 'محدش قدّم.')}</p>
            {humanTurn && (
              <div className="ct-actions">
                {auction.bids.map((bid) => (
                  <Button key={bid.player} onClick={() => dispatch({ type: 'CLOSE_AUCTION', winner: bid.player })}>
                    {game.players[bid.player].name} · {money(bid.amount)}
                  </Button>
                ))}
                <Button onClick={() => dispatch({ type: 'CLOSE_AUCTION', winner: null })}>{tr('Keep the city', 'احتفظ بالمدينة')}</Button>
              </div>
            )}
          </>
        );
      }
      default:
        return null;
    }
  };

  // Holding the button shakes the dice; letting go throws them.
  const [holding, setHolding] = useState(false);
  // Giving up asks twice; the question lapses when the turn moves on.
  const [sure, setSure] = useState<string | null>(null);
  const turn = `${index}-${game.rolls}`;
  const asks =
    ['buy', 'club', 'card', 'choice', 'debt', 'offer', 'auction'].includes(game.phase) ||
    (game.phase === 'roll' && (game.players[index].jailed || game.players[index].skipTurn));
  // Cards stay readable while the computer acts; other questions are only for people.
  const sheet = !busy && asks && (humanTurn || ['card', 'choice', 'auction'].includes(game.phase));
  const canRoll = !busy && !asks && humanTurn && game.phase === 'roll';
  const canEnd = !busy && humanTurn && game.phase === 'end';

  return (
    <div className="ct-dock" aria-live="polite">
      <div className="ct-roll" hidden={sheet}>
        <button
          type="button"
          className="ct-roll__disc"
          data-ready={canRoll || undefined}
          data-holding={holding || undefined}
          disabled={!canRoll}
          aria-label={tr('Roll the dice', 'ارمي الزهر')}
          onPointerDown={() => setHolding(true)}
          onPointerUp={() => setHolding(false)}
          onPointerLeave={() => setHolding(false)}
          onPointerCancel={() => setHolding(false)}
          onClick={() => {
            setHolding(false);
            navigator.vibrate?.(40);
            dispatch({ type: 'ROLL' });
          }}
        >
          {/* While they are in the air the dice are on the board, not here. */}
          {!rolling && (
            <Dice values={game.dice.length ? game.dice : game.diceCount === 1 ? [5] : [5, 3]} rolling={false} />
          )}
        </button>
        {canEnd ? (
          <Button variant="primary" size="lg" onClick={() => dispatch({ type: 'END_TURN' })}>
            {tr('End turn', 'خلّصت دوري')}
          </Button>
        ) : (
          <span className="ct-roll__hint">
            {canRoll
              ? p.doubleNext
                ? tr('Tap the dice: it counts double', 'دوس على الزهر: الرمية بالضعف')
                : tr('Press and release to throw', 'دوس وسيب عشان ترمي')
              : !humanTurn && game.phase !== 'over'
                ? tr(`${p.name} is playing…`, `${p.name} بيلعب…`)
                : ''}
          </span>
        )}
      </div>

      {humanTurn && !busy && (
        <button type="button" className="ct-resign" onClick={() => (sure === turn ? onResign() : setSure(turn))}>
          {sure === turn ? tr(`Sure? ${p.name} leaves the game`, `متأكد؟ ${p.name} هيخرج من اللعبة`) : tr('Withdraw', 'انسحب')}
        </button>
      )}

      {sheet && (
        <div className="ct-pop" key={game.phase}>
          <div className="ct-pop__ribbon">
            <Avatar player={index} color={colorIndex(game, index)} size={26} />
            <strong>{p.name}</strong>
          </div>
          <div className="ct-pop__body ct-turn">{body()}</div>
        </div>
      )}
    </div>
  );
};
