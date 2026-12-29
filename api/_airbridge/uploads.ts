import { createRelayToken, randomTokenHex } from './cryptoServer.js';
import { jsonResponse } from './http.js';
import {
  type AirBridgeBlobStore,
  type AirBridgeKvStore,
  checkStorageCapacity,
  registerBlobsInLedger,
} from './storage/index.js';
import { AIRBRIDGE_LIMITS, type AirBridgeHttpResponse, type CapsuleBlobRef } from './types.js';

export async function presignBatch(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  keyPrefix: string,
  rawFiles: unknown,
  originBase: string
): Promise<AirBridgeHttpResponse> {
  if (!Array.isArray(rawFiles) || rawFiles.length === 0) {
    return jsonResponse(400, { error: 'At least one file descriptor is required.' });
  }
  if (rawFiles.length > AIRBRIDGE_LIMITS.MAX_BLOBS_PER_BUNDLE) {
    return jsonResponse(400, { error: 'Too many file parts in this bundle.' });
  }

  const batchId = randomTokenHex(12);
  const files: CapsuleBlobRef[] = [];
  let totalBytes = 0;
  for (const raw of rawFiles) {
    const f = (raw || {}) as { blobId?: unknown; sizeBytes?: unknown };
    const blobId = String(f.blobId || '');
    const sizeBytes = Math.trunc(Number(f.sizeBytes));
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(blobId) || files.some((x) => x.blobId === blobId)) {
      return jsonResponse(400, { error: 'Invalid blob identifier.' });
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > AIRBRIDGE_LIMITS.MAX_CHUNK_BYTES) {
      return jsonResponse(400, { error: 'Invalid file size in upload request.' });
    }
    totalBytes += sizeBytes;
    files.push({ blobId, objectKey: `${keyPrefix}${batchId}/${blobId}`, sizeBytes });
  }
  // Ciphertext is slightly larger than the plaintext the user picked
  if (totalBytes > AIRBRIDGE_LIMITS.MAX_BUNDLE_BYTES + rawFiles.length * 16) {
    return jsonResponse(413, { error: 'Total bundle size exceeds the 200 MB limit.' });
  }

  const capacity = await checkStorageCapacity(kv, blobs, totalBytes);
  if (!capacity.ok) {
    return jsonResponse(507, {
      error:
        'AirBridge temporary storage is full. Please try again shortly or send a smaller bundle.',
    });
  }

  await blobs.ensureBucketCors(kv);

  const window = AIRBRIDGE_LIMITS.UPLOAD_WINDOW_SECONDS;
  // Ledger the parts now so uploads that are never committed get swept
  await kv.set(`ab:batch:${batchId}`, JSON.stringify(files), window);
  await registerBlobsInLedger(kv, files, Date.now() + window * 1000);

  const uploads = await Promise.all(
    files.map(async (f) => ({
      ...f,
      relayToken: await createRelayToken('put', f.objectKey, f.sizeBytes, window),
      ...(await blobs.presignPut(f.objectKey, f.sizeBytes, originBase, window)),
    }))
  );
  return jsonResponse(200, { batchId, uploads });
}

/**
 * Commits an upload batch exactly once. Only object keys issued by that batch are accepted,
 * so a capsule can never point at (and later delete) someone else's files.
 */
export async function claimBatch(
  kv: AirBridgeKvStore,
  keyPrefix: string,
  refs: CapsuleBlobRef[]
): Promise<{ ok: true; blobs: CapsuleBlobRef[] } | { ok: false; error: string }> {
  if (refs.length === 0) return { ok: true, blobs: [] };
  const expired = { ok: false as const, error: 'Upload session is invalid or expired. Please resend.' };

  const batchId = refs[0].objectKey.slice(keyPrefix.length).split('/')[0];
  if (!/^[a-f0-9]{24}$/.test(batchId)) return expired;
  const raw = await kv.get(`ab:batch:${batchId}`);
  if (!raw) return expired;

  const issued = new Map(
    (JSON.parse(raw) as CapsuleBlobRef[]).map((b) => [b.objectKey, b] as const)
  );
  const claimed: CapsuleBlobRef[] = [];
  for (const ref of refs) {
    const original = issued.get(ref.objectKey);
    if (!original || original.blobId !== ref.blobId) return expired;
    issued.delete(ref.objectKey);
    claimed.push({ ...original, ivB64: ref.ivB64 });
  }

  const first = await kv.setNx(
    `ab:batch:${batchId}:used`,
    '1',
    AIRBRIDGE_LIMITS.UPLOAD_WINDOW_SECONDS
  );
  return first ? { ok: true, blobs: claimed } : expired;
}

export async function describeDownloads(
  blobs: AirBridgeBlobStore,
  refs: CapsuleBlobRef[],
  originBase: string
) {
  const window = AIRBRIDGE_LIMITS.DOWNLOAD_WINDOW_SECONDS;
  return Promise.all(
    refs.map(async (b) => ({
      blobId: b.blobId,
      sizeBytes: b.sizeBytes,
      ivB64: b.ivB64,
      url: await blobs.presignGet(b.objectKey, originBase, window),
      relayToken:
        b.sizeBytes <= AIRBRIDGE_LIMITS.MAX_CHUNK_BYTES
          ? await createRelayToken('get', b.objectKey, b.sizeBytes, window)
          : undefined,
    }))
  );
}
