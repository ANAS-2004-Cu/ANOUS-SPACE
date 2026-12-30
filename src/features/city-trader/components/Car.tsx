import React from 'react';
import { AVATARS, PLAYER_COLORS } from './shared';

/** A little car in the player's colour with their mascot at the wheel. */
export const Car: React.FC<{ player: number }> = ({ player }) => (
  <span className="ct-car">
    <span className="ct-car__driver" aria-hidden="true">{AVATARS[player]}</span>
    <svg viewBox="0 0 40 22" aria-hidden="true">
      <path
        d="M3 16V11q0-2 3-2.500L10 8q3-6 8-6h6q5 0 8 6l4 1q2 .6 2 3v4z"
        fill={PLAYER_COLORS[player]}
        stroke="#1b120a"
        strokeWidth="1.500"
      />
      <path d="M14 8q2-4 6-4v4zM22 4q4 0 6 4h-6z" fill="#d9f1ff" />
      <circle cx="11" cy="17" r="4" fill="#1b120a" />
      <circle cx="30" cy="17" r="4" fill="#1b120a" />
      <circle cx="11" cy="17" r="1.500" fill="#c9c2b6" />
      <circle cx="30" cy="17" r="1.500" fill="#c9c2b6" />
    </svg>
  </span>
);
