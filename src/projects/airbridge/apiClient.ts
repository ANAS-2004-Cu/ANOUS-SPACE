import {
  BlobDownloadDescriptor,
  CapsulePreviewData,
  CapsuleSummary,
  EncryptedEnvelope,
  EncryptionMode,
  RawStreamItem,
  RetrievalLimit,
  TtlPreset,
} from './types';

export class AirBridgeApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.name = 'AirBridgeApiError';
    this.status = status;
    this.data = data;
  }
}

async function apiJson<T>(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
): Promise<T> {
  const res = await fetch(`/api/airbridge${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!res.ok) {
    const code = typeof parsed.code === 'string' ? parsed.code : '';
    const msg =
      typeof parsed.error === 'string'
        ? code
          ? `${parsed.error} (${code})`
          : parsed.error
        : `Request failed with status ${res.status}`;
    throw new AirBridgeApiError(msg, res.status, parsed);
  }

  return parsed as T;
}

const MAX_RELAY_BYTES = 4 * 1024 * 1024;

export interface PresignedUploadTarget {
  blobId: string;
  objectKey: string;
  sizeBytes: number;
  relayToken?: string;
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
}

function toOctetBlob(data: Uint8Array | Blob): Blob {
  if (data instanceof Blob) return data;
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return new Blob([copy.buffer], { type: 'application/octet-stream' });
}

function sendXhrBinary(
  method: 'PUT' | 'POST',
  url: string,
  headers: Record<string, string>,
  body: Blob,
  onProgress?: (loaded: number, total: number) => void
): Promise<{ status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);

    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      resolve({ status: xhr.status, responseText: xhr.responseText || '' });
    };

    xhr.onerror = () => {
      reject(new TypeError('XHR_NETWORK_OR_CORS_ERROR'));
    };

    xhr.send(body);
  });
}

export async function uploadBlobDirect(
  target: PresignedUploadTarget,
  data: Uint8Array | Blob,
  onProgress?: (loaded: number, total: number) => void
): Promise<void> {
  const body = toOctetBlob(data);

  try {
    const directRes = await sendXhrBinary(
      target.method,
      target.url,
      target.headers || {},
      body,
      onProgress
    );
    if (directRes.status >= 200 && directRes.status < 300) {
      return;
    }
    throw new Error(`Storage upload failed (HTTP ${directRes.status}).`);
  } catch (err) {
    const isNetworkOrCors = err instanceof TypeError && err.message === 'XHR_NETWORK_OR_CORS_ERROR';
    if (!isNetworkOrCors) {
      throw err;
    }

    // Automatic server-side relay fallback for blobs <= 4 MB (bypasses browser B2 CORS)
    if (target.relayToken && body.size <= MAX_RELAY_BYTES) {
      const relayRes = await sendXhrBinary(
        'POST',
        '/api/airbridge/blobs/relay',
        {
          'Content-Type': 'application/octet-stream',
          'X-Relay-Token': target.relayToken,
        },
        body,
        onProgress
      );
      if (relayRes.status >= 200 && relayRes.status < 300) {
        return;
      }
      let msg = `Server relay upload failed (HTTP ${relayRes.status}).`;
      try {
        const parsed = JSON.parse(relayRes.responseText) as { error?: string };
        if (parsed.error) msg = parsed.error;
      } catch {
        // keep default message
      }
      throw new Error(msg);
    }

    throw new Error(
      body.size > MAX_RELAY_BYTES
        ? 'Direct upload blocked by Backblaze B2 CORS for files over 4 MB. Enable s3_put CORS on your bucket by running: npm run airbridge:cors'
        : 'Direct file upload failed due to network or Backblaze B2 CORS settings. Run `npm run airbridge:cors` to enable s3_put.'
    );
  }
}

export async function downloadBlobBytes(
  url: string,
  onProgress?: (loaded: number, total: number) => void
): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`File download failed (${res.status}).`);
  }
  const contentLength = Number(res.headers.get('content-length') || '0');
  if (!res.body || !onProgress) {
    const buf = await res.arrayBuffer();
    if (onProgress) onProgress(buf.byteLength, buf.byteLength);
    return new Uint8Array(buf);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, contentLength || loaded);
    }
  }
  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

// ============================================================================
// Health & Storage Info
// ============================================================================
export function fetchAirBridgeHealth() {
  return apiJson<{
    ok: boolean;
    kvMode: 'upstash' | 'memory';
    blobMode: 's3' | 'dev-memory';
    activeStorageBytes: number;
    maxStorageBytes: number;
  }>('/health');
}

// ============================================================================
// Quick Capsule API
// ============================================================================
export function checkCustomKeyAvailability(hash: string) {
  return apiJson<{ available: boolean }>(
    `/capsules/check?hash=${encodeURIComponent(hash)}`
  );
}

export function presignCapsuleUploads(
  files: Array<{ blobId: string; sizeBytes: number }>
) {
  return apiJson<{ batchId: string; uploads: PresignedUploadTarget[] }>(
    '/capsules/presign',
    {
      method: 'POST',
      body: { files },
    }
  );
}

export function createCapsule(payload: {
  lookupKind: 'auto' | 'custom';
  customKeyHash?: string;
  ttlPreset: TtlPreset;
  maxViews: RetrievalLimit;
  encryption: {
    mode: EncryptionMode;
    saltB64?: string;
    iterations?: number;
    proofHash?: string;
  };
  summary: CapsuleSummary;
  payload: EncryptedEnvelope;
  blobs: Array<{
    blobId: string;
    objectKey: string;
    sizeBytes: number;
    ivB64?: string;
  }>;
}) {
  return apiJson<{
    id: string;
    lookupKind: 'auto' | 'custom';
    lookupId: string;
    code?: string;
    displayCode?: string;
    expiresAt: number;
    maxViews: RetrievalLimit;
    remainingViews: number | null;
    revokeToken: string;
    summary: CapsuleSummary;
  }>('/capsules', {
    method: 'POST',
    body: payload,
  });
}

export function previewCapsule(lookupKind: 'auto' | 'custom', lookupId: string) {
  return apiJson<Omit<CapsulePreviewData, 'lookupId'>>(
    `/capsules/${lookupKind}/${encodeURIComponent(lookupId)}/preview`
  );
}

export function claimCapsule(
  lookupKind: 'auto' | 'custom',
  lookupId: string,
  proofHash?: string
) {
  return apiJson<{
    id: string;
    lookupKind: 'auto' | 'custom';
    displayCode?: string;
    encryption: {
      mode: EncryptionMode;
      saltB64?: string;
      iterations?: number;
    };
    lifecycle: {
      createdAt: number;
      expiresAt: number;
      maxViews: RetrievalLimit;
      remainingViews: number | null;
    };
    summary: CapsuleSummary;
    payload: EncryptedEnvelope;
    downloads: BlobDownloadDescriptor[];
    burnedNow: boolean;
    ackToken?: string;
  }>(`/capsules/${lookupKind}/${encodeURIComponent(lookupId)}/claim`, {
    method: 'POST',
    body: proofHash ? { proofHash } : {},
  });
}

export function ackBurnedCapsule(capsuleId: string, ackToken: string) {
  return apiJson<{ ok: boolean }>(`/capsules/${encodeURIComponent(capsuleId)}/ack`, {
    method: 'POST',
    body: { ackToken },
  });
}

export function fetchCapsuleStatus(
  lookupKind: 'auto' | 'custom',
  lookupId: string,
  revokeToken: string
) {
  return apiJson<{
    active: boolean;
    status: 'live' | 'expired' | 'gone';
    expiresAt?: number;
    maxViews?: RetrievalLimit;
    remainingViews?: number | null;
    failedAttempts?: number;
  }>(`/capsules/${lookupKind}/${encodeURIComponent(lookupId)}/status`, {
    headers: { 'X-Revoke-Token': revokeToken },
  });
}

export function revokeCapsule(
  lookupKind: 'auto' | 'custom',
  lookupId: string,
  revokeToken: string
) {
  return apiJson<{ ok: boolean }>(`/capsules/${lookupKind}/${encodeURIComponent(lookupId)}`, {
    method: 'DELETE',
    headers: { 'X-Revoke-Token': revokeToken },
  });
}

// ============================================================================
// Private Stream API
// ============================================================================
export function fetchStreamItems(streamId: string, authToken: string) {
  return apiJson<{
    streamId: string;
    items: RawStreamItem[];
    maxItems: number;
  }>(`/streams/${encodeURIComponent(streamId)}/items`, {
    headers: { 'X-Stream-Auth': authToken },
  });
}

export function presignStreamUploads(
  streamId: string,
  authToken: string,
  files: Array<{ blobId: string; sizeBytes: number }>
) {
  return apiJson<{ batchId: string; uploads: PresignedUploadTarget[] }>(
    `/streams/${encodeURIComponent(streamId)}/presign`,
    {
      method: 'POST',
      headers: { 'X-Stream-Auth': authToken },
      body: { files },
    }
  );
}

export function pushStreamItem(
  streamId: string,
  authToken: string,
  body: {
    pinned?: boolean;
    summary: CapsuleSummary;
    payload: EncryptedEnvelope;
    blobs: Array<{
      blobId: string;
      objectKey: string;
      sizeBytes: number;
      ivB64?: string;
    }>;
  }
) {
  return apiJson<{ item: RawStreamItem }>(
    `/streams/${encodeURIComponent(streamId)}/items`,
    {
      method: 'POST',
      headers: { 'X-Stream-Auth': authToken },
      body,
    }
  );
}

export function toggleStreamItemPin(
  streamId: string,
  authToken: string,
  itemId: string,
  pinned: boolean
) {
  return apiJson<{ item: RawStreamItem }>(
    `/streams/${encodeURIComponent(streamId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: { 'X-Stream-Auth': authToken },
      body: { pinned },
    }
  );
}

export function deleteStreamItem(streamId: string, authToken: string, itemId: string) {
  return apiJson<{ ok: boolean }>(
    `/streams/${encodeURIComponent(streamId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
      headers: { 'X-Stream-Auth': authToken },
    }
  );
}

export function requestStreamDownloads(
  streamId: string,
  authToken: string,
  itemId: string
) {
  return apiJson<{ downloads: BlobDownloadDescriptor[] }>(
    `/streams/${encodeURIComponent(streamId)}/items/${encodeURIComponent(itemId)}/downloads`,
    {
      method: 'POST',
      headers: { 'X-Stream-Auth': authToken },
    }
  );
}

// ============================================================================
// Zero-Knowledge 6-Digit Pairing API (ECDH P-256)
// ============================================================================
export function createPairingSession(initiatorPubKeyJwk: JsonWebKey) {
  return apiJson<{
    code: string;
    displayCode: string;
    initiatorToken: string;
    expiresAt: number;
  }>('/pair', {
    method: 'POST',
    body: { initiatorPubKeyJwk },
  });
}

export function pollPairingAsInitiator(code: string, initiatorToken: string) {
  return apiJson<{
    code: string;
    status: 'waiting' | 'handshake' | 'ready' | 'consumed';
    responderPubKeyJwk?: JsonWebKey;
    expiresAt: number;
  }>(`/pair/${encodeURIComponent(code)}`, {
    headers: { 'X-Pair-Initiator-Token': initiatorToken },
  });
}

export function joinPairingSession(code: string, responderPubKeyJwk: JsonWebKey) {
  return apiJson<{
    ok: boolean;
    status: 'handshake';
    initiatorPubKeyJwk: JsonWebKey;
    expiresAt: number;
  }>(`/pair/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    body: { responderPubKeyJwk },
  });
}

export function pollPairingAsResponder(code: string) {
  return apiJson<{
    code: string;
    status: 'waiting' | 'handshake' | 'ready' | 'consumed';
    initiatorPubKeyJwk: JsonWebKey;
    encryptedSecret?: EncryptedEnvelope;
    expiresAt: number;
  }>(`/pair/${encodeURIComponent(code)}`);
}

export function approvePairingSession(
  code: string,
  initiatorToken: string,
  encryptedSecret: EncryptedEnvelope
) {
  return apiJson<{ ok: boolean; status: 'ready' }>(
    `/pair/${encodeURIComponent(code)}/approve`,
    {
      method: 'POST',
      headers: { 'X-Pair-Initiator-Token': initiatorToken },
      body: { encryptedSecret },
    }
  );
}

export function consumePairingSession(code: string) {
  return apiJson<{ ok: boolean }>(`/pair/${encodeURIComponent(code)}/consume`, {
    method: 'POST',
  });
}
