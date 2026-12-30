import React, { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Modal } from '../../../shared/ui/Modal';
import { tr } from '../../../shared/i18n';
import { BOARD, BUILDING_NAMES } from '../lib/board';
import {
  buildBlock,
  buildCost,
  buildingRefund,
  canManage,
  mortgageValue,
  sellValue,
  unmortgageCost,
} from '../lib/engine';
import { RULES } from '../lib/rules';
import { Action, GameState } from '../lib/types';
import { money, txt } from './shared';

export interface DeedModalProps {
  game: GameState;
  tile: number | null;
  /** True when the person holding the device is the one whose turn it is. */
  myTurn: boolean;
  dispatch: (action: Action) => void;
  onClose: () => void;
}

const DESCRIPTIONS = {
  start: ['Collect your salary every time you pass.', 'بتقبض كل ما تعدي عليها.'],
  either: ['Draw one Luck card and one Court card.', 'بتسحب كارت حظك وكارت محاكمة.'],
  luck: ['Draw a Luck card.', 'بتسحب كارت حظك.'],
  court: ['Draw a Court card.', 'بتسحب كارت محاكمة.'],
  club: ['Two players can join once; everyone else pays per visit.', 'اتنين بس يشتركوا، والباقي يدفع كل ما يقف.'],
  bus: ['Your next roll counts double.', 'رميتك الجاية بتتحسب بالضعف.'],
  jail: ['Miss a turn, or pay the fine and play.', 'بتفوّت دور، أو تدفع الغرامة وتلعب.'],
} as const;

