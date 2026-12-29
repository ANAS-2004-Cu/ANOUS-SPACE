import {
  AIRBRIDGE_LIMITS,
  type CapsuleBlobRef,
  type CapsuleRecord,
  type EncryptedEnvelope,
} from './types.js';

export function isHexString(val: string, minLen: number, maxLen: number): boolean {
  if (val.length < minLen || val.length > maxLen) return false;
  return /^[0-9a-f]+$/i.test(val);
}

export function isValidEnvelope(env: unknown): env is EncryptedEnvelope {
  if (!env || typeof env !== 'object') return false;
  const e = env as Record<string, unknown>;
  if (typeof e.encrypted !== 'boolean') return false;
  if (typeof e.ciphertextB64 !== 'string' || e.ciphertextB64.length === 0) return false;
  if (e.encrypted && (typeof e.ivB64 !== 'string' || e.ivB64.length < 8)) return false;
  return true;
}

export function sanitizeBlobs(
  rawBlobs: unknown,
  allowedPrefix: string
): { ok: true; blobs: CapsuleBlobRef[]; totalBytes: number } | { ok: false; error: string } {
  if (!Array.isArray(rawBlobs)) {
    return { ok: true, blobs: [], totalBytes: 0 };
  }
  if (rawBlobs.length > AIRBRIDGE_LIMITS.MAX_BLOBS_PER_BUNDLE) {
    return { ok: false, error: 'Too many file parts in this bundle.' };
  }
  const clean: CapsuleBlobRef[] = [];
  let totalBytes = 0;
  for (const item of rawBlobs) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Invalid file reference in bundle.' };
    }
    const b = item as Record<string, unknown>;
    const blobId = String(b.blobId || '').trim();
    const objectKey = String(b.objectKey || '').trim();
    const sizeBytes = Number(b.sizeBytes);
    const ivB64 = typeof b.ivB64 === 'string' ? b.ivB64 : undefined;

    if (!blobId || !/^[a-zA-Z0-9_-]{4,64}$/.test(blobId)) {
      return { ok: false, error: 'Invalid blob identifier.' };
    }
    if (!objectKey.startsWith(allowedPrefix) || objectKey.includes('..')) {
      return { ok: false, error: 'Invalid blob object key scope.' };
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > AIRBRIDGE_LIMITS.MAX_CHUNK_BYTES) {
      return { ok: false, error: 'Invalid file size.' };
    }
    totalBytes += Math.trunc(sizeBytes);
    clean.push({ blobId, objectKey, sizeBytes: Math.trunc(sizeBytes), ivB64 });
  }
  if (totalBytes > AIRBRIDGE_LIMITS.MAX_BUNDLE_BYTES) {
    return {
      ok: false,
      error: `Total bundle size exceeds the 200 MB limit.`,
    };
  }
  return { ok: true, blobs: clean, totalBytes };
}

/** Lua's cjson rewrites an empty array as `{}`, so normalize after reading a stored capsule. */
export function parseCapsule(raw: string): CapsuleRecord {
  const rec = JSON.parse(raw) as CapsuleRecord;
  if (!Array.isArray(rec.blobs)) rec.blobs = [];
  return rec;
}
