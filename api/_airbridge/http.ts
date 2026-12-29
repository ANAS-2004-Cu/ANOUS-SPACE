import { type AirBridgeHttpRequest, type AirBridgeHttpResponse } from './types.js';

export function jsonResponse(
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

export function parseJsonBody<T>(raw: string): T | null {
  try {
    if (!raw || !raw.trim()) return {} as T;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getHeader(req: AirBridgeHttpRequest, name: string): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(req.headers)) {
    if (k.toLowerCase() === lower && typeof v === 'string') {
      return v.trim();
    }
  }
  return '';
}

export function normalizeRoute(rawRoute: string): string {
  let r = (rawRoute || '/').trim();
  const qIdx = r.indexOf('?');
  if (qIdx !== -1) r = r.slice(0, qIdx);
  if (!r.startsWith('/')) r = `/${r}`;
  if (r.length > 1 && r.endsWith('/')) r = r.slice(0, -1);
  return r;
}
