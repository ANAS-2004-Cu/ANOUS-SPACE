/** Small synthesised sound effects, so the game ships no audio files. */

const MUTE_KEY = 'anous-space:city-trader:muted';

export type Sound = 'dice' | 'step' | 'coin' | 'card' | 'buy' | 'jail' | 'win';

let context: AudioContext | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export const isMuted = () => muted;

export function setMuted(value: boolean) {
  muted = value;
  try {
    window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // The choice just won't survive a reload.
  }
}

function tone(ctx: AudioContext, freq: number, at: number, length: number, type: OscillatorType, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + at;
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length);
}

/** [frequency, delay, length] for every note of each effect. */
const SCORES: Record<Sound, { type: OscillatorType; volume: number; notes: [number, number, number][] }> = {
  dice: {
    type: 'square',
    volume: 0.04,
    notes: Array.from({ length: 9 }, (_, i): [number, number, number] => [160 + ((i * 137) % 260), i * 0.075, 0.04]),
  },
  step: { type: 'triangle', volume: 0.07, notes: [[520, 0, 0.06]] },
  coin: { type: 'sine', volume: 0.12, notes: [[988, 0, 0.09], [1319, 0.08, 0.25]] },
  card: { type: 'triangle', volume: 0.09, notes: [[392, 0, 0.09], [587, 0.08, 0.16]] },
  buy: { type: 'triangle', volume: 0.12, notes: [[523, 0, 0.12], [659, 0.09, 0.12], [784, 0.18, 0.28]] },
  jail: { type: 'sawtooth', volume: 0.08, notes: [[220, 0, 0.2], [155, 0.18, 0.4]] },
  win: {
    type: 'triangle',
    volume: 0.14,
    notes: [[523, 0, 0.16], [659, 0.15, 0.16], [784, 0.3, 0.16], [1047, 0.45, 0.6]],
  },
};

export function play(sound: Sound) {
  if (muted || typeof window.AudioContext !== 'function') return;
  context ??= new AudioContext();
  void context.resume();
  const { type, volume, notes } = SCORES[sound];
  for (const [freq, at, length] of notes) tone(context, freq, at, length, type, volume);
}
