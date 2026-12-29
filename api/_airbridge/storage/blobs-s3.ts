import { type AirBridgeBlobStore, type AirBridgeKvStore } from './types.js';
import { AwsClient } from 'aws4fetch';

export function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function encodeObjectKey(objectKey: string): string {
  return objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

// Pure-JS RFC 1321 MD5 -> Base64 (used exclusively for S3 PutBucketCors Content-MD5 header)
export function md5Base64(input: string): string {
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

export const S3_CORS_XML = [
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

export class S3BlobStore implements AirBridgeBlobStore {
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

