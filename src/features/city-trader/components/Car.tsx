import React, { useRef } from 'react';
import { PLAYER_COLORS } from './shared';

/**
 * A little car seen from above, turned to where it is heading (0 = right,
 * clockwise). The angle is unwound so a corner is always the short turn.
 */
export const Car: React.FC<{ player: number; heading: number }> = ({ player, heading }) => {
  const angle = useRef(heading);
  angle.current += ((((heading - angle.current) % 360) + 540) % 360) - 180;

  return (
    <span className="ct-car" style={{ rotate: `${angle.current}deg` }}>
      <span className="ct-car__dust" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <svg viewBox="0 0 40 24" aria-hidden="true">
        <g fill="#1b120a">
          {[6, 27].map((x) => (
            <React.Fragment key={x}>
              <rect x={x} y="0.5" width="8" height="5" rx="1.5" />
              <rect x={x} y="18.5" width="8" height="5" rx="1.5" />
            </React.Fragment>
          ))}
        </g>
        <rect x="2" y="3" width="36" height="18" rx="7" fill={PLAYER_COLORS[player]} stroke="#1b120a" strokeWidth="1.5" />
        {/* Windscreen, rear window and roof. */}
        <path d="M24 6q6 1 6 6t-6 6zM12 7q-3 1-3 5t3 5z" fill="#d9f1ff" />
        <rect x="13" y="6.5" width="10" height="11" rx="2" fill="#000" opacity="0.18" />
        <path d="M36 7v3M36 14v3" stroke="#fff3a6" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </span>
  );
};
