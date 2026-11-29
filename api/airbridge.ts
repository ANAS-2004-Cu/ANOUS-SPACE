import { handleAirBridgeRequest } from './_airbridge/handler';

declare const Buffer: { from(data: ArrayBuffer | Uint8Array): unknown } | undefined;

interface ApiRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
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

function extractClientIp(headers: Record<string, string | string[] | undefined> | undefined): string {
  const fwd = firstHeader(headers, 'x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return firstHeader(headers, 'x-real-ip') || 'unknown';
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Revoke-Token, X-Stream-Auth, X-Pair-Initiator-Token'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const host = firstHeader(req.headers, 'host') || 'localhost';
  const proto = firstHeader(req.headers, 'x-forwarded-proto') || 'https';
  const originBase = `${proto}://${host}`;

  const parsedUrl = new URL(req.url || '/', originBase);
  const rawRouteParam = parsedUrl.searchParams.get('route');
  let route = '/';

  if (rawRouteParam) {
    route = rawRouteParam.startsWith('/') ? rawRouteParam : `/${rawRouteParam}`;
  } else if (parsedUrl.pathname.startsWith('/api/airbridge')) {
    route = parsedUrl.pathname.slice('/api/airbridge'.length) || '/';
  }

  const flatHeaders: Record<string, string | undefined> = {};
  if (req.headers) {
    for (const [k, v] of Object.entries(req.headers)) {
      flatHeaders[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
    }
  }

  let bodyText = '';
  if (typeof req.body === 'string') {
    bodyText = req.body;
  } else if (req.body !== undefined && req.body !== null) {
    bodyText = JSON.stringify(req.body);
  }

  const result = await handleAirBridgeRequest({
    method: req.method || 'GET',
    route,
    query: parsedUrl.searchParams,
    headers: flatHeaders,
    bodyText,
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
}
