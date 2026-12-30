import React from 'react';
import { PLAYER_COLORS } from './shared';

const SKIN = ['#e8b48c', '#c98d63', '#f0c3a0', '#b87a50', '#e2a87e', '#d49a70'];

/** Six original cartoon faces, one per seat, drawn in code. */
const FEATURES: React.ReactNode[] = [
  // Tarboosh and moustache.
  <g key="0">
    <path d="M20 20L23 6h18l3 14z" fill="#b3232f" />
    <path d="M32 6q12 0 12 14" stroke="#1d1206" strokeWidth="1.5" fill="none" />
    <path d="M22 42q5-5 10 0 5-5 10 0-5 5-10 1-5 4-10-1z" fill="#2b1a0e" />
  </g>,
  // White turban and beard.
  <g key="1">
    <path d="M15 24q0-18 17-18t17 18q-17-7-34 0z" fill="#fbf7ee" stroke="#cdbf9f" />
    <path d="M17 18q15-9 30 0M20 13q12-7 24 0" stroke="#cdbf9f" fill="none" />
    <path d="M19 40q0 17 13 17t13-17q-6 8-13 3-7 5-13-3z" fill="#e9e5dc" />
  </g>,
  // Headscarf.
  <g key="2">
    <path d="M11 52Q8 8 32 8t21 44l-9-2q4-30-12-30T20 50z" fill="#2f7fb8" />
    <path d="M19 22q13-10 26 0" stroke="#f4c24a" strokeWidth="3" fill="none" />
  </g>,
  // Flat cap and glasses.
  <g key="3">
    <path d="M16 23q2-15 16-15t16 13l7 4q-20-4-39-2z" fill="#4b5d3a" />
    <g stroke="#1d1206" strokeWidth="1.8" fill="none">
      <circle cx="25" cy="32" r="6" />
      <circle cx="39" cy="32" r="6" />
      <path d="M31 32h2" />
    </g>
  </g>,
  // Curly hair and earrings.
  <g key="4" fill="#33170d">
    {[[18, 24], [21, 15], [29, 10], [38, 11], [45, 17], [47, 27], [16, 34], [48, 37]].map(([x, y]) => (
      <circle key={`${x}-${y}`} cx={x} cy={y} r="7" />
    ))}
    <circle cx="16" cy="43" r="2.500" fill="#f4c24a" />
    <circle cx="48" cy="45" r="2.500" fill="#f4c24a" />
  </g>,
  // Backwards cap.
  <g key="5">
    <path d="M17 24q0-16 15-16t15 16q-15-6-30 0z" fill="#d9601f" />
    <path d="M45 20l10 3-9 4z" fill="#d9601f" />
    <circle cx="32" cy="9" r="2.500" fill="#fbf7ee" />
  </g>,
];

export const Avatar: React.FC<{ player: number; color?: number; size?: number }> = ({
  player,
  color = player,
  size = 44,
}) => (
  <svg className="ct-face" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill={PLAYER_COLORS[color]} />
    <path d="M12 58q4-13 20-13t20 13q-9 6-20 6t-20-6z" fill="#fbf7ee" />
    <ellipse cx="32" cy="34" rx="15" ry="17" fill={SKIN[player]} />
    <circle cx="25.500" cy="32" r="2.200" fill="#1d1206" />
    <circle cx="38.500" cy="32" r="2.200" fill="#1d1206" />
    <path d="M26 43q6 5 12 0" stroke="#7a2e1d" strokeWidth="2" fill="none" strokeLinecap="round" />
    {FEATURES[player]}
  </svg>
);
