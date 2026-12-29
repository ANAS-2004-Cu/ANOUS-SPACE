/**
 * Chunked file transfer engine.
 *
 * Every file is split into 4 MB chunks, each stored as its own object (and, when
 * E2EE is on, encrypted with its own IV). This gives:
 *  - parallel transfers with per-chunk retry,
 *  - bounded memory while encrypting,
 *  - a same-origin server relay fallback that works for ANY file size, in both
 *    directions, when the browser cannot reach object storage (e.g. missing CORS).
 */
import { decryptBytes, encryptBytes } from './crypto';
import { BlobDownloadDescriptor, BundleItemManifest, StagedFile } from '../types';
import { tr } from '../../../shared/i18n';

export const CHUNK_BYTES = 4 * 1024 * 1024;
const GCM_TAG_BYTES = 16;
const MAX_RELAY_BYTES = CHUNK_BYTES + GCM_TAG_BYTES;
const RELAY_URL = '/api/airbridge/blobs/relay';
const CONCURRENCY = 3;
const MAX_ATTEMPTS = 4;

export interface PresignedUploadTarget {
  blobId: string;
  objectKey: string;
  sizeBytes: number;
  relayToken?: string;
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

export interface UploadedBlobRef {
  blobId: string;
  objectKey: string;
  sizeBytes: number;
}

export interface TransferProgress {
  loaded: number;
  total: number;
  bytesPerSecond: number;
}

type ProgressListener = (progress: TransferProgress) => void;

/** Once direct storage access fails, the remaining chunks of a transfer go straight to the relay. */
interface Route {
  preferRelay: boolean;
}

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function abortError(): DOMException {
  return new DOMException(tr('Transfer cancelled.', 'تم إلغاء النقل.'), 'AbortError');
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function createProgress(total: number, listener?: ProgressListener) {
  const perChunk = new Map<number, number>();
  const startedAt = performance.now();
  return (index: number, loaded: number) => {
    perChunk.set(index, loaded);
    if (!listener) return;
    let sum = 0;
    for (const v of perChunk.values()) sum += v;
    const seconds = (performance.now() - startedAt) / 1000;
    listener({ loaded: sum, total, bytesPerSecond: seconds > 0.5 ? sum / seconds : 0 });
  };
}

/** Runs `worker` over `count` indexes with limited parallelism; the first failure cancels the rest. */
async function runPool(
  count: number,
  signal: AbortSignal | undefined,
  worker: (index: number, signal: AbortSignal) => Promise<void>
): Promise<void> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw abortError();
  signal?.addEventListener('abort', cancel);

  let next = 0;
  let failure: unknown;
  const lane = async () => {
    while (next < count && !controller.signal.aborted) {
      const index = next;
      next += 1;
      try {
        await worker(index, controller.signal);
      } catch (err) {
        failure ??= err;
        controller.abort();
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, count) }, lane));
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  if (signal?.aborted) throw abortError();
  if (failure) throw failure;
}

async function withRetry<T>(signal: AbortSignal, attempt: () => Promise<T>): Promise<T> {
  for (let n = 1; ; n += 1) {
    try {
      return await attempt();
    } catch (err) {
      const permanent =
        err instanceof HttpError && err.status >= 400 && err.status < 500 && err.status !== 429;
      if (signal.aborted || permanent || n >= MAX_ATTEMPTS) throw err;
      await new Promise((resolve) => window.setTimeout(resolve, 600 * 2 ** (n - 1)));
      if (signal.aborted) throw abortError();
    }
  }
}

function relayErrorMessage(body: string, status: number): string {
  try {
    const parsed = JSON.parse(body) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // fall through to the generic message
  }
  return tr(`Server relay failed (HTTP ${status}).`, `فشل النقل عبر الخادم (HTTP ${status}).`);
}

