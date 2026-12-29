import { randomTokenHex, sha256Hex, timingSafeEqual } from '../cryptoServer.js';
import { getHeader, jsonResponse, parseJsonBody } from '../http.js';
import { checkRateLimit } from '../rateLimit.js';
import {
  type AirBridgeBlobStore,
  type AirBridgeKvStore,
  releaseBlobsAndDelete,
  updateBlobsLedgerExpiry,
} from '../storage/index.js';
import {
  AIRBRIDGE_LIMITS,
  type CapsuleBlobRef,
  type CapsuleSummary,
  type EncryptedEnvelope,
  type StreamItemRecord,
  type StreamMetaRecord,
} from '../types.js';
import { claimBatch, describeDownloads, presignBatch } from '../uploads.js';
import { isHexString, isValidEnvelope, sanitizeBlobs } from '../validation.js';
import { type RouteHandler } from './context.js';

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

/** Private Stream: items, pinning, deletion and file transfer for linked devices. */
export const handleStreamRoutes: RouteHandler = async ({ req, method, route, kv, blobs }) => {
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

  return null;
};
