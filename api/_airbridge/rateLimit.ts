import type { AirBridgeKvStore } from './storage/index.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkRateLimit(
  kv: AirBridgeKvStore,
  bucket: string,
  clientIp: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const safeIp = clientIp.replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 64) || 'unknown';
  const key = `ab:rl:${bucket}:${safeIp}`;
  const { count, ttlSeconds } = await kv.incrWithExpiry(key, windowSeconds);
  const remaining = Math.max(0, maxRequests - count);
  return {
    allowed: count <= maxRequests,
    remaining,
    retryAfterSeconds: Math.max(1, ttlSeconds || windowSeconds),
  };
}
