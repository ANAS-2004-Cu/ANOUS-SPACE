import { type CapsuleRecord } from '../types.js';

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
