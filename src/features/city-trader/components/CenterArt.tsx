import React from 'react';
import { tr } from '../../../shared/i18n';

/** The artwork in the middle of the board: a bank front, the name and the two decks. */
export const CenterArt: React.FC = () => (
  <div className="ct-art" aria-hidden="true">
    <svg className="ct-art__bank" viewBox="0 0 120 70">
      <path d="M60 3L112 22H8z" fill="#f2c14e" stroke="#6b4a12" strokeWidth="2" />
      <circle cx="60" cy="15" r="4" fill="#fff6df" />
      <rect x="12" y="23" width="96" height="6" fill="#e9dcb8" stroke="#6b4a12" />
      {[18, 36, 54, 72, 90].map((x) => (
        <rect key={x} x={x} y="30" width="11" height="28" rx="3" fill="#fff6df" stroke="#6b4a12" />
      ))}
      <rect x="8" y="58" width="104" height="5" fill="#e9dcb8" stroke="#6b4a12" />
      <rect x="3" y="63" width="114" height="5" fill="#cdb783" stroke="#6b4a12" />
    </svg>
    <span className="ct-art__name">{tr('City Trader', 'تاجر المدن')}</span>
    <span className="ct-deck ct-deck--luck">{tr('Luck', 'حظك')}</span>
    <span className="ct-deck ct-deck--court">{tr('Court', 'محاكمة')}</span>
  </div>
);
