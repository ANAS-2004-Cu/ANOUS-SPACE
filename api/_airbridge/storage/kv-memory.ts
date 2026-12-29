import { type CapsuleRecord } from '../types.js';
import { type AirBridgeKvStore, type AtomicClaimOutcome } from './types.js';

export interface MemValue {
  value: string;
  expiresAt: number | null;
}

export class MemoryKvStore implements AirBridgeKvStore {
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

