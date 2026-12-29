import { AIRBRIDGE_LIMITS } from '../types.js';
import { type AirBridgeBlobStore, type AirBridgeKvStore } from './types.js';

declare const process: { env: Record<string, string | undefined> };

const STORAGE_ACTIVE_BYTES_KEY = 'ab:stats:active_bytes';
const STORAGE_LEDGER_KEY = 'ab:storage:ledger';
const PINNED_EXPIRY_SCORE = 9_999_999_999_999;

export function getMaxStorageCapBytes(): number {
  const envVal = Number(process.env.AIRBRIDGE_MAX_STORAGE_BYTES);
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.floor(envVal);
  }
  return AIRBRIDGE_LIMITS.DEFAULT_MAX_STORAGE_BYTES;
}

function makeLedgerMember(objectKey: string, sizeBytes: number): string {
  return `${objectKey}::${Math.max(0, Math.trunc(sizeBytes))}`;
}

function parseLedgerMember(member: string): { objectKey: string; sizeBytes: number } | null {
  const idx = member.lastIndexOf('::');
  if (idx <= 0) return null;
  const objectKey = member.slice(0, idx);
  const sizeBytes = Number(member.slice(idx + 2));
  if (!Number.isFinite(sizeBytes)) return null;
  return { objectKey, sizeBytes };
}

export async function sweepExpiredBlobs(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  nowMs = Date.now()
): Promise<void> {
  const expiredMembers = await kv.zrangeByScore(STORAGE_LEDGER_KEY, '-inf', nowMs);
  if (expiredMembers.length === 0) return;

  const parsed = expiredMembers.map(parseLedgerMember).filter((p) => p !== null);
  await releaseBlobsAndDelete(kv, blobs, parsed);
}

export async function getActiveStorageBytes(kv: AirBridgeKvStore): Promise<number> {
  const raw = await kv.get(STORAGE_ACTIVE_BYTES_KEY);
  return Math.max(0, Number(raw || '0') || 0);
}

export async function checkStorageCapacity(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  incomingBytes: number
): Promise<{ ok: boolean; activeBytes: number; capBytes: number }> {
  await sweepExpiredBlobs(kv, blobs);
  const activeBytes = await getActiveStorageBytes(kv);
  const capBytes = getMaxStorageCapBytes();
  return {
    ok: activeBytes + incomingBytes <= capBytes,
    activeBytes,
    capBytes,
  };
}

export async function registerBlobsInLedger(
  kv: AirBridgeKvStore,
  items: Array<{ objectKey: string; sizeBytes: number }>,
  expiresAtMs: number | null
): Promise<void> {
  if (items.length === 0) return;
  const score = expiresAtMs === null ? PINNED_EXPIRY_SCORE : expiresAtMs;
  let totalAdded = 0;
  for (const item of items) {
    await kv.zadd(STORAGE_LEDGER_KEY, score, makeLedgerMember(item.objectKey, item.sizeBytes));
    totalAdded += Math.max(0, Math.trunc(item.sizeBytes));
  }
  if (totalAdded > 0) {
    await kv.incrBy(STORAGE_ACTIVE_BYTES_KEY, totalAdded);
  }
}

export async function updateBlobsLedgerExpiry(
  kv: AirBridgeKvStore,
  items: Array<{ objectKey: string; sizeBytes: number }>,
  expiresAtMs: number | null
): Promise<void> {
  if (items.length === 0) return;
  const score = expiresAtMs === null ? PINNED_EXPIRY_SCORE : expiresAtMs;
  for (const item of items) {
    await kv.zadd(STORAGE_LEDGER_KEY, score, makeLedgerMember(item.objectKey, item.sizeBytes));
  }
}

export async function releaseBlobsAndDelete(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  items: Array<{ objectKey: string; sizeBytes: number }>
): Promise<void> {
  if (items.length === 0) return;
  const freed = await Promise.all(
    items.map(async (i) => {
      const removed = await kv.zrem(STORAGE_LEDGER_KEY, makeLedgerMember(i.objectKey, i.sizeBytes));
      return removed > 0 ? Math.max(0, Math.trunc(i.sizeBytes)) : 0;
    })
  );
  const totalBytes = freed.reduce((sum, n) => sum + n, 0);
  if (totalBytes > 0) {
    await kv.incrBy(STORAGE_ACTIVE_BYTES_KEY, -totalBytes);
  }
  await blobs.deleteObjects(items.map((i) => i.objectKey));
}
