import { type AirBridgeBlobStore } from './types.js';

export class DevMemoryBlobStore implements AirBridgeBlobStore {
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

