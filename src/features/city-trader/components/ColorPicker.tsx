import React from 'react';
import { PLAYER_COLORS } from './shared';

export const ColorPicker: React.FC<{ value: number; label: string; onPick: (color: number) => void }> = ({
  value,
  label,
  onPick,
}) => (
  <div className="ct-swatches" role="radiogroup" aria-label={label}>
    {PLAYER_COLORS.map((color, c) => (
      <button
        key={color}
        type="button"
        role="radio"
        aria-checked={value === c}
        aria-label={`${label} ${c + 1}`}
        style={{ background: color }}
        onClick={() => onPick(c)}
      />
    ))}
  </div>
);
