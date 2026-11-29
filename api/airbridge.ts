import { handleAirBridgeRequest } from './_airbridge/handler.js';

declare const Buffer:
  | {
      from(data: ArrayBuffer | Uint8Array): Uint8Array;
      isBuffer(obj: unknown): obj is Uint8Array;
    }
  | undefined;

interface ApiRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  readableEnded?: boolean;
  on?: (event: string, listener: (chunk?: unknown) => void) => void;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): {
    end(): void;
    json(payload: unknown): void;
    send(payload: unknown): void;
  };
}

function firstHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  key: string
): string | undefined {
  if (!headers) return undefined;
  const val = headers[key] ?? headers[key.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return val;
}

function extractClientIp(
  headers: Record<string, string | string[] | undefined> | undefined
): string {
  const fwd = firstHeader(headers, 'x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return firstHeader(headers, 'x-real-ip') || 'unknown';
}

function resolveOriginBase(
  headers: Record<string, string | string[] | undefined> | undefined
): string {
  const rawHost = firstHeader(headers, 'x-forwarded-host') || firstHeader(headers, 'host') || 'localhost';
  const host = rawHost.split(',')[0]?.trim() || 'localhost';
  const rawProto = firstHeader(headers, 'x-forwarded-proto') || 'https';
  const proto = rawProto.split(',')[0]?.trim().toLowerCase() === 'http' ? 'http' : 'https';
  return `${proto}://${host}`;
}

function resolveRouteAndQuery(
  req: ApiRequest,
  originBase: string
): { route: string; query: URLSearchParams } {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(req.url || '/', originBase);
  } catch {
    parsedUrl = new URL('/', 'https://localhost');
  }

  const mergedQuery = new URLSearchParams(parsedUrl.searchParams);
  if (req.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      if (k === 'route') continue;
      if (!mergedQuery.has(k) && v !== undefined) {
        if (Array.isArray(v)) {
          for (const item of v) mergedQuery.append(k, String(item));
        } else {
          mergedQuery.set(k, String(v));
        }
      }
    }
  }

  // Extract rewritten route from req.query.route (string or string[]) or URL ?route=...
  let rawRoute = '';
  const queryRoute = req.query?.route;
  if (Array.isArray(queryRoute) && queryRoute.length > 0) {
    rawRoute = queryRoute.map((seg) => String(seg)).join('/');
  } else if (typeof queryRoute === 'string' && queryRoute.trim().length > 0) {
    rawRoute = queryRoute;
  } else {
    const urlRoutes = parsedUrl.searchParams.getAll('route').filter(Boolean);
    if (urlRoutes.length > 0) {
      rawRoute = urlRoutes.join('/');
    }
  }

  mergedQuery.delete('route');

  let route = '/';
  if (rawRoute) {
    const decoded = rawRoute.includes('%2F') || rawRoute.includes('%2f')
      ? decodeURIComponent(rawRoute)
      : rawRoute;
    route = decoded.startsWith('/') ? decoded : `/${decoded}`;
  } else if (parsedUrl.pathname.startsWith('/api/airbridge')) {
    route = parsedUrl.pathname.slice('/api/airbridge'.length) || '/';
  }

  return { route, query: mergedQuery };
}

function readUnreadStream(req: ApiRequest): Promise<Uint8Array> {
  return new Promise((resolve) => {
    if (!req.on || req.readableEnded) {
      resolve(new Uint8Array(0));
      return;
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      resolve(merged);
    };
    const timer = globalThis.setTimeout(finish, 3000);
    req.on('data', (chunk: unknown) => {
      const bytes =
        chunk instanceof Uint8Array ? chunk : new TextEncoder().encode(String(chunk ?? ''));
      chunks.push(bytes);
      total += bytes.length;
    });
    req.on('end', () => {
      globalThis.clearTimeout(timer);
      finish();
    });
    req.on('error', () => {
      globalThis.clearTimeout(timer);
      finish();
    });
  });
}

async function resolveBody(
  req: ApiRequest,
  isBinary: boolean
): Promise<{ bodyText: string; bodyBytes?: Uint8Array }> {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { bodyText: '' };
  }

  if (req.body instanceof Uint8Array || (Buffer && Buffer.isBuffer(req.body))) {
    const bytes = req.body instanceof Uint8Array ? req.body : new Uint8Array(req.body);
    return {
      bodyText: isBinary ? '' : new TextDecoder().decode(bytes),
      bodyBytes: bytes,
    };
  }

  if (typeof req.body === 'string') {
    return {
      bodyText: req.body,
      bodyBytes: isBinary ? new TextEncoder().encode(req.body) : undefined,
    };
  }

  if (req.body !== undefined && req.body !== null) {
    return { bodyText: JSON.stringify(req.body) };
  }

  // Fallback only if runtime did not pre-parse req.body and stream is still unread
  if (!req.readableEnded && typeof req.on === 'function') {
    const bytes = await readUnreadStream(req);
    if (bytes.byteLength > 0) {
      return {
        bodyText: isBinary ? '' : new TextDecoder().decode(bytes),
        bodyBytes: bytes,
      };
    }
  }

  return { bodyText: '' };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Revoke-Token, X-Stream-Auth, X-Pair-Initiator-Token, X-Relay-Token'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const originBase = resolveOriginBase(req.headers);
    const { route, query } = resolveRouteAndQuery(req, originBase);

    const flatHeaders: Record<string, string | undefined> = {};
    if (req.headers) {
      for (const [k, v] of Object.entries(req.headers)) {
        flatHeaders[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
      }
    }

    const isBinary =
      route === '/blobs/relay' ||
      route === '/_dev_blob' ||
      (flatHeaders['content-type'] || '').startsWith('application/octet-stream');
    const { bodyText, bodyBytes } = await resolveBody(req, isBinary);

    const result = await handleAirBridgeRequest({
      method: req.method || 'GET',
      route,
      query,
      headers: flatHeaders,
      bodyText,
      bodyBytes,
      clientIp: extractClientIp(req.headers),
      originBase,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }

    if (result.bytes !== undefined) {
      res
        .status(result.status)
        .send(typeof Buffer !== 'undefined' ? Buffer.from(result.bytes) : result.bytes);
      return;
    }

    if (result.json !== undefined) {
      res.status(result.status).json(result.json);
      return;
    }

    res.status(result.status).end();
  } catch (err) {
    console.error('[AirBridge API Fatal]', {
      method: req.method,
      url: req.url,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AirBridge server encountered an unexpected error.',
      code: 'AIRBRIDGE_INTERNAL_ERROR',
    });
  }
}
