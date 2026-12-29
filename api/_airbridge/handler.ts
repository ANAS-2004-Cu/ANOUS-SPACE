import {
  createRelayToken,
  deriveCapsuleStorageKey,
  generateSixDigitCode,
  generateUnambiguousCode,
  isValidAutoCode,
  normalizeAutoCode,
  randomTokenHex,
  sha256Hex,
  timingSafeEqual,
  verifyRelayToken,
} from './cryptoServer.js';
import { checkRateLimit } from './rateLimit.js';
import {
  type AirBridgeBlobStore,
  type AirBridgeKvStore,
  checkStorageCapacity,
  getActiveStorageBytes,
  getAirBridgeStores,
  getMaxStorageCapBytes,
  registerBlobsInLedger,
  releaseBlobsAndDelete,
  updateBlobsLedgerExpiry,
} from './storage.js';
import {
  AIRBRIDGE_LIMITS,
  type AirBridgeHttpRequest,
  type AirBridgeHttpResponse,
  type CapsuleBlobRef,
  type CapsuleRecord,
  type CapsuleSummary,
  type EncryptedEnvelope,
  type EncryptionMode,
  type PairingTicketRecord,
  type RetrievalLimit,
  type StreamItemRecord,
  type StreamMetaRecord,
  TTL_PRESET_SECONDS,
  type TtlPreset,
} from './types.js';

declare const process: { env: Record<string, string | undefined> };

function jsonResponse(
  status: number,
  payload: unknown,
  extraHeaders?: Record<string, string>
): AirBridgeHttpResponse {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(extraHeaders || {}),
    },
    json: payload,
  };
}

