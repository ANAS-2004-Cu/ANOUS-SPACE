import { getHeader, jsonResponse } from '../http.js';
import { getActiveStorageBytes, getMaxStorageCapBytes } from '../storage/index.js';
import { AIRBRIDGE_LIMITS } from '../types.js';
import { type RouteHandler } from './context.js';

/** Health report, plus the blob endpoint that only exists with the in-memory dev store. */
export const handleSystemRoutes: RouteHandler = async ({ req, method, route, kv, blobs }) => {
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

  return null;
};
