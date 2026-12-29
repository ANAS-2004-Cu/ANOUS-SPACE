import {
  deriveCapsuleStorageKey,
  generateUnambiguousCode,
  isValidAutoCode,
  normalizeAutoCode,
  randomTokenHex,
  sha256Hex,
  timingSafeEqual,
} from '../cryptoServer.js';
import { getHeader, jsonResponse, parseJsonBody } from '../http.js';
import { checkRateLimit } from '../rateLimit.js';
import { releaseBlobsAndDelete, updateBlobsLedgerExpiry } from '../storage/index.js';
import {
  AIRBRIDGE_LIMITS,
  type CapsuleBlobRef,
  type CapsuleRecord,
  type CapsuleSummary,
  type EncryptedEnvelope,
  type EncryptionMode,
  type RetrievalLimit,
  TTL_PRESET_SECONDS,
  type TtlPreset,
} from '../types.js';
import { claimBatch, describeDownloads, presignBatch } from '../uploads.js';
import { isHexString, isValidEnvelope, parseCapsule, sanitizeBlobs } from '../validation.js';
import { type RouteHandler } from './context.js';

/** Quick Capsule: availability check, presign, create, preview, claim, status, revoke. */
export const handleCapsuleRoutes: RouteHandler = async ({ req, method, route, kv, blobs }) => {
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

  return null;
};
