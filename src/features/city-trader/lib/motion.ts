/**
 * Whether the table animates. The movement is the game, so it is on by default;
 * the settings button turns it off.
 */
const KEY = 'anous-space:city-trader:motion';

export function readMotion(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveMotion(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // The choice just won't survive a reload.
  }
}