function xhrSend(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: Blob,
  signal: AbortSignal,
  onProgress: (loaded: number) => void
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const xhr = new XMLHttpRequest();
    const cancel = () => xhr.abort();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (evt) => onProgress(evt.loaded);
    xhr.onload = () => resolve({ status: xhr.status, responseText: xhr.responseText || '' });
    xhr.onerror = () => reject(new Error(tr('Network error during upload.', 'خطأ في الشبكة أثناء الرفع.')));
    xhr.onabort = () => reject(abortError());
    xhr.onloadend = () => signal.removeEventListener('abort', cancel);
    signal.addEventListener('abort', cancel);
    xhr.send(body);
  });
}

async function uploadChunk(
  target: PresignedUploadTarget,
  body: Blob,
  route: Route,
  signal: AbortSignal,
  onProgress: (loaded: number) => void
): Promise<void> {
  const canRelay = Boolean(target.relayToken) && body.size <= MAX_RELAY_BYTES;

  await withRetry(signal, async () => {
    onProgress(0);
    if (!route.preferRelay || !canRelay) {
      try {
        const res = await xhrSend(target.method, target.url, target.headers, body, signal, onProgress);
        if (res.status >= 200 && res.status < 300) return;
        throw new Error(tr(`Storage upload failed (HTTP ${res.status}).`, `فشل الرفع للتخزين (HTTP ${res.status}).`));
      } catch (err) {
        if (signal.aborted || !canRelay) throw err;
      }
    }

    const relayed = await xhrSend(
      'POST',
      RELAY_URL,
      { 'Content-Type': 'application/octet-stream', 'X-Relay-Token': target.relayToken! },
      body,
      signal,
      onProgress
    );
    if (relayed.status < 200 || relayed.status >= 300) {
      throw new HttpError(relayErrorMessage(relayed.responseText, relayed.status), relayed.status);
    }
    route.preferRelay = true;
  });
}

async function readBody(res: Response, onProgress: (loaded: number) => void): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded);
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

async function downloadChunk(
  source: BlobDownloadDescriptor,
  route: Route,
  signal: AbortSignal,
  onProgress: (loaded: number) => void
): Promise<Uint8Array> {
  return withRetry(signal, async () => {
    onProgress(0);
    if (!route.preferRelay || !source.relayToken) {
      try {
        const res = await fetch(source.url, { signal });
        if (!res.ok) throw new Error(tr(`File download failed (HTTP ${res.status}).`, `فشل تحميل الملف (HTTP ${res.status}).`));
        return await readBody(res, onProgress);
      } catch (err) {
        if (signal.aborted || !source.relayToken) throw err;
      }
    }

    const relayed = await fetch(RELAY_URL, {
      headers: { 'X-Relay-Token': source.relayToken! },
      signal,
    });
    if (!relayed.ok) {
      throw new HttpError(relayErrorMessage(await relayed.text(), relayed.status), relayed.status);
    }
    const bytes = await readBody(relayed, onProgress);
    route.preferRelay = true;
    return bytes;
  });
}

