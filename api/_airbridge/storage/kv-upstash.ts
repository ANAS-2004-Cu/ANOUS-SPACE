import { type AirBridgeKvStore, type AtomicClaimOutcome } from './types.js';

export const CLAIM_CAPSULE_LUA = `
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
export class UpstashKvStore implements AirBridgeKvStore {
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

