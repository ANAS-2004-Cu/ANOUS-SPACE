import React from 'react';
import { FaBusSimple, FaFutbol, FaGasPump, FaScaleBalanced } from 'react-icons/fa6';
import { TileType } from '../lib/types';

const DicePair = () => (
  <svg viewBox="0 0 44 34" aria-hidden="true">
    <g fill="#fff" stroke="#111" strokeWidth="1.800" strokeLinejoin="round">
      <path d="M4 14l10-6 11 4-10 6zM4 14v11l11 6V18zM15 18v13l10-6V12z" />
      <path d="M20 7l9-5 11 4-9 5zM20 7v10l11 5V11zM31 11v11l9-6V6z" />
    </g>
    <g fill="#111">
      <circle cx="14.500" cy="13" r="1.600" />
      <circle cx="8" cy="20" r="1.500" />
      <circle cx="11" cy="26" r="1.500" />
      <circle cx="20" cy="22" r="1.500" />
      <circle cx="30" cy="6.500" r="1.600" />
      <circle cx="25.500" cy="14" r="1.500" />
      <circle cx="35.500" cy="14" r="1.500" />
    </g>
  </svg>
);

const Prisoner = () => (
  <svg viewBox="0 0 36 30" aria-hidden="true">
    <rect x="3" y="2" width="30" height="27" rx="2" fill="#fff" stroke="#111" strokeWidth="1.500" />
    <circle cx="18" cy="13" r="6" fill="#e8b48c" stroke="#111" />
    <path d="M9 29q1-10 9-10t9 10z" fill="#d7372b" />
    <path d="M15 12h.100M21 12h.100M15 17q3-2 6 0" stroke="#111" strokeWidth="1.500" fill="none" strokeLinecap="round" />
    <path d="M9 2v27M18 2v27M27 2v27" stroke="#111" strokeWidth="2" />
  </svg>
);

/** The drawing on a square that is not a city. */
export const TileArt: React.FC<{ type: TileType }> = ({ type }) => {
  switch (type) {
    case 'luck':
      return <DicePair />;
    case 'court':
      return <FaScaleBalanced aria-hidden="true" />;
    case 'either':
      return (
        <span className="ct-tile__pair">
          <FaScaleBalanced aria-hidden="true" />
          <DicePair />
        </span>
      );
    case 'club':
      return <FaFutbol aria-hidden="true" />;
    case 'petrol':
      return <FaGasPump aria-hidden="true" />;
    case 'bus':
      return <FaBusSimple aria-hidden="true" />;
    case 'jail':
      return <Prisoner />;
    default:
      return null;
  }
};
