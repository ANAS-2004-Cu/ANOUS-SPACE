import { AwsClient } from 'aws4fetch';
import { AIRBRIDGE_LIMITS, type CapsuleRecord } from './types.js';

declare const process: { env: Record<string, string | undefined> };

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

export type AtomicClaimOutcome =
  | { status: 'not_found' }
  | { status: 'expired' }
  | { status: 'burned' }
  | { status: 'locked_purged'; record: CapsuleRecord }
  | { status: 'invalid_proof'; failedAttempts: number; remainingAttempts: number }
  | { status: 'ok'; record: CapsuleRecord; burnedNow: boolean };

export interface AirBridgeKvStore {
  readonly mode: 'upstash' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  setNx(key: string, value: string, ttlSeconds?: number): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  exists(key: string): Promise<boolean>;
  ttl(key: string): Promise<number>;
  incrWithExpiry(key: string, windowSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrem(key: string, ...members: string[]): Promise<number>;
  zrangeByScore(key: string, min: number | '-inf', max: number | '+inf'): Promise<string[]>;
  zrevrange(key: string, start: number, stop: number): Promise<string[]>;
  zcard(key: string): Promise<number>;
  hset(key: string, field: string, value: string): Promise<void>;
  hget(key: string, field: string): Promise<string | null>;
  hdel(key: string, ...fields: string[]): Promise<void>;
  hmget(key: string, fields: string[]): Promise<(string | null)[]>;
  incrBy(key: string, delta: number): Promise<number>;
  atomicClaimCapsule(
    key: string,
    nowMs: number,
    submittedProofHash: string | null,
    maxFailedAttempts: number
  ): Promise<AtomicClaimOutcome>;
}

export interface AirBridgeBlobStore {
  readonly mode: 's3' | 'dev-memory';
  presignPut(objectKey: string, sizeBytes: number, originBase: string, expiresSeconds?: number): Promise<{
    url: string;
    method: 'PUT';
    headers: Record<string, string>;
  }>;
  presignGet(objectKey: string, originBase: string, expiresSeconds?: number): Promise<string>;
  putObject(objectKey: string, bytes: Uint8Array, contentType?: string): Promise<void>;
  getObject(objectKey: string): Promise<Uint8Array | null>;
  deleteObjects(objectKeys: string[]): Promise<void>;
  ensureBucketCors(kv: AirBridgeKvStore): Promise<void>;
  // Dev-only hooks used by /api/airbridge/_dev_blob/*
  devPut?(objectKey: string, bytes: Uint8Array, contentType: string): void;
  devGet?(objectKey: string): { bytes: Uint8Array; contentType: string } | null;
}

// ============================================================================
// Atomic Claim Lua Script for Upstash Redis
// ============================================================================
const CLAIM_CAPSULE_LUA = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])
local submittedProof = ARGV[2]
local maxFails = tonumber(ARGV[3])

local raw = redis.call('GET', key)
if not raw then
  return cjson.encode({ status = 'not_found' })
end

local rec = cjson.decode(raw)
if rec.lifecycle and rec.lifecycle.expiresAt and tonumber(rec.lifecycle.expiresAt) <= nowMs then
  redis.call('DEL', key)
  return cjson.encode({ status = 'expired' })
end

if rec.lifecycle and rec.lifecycle.remainingViews ~= cjson.null and rec.lifecycle.remainingViews ~= nil then
  if tonumber(rec.lifecycle.remainingViews) <= 0 then
    redis.call('DEL', key)
    return cjson.encode({ status = 'burned' })
  end
end

if rec.encryption and rec.encryption.proofHash and rec.encryption.proofHash ~= cjson.null and rec.encryption.proofHash ~= '' then
  if submittedProof ~= rec.encryption.proofHash then
    local fails = (tonumber(rec.failedAttempts) or 0) + 1
    rec.failedAttempts = fails
    if fails >= maxFails then
      redis.call('DEL', key)
      return cjson.encode({ status = 'locked_purged', record = rec })
    else
      local ttl = redis.call('TTL', key)
      if ttl and ttl > 0 then
        redis.call('SET', key, cjson.encode(rec), 'EX', ttl)
      else
        redis.call('SET', key, cjson.encode(rec))
      end
      return cjson.encode({ status = 'invalid_proof', failedAttempts = fails, remainingAttempts = maxFails - fails })
    end
  end
