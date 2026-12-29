declare const process: { env: Record<string, string | undefined> };

const UNAMBIGUOUS_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 32 chars (no 0/O/1/I/L)
const encoder = new TextEncoder();

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(input));
  return toHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toHex(new Uint8Array(sig));
}

export function randomTokenHex(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export function generateUnambiguousCode(): { normalized: string; display: string } {
  const len = UNAMBIGUOUS_ALPHABET.length; // 31 chars
  const maxUnbiased = Math.floor(256 / len) * len; // 248
  let chars = '';
  while (chars.length < 6) {
    const bytes = new Uint8Array(12);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length && chars.length < 6; i += 1) {
      if (bytes[i] < maxUnbiased) {
        chars += UNAMBIGUOUS_ALPHABET[bytes[i] % len];
      }
    }
  }
  return {
    normalized: chars,
    display: `${chars.slice(0, 3)}-${chars.slice(3, 6)}`,
  };
}

export function generateSixDigitCode(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return String(value % 1_000_000).padStart(6, '0');
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeAutoCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidAutoCode(normalized: string): boolean {
  if (normalized.length !== 6) return false;
  for (let i = 0; i < normalized.length; i += 1) {
    if (!UNAMBIGUOUS_ALPHABET.includes(normalized[i])) return false;
  }
  return true;
}

export function getServerPepper(): string {
  return (
    process.env.SERVER_PEPPER ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    'anous-airbridge-local-dev-pepper'
  );
}

export async function deriveCapsuleStorageKey(
  kind: 'auto' | 'custom',
  identifier: string
): Promise<string> {
  if (kind === 'auto') {
    return `ab:cap:auto:${normalizeAutoCode(identifier)}`;
  }
  const peppered = await hmacSha256Hex(getServerPepper(), `custom:${identifier}`);
  return `ab:cap:custom:${peppered}`;
}

export type RelayOperation = 'put' | 'get';

export async function createRelayToken(
  operation: RelayOperation,
  objectKey: string,
  maxBytes: number,
  ttlSeconds: number
): Promise<string> {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const payload = JSON.stringify({
    o: operation,
    k: objectKey,
    s: Math.trunc(maxBytes),
    e: expiresAt,
  });
  const encoded = btoa(payload).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sig = await hmacSha256Hex(getServerPepper(), `airbridge:relay:v2:${encoded}`);
  return `${encoded}.${sig}`;
}

export async function verifyRelayToken(
  token: string,
  operation: RelayOperation
): Promise<{ ok: true; objectKey: string; maxBytes: number } | { ok: false; error: string }> {
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) {
    return { ok: false, error: 'Malformed relay token.' };
  }
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = await hmacSha256Hex(getServerPepper(), `airbridge:relay:v2:${encoded}`);
  if (!timingSafeEqual(sig, expected)) {
    return { ok: false, error: 'Invalid relay token signature.' };
  }
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = atob(padded + '='.repeat(padLen));
    const parsed = JSON.parse(raw) as { o?: string; k?: string; s?: number; e?: number };
    if (!parsed.k || typeof parsed.s !== 'number' || typeof parsed.e !== 'number') {
      return { ok: false, error: 'Corrupt relay token.' };
    }
    if (parsed.o !== operation) {
      return { ok: false, error: 'Relay token not valid for this operation.' };
    }
    if (parsed.e <= Date.now()) {
      return { ok: false, error: 'Relay token expired. Please retry.' };
    }
    if (parsed.k.includes('..') || (!parsed.k.startsWith('cap/') && !parsed.k.startsWith('str/'))) {
      return { ok: false, error: 'Invalid relay object key scope.' };
    }
    return { ok: true, objectKey: parsed.k, maxBytes: parsed.s };
  } catch {
    return { ok: false, error: 'Unable to parse relay token.' };
  }
}
