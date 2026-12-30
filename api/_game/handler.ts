import { getAirBridgeStores } from '../_airbridge/storage/index.js';
import { handleRoomRequest, type RoomResult } from './rooms.js';

declare const process: { env: Record<string, string | undefined> };

/** Rooms live in the same Redis as AirBridge; `npm run dev` keeps them in memory. */
export async function handleGameRequest(method: string, body: unknown, ip: string): Promise<RoomResult> {
  if (method !== 'POST') return { status: 405, body: { error: 'bad_request' } };
  const { kv } = getAirBridgeStores();
  // Without Redis every serverless instance would see its own rooms.
  if (kv.mode === 'memory' && process.env.VERCEL) return { status: 503, body: { error: 'unavailable' } };
  let parsed: unknown = body;
  if (typeof body === 'string') {
    if (body.length > 4000) return { status: 413, body: { error: 'bad_request' } };
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return { status: 400, body: { error: 'bad_request' } };
  try {
    return await handleRoomRequest(kv, parsed as Record<string, unknown>, ip);
  } catch (err) {
    console.error('bank-el-haz room error', err);
    return { status: 500, body: { error: 'unavailable' } };
  }
}