end

local burnedNow = false
if rec.lifecycle and rec.lifecycle.remainingViews ~= cjson.null and rec.lifecycle.remainingViews ~= nil then
  local nextViews = tonumber(rec.lifecycle.remainingViews) - 1
  rec.lifecycle.remainingViews = nextViews
  if nextViews <= 0 then
    burnedNow = true
    redis.call('DEL', key)
  else
    local ttl = redis.call('TTL', key)
    if ttl and ttl > 0 then
      redis.call('SET', key, cjson.encode(rec), 'EX', ttl)
    else
      redis.call('SET', key, cjson.encode(rec))
    end
  end
end

return cjson.encode({ status = 'ok', record = rec, burnedNow = burnedNow })
`;

// ============================================================================
// Upstash Redis REST Implementation
// ============================================================================
class UpstashKvStore implements AirBridgeKvStore {
  readonly mode = 'upstash' as const;
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(url: string, token: string) {
    const cleaned = url.trim().replace(/\/+$/, '');
    this.baseUrl = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    this.token = token.trim();
  }

  private async cmd<T = unknown>(args: (string | number)[]): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(args),
      });
    } catch (err) {
      throw new Error(
        `Upstash Redis connection failed: ${err instanceof Error ? err.message : 'network error'}`
      );
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Upstash Redis HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) {
      throw new Error(`Upstash Redis command error: ${data.error}`);
    }
    return data.result as T;
  }

  async get(key: string): Promise<string | null> {
    const res = await this.cmd<string | null>(['GET', key]);
    return res ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds && ttlSeconds > 0) {
      await this.cmd(['SET', key, value, 'EX', Math.ceil(ttlSeconds)]);
    } else {
      await this.cmd(['SET', key, value]);
    }
  }

  async setNx(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
    const args: (string | number)[] = ['SET', key, value, 'NX'];
    if (ttlSeconds && ttlSeconds > 0) {
      args.push('EX', Math.ceil(ttlSeconds));
    }
    const res = await this.cmd<string | null>(args);
    return res === 'OK';
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.cmd(['DEL', ...keys]);
  }

  async exists(key: string): Promise<boolean> {
    const res = await this.cmd<number>(['EXISTS', key]);
    return Number(res) > 0;
  }

  async ttl(key: string): Promise<number> {
    const res = await this.cmd<number>(['TTL', key]);
    return Number(res);
  }

  async incrWithExpiry(
    key: string,
    windowSeconds: number
  ): Promise<{ count: number; ttlSeconds: number }> {
    const lua = `
      local c = redis.call('INCR', KEYS[1])
      if c == 1 then
        redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
      end
      local t = redis.call('TTL', KEYS[1])
      return { c, t }
    `;
    const res = await this.cmd<[number, number]>([
      'EVAL',
      lua,
      '1',
      key,
      String(Math.ceil(windowSeconds)),
    ]);
    return {
      count: Number(res?.[0] ?? 1),
      ttlSeconds: Number(res?.[1] ?? windowSeconds),
    };
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    await this.cmd(['ZADD', key, String(score), member]);
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    if (members.length === 0) return 0;
    return Number(await this.cmd<number>(['ZREM', key, ...members]));
  }

  async zrangeByScore(
    key: string,
    min: number | '-inf',
    max: number | '+inf'
  ): Promise<string[]> {
    const res = await this.cmd<string[] | null>(['ZRANGEBYSCORE', key, String(min), String(max)]);
    return Array.isArray(res) ? res : [];
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const res = await this.cmd<string[] | null>(['ZREVRANGE', key, start, stop]);
    return Array.isArray(res) ? res : [];
  }

  async zcard(key: string): Promise<number> {
    const res = await this.cmd<number>(['ZCARD', key]);
    return Number(res ?? 0);
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    await this.cmd(['HSET', key, field, value]);
  }

  async hget(key: string, field: string): Promise<string | null> {
    const res = await this.cmd<string | null>(['HGET', key, field]);
    return res ?? null;
  }

  async hdel(key: string, ...fields: string[]): Promise<void> {
    if (fields.length === 0) return;
    await this.cmd(['HDEL', key, ...fields]);
  }

  async hmget(key: string, fields: string[]): Promise<(string | null)[]> {
    if (fields.length === 0) return [];
    const res = await this.cmd<(string | null)[]>(['HMGET', key, ...fields]);
    return Array.isArray(res) ? res.map((v) => v ?? null) : fields.map(() => null);
  }

  async incrBy(key: string, delta: number): Promise<number> {
    const lua = `
      local nextVal = redis.call('INCRBY', KEYS[1], tonumber(ARGV[1]))
      if nextVal < 0 then
        redis.call('SET', KEYS[1], 0)
        return 0
      end
      return nextVal
    `;
    const res = await this.cmd<number>(['EVAL', lua, '1', key, String(Math.trunc(delta))]);
    return Number(res ?? 0);
  }

  async atomicClaimCapsule(
    key: string,
    nowMs: number,
    submittedProofHash: string | null,
    maxFailedAttempts: number
  ): Promise<AtomicClaimOutcome> {
    const raw = await this.cmd<string>([
      'EVAL',
      CLAIM_CAPSULE_LUA,
      '1',
      key,
      String(nowMs),
      submittedProofHash || '',
      String(maxFailedAttempts),
    ]);
    const outcome = JSON.parse(raw) as AtomicClaimOutcome;
    // Lua cjson encodes an empty array [] as an empty object {}; normalize back to []
    if ((outcome.status === 'ok' || outcome.status === 'locked_purged') && outcome.record) {
      if (!Array.isArray(outcome.record.blobs)) {
        outcome.record.blobs = [];
      }
    }
    return outcome;
  }
}

// ============================================================================
// In-Memory Local Dev KV Implementation (Zero-Config Vite Dev Mode)
// ============================================================================
interface MemValue {
  value: string;
  expiresAt: number | null;
}

class MemoryKvStore implements AirBridgeKvStore {
  readonly mode = 'memory' as const;
  private strings = new Map<string, MemValue>();
  private zsets = new Map<string, Map<string, number>>();
  private hashes = new Map<string, Map<string, string>>();

  private getValid(key: string): MemValue | null {
    const entry = this.strings.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.strings.delete(key);
      return null;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.getValid(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.strings.set(key, { value, expiresAt });
  }

  async setNx(key: string, value: string, ttlSeconds?: number): Promise<boolean> {
    if (this.getValid(key) !== null) return false;
    await this.set(key, value, ttlSeconds);
    return true;
  }

  async del(...keys: string[]): Promise<void> {
    for (const key of keys) {
      this.strings.delete(key);
      this.zsets.delete(key);
      this.hashes.delete(key);
    }
  }

  async exists(key: string): Promise<boolean> {
    return this.getValid(key) !== null;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.getValid(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
  }

  async incrWithExpiry(
    key: string,
    windowSeconds: number
  ): Promise<{ count: number; ttlSeconds: number }> {
    const existing = this.getValid(key);
    if (!existing) {
      const expiresAt = Date.now() + windowSeconds * 1000;
      this.strings.set(key, { value: '1', expiresAt });
      return { count: 1, ttlSeconds: windowSeconds };
    }
    const next = Number(existing.value || '0') + 1;
    existing.value = String(next);
    const remaining =
      existing.expiresAt !== null ? Math.max(1, Math.ceil((existing.expiresAt - Date.now()) / 1000)) : windowSeconds;
    return { count: next, ttlSeconds: remaining };
  }

  async zadd(key: string, score: number, member: string): Promise<void> {
    let z = this.zsets.get(key);
    if (!z) {
      z = new Map<string, number>();
      this.zsets.set(key, z);
    }
    z.set(member, score);
  }

  async zrem(key: string, ...members: string[]): Promise<number> {
    const z = this.zsets.get(key);
    if (!z) return 0;
    return members.filter((m) => z.delete(m)).length;
  }

  async zrangeByScore(
    key: string,
    min: number | '-inf',
    max: number | '+inf'
  ): Promise<string[]> {
    const z = this.zsets.get(key);
    if (!z) return [];
    const minNum = min === '-inf' ? Number.NEGATIVE_INFINITY : min;
    const maxNum = max === '+inf' ? Number.POSITIVE_INFINITY : max;
    return Array.from(z.entries())
      .filter(([, score]) => score >= minNum && score <= maxNum)
      .sort((a, b) => a[1] - b[1])
      .map(([member]) => member);
  }

  async zrevrange(key: string, start: number, stop: number): Promise<string[]> {
    const z = this.zsets.get(key);
    if (!z) return [];
    const sorted = Array.from(z.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([member]) => member);
    const end = stop < 0 ? sorted.length + stop + 1 : stop + 1;
    return sorted.slice(start, end);
  }

  async zcard(key: string): Promise<number> {
    return this.zsets.get(key)?.size ?? 0;
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    let h = this.hashes.get(key);
    if (!h) {
      h = new Map<string, string>();
      this.hashes.set(key, h);
    }
    h.set(field, value);
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.hashes.get(key)?.get(field) ?? null;
  }

  async hdel(key: string, ...fields: string[]): Promise<void> {
    const h = this.hashes.get(key);
    if (!h) return;
    for (const f of fields) h.delete(f);
  }

  async hmget(key: string, fields: string[]): Promise<(string | null)[]> {
    const h = this.hashes.get(key);
    return fields.map((f) => h?.get(f) ?? null);
  }

  async incrBy(key: string, delta: number): Promise<number> {
    const cur = Number((await this.get(key)) || '0');
    const next = Math.max(0, cur + Math.trunc(delta));
    await this.set(key, String(next));
    return next;
  }

  async atomicClaimCapsule(
    key: string,
    nowMs: number,
    submittedProofHash: string | null,
    maxFailedAttempts: number
  ): Promise<AtomicClaimOutcome> {
    const entry = this.getValid(key);
    if (!entry) return { status: 'not_found' };
    const rec = JSON.parse(entry.value) as CapsuleRecord;
    if (rec.lifecycle.expiresAt <= nowMs) {
      this.strings.delete(key);
      return { status: 'expired' };
    }
    if (rec.lifecycle.remainingViews !== null && rec.lifecycle.remainingViews <= 0) {
      this.strings.delete(key);
      return { status: 'burned' };
    }
    if (rec.encryption.proofHash) {
      if ((submittedProofHash || '') !== rec.encryption.proofHash) {
        rec.failedAttempts = (rec.failedAttempts || 0) + 1;
        if (rec.failedAttempts >= maxFailedAttempts) {
          this.strings.delete(key);
          return { status: 'locked_purged', record: rec };
        }
        entry.value = JSON.stringify(rec);
        return {
          status: 'invalid_proof',
          failedAttempts: rec.failedAttempts,
          remainingAttempts: maxFailedAttempts - rec.failedAttempts,
        };
      }
    }
    let burnedNow = false;
    if (rec.lifecycle.remainingViews !== null) {
      rec.lifecycle.remainingViews -= 1;
      if (rec.lifecycle.remainingViews <= 0) {
        burnedNow = true;
        this.strings.delete(key);
      } else {
        entry.value = JSON.stringify(rec);
      }
    }
    return { status: 'ok', record: rec, burnedNow };
  }
}

// ============================================================================
// Backblaze B2 / Generic S3-Compatible Blob Store (via aws4fetch)
// ============================================================================
function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function encodeObjectKey(objectKey: string): string {
  return objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

// Pure-JS RFC 1321 MD5 -> Base64 (used exclusively for S3 PutBucketCors Content-MD5 header)
function md5Base64(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = (((utf8.length + 8) >> 6) + 1) << 6;
  const msg = new Uint8Array(paddedLen);
  msg.set(utf8);
  msg[utf8.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  const shifts = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const words = new Uint32Array(16);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      words[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      const sum = (A + F + K[i] + words[g]) >>> 0;
      const rot = ((sum << shifts[i]) | (sum >>> (32 - shifts[i]))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rot) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  let binary = '';
  for (let i = 0; i < out.length; i += 1) {
    binary += String.fromCharCode(out[i]);
  }
  return btoa(binary);
}

const S3_CORS_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">',
  '  <CORSRule>',
  '    <AllowedOrigin>*</AllowedOrigin>',
  '    <AllowedMethod>GET</AllowedMethod>',
  '    <AllowedMethod>PUT</AllowedMethod>',
  '    <AllowedMethod>HEAD</AllowedMethod>',
  '    <AllowedMethod>DELETE</AllowedMethod>',
  '    <AllowedHeader>*</AllowedHeader>',
  '    <ExposeHeader>ETag</ExposeHeader>',
  '    <MaxAgeSeconds>3600</MaxAgeSeconds>',
  '  </CORSRule>',
  '</CORSConfiguration>',
].join('\n');

class S3BlobStore implements AirBridgeBlobStore {
  readonly mode = 's3' as const;
  private readonly aws: AwsClient;
  private readonly endpoint: string;
  private readonly bucket: string;

  constructor(config: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKeyId: string;
    secretAccessKey: string;
  }) {
    this.endpoint = normalizeEndpoint(config.endpoint);
    this.bucket = config.bucket;
    this.aws = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: config.region,
      service: 's3',
    });
  }

  private buildObjectUrl(objectKey: string): URL {
    return new URL(
      `${this.endpoint}/${encodeURIComponent(this.bucket)}/${encodeObjectKey(objectKey)}`
    );
  }

  async presignPut(
    objectKey: string,
    _sizeBytes: number,
    _originBase: string,
    expiresSeconds = 600
  ): Promise<{ url: string; method: 'PUT'; headers: Record<string, string> }> {
    const url = this.buildObjectUrl(objectKey);
    url.searchParams.set('X-Amz-Expires', String(expiresSeconds));
    const headers = { 'Content-Type': 'application/octet-stream' };
    const signed = await this.aws.sign(
      new Request(url.toString(), {
        method: 'PUT',
        headers,
      }),
      { aws: { signQuery: true } }
    );
    return {
      url: signed.url,
      method: 'PUT',
      headers,
    };
  }

  async presignGet(objectKey: string, _originBase: string, expiresSeconds = 120): Promise<string> {
    const url = this.buildObjectUrl(objectKey);
    url.searchParams.set('X-Amz-Expires', String(expiresSeconds));
    const signed = await this.aws.sign(new Request(url.toString(), { method: 'GET' }), {
      aws: { signQuery: true },
    });
    return signed.url;
  }

  async putObject(
    objectKey: string,
    bytes: Uint8Array,
    contentType = 'application/octet-stream'
  ): Promise<void> {
    const url = this.buildObjectUrl(objectKey);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const res = await this.aws.fetch(url.toString(), {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(copy.byteLength),
      },
      body: copy,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Object storage relay upload failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }
  }

  async getObject(objectKey: string): Promise<Uint8Array | null> {
    const res = await this.aws.fetch(this.buildObjectUrl(objectKey).toString());
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Object storage read failed (HTTP ${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async deleteObjects(objectKeys: string[]): Promise<void> {
    if (objectKeys.length === 0) return;
    await Promise.allSettled(
      objectKeys.map(async (key) => {
        const url = this.buildObjectUrl(key);
        await this.aws.fetch(url.toString(), { method: 'DELETE' });
      })
    );
  }

  async ensureBucketCors(kv: AirBridgeKvStore): Promise<void> {
    const cacheKey = `ab:s3:cors_v1:${this.bucket}`;
    try {
      const cached = await kv.get(cacheKey);
      if (cached) return;

      const corsUrl = `${this.endpoint}/${encodeURIComponent(this.bucket)}?cors`;
      const res = await this.aws.fetch(corsUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/xml',
          'Content-MD5': md5Base64(S3_CORS_XML),
        },
        body: S3_CORS_XML,
      });

      if (res.ok) {
        await kv.set(cacheKey, 'ok', 7 * 24 * 60 * 60);
      } else if (res.status === 403 || res.status === 401) {
        // Scoped application key lacks writeBuckets permission; cache silently for 24h
        await kv.set(cacheKey, 'skipped_403', 24 * 60 * 60);
      }
    } catch {
      // Best-effort only; never block presign requests
    }
  }
}

// ============================================================================
// Local Dev In-Memory Blob Store (Zero-Config Vite Dev Mode)
// ============================================================================
class DevMemoryBlobStore implements AirBridgeBlobStore {
  readonly mode = 'dev-memory' as const;
  private blobs = new Map<string, { bytes: Uint8Array; contentType: string }>();

  async presignPut(
    objectKey: string,
    _sizeBytes: number,
    originBase: string
  ): Promise<{ url: string; method: 'PUT'; headers: Record<string, string> }> {
    const base = originBase.replace(/\/+$/, '');
    return {
      url: `${base}/api/airbridge/_dev_blob?key=${encodeURIComponent(objectKey)}`,
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream' },
    };
  }

  async presignGet(objectKey: string, originBase: string): Promise<string> {
    const base = originBase.replace(/\/+$/, '');
    return `${base}/api/airbridge/_dev_blob?key=${encodeURIComponent(objectKey)}`;
  }

  async putObject(
    objectKey: string,
    bytes: Uint8Array,
    contentType = 'application/octet-stream'
  ): Promise<void> {
    this.blobs.set(objectKey, { bytes, contentType });
  }

  async getObject(objectKey: string): Promise<Uint8Array | null> {
    return this.blobs.get(objectKey)?.bytes ?? null;
  }

  async deleteObjects(objectKeys: string[]): Promise<void> {
    for (const key of objectKeys) {
      this.blobs.delete(key);
    }
  }

  async ensureBucketCors(): Promise<void> {
    // No-op for local dev memory store
  }

  devPut(objectKey: string, bytes: Uint8Array, contentType: string): void {
    this.blobs.set(objectKey, { bytes, contentType });
  }

  devGet(objectKey: string): { bytes: Uint8Array; contentType: string } | null {
    return this.blobs.get(objectKey) ?? null;
  }
}

// ============================================================================
// Global Active Storage Accounting & 10 GB Free-Tier Guard
// ============================================================================
const STORAGE_ACTIVE_BYTES_KEY = 'ab:stats:active_bytes';
const STORAGE_LEDGER_KEY = 'ab:storage:ledger';
const PINNED_EXPIRY_SCORE = 9_999_999_999_999;

export function getMaxStorageCapBytes(): number {
  const envVal = Number(process.env.AIRBRIDGE_MAX_STORAGE_BYTES);
  if (Number.isFinite(envVal) && envVal > 0) {
    return Math.floor(envVal);
  }
  return AIRBRIDGE_LIMITS.DEFAULT_MAX_STORAGE_BYTES;
}

function makeLedgerMember(objectKey: string, sizeBytes: number): string {
  return `${objectKey}::${Math.max(0, Math.trunc(sizeBytes))}`;
}

function parseLedgerMember(member: string): { objectKey: string; sizeBytes: number } | null {
  const idx = member.lastIndexOf('::');
  if (idx <= 0) return null;
  const objectKey = member.slice(0, idx);
  const sizeBytes = Number(member.slice(idx + 2));
  if (!Number.isFinite(sizeBytes)) return null;
  return { objectKey, sizeBytes };
}

export async function sweepExpiredBlobs(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  nowMs = Date.now()
): Promise<void> {
  const expiredMembers = await kv.zrangeByScore(STORAGE_LEDGER_KEY, '-inf', nowMs);
  if (expiredMembers.length === 0) return;

  const parsed = expiredMembers.map(parseLedgerMember).filter((p) => p !== null);
  await releaseBlobsAndDelete(kv, blobs, parsed);
}

export async function getActiveStorageBytes(kv: AirBridgeKvStore): Promise<number> {
  const raw = await kv.get(STORAGE_ACTIVE_BYTES_KEY);
  return Math.max(0, Number(raw || '0') || 0);
}

export async function checkStorageCapacity(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  incomingBytes: number
): Promise<{ ok: boolean; activeBytes: number; capBytes: number }> {
  await sweepExpiredBlobs(kv, blobs);
  const activeBytes = await getActiveStorageBytes(kv);
  const capBytes = getMaxStorageCapBytes();
  return {
    ok: activeBytes + incomingBytes <= capBytes,
    activeBytes,
    capBytes,
  };
}

export async function registerBlobsInLedger(
  kv: AirBridgeKvStore,
  items: Array<{ objectKey: string; sizeBytes: number }>,
  expiresAtMs: number | null
): Promise<void> {
  if (items.length === 0) return;
  const score = expiresAtMs === null ? PINNED_EXPIRY_SCORE : expiresAtMs;
  let totalAdded = 0;
  for (const item of items) {
    await kv.zadd(STORAGE_LEDGER_KEY, score, makeLedgerMember(item.objectKey, item.sizeBytes));
    totalAdded += Math.max(0, Math.trunc(item.sizeBytes));
  }
  if (totalAdded > 0) {
    await kv.incrBy(STORAGE_ACTIVE_BYTES_KEY, totalAdded);
  }
}

export async function updateBlobsLedgerExpiry(
  kv: AirBridgeKvStore,
  items: Array<{ objectKey: string; sizeBytes: number }>,
  expiresAtMs: number | null
): Promise<void> {
  if (items.length === 0) return;
  const score = expiresAtMs === null ? PINNED_EXPIRY_SCORE : expiresAtMs;
  for (const item of items) {
    await kv.zadd(STORAGE_LEDGER_KEY, score, makeLedgerMember(item.objectKey, item.sizeBytes));
  }
}

export async function releaseBlobsAndDelete(
  kv: AirBridgeKvStore,
  blobs: AirBridgeBlobStore,
  items: Array<{ objectKey: string; sizeBytes: number }>
): Promise<void> {
  if (items.length === 0) return;
  const freed = await Promise.all(
    items.map(async (i) => {
      const removed = await kv.zrem(STORAGE_LEDGER_KEY, makeLedgerMember(i.objectKey, i.sizeBytes));
      return removed > 0 ? Math.max(0, Math.trunc(i.sizeBytes)) : 0;
    })
  );
  const totalBytes = freed.reduce((sum, n) => sum + n, 0);
  if (totalBytes > 0) {
    await kv.incrBy(STORAGE_ACTIVE_BYTES_KEY, -totalBytes);
  }
  await blobs.deleteObjects(items.map((i) => i.objectKey));
}

// ============================================================================
// Singleton Runtime Provider
// ============================================================================
let cachedMemoryKv: MemoryKvStore | null = null;
let cachedDevBlobs: DevMemoryBlobStore | null = null;

export function getAirBridgeStores(): { kv: AirBridgeKvStore; blobs: AirBridgeBlobStore } {
  const upstashUrl = cleanEnv(process.env.UPSTASH_REDIS_REST_URL);
  const upstashToken = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);

  const kv: AirBridgeKvStore =
    upstashUrl && upstashToken
      ? new UpstashKvStore(upstashUrl, upstashToken)
      : (cachedMemoryKv ??= new MemoryKvStore());

  const s3Endpoint = cleanEnv(process.env.S3_ENDPOINT);
  const s3Region = cleanEnv(process.env.S3_REGION);
  const s3Bucket = cleanEnv(process.env.S3_BUCKET);
  const s3KeyId = cleanEnv(process.env.S3_ACCESS_KEY_ID);
  const s3Secret = cleanEnv(process.env.S3_SECRET_ACCESS_KEY);

  const blobs: AirBridgeBlobStore =
    s3Endpoint && s3Region && s3Bucket && s3KeyId && s3Secret
      ? new S3BlobStore({
          endpoint: s3Endpoint,
          region: s3Region,
          bucket: s3Bucket,
          accessKeyId: s3KeyId,
          secretAccessKey: s3Secret,
        })
      : (cachedDevBlobs ??= new DevMemoryBlobStore());

  return { kv, blobs };
}
