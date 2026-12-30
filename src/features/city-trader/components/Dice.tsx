import React from 'react';
import { tr } from '../../../shared/i18n';

/** Which of the nine cells carry a pip, per face. */
const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

/** Cube rotation that brings each face to the front. */
const SHOW = [
  [0, 0],
  [0, -90],
  [-90, 0],
  [90, 0],
  [0, 90],
  [0, 180],
];

export interface DiceProps {
  values: number[];
  rolling: boolean;
  /** Changes on every throw so the same number still spins. */
  turns: number;
}

export const Dice: React.FC<DiceProps> = ({ values, rolling, turns }) => (
  <div
    className="ct-dice"
    role="img"
    aria-label={rolling ? tr('Rolling', 'الزهر بيلف') : tr(`Rolled ${values.join(' and ')}`, `الزهر ${values.join(' و ')}`)}
  >
    {values.map((value, i) => {
      const [x, y] = SHOW[value - 1];
      // Whole extra turns leave the same face in front but make the cube tumble.
      const spin = 720 * turns * (i ? -1 : 1);
      return (
        <div key={i} className="ct-die" data-rolling={rolling || undefined}>
          <div className="ct-die__tilt">
          <div className="ct-die__cube" style={{ transform: `rotateX(${x + spin}deg) rotateY(${y + spin}deg)` }}>
            {PIPS.map((pips, face) => (
              <div key={face} className={`ct-die__face ct-die__face--${face + 1}`}>
                {Array.from({ length: 9 }, (_, cell) => (
                  <span key={cell} data-pip={pips.includes(cell) || undefined} />
                ))}
              </div>
            ))}
          </div>
          </div>
          <div className="ct-die__shadow" />
        </div>
      );
    })}
  </div>
);