export async function uploadFiles(options: {
  files: StagedFile[];
  encKey: CryptoKey | null;
  presign: (
    files: Array<{ blobId: string; sizeBytes: number }>
  ) => Promise<{ uploads: PresignedUploadTarget[] }>;
  onProgress?: ProgressListener;
  signal?: AbortSignal;
}): Promise<{ blobs: UploadedBlobRef[]; items: BundleItemManifest[] }> {
  const { files, encKey, presign, onProgress, signal } = options;

  const plan = files.flatMap((staged, fileIndex) => {
    const count = Math.max(1, Math.ceil(staged.sizeBytes / CHUNK_BYTES));
    return Array.from({ length: count }, (_, part) => {
      const start = part * CHUNK_BYTES;
      const plainSize = Math.min(CHUNK_BYTES, staged.sizeBytes - start);
      return {
        fileIndex,
        part,
        start,
        plainSize,
        blobId: `f${fileIndex}_p${part}`.padEnd(6, '_'),
        uploadSize: plainSize + (encKey ? GCM_TAG_BYTES : 0),
      };
    });
  });

  const { uploads } = await presign(
    plan.map((c) => ({ blobId: c.blobId, sizeBytes: c.uploadSize }))
  );
  const targets = new Map(uploads.map((u) => [u.blobId, u]));
  const ivs: Array<string | undefined> = new Array(plan.length);
  const report = createProgress(
    plan.reduce((sum, c) => sum + c.uploadSize, 0),
    onProgress
  );
  const route: Route = { preferRelay: false };

  await runPool(plan.length, signal, async (index, chunkSignal) => {
    const chunk = plan[index];
    const target = targets.get(chunk.blobId);
    if (!target) throw new Error(tr('Upload URL missing for a file part.', 'رابط رفع أحد أجزاء الملف مفقود.'));

    const staged = files[chunk.fileIndex];
    let body: Blob = staged.file.slice(chunk.start, chunk.start + chunk.plainSize);
    if (encKey) {
      const { ciphertext, ivB64 } = await encryptBytes(
        new Uint8Array(await body.arrayBuffer()),
        encKey
      );
      ivs[index] = ivB64;
      body = new Blob([ciphertext.slice().buffer], { type: 'application/octet-stream' });
    }

    await uploadChunk(target, body, route, chunkSignal, (loaded) => report(index, loaded));
    report(index, chunk.uploadSize);
  });

  const items: BundleItemManifest[] = files.map((staged, fileIndex) => ({
    id: staged.id,
    kind: 'file',
    name: staged.name,
    mimeType: staged.mimeType || 'application/octet-stream',
    sizeBytes: staged.sizeBytes,
    chunks: plan.flatMap((c, i) =>
      c.fileIndex === fileIndex ? [{ blobId: c.blobId, ivB64: ivs[i] }] : []
    ),
  }));

  return {
    blobs: plan.map((c) => ({
      blobId: c.blobId,
      objectKey: targets.get(c.blobId)!.objectKey,
      sizeBytes: c.uploadSize,
    })),
    items,
  };
}

export async function downloadFile(options: {
  item: BundleItemManifest;
  downloads: BlobDownloadDescriptor[];
  encKey: CryptoKey | null;
  onProgress?: ProgressListener;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { item, downloads, encKey, onProgress, signal } = options;

  // `blobId` without `chunks` is the single-object format of capsules created before chunking.
  const parts = item.chunks ?? (item.blobId ? [{ blobId: item.blobId, ivB64: item.ivB64 }] : []);
  if (parts.length === 0) throw new Error(tr('Missing file blob reference.', 'مرجع الملف مفقود.'));

  const sources = parts.map((p) => {
    const dl = downloads.find((d) => d.blobId === p.blobId);
    if (!dl) throw new Error(tr('Download URL unavailable for this file.', 'رابط تحميل هذا الملف غير متاح.'));
    return { ...dl, ivB64: p.ivB64 || dl.ivB64 };
  });

  const buffers: ArrayBuffer[] = new Array(sources.length);
  const report = createProgress(
    sources.reduce((sum, s) => sum + s.sizeBytes, 0),
    onProgress
  );
  const route: Route = { preferRelay: false };

  await runPool(sources.length, signal, async (index, chunkSignal) => {
    const source = sources[index];
    let bytes = await downloadChunk(source, route, chunkSignal, (loaded) => report(index, loaded));
    if (encKey) {
      if (!source.ivB64) throw new Error(tr('Missing file decryption IV.', 'مفتاح فك تشفير الملف مفقود.'));
      bytes = await decryptBytes(bytes, source.ivB64, encKey);
    }
    buffers[index] = bytes.slice().buffer;
  });

  const blob = new Blob(buffers, { type: item.mimeType || 'application/octet-stream' });
  if (blob.size !== item.sizeBytes) {
    throw new Error(tr('Downloaded file is incomplete. Please retry.', 'الملف المحمّل غير مكتمل. حاول مرة أخرى.'));
  }
  return blob;
}
