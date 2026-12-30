import React, { useEffect, useState } from 'react';
import { tr } from '../../../shared/i18n';
import { play } from '../lib/sound';
import { Avatar } from './Avatar';
import { PLAYER_COLORS } from './shared';

const SPIN_MS = 3000;
const HOLD_MS = 1300;

/** Spins a wheel of players and stops on whoever the engine chose to start. */
export const StartWheel: React.FC<{ names: string[]; colors: number[]; starter: number; onDone: () => void }> = ({
  names,
  colors,
  starter,
  onDone,
}) => {
  const [turned, setTurned] = useState(0);
  const [stopped, setStopped] = useState(false);
  const slice = 360 / names.length;
  const wheel = names.map((_, i) => `${PLAYER_COLORS[colors[i]]} ${i * slice}deg ${(i + 1) * slice}deg`).join();

  useEffect(() => {
    const spin = window.setTimeout(() => setTurned(360 * 5 - (starter + 0.5) * slice), 60);
    const stop = window.setTimeout(() => {
      setStopped(true);
      play('buy');
    }, SPIN_MS);
    const done = window.setTimeout(onDone, SPIN_MS + HOLD_MS);
    return () => [spin, stop, done].forEach(window.clearTimeout);
  }, []);

  return (
    <button type="button" className="ct-wheel" onClick={onDone} aria-label={tr('Skip', 'تخطي')}>
      <span className="ct-wheel__title" aria-live="polite">
        {stopped ? tr(`${names[starter]} starts!`, `${names[starter]} هيبدأ!`) : tr('Who starts?', 'مين يبدأ؟')}
      </span>
      <span className="ct-wheel__stage">
        <span className="ct-wheel__pointer" />
        <span
          className="ct-wheel__disc"
          style={{ background: `conic-gradient(${wheel})`, transform: `rotate(${turned}deg)` }}
        >
          {names.map((_, i) => (
            <span key={i} className="ct-wheel__label" style={{ transform: `rotate(${(i + 0.5) * slice}deg)` }}>
              <Avatar player={i} color={colors[i]} size={46} />
            </span>
          ))}
        </span>
      </span>
    </button>
  );
};