function parseJsonBody<T>(raw: string): T | null {
  try {
    if (!raw || !raw.trim()) return {} as T;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function isHexString(val: string, minLen: number, maxLen: number): boolean {
  if (val.length < minLen || val.length > maxLen) return false;
  return /^[0-9a-f]+$/i.test(val);
}

function isValidEnvelope(env: unknown): env is EncryptedEnvelope {
  if (!env || typeof env !== 'object') return false;
  const e = env as Record<string, unknown>;
  if (typeof e.encrypted !== 'boolean') return false;
  if (typeof e.ciphertextB64 !== 'string' || e.ciphertextB64.length === 0) return false;
  if (e.encrypted && (typeof e.ivB64 !== 'string' || e.ivB64.length < 8)) return false;
  return true;
}

function sanitizeBlobs(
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
function parseCapsule(raw: string): CapsuleRecord {
  const rec = JSON.parse(raw) as CapsuleRecord;
  if (!Array.isArray(rec.blobs)) rec.blobs = [];
  return rec;
}

// ============================================================================
// Upload batches
// ============================================================================
async function presignBatch(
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
async function claimBatch(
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

async function describeDownloads(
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

function getHeader(req: AirBridgeHttpRequest, name: string): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.toLowerCase() === lower && typeof v === 'string') {
      return v.trim();
    }
  }
  return '';
}

function normalizeRoute(rawRoute: string): string {
  let r = (rawRoute || '/').trim();
  const qIdx = r.indexOf('?');
  if (qIdx !== -1) r = r.slice(0, qIdx);
  if (!r.startsWith('/')) r = `/${r}`;
  if (r.length > 1 && r.endsWith('/')) r = r.slice(0, -1);
  return r;
}

// ============================================================================
// Stream Helpers
// ============================================================================
async function verifyOrInitStreamAuth(
  kv: AirBridgeKvStore,
  streamId: string,
  authToken: string,
  createIfMissing: boolean
): Promise<{ ok: true; meta: StreamMetaRecord | null } | { ok: false; status: number; error: string }> {
  if (!isHexString(streamId, 24, 64)) {
    return { ok: false, status: 400, error: 'Invalid stream identifier.' };
  }
  if (!authToken || authToken.length < 32) {
    return { ok: false, status: 401, error: 'Missing stream authentication token.' };
  }

  const metaKey = `ab:stream:${streamId}:meta`;
  const submittedHash = await sha256Hex(authToken);
  const rawMeta = await kv.get(metaKey);

  if (!rawMeta) {
    if (!createIfMissing) {
      return { ok: true, meta: null };
    }
    const now = Date.now();
    const meta: StreamMetaRecord = {
      streamId,
      authTokenHash: submittedHash,
      createdAt: now,
      updatedAt: now,
    };
    const created = await kv.setNx(metaKey, JSON.stringify(meta));
    if (!created) {
      const raced = await kv.get(metaKey);
      if (!raced) return { ok: false, status: 500, error: 'Stream initialization conflict.' };
      const parsed = JSON.parse(raced) as StreamMetaRecord;
      if (!timingSafeEqual(submittedHash, parsed.authTokenHash)) {
        return { ok: false, status: 403, error: 'Unauthorized stream access.' };
      }
      return { ok: true, meta: parsed };
    }
    return { ok: true, meta };
  }

  const meta = JSON.parse(rawMeta) as StreamMetaRecord;
  if (!timingSafeEqual(submittedHash, meta.authTokenHash)) {
    return { ok: false, status: 403, error: 'Unauthorized stream access.' };
  }
  return { ok: true, meta };
}

async function pruneExpiredStreamItems(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  streamId: string,
  items: StreamItemRecord[]
): Promise<StreamItemRecord[]> {
  const now = Date.now();
  const expired: StreamItemRecord[] = [];
  const active: StreamItemRecord[] = [];

  for (const item of items) {
    if (!item.pinned && item.expiresAt !== null && item.expiresAt <= now) {
      expired.push(item);
    } else {
      active.push(item);
    }
  }

  if (expired.length > 0) {
    const expiredIds = expired.map((e) => e.id);
    await kv.hdel(`ab:stream:${streamId}:items`, ...expiredIds);
    await kv.zrem(`ab:stream:${streamId}:order`, ...expiredIds);
    const blobsToDelete = expired.flatMap((e) => e.blobs);
    if (blobsToDelete.length > 0) {
      await releaseBlobsAndDelete(kv, blobs, blobsToDelete);
    }
  }

  return active;
}

// ============================================================================
// Main Dispatcher
// ============================================================================
export async function handleAirBridgeRequest(
  req: AirBridgeHttpRequest
): Promise<AirBridgeHttpResponse> {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') {
    return { status: 200 };
  }

  const route = normalizeRoute(req.route);
  const { kv, blobs } = getAirBridgeStores();

  try {
    // Serverless instances do not share memory: without real backends transfers silently vanish
    if (process.env.VERCEL && route !== '/health' && (kv.mode === 'memory' || blobs.mode === 'dev-memory')) {
      return jsonResponse(503, {
        error: `AirBridge is not configured on this deployment: ${
          kv.mode === 'memory' ? 'Upstash Redis' : 'S3 storage'
        } environment variables are missing.`,
      });
    }

    // ------------------------------------------------------------------------
    // Dev-only in-memory blob upload/download endpoint
    // ------------------------------------------------------------------------
    if (route === '/_dev_blob') {
      if (blobs.mode !== 'dev-memory' || !blobs.devPut || !blobs.devGet) {
        return jsonResponse(404, { error: 'Dev blob endpoint is disabled in S3 mode.' });
      }
      const key = req.query.get('key') || '';
      if (!key || key.includes('..')) {
        return jsonResponse(400, { error: 'Invalid blob key.' });
      }
      if (method === 'PUT') {
        const bytes = req.bodyBytes ?? new TextEncoder().encode(req.bodyText || '');
        const contentType = getHeader(req, 'content-type') || 'application/octet-stream';
        blobs.devPut(key, bytes, contentType);
        return jsonResponse(200, { ok: true, size: bytes.length });
      }
      if (method === 'GET') {
        const found = blobs.devGet(key);
        if (!found) {
          return jsonResponse(404, { error: 'Blob not found or already purged.' });
        }
        return {
          status: 200,
          headers: {
            'Content-Type': found.contentType || 'application/octet-stream',
            'Cache-Control': 'no-store',
          },
          bytes: found.bytes,
        };
      }
      return jsonResponse(405, { error: 'Method not allowed' });
    }

    // ------------------------------------------------------------------------
    // Health & Storage Status
    // ------------------------------------------------------------------------
    if (route === '/health' && method === 'GET') {
      const activeStorageBytes = await getActiveStorageBytes(kv);
      const maxStorageBytes = getMaxStorageCapBytes();
      return jsonResponse(200, {
        ok: true,
        kvMode: kv.mode,
        blobMode: blobs.mode,
        activeStorageBytes,
        maxStorageBytes,
        limits: {
          maxBundleBytes: AIRBRIDGE_LIMITS.MAX_BUNDLE_BYTES,
          maxFilesPerBundle: AIRBRIDGE_LIMITS.MAX_FILES_PER_BUNDLE,
          maxStreamItems: AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS,
        },
      });
    }

    // ------------------------------------------------------------------------
    // Quick Capsule: Custom Key Availability Check
    // ------------------------------------------------------------------------
    if (route === '/capsules/check' && method === 'GET') {
      const rl = await checkRateLimit(kv, 'cap_check', req.clientIp, 30, 60);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Too many availability checks. Please wait a moment.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }
      const hash = (req.query.get('hash') || '').trim().toLowerCase();
      if (!isHexString(hash, 64, 64)) {
        return jsonResponse(400, { error: 'Invalid custom key hash.' });
      }
      const storageKey = await deriveCapsuleStorageKey('custom', hash);
      const exists = await kv.exists(storageKey);
      return jsonResponse(200, { available: !exists });
    }

    // ------------------------------------------------------------------------
    // Server-Side Chunk Relay (used when the browser cannot reach object storage)
    // ------------------------------------------------------------------------
    if (route === '/blobs/relay' && (method === 'POST' || method === 'GET')) {
      const rl = await checkRateLimit(kv, 'blob_relay', req.clientIp, 600, 600);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Relay rate limit reached. Please retry shortly.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }

      const relayToken = getHeader(req, 'x-relay-token');
      if (!relayToken) {
        return jsonResponse(401, { error: 'Missing relay token.' });
      }
      const verified = await verifyRelayToken(relayToken, method === 'POST' ? 'put' : 'get');
      if (!verified.ok) {
        return jsonResponse(403, { error: verified.error });
      }

      if (method === 'GET') {
        const found = await blobs.getObject(verified.objectKey);
        if (!found) return jsonResponse(404, { error: 'File not found or already purged.' });
        return {
          status: 200,
          headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' },
          bytes: found,
        };
      }

      const bytes = req.bodyBytes ?? new TextEncoder().encode(req.bodyText || '');
      if (bytes.byteLength > AIRBRIDGE_LIMITS.MAX_CHUNK_BYTES) {
        return jsonResponse(413, { error: 'File part exceeds the relay limit.' });
      }
      if (bytes.byteLength !== verified.maxBytes) {
        return jsonResponse(400, { error: 'Uploaded payload does not match the declared size.' });
      }

      await blobs.putObject(verified.objectKey, bytes, 'application/octet-stream');
      return jsonResponse(200, { ok: true, size: bytes.byteLength, relayed: true });
    }

    // ------------------------------------------------------------------------
    // Quick Capsule: Presign Direct-to-Object File Uploads
    // ------------------------------------------------------------------------
    if (route === '/capsules/presign' && method === 'POST') {
      const rl = await checkRateLimit(kv, 'cap_presign', req.clientIp, 20, 600);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Upload rate limit reached. Please retry shortly.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }
      const body = parseJsonBody<{ files?: unknown }>(req.bodyText);
      return await presignBatch(kv, blobs, 'cap/', body?.files, req.originBase);
    }

    // ------------------------------------------------------------------------
    // Quick Capsule: Create Capsule
    // ------------------------------------------------------------------------
    if (route === '/capsules' && method === 'POST') {
      const rl = await checkRateLimit(kv, 'cap_create', req.clientIp, 20, 600);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Too many capsules created recently. Please wait a few minutes.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }

      const body = parseJsonBody<{
        lookupKind?: 'auto' | 'custom';
        customKeyHash?: string;
        ttlPreset?: TtlPreset;
        maxViews?: RetrievalLimit;
        encryption?: {
          mode?: EncryptionMode;
          saltB64?: string;
          iterations?: number;
          proofHash?: string;
        };
        summary?: CapsuleSummary;
        payload?: EncryptedEnvelope;
        blobs?: CapsuleBlobRef[];
      }>(req.bodyText);

      if (!body) {
        return jsonResponse(400, { error: 'Invalid JSON request body.' });
      }

      const lookupKind = body.lookupKind === 'custom' ? 'custom' : 'auto';
      const ttlPreset: TtlPreset =
        body.ttlPreset && body.ttlPreset in TTL_PRESET_SECONDS ? body.ttlPreset : '1h';
      const ttlSeconds = TTL_PRESET_SECONDS[ttlPreset];

      const maxViews: RetrievalLimit =
        body.maxViews === 1 || body.maxViews === 3 || body.maxViews === null ? body.maxViews : 1;

      if (!isValidEnvelope(body.payload)) {
        return jsonResponse(400, { error: 'Invalid payload envelope.' });
      }
      if (body.payload.ciphertextB64.length > AIRBRIDGE_LIMITS.MAX_INLINE_PAYLOAD_BYTES) {
        return jsonResponse(413, { error: 'Inline text payload is too large.' });
      }

      const encMode: EncryptionMode =
        body.encryption?.mode === 'pin' || body.encryption?.mode === 'passphrase'
          ? body.encryption.mode
          : 'none';
      if (lookupKind === 'custom' && encMode !== 'passphrase') {
        return jsonResponse(400, {
          error: 'Custom key capsules must use client-side passphrase encryption.',
        });
      }
      if (
        (encMode === 'pin' || encMode === 'passphrase') &&
        (!body.encryption?.saltB64 || !isHexString(body.encryption?.proofHash || '', 64, 64))
      ) {
        return jsonResponse(400, { error: 'Missing encryption metadata for protected capsule.' });
      }

      const blobCheck = sanitizeBlobs(body.blobs || [], 'cap/');
      if (!blobCheck.ok) {
        return jsonResponse(400, { error: blobCheck.error });
      }

      const customHash = String(body.customKeyHash || '').trim().toLowerCase();
      if (lookupKind === 'custom' && !isHexString(customHash, 64, 64)) {
        return jsonResponse(400, { error: 'Invalid custom key hash.' });
      }

      const batch = await claimBatch(kv, 'cap/', blobCheck.blobs);
      if (!batch.ok) return jsonResponse(400, { error: batch.error });
      blobCheck.blobs = batch.blobs;

      const now = Date.now();
      const expiresAt = now + ttlSeconds * 1000;
      const capsuleId = randomTokenHex(16);
      const revokeToken = randomTokenHex(24);
      const revokeTokenHash = await sha256Hex(revokeToken);

      const summary: CapsuleSummary = {
        itemCount: Math.max(1, Math.trunc(Number(body.summary?.itemCount || 1))),
        fileCount: Math.max(0, Math.trunc(Number(body.summary?.fileCount || 0))),
        totalBytes: Math.max(
          blobCheck.totalBytes,
          Math.trunc(Number(body.summary?.totalBytes || blobCheck.totalBytes))
        ),
        hasText: Boolean(body.summary?.hasText),
      };

      const baseRecord: Omit<CapsuleRecord, 'displayCode'> = {
        id: capsuleId,
        lookupKind,
        encryption: {
          mode: encMode,
          saltB64: body.encryption?.saltB64,
          iterations: body.encryption?.iterations,
          proofHash: body.encryption?.proofHash,
        },
        lifecycle: {
          createdAt: now,
          expiresAt,
          maxViews,
          remainingViews: maxViews,
        },
        summary,
        payload: body.payload,
        blobs: blobCheck.blobs,
        revokeTokenHash,
        failedAttempts: 0,
      };

      if (lookupKind === 'custom') {
        const storageKey = await deriveCapsuleStorageKey('custom', customHash);
        const record: CapsuleRecord = { ...baseRecord };
        const reserved = await kv.setNx(storageKey, JSON.stringify(record), ttlSeconds);
        if (!reserved) {
          await releaseBlobsAndDelete(kv, blobs, blobCheck.blobs);
          return jsonResponse(409, {
            error: 'This custom key is already in use. Choose another key.',
          });
        }
        await updateBlobsLedgerExpiry(kv, blobCheck.blobs, expiresAt);
        return jsonResponse(201, {
          id: capsuleId,
          lookupKind: 'custom',
          lookupId: customHash,
          expiresAt,
          maxViews,
          remainingViews: maxViews,
          revokeToken,
          summary,
        });
      }

      // Auto-generated unambiguous 6-char code with collision retry
      let assignedCode: { normalized: string; display: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const candidate = generateUnambiguousCode();
        const storageKey = await deriveCapsuleStorageKey('auto', candidate.normalized);
        const record: CapsuleRecord = {
          ...baseRecord,
          displayCode: candidate.display,
        };
        const reserved = await kv.setNx(storageKey, JSON.stringify(record), ttlSeconds);
        if (reserved) {
          assignedCode = candidate;
          break;
        }
      }

      if (!assignedCode) {
        await releaseBlobsAndDelete(kv, blobs, blobCheck.blobs);
        return jsonResponse(503, { error: 'Unable to allocate a transfer code. Please retry.' });
      }

      await updateBlobsLedgerExpiry(kv, blobCheck.blobs, expiresAt);
      return jsonResponse(201, {
        id: capsuleId,
        lookupKind: 'auto',
        lookupId: assignedCode.normalized,
        code: assignedCode.normalized,
        displayCode: assignedCode.display,
        expiresAt,
        maxViews,
        remainingViews: maxViews,
        revokeToken,
        summary,
      });
    }

    // ------------------------------------------------------------------------
    // Quick Capsule: Acknowledge Burned Blob Download (Immediate Cleanup)
    // ------------------------------------------------------------------------
    const ackMatch = route.match(/^\/capsules\/([a-f0-9]{16,64})\/ack$/i);
    if (ackMatch && method === 'POST') {
      const capsuleId = ackMatch[1];
      const body = parseJsonBody<{ ackToken?: string }>(req.bodyText);
      const submitted = String(body?.ackToken || '');
      if (!submitted) {
        return jsonResponse(400, { error: 'Missing acknowledgement token.' });
      }
      const ackKey = `ab:ack:${capsuleId}`;
      const rawAck = await kv.get(ackKey);
      if (!rawAck) {
        return jsonResponse(200, { ok: true, alreadyPurged: true });
      }
      const parsed = JSON.parse(rawAck) as {
        tokenHash: string;
        blobs: CapsuleBlobRef[];
      };
      const submittedHash = await sha256Hex(submitted);
      if (!timingSafeEqual(submittedHash, parsed.tokenHash)) {
        return jsonResponse(403, { error: 'Invalid acknowledgement token.' });
      }
      await kv.del(ackKey);
      await releaseBlobsAndDelete(kv, blobs, parsed.blobs);
      return jsonResponse(200, { ok: true, purged: true });
    }

    // ------------------------------------------------------------------------
    // Quick Capsule: Preview / Claim / Status / Revoke
    // Route format: /capsules/:kind/:id/(preview|claim|status) or DELETE /capsules/:kind/:id
    // ------------------------------------------------------------------------
    const capActionMatch = route.match(
      /^\/capsules\/(auto|custom)\/([a-zA-Z0-9_-]{6,64})(?:\/(preview|claim|status))?$/
    );
    if (capActionMatch) {
      const kind = capActionMatch[1] as 'auto' | 'custom';
      const rawId = capActionMatch[2];
      const action = capActionMatch[3] || '';

      const identifier = kind === 'auto' ? normalizeAutoCode(rawId) : rawId.toLowerCase();
      if (kind === 'auto' && !isValidAutoCode(identifier)) {
        return jsonResponse(404, { error: 'Capsule not found or expired.' });
      }
      if (kind === 'custom' && !isHexString(identifier, 64, 64)) {
        return jsonResponse(400, { error: 'Invalid custom key identifier.' });
      }

      const storageKey = await deriveCapsuleStorageKey(kind, identifier);

      // --- Bot-Safe Read-Only Preview ---
      if (action === 'preview' && method === 'GET') {
        const rl = await checkRateLimit(kv, 'cap_lookup', req.clientIp, 20, 60);
        if (!rl.allowed) {
          return jsonResponse(
            429,
            { error: 'Too many lookup attempts. Please wait a minute.' },
            { 'Retry-After': String(rl.retryAfterSeconds) }
          );
        }
        const raw = await kv.get(storageKey);
        if (!raw) {
          return jsonResponse(404, { error: 'Capsule not found, expired, or already burned.' });
        }
        const rec = parseCapsule(raw);
        if (rec.lifecycle.expiresAt <= Date.now()) {
          await kv.del(storageKey);
          await releaseBlobsAndDelete(kv, blobs, rec.blobs);
          return jsonResponse(404, { error: 'This capsule has expired.' });
        }
        return jsonResponse(200, {
          id: rec.id,
          lookupKind: rec.lookupKind,
          displayCode: rec.displayCode,
          encryption: {
            mode: rec.encryption.mode,
            saltB64: rec.encryption.saltB64,
            iterations: rec.encryption.iterations,
          },
          lifecycle: rec.lifecycle,
          summary: rec.summary,
          failedAttempts: rec.failedAttempts,
          maxFailedAttempts: AIRBRIDGE_LIMITS.MAX_FAILED_ATTEMPTS,
        });
      }

      // --- Atomic Two-Step Claim / Reveal ---
      if (action === 'claim' && method === 'POST') {
        const rl = await checkRateLimit(kv, 'cap_claim', req.clientIp, 20, 60);
        if (!rl.allowed) {
          return jsonResponse(
            429,
            { error: 'Too many reveal attempts. Please wait a minute.' },
            { 'Retry-After': String(rl.retryAfterSeconds) }
          );
        }
        const body = parseJsonBody<{ proofHash?: string }>(req.bodyText);
        const submittedProofHash =
          typeof body?.proofHash === 'string' && body.proofHash.trim()
            ? body.proofHash.trim().toLowerCase()
            : null;

        const outcome = await kv.atomicClaimCapsule(
          storageKey,
          Date.now(),
          submittedProofHash,
          AIRBRIDGE_LIMITS.MAX_FAILED_ATTEMPTS
        );

        if (
          outcome.status === 'not_found' ||
          outcome.status === 'expired' ||
          outcome.status === 'burned'
        ) {
          return jsonResponse(404, {
            error: 'Capsule not found, expired, or already burned.',
          });
        }

        if (outcome.status === 'invalid_proof') {
          return jsonResponse(403, {
            error: `Incorrect ${kind === 'custom' ? 'passphrase' : 'PIN'}. ${outcome.remainingAttempts} ${
              outcome.remainingAttempts === 1 ? 'attempt' : 'attempts'
            } remaining before auto-purge.`,
            failedAttempts: outcome.failedAttempts,
            remainingAttempts: outcome.remainingAttempts,
          });
        }

        if (outcome.status === 'locked_purged') {
          await releaseBlobsAndDelete(kv, blobs, outcome.record.blobs);
          return jsonResponse(423, {
            error:
              'Too many failed attempts. This capsule has been locked and permanently destroyed.',
          });
        }

        const { record, burnedNow } = outcome;
        let ackToken: string | undefined;

        if (burnedNow && record.blobs.length > 0) {
          const graceExpiresAt = Date.now() + AIRBRIDGE_LIMITS.BURN_BLOB_GRACE_SECONDS * 1000;
          await updateBlobsLedgerExpiry(kv, record.blobs, graceExpiresAt);
          ackToken = randomTokenHex(20);
          const tokenHash = await sha256Hex(ackToken);
          await kv.set(
            `ab:ack:${record.id}`,
            JSON.stringify({ tokenHash, blobs: record.blobs }),
            AIRBRIDGE_LIMITS.BURN_BLOB_GRACE_SECONDS
          );
        }

        const downloads = await describeDownloads(blobs, record.blobs, req.originBase);

        return jsonResponse(200, {
          id: record.id,
          lookupKind: record.lookupKind,
          displayCode: record.displayCode,
          encryption: {
            mode: record.encryption.mode,
            saltB64: record.encryption.saltB64,
            iterations: record.encryption.iterations,
          },
          lifecycle: record.lifecycle,
          summary: record.summary,
          payload: record.payload,
          downloads,
          burnedNow,
          ackToken,
        });
      }

      // --- Sender Status Check ---
      if (action === 'status' && method === 'GET') {
        const revokeToken = getHeader(req, 'x-revoke-token');
        if (!revokeToken) {
          return jsonResponse(401, { error: 'Missing revoke token.' });
        }
        const raw = await kv.get(storageKey);
        if (!raw) {
          return jsonResponse(200, { active: false, status: 'gone' });
        }
        const rec = parseCapsule(raw);
        const hash = await sha256Hex(revokeToken);
        if (!timingSafeEqual(hash, rec.revokeTokenHash)) {
          return jsonResponse(403, { error: 'Invalid revoke token.' });
        }
        if (rec.lifecycle.expiresAt <= Date.now()) {
          await kv.del(storageKey);
          await releaseBlobsAndDelete(kv, blobs, rec.blobs);
          return jsonResponse(200, { active: false, status: 'expired' });
        }
        return jsonResponse(200, {
          active: true,
          status: 'live',
          expiresAt: rec.lifecycle.expiresAt,
          maxViews: rec.lifecycle.maxViews,
          remainingViews: rec.lifecycle.remainingViews,
          failedAttempts: rec.failedAttempts,
        });
      }

      // --- Sender Revoke / Delete Now ---
      if (action === '' && method === 'DELETE') {
        const revokeToken = getHeader(req, 'x-revoke-token');
        if (!revokeToken) {
          return jsonResponse(401, { error: 'Missing revoke token.' });
        }
        const raw = await kv.get(storageKey);
        if (!raw) {
          return jsonResponse(200, { ok: true, alreadyGone: true });
        }
        const rec = parseCapsule(raw);
        const hash = await sha256Hex(revokeToken);
        if (!timingSafeEqual(hash, rec.revokeTokenHash)) {
          return jsonResponse(403, { error: 'Invalid revoke token.' });
        }
        await kv.del(storageKey);
        await releaseBlobsAndDelete(kv, blobs, rec.blobs);
        return jsonResponse(200, { ok: true, revoked: true });
      }
    }

    // ------------------------------------------------------------------------
    // Private Stream Routes: /streams/:streamId/...
    // ------------------------------------------------------------------------
    const streamMatch = route.match(
      /^\/streams\/([a-f0-9]{24,64})(?:\/(items|presign)(?:\/([a-zA-Z0-9_-]{6,64})(?:\/(downloads))?)?)?$/i
    );
    if (streamMatch) {
      const streamId = streamMatch[1].toLowerCase();
      const resource = streamMatch[2] || '';
      const itemId = streamMatch[3] || '';
      const subAction = streamMatch[4] || '';
      const authToken = getHeader(req, 'x-stream-auth');

      // Presign file uploads for a Private Stream
      if (resource === 'presign' && !itemId && method === 'POST') {
        const rl = await checkRateLimit(kv, 'stream_presign', req.clientIp, 30, 600);
        if (!rl.allowed) {
          return jsonResponse(
            429,
            { error: 'Stream upload rate limit reached.' },
            { 'Retry-After': String(rl.retryAfterSeconds) }
          );
        }
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, true);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });

        const body = parseJsonBody<{ files?: unknown }>(req.bodyText);
        return await presignBatch(kv, blobs, `str/${streamId}/`, body?.files, req.originBase);
      }

      // List stream items
      if (resource === 'items' && !itemId && method === 'GET') {
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, false);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });
        if (!auth.meta) {
          return jsonResponse(200, {
            streamId,
            items: [],
            maxItems: AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS,
          });
        }

        const orderedIds = await kv.zrevrange(
          `ab:stream:${streamId}:order`,
          0,
          AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS + 20
        );
        if (orderedIds.length === 0) {
          return jsonResponse(200, {
            streamId,
            items: [],
            maxItems: AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS,
          });
        }

        const rawItems = await kv.hmget(`ab:stream:${streamId}:items`, orderedIds);
        const parsed: StreamItemRecord[] = [];
        for (const raw of rawItems) {
          if (raw) {
            try {
              parsed.push(JSON.parse(raw) as StreamItemRecord);
            } catch {
              // skip corrupt record
            }
          }
        }

        const active = await pruneExpiredStreamItems(kv, blobs, streamId, parsed);
        return jsonResponse(200, {
          streamId,
          items: active,
          maxItems: AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS,
        });
      }

      // Push new item into Private Stream
      if (resource === 'items' && !itemId && method === 'POST') {
        const rl = await checkRateLimit(kv, 'stream_push', req.clientIp, 40, 300);
        if (!rl.allowed) {
          return jsonResponse(
            429,
            { error: 'Too many stream pushes. Please wait a moment.' },
            { 'Retry-After': String(rl.retryAfterSeconds) }
          );
        }
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, true);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });

        const body = parseJsonBody<{
          pinned?: boolean;
          summary?: CapsuleSummary;
          payload?: EncryptedEnvelope;
          blobs?: CapsuleBlobRef[];
        }>(req.bodyText);

        if (!body || !isValidEnvelope(body.payload) || !body.payload.encrypted) {
          return jsonResponse(400, {
            error: 'Private Stream items must be end-to-end encrypted before upload.',
          });
        }
        if (body.payload.ciphertextB64.length > AIRBRIDGE_LIMITS.MAX_INLINE_PAYLOAD_BYTES) {
          return jsonResponse(413, { error: 'Inline encrypted payload is too large.' });
        }

        const blobCheck = sanitizeBlobs(body.blobs || [], `str/${streamId}/`);
        if (!blobCheck.ok) {
          return jsonResponse(400, { error: blobCheck.error });
        }

        const batch = await claimBatch(kv, `str/${streamId}/`, blobCheck.blobs);
        if (!batch.ok) return jsonResponse(400, { error: batch.error });
        blobCheck.blobs = batch.blobs;

        const now = Date.now();
        const pinned = Boolean(body.pinned);
        const expiresAt = pinned
          ? null
          : now + AIRBRIDGE_LIMITS.STREAM_DEFAULT_TTL_SECONDS * 1000;

        const newItemId = `${now.toString(36)}_${randomTokenHex(6)}`;
        const record: StreamItemRecord = {
          id: newItemId,
          streamId,
          createdAt: now,
          expiresAt,
          pinned,
          summary: {
            itemCount: Math.max(1, Math.trunc(Number(body.summary?.itemCount || 1))),
            fileCount: Math.max(0, Math.trunc(Number(body.summary?.fileCount || 0))),
            totalBytes: Math.max(
              blobCheck.totalBytes,
              Math.trunc(Number(body.summary?.totalBytes || blobCheck.totalBytes))
            ),
            hasText: Boolean(body.summary?.hasText),
          },
          payload: body.payload,
          blobs: blobCheck.blobs,
        };

        await kv.hset(`ab:stream:${streamId}:items`, newItemId, JSON.stringify(record));
        await kv.zadd(`ab:stream:${streamId}:order`, now, newItemId);
        await updateBlobsLedgerExpiry(kv, blobCheck.blobs, expiresAt);

        // Enforce MAX_STREAM_ITEMS (150) by evicting oldest unpinned items
        const count = await kv.zcard(`ab:stream:${streamId}:order`);
        if (count > AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS) {
          const allIds = await kv.zrevrange(`ab:stream:${streamId}:order`, 0, -1);
          const overflowCount = allIds.length - AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS;
          if (overflowCount > 0) {
            const oldestCandidates = allIds.slice(AIRBRIDGE_LIMITS.MAX_STREAM_ITEMS).reverse();
            const rawCandidates = await kv.hmget(`ab:stream:${streamId}:items`, oldestCandidates);
            let evicted = 0;
            for (let i = 0; i < oldestCandidates.length && evicted < overflowCount; i += 1) {
              const raw = rawCandidates[i];
              if (!raw) continue;
              const cand = JSON.parse(raw) as StreamItemRecord;
              if (!cand.pinned) {
                await kv.hdel(`ab:stream:${streamId}:items`, cand.id);
                await kv.zrem(`ab:stream:${streamId}:order`, cand.id);
                await releaseBlobsAndDelete(kv, blobs, cand.blobs);
                evicted += 1;
              }
            }
          }
        }

        return jsonResponse(201, { item: record });
      }

      // Generate fresh presigned GET URLs for a stream item's blobs
      if (resource === 'items' && itemId && subAction === 'downloads' && method === 'POST') {
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, false);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });
        const raw = await kv.hget(`ab:stream:${streamId}:items`, itemId);
        if (!raw) return jsonResponse(404, { error: 'Stream item not found.' });
        const item = JSON.parse(raw) as StreamItemRecord;
        const downloads = await describeDownloads(blobs, item.blobs, req.originBase);
        return jsonResponse(200, { downloads });
      }

      // Toggle Pin on a stream item (available to all users)
      if (resource === 'items' && itemId && !subAction && method === 'PATCH') {
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, false);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });
        const raw = await kv.hget(`ab:stream:${streamId}:items`, itemId);
        if (!raw) return jsonResponse(404, { error: 'Stream item not found.' });
        const body = parseJsonBody<{ pinned?: boolean }>(req.bodyText);
        if (!body || typeof body.pinned !== 'boolean') {
          return jsonResponse(400, { error: 'Expected { pinned: boolean }.' });
        }
        const item = JSON.parse(raw) as StreamItemRecord;
        item.pinned = body.pinned;
        item.expiresAt = body.pinned
          ? null
          : Date.now() + AIRBRIDGE_LIMITS.STREAM_DEFAULT_TTL_SECONDS * 1000;

        await kv.hset(`ab:stream:${streamId}:items`, itemId, JSON.stringify(item));
        await updateBlobsLedgerExpiry(kv, item.blobs, item.expiresAt);
        return jsonResponse(200, { item });
      }

      // Delete a stream item
      if (resource === 'items' && itemId && !subAction && method === 'DELETE') {
        const auth = await verifyOrInitStreamAuth(kv, streamId, authToken, false);
        if (!auth.ok) return jsonResponse(auth.status, { error: auth.error });
        const raw = await kv.hget(`ab:stream:${streamId}:items`, itemId);
        if (!raw) return jsonResponse(200, { ok: true, alreadyGone: true });
        const item = JSON.parse(raw) as StreamItemRecord;
        await kv.hdel(`ab:stream:${streamId}:items`, itemId);
        await kv.zrem(`ab:stream:${streamId}:order`, itemId);
        await releaseBlobsAndDelete(kv, blobs, item.blobs);
        return jsonResponse(200, { ok: true, deleted: true });
      }
    }

    // ------------------------------------------------------------------------
    // Zero-Knowledge 6-Digit One-Time Pairing (ECDH P-256 Handshake)
    // ------------------------------------------------------------------------
    if (route === '/pair' && method === 'POST') {
      const rl = await checkRateLimit(kv, 'pair_create', req.clientIp, 12, 300);
      if (!rl.allowed) {
        return jsonResponse(
          429,
          { error: 'Too many pairing sessions created. Please wait.' },
          { 'Retry-After': String(rl.retryAfterSeconds) }
        );
      }
      const body = parseJsonBody<{ initiatorPubKeyJwk?: Record<string, unknown> }>(req.bodyText);
      if (!body?.initiatorPubKeyJwk || typeof body.initiatorPubKeyJwk !== 'object') {
        return jsonResponse(400, { error: 'Missing initiator ECDH public key.' });
      }

      const initiatorToken = randomTokenHex(20);
      const initiatorTokenHash = await sha256Hex(initiatorToken);
      const now = Date.now();
      const expiresAt = now + AIRBRIDGE_LIMITS.PAIRING_TTL_SECONDS * 1000;

      let code: string | null = null;
      for (let i = 0; i < 6; i += 1) {
        const candidate = generateSixDigitCode();
        const ticket: PairingTicketRecord = {
          code: candidate,
          initiatorTokenHash,
          initiatorPubKeyJwk: body.initiatorPubKeyJwk,
          status: 'waiting',
          createdAt: now,
          expiresAt,
          attempts: 0,
        };
        const reserved = await kv.setNx(
          `ab:pair:${candidate}`,
          JSON.stringify(ticket),
          AIRBRIDGE_LIMITS.PAIRING_TTL_SECONDS
        );
        if (reserved) {
          code = candidate;
          break;
        }
      }

      if (!code) {
        return jsonResponse(503, { error: 'Could not allocate pairing code. Please retry.' });
      }

      return jsonResponse(201, {
        code,
        displayCode: `${code.slice(0, 3)}-${code.slice(3, 6)}`,
        initiatorToken,
        expiresAt,
      });
    }

    const pairMatch = route.match(/^\/pair\/([0-9-]{6,7})(?:\/(join|approve|consume))?$/);
    if (pairMatch) {
      const code = pairMatch[1].replace(/\D/g, '');
      const action = pairMatch[2] || '';
      if (code.length !== 6) {
        return jsonResponse(400, { error: 'Pairing code must be 6 digits.' });
      }
      const pairKey = `ab:pair:${code}`;

      if (action === '' && method === 'GET') {
        const rl = await checkRateLimit(kv, 'pair_poll', req.clientIp, 90, 60);
        if (!rl.allowed) {
          return jsonResponse(429, { error: 'Pairing poll limit exceeded.' });
        }
        const raw = await kv.get(pairKey);
        if (!raw) {
          return jsonResponse(404, { error: 'Pairing code not found or expired.' });
        }
        const ticket = JSON.parse(raw) as PairingTicketRecord;
        const initToken = getHeader(req, 'x-pair-initiator-token');
        const isInitiator =
          Boolean(initToken) &&
          timingSafeEqual(await sha256Hex(initToken), ticket.initiatorTokenHash);

        if (isInitiator) {
          return jsonResponse(200, {
            code: ticket.code,
            status: ticket.status,
            responderPubKeyJwk: ticket.responderPubKeyJwk,
            expiresAt: ticket.expiresAt,
          });
        }
        return jsonResponse(200, {
          code: ticket.code,
          status: ticket.status,
          initiatorPubKeyJwk: ticket.initiatorPubKeyJwk,
          encryptedSecret: ticket.status === 'ready' ? ticket.encryptedSecret : undefined,
          expiresAt: ticket.expiresAt,
        });
      }

      if (action === 'join' && method === 'POST') {
        const rl = await checkRateLimit(kv, 'pair_join', req.clientIp, 8, 300);
        if (!rl.allowed) {
          return jsonResponse(
            429,
            { error: 'Too many pairing attempts. Please wait a few minutes.' },
            { 'Retry-After': String(rl.retryAfterSeconds) }
          );
        }
        const raw = await kv.get(pairKey);
        if (!raw) {
          return jsonResponse(404, { error: 'Pairing code not found or expired.' });
        }
        const ticket = JSON.parse(raw) as PairingTicketRecord;
        if (ticket.status !== 'waiting') {
          return jsonResponse(409, { error: 'This pairing code has already been claimed.' });
        }
        const body = parseJsonBody<{ responderPubKeyJwk?: Record<string, unknown> }>(req.bodyText);
        if (!body?.responderPubKeyJwk || typeof body.responderPubKeyJwk !== 'object') {
          return jsonResponse(400, { error: 'Missing responder ECDH public key.' });
        }
        ticket.responderPubKeyJwk = body.responderPubKeyJwk;
        ticket.status = 'handshake';
        const ttl = Math.max(10, Math.ceil((ticket.expiresAt - Date.now()) / 1000));
        await kv.set(pairKey, JSON.stringify(ticket), ttl);
        return jsonResponse(200, {
          ok: true,
          status: ticket.status,
          initiatorPubKeyJwk: ticket.initiatorPubKeyJwk,
          expiresAt: ticket.expiresAt,
        });
      }

      if (action === 'approve' && method === 'POST') {
        const initToken = getHeader(req, 'x-pair-initiator-token');
        if (!initToken) {
          return jsonResponse(401, { error: 'Missing initiator token.' });
        }
        const raw = await kv.get(pairKey);
        if (!raw) {
          return jsonResponse(404, { error: 'Pairing session expired.' });
        }
        const ticket = JSON.parse(raw) as PairingTicketRecord;
        if (!timingSafeEqual(await sha256Hex(initToken), ticket.initiatorTokenHash)) {
          return jsonResponse(403, { error: 'Invalid initiator token.' });
        }
        const body = parseJsonBody<{ encryptedSecret?: EncryptedEnvelope }>(req.bodyText);
        if (!isValidEnvelope(body?.encryptedSecret) || !body.encryptedSecret.encrypted) {
          return jsonResponse(400, { error: 'Missing encrypted pairing payload.' });
        }
        ticket.encryptedSecret = body.encryptedSecret;
        ticket.status = 'ready';
        const ttl = Math.max(15, Math.ceil((ticket.expiresAt - Date.now()) / 1000));
        await kv.set(pairKey, JSON.stringify(ticket), ttl);
        return jsonResponse(200, { ok: true, status: 'ready' });
      }

      if (action === 'consume' && method === 'POST') {
        await kv.del(pairKey);
        return jsonResponse(200, { ok: true, consumed: true });
      }
    }

    return jsonResponse(404, {
      error: `Unknown AirBridge endpoint: ${method} ${route}`,
      code: 'AIRBRIDGE_NOT_FOUND',
    });
  } catch (err) {
    console.error('[AirBridge Handler Error]', {
      method,
      route,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    return jsonResponse(500, {
      error: err instanceof Error ? err.message : 'Unexpected AirBridge server error.',
      code: 'AIRBRIDGE_HANDLER_ERROR',
    });
  }
}
