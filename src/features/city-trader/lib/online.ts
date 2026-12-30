import { tr } from '../../../shared/i18n';
import { BotLevel, GameState } from './types';

/** A room as one seat sees it; mirrors `view` in api/_game/rooms.ts. */
export interface RoomView {
  code: string;
  seat: number;
  version: number;
  diceCount: 1 | 2;
  minutes: number | null;
  msLeft: number | null;
  seats: { name: string; color: number; bot: BotLevel | null }[];
  game: GameState | null;
}

export interface Session {
  code: string;
  token: string;
}

export interface Reply {
  token?: string;
  room?: RoomView;
  unchanged?: boolean;
  left?: boolean;
}

export class RoomError extends Error {}

const KEY = 'anous-space:bank-el-haz:room';

export function readSession(): Session | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Session | null;
    return saved?.code && saved.token ? saved : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) window.localStorage.setItem(KEY, JSON.stringify(session));
    else window.localStorage.removeItem(KEY);
  } catch {
    // The seat just won't survive a reload.
  }
}

export async function callRoom(body: Record<string, unknown>): Promise<Reply> {
  const res = await fetch('/api/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Reply & { error?: string };
  if (!res.ok) throw new RoomError(data.error ?? 'unavailable');
  return data;
}

export function roomMessage(error: string): string {
  switch (error) {
    case 'not_found':
      return tr('No room with that code.', 'مفيش غرفة بالكود ده.');
    case 'full':
      return tr('The room is full.', 'الغرفة مليانة.');
    case 'started':
      return tr('That game has already started.', 'الجيم ده بدأ خلاص.');
    case 'need_players':
      return tr('You need at least two players.', 'لازم لاعبين على الأقل.');
    case 'rate_limited':
      return tr('Too many tries. Wait a little.', 'محاولات كتير، استنى شوية.');
    case 'not_seated':
      return tr('You are no longer in that room.', 'إنت مش في الغرفة دي.');
    default:
      return tr('Online play is not reachable right now.', 'الأونلاين مش متاح دلوقتي، جرب تاني.');
  }
}
