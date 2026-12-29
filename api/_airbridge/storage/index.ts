import { DevMemoryBlobStore } from './blobs-memory.js';
import { S3BlobStore } from './blobs-s3.js';
import { MemoryKvStore } from './kv-memory.js';
import { UpstashKvStore } from './kv-upstash.js';
import { type AirBridgeBlobStore, type AirBridgeKvStore } from './types.js';

export * from './types.js';
export * from './quota.js';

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
