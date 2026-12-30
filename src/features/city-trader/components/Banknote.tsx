import React from 'react';
import { tr } from '../../../shared/i18n';

export const NOTES = [1000, 500, 200, 100, 50, 20, 10, 5, 1];

/** The largest note that fits an amount. */
export const noteFor = (amount: number) => NOTES.find((n) => n <= Math.abs(amount)) ?? 1;

export const Banknote: React.FC<{ value: number }> = ({ value }) => (
  <span className="ct-bill" data-value={value}>
    <span>{tr('CITY BANK', 'بنك المدن')}</span>
    <strong>{value}</strong>
  </span>
);

/** An amount split into the fewest notes, as [value, count] pairs. */
export function breakdown(amount: number): [number, number][] {
  let rest = amount;
  return NOTES.flatMap((value): [number, number][] => {
    const n = Math.floor(rest / value);
    rest -= n * value;
    return n ? [[value, n]] : [];
  });
}
