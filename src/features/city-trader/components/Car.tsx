import React from 'react';
import { PLAYER_COLORS } from './shared';

/** A little car in the player's colour. */
export const Car: React.FC<{ player: number }> = ({ player }) => (
  <span className="ct-car">
    <svg viewBox="0 0 40 22" aria-hidden="true">
      <path
        d="M3 16V11q0-2 3-2.500L10 8q3-6 8-6h6q5 0 8 6l4 1q2 .6 2 3v4z"
        fill={PLAYER_COLORS[player]}
        stroke="#1b120a"
        strokeWidth="1.500"
      />
      <path d="M14 8q2-4 6-4v4zM22 4q4 0 6 4h-6z" fill="#d9f1ff" />
      {[11, 30].map((x) => (
        <g key={x} className="ct-car__wheel">
          <circle cx={x} cy="17" r="4" fill="#1b120a" />
          {/* Spokes, so the wheel is seen to turn. */}
          <path d={`M${x - 2.6} 17h5.2M${x} 14.4v5.2`} stroke="#c9c2b6" strokeWidth="1.2" />
        </g>
      ))}
    </svg>
  </span>
);
