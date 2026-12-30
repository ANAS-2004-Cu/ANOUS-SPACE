/**
 * Whether the table animates. It follows the device's reduced-motion setting
 * until the player chooses otherwise with the button in the game.
 */
const KEY = 'anous-space:city-trader:motion';

export const systemReducesMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function readMotion(): boolean {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved) return saved === 'on';
  } catch {
    // Fall back to the device setting.
  }
  return !systemReducesMotion();
}

export function saveMotion(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // The choice just won't survive a reload.
  }
}
