import React from 'react';
import { tr } from '../../../shared/i18n';

/** The artwork in the middle of the board: a skyline, the name and the two decks. */
export const CenterArt: React.FC = () => (
  <div className="ct-art" aria-hidden="true">
    <svg className="ct-art__city" viewBox="0 0 200 100" fill="#fff" stroke="#111" strokeWidth="1.500" strokeLinejoin="round">
      {/* Tower, mosque, pyramids and a lighthouse: cities from around the board. */}
      <path d="M8 94V30h26v64zM14 30V16h14v14M21 16V5" />
      <path d="M14 38h14M14 46h14M14 54h14M14 62h14M14 70h14M14 78h14" fill="none" />
      <path d="M42 94V56h50v38zM50 56q0-26 17-30 17 4 17 30M67 26V16" />
      <path d="M96 94V22l5-10 5 10v72zM92 40h18M92 58h18" />
      <path d="M52 94V76q6-10 12 0v18M70 94V76q6-10 12 0v18" />
      <path d="M108 94l26-46 26 46zM142 94l20-32 20 32z" />
      <path d="M180 94l3-60h9l3 60zM182 34v-9h11v9M187 25V15M182 54h11M181 74h13" />
      <path d="M2 94h196" />
    </svg>
    <span className="ct-art__name">{tr('City Trader', 'تاجر المدن')}</span>
    <span className="ct-deck ct-deck--luck">{tr('Luck', 'حظك')}</span>
    <span className="ct-deck ct-deck--court">{tr('Court', 'محاكمة')}</span>
  </div>
);