export const DeedModal: React.FC<DeedModalProps> = ({ game, tile, myTurn, dispatch, onClose }) => {
  const [buyer, setBuyer] = useState<number | null>(null);
  const [price, setPrice] = useState('');
  const [confirming, setConfirming] = useState<'mortgage' | 'sell' | null>(null);

  if (tile === null) return null;
  const t = BOARD[tile];
  const me = game.current;
  const player = game.players[me];
  const owner = game.owner[tile];
  const manage = myTurn && owner === me && canManage(game);
  const level = game.level[tile];
  const block = manage && t.type === 'city' ? buildBlock(game, me, tile) : null;
  const buyers = game.players.flatMap((p, i) => (i !== me && !p.bankrupt ? [i] : []));
  const to = buyer !== null && buyers.includes(buyer) ? buyer : buyers[0];
  const amount = Number(price);
  const canOffer = Number.isInteger(amount) && amount >= 1 && amount <= (game.players[to]?.cash ?? 0);

  const act = (action: Action) => {
    setConfirming(null);
    dispatch(action);
  };
  const close = () => {
    setConfirming(null);
    setPrice('');
    onClose();
  };

  const description = t.type !== 'city' && t.type !== 'petrol' ? DESCRIPTIONS[t.type] : null;

  return (
    <Modal open onClose={close} title={txt(t.name)}>
      <div className="ui-modal-body ct-deed" data-group={t.group}>
        {description && <p>{tr(description[0], description[1])}</p>}

        {t.price && (
          <>
            {t.group && <div className="ct-deed__band" />}
            <dl className="ct-facts">
              <dt>{tr('Price', 'التمن')}</dt>
              <dd>{money(t.price)}</dd>
              <dt>{tr('Toll (empty)', 'المرور (فاضية)')}</dt>
              <dd>{money(t.toll!)}</dd>
              <dt>{tr('Owner', 'المالك')}</dt>
              <dd>{owner === null ? tr('Bank', 'البنك') : game.players[owner].name}</dd>
              <dt>{tr('Mortgage', 'الرهن')}</dt>
              <dd>
                {money(mortgageValue(tile))}
                {game.mortgaged[tile] && ` · ${tr('mortgaged', 'مرهونة')}`}
              </dd>
            </dl>
          </>
        )}

        {t.rent && (
          <table className="ct-rents">
            <thead>
              <tr>
                <th>{tr('Building', 'المبنى')}</th>
                <th>{tr('Rent', 'الإيجار')}</th>
                <th>{tr('Cost', 'التكلفة')}</th>
                {manage && <th />}
              </tr>
            </thead>
            <tbody>
              {BUILDING_NAMES.map((b, i) => (
                <tr key={b.en} data-current={level === i + 1 || undefined}>
                  <td>{txt(b)}</td>
                  <td>{money(t.rent![i])}</td>
                  <td>{money(t.cost![i])}</td>
                  {manage && (
                    <td>
                      {i + 1 > level && !block && game.phase !== 'debt' && (
                        <Button
                          size="sm"
                          disabled={player.cash < buildCost(game, tile, i + 1)}
                          onClick={() => act({ type: 'BUILD', tile, level: i + 1 })}
                        >
                          {tr('Build', 'ابني')} · {buildCost(game, tile, i + 1)}
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {block && <p className="ct-hint">{txt(block)}</p>}

        {manage && (
          <>
            <div className="ct-actions">
              {level > 0 && (
                <Button onClick={() => act({ type: 'SELL_BUILDING', tile })}>
                  {tr('Sell building', 'رجّع المبنى')} · +{buildingRefund(tile, level)}
                </Button>
              )}
              {game.mortgaged[tile] ? (
                <Button disabled={player.cash < unmortgageCost(tile)} onClick={() => act({ type: 'UNMORTGAGE', tile })}>
                  {tr('Lift mortgage', 'فك الرهن')} · {unmortgageCost(tile)}
                </Button>
              ) : (
                <Button
                  variant={confirming === 'mortgage' ? 'danger' : 'secondary'}
                  onClick={() =>
                    confirming === 'mortgage' ? act({ type: 'MORTGAGE', tile }) : setConfirming('mortgage')
                  }
                >
                  {confirming === 'mortgage' ? tr('Confirm mortgage', 'أكّد الرهن') : tr('Mortgage', 'ارهن')} · +
                  {mortgageValue(tile)}
                </Button>
              )}
              <Button
                variant={confirming === 'sell' ? 'danger' : 'secondary'}
                onClick={() => (confirming === 'sell' ? act({ type: 'SELL_TO_BANK', tile }) : setConfirming('sell'))}
              >
                {confirming === 'sell' ? tr('Confirm sale', 'أكّد البيع') : tr('Sell to bank', 'بيع للبنك')} · +
                {sellValue(game, tile)}
              </Button>
            </div>
            {confirming === 'mortgage' && t.group && (
              <p className="ct-hint">
                {tr(
                  'Every building of this colour goes back to the bank for nothing.',
                  'كل مباني اللون ده هترجع للبنك من غير مقابل.'
                )}
              </p>
            )}

            <div className="ct-trade">
              <span className="ct-label">
                {tr(
                  `Sell to a player (buildings go back at ${RULES.buildingRefundRate * 100}%)`,
                  `بيع للاعب (المباني بترجع للبنك بـ ${RULES.buildingRefundRate * 100}%)`
                )}
              </span>
              <div className="ct-actions">
                <select className="ct-input" value={to} onChange={(e) => setBuyer(Number(e.target.value))} aria-label={tr('Buyer', 'المشتري')}>
                  {buyers.map((i) => (
                    <option key={i} value={i}>
                      {game.players[i].name}
                    </option>
                  ))}
                </select>
                <input
                  className="ct-input ct-input--amount"
                  inputMode="numeric"
                  value={price}
                  placeholder={tr('Price', 'السعر')}
                  aria-label={tr('Price', 'السعر')}
                  onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))}
                />
                <Button
                  disabled={!canOffer}
                  onClick={() => {
                    act({ type: 'OFFER', tile, to, price: amount });
                    close();
                  }}
                >
                  {tr('Offer', 'اعرض')}
                </Button>
                <Button
                  onClick={() => {
                    act({ type: 'START_AUCTION', tile });
                    close();
                  }}
                >
                  {tr('Auction', 'مزاد')}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
