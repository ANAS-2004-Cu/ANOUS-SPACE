import { verifyRelayToken } from '../cryptoServer.js';
import { getHeader, jsonResponse } from '../http.js';
import { checkRateLimit } from '../rateLimit.js';
import { AIRBRIDGE_LIMITS } from '../types.js';
import { type RouteHandler } from './context.js';

/** Proxies file chunks through this function when the browser cannot reach object storage. */
export const handleRelayRoutes: RouteHandler = async ({ req, method, route, kv, blobs }) => {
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

  return null;
};
