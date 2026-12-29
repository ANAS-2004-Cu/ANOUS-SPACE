export const AIRBRIDGE_LIMITS = {
  MAX_BUNDLE_BYTES: 200 * 1024 * 1024, // 200 MB
  // One 4 MB chunk plus its AES-GCM tag; stays under Vercel's 4.5 MB serverless body limit
  MAX_CHUNK_BYTES: 4 * 1024 * 1024 + 16,
  MAX_FILES_PER_BUNDLE: 25,
  // 200 MB in 4 MB chunks, plus one partial chunk per file
  MAX_BLOBS_PER_BUNDLE: 80,
  UPLOAD_WINDOW_SECONDS: 60 * 60,
  DOWNLOAD_WINDOW_SECONDS: 60 * 60,
  MAX_INLINE_PAYLOAD_BYTES: 350 * 1024, // 350 KB JSON envelope in Redis
  MAX_STREAM_ITEMS: 150,
  STREAM_DEFAULT_TTL_SECONDS: 30 * 24 * 60 * 60, // 30 days
  PAIRING_TTL_SECONDS: 180, // 3 minutes
  MAX_FAILED_ATTEMPTS: 5,
  BURN_BLOB_GRACE_SECONDS: 60 * 60,
  DEFAULT_MAX_STORAGE_BYTES: Math.floor(9.5 * 1024 * 1024 * 1024), // 9.5 GB guard under 10 GB B2 free tier
} as const;

export type TtlPreset = '10m' | '1h' | '24h' | '7d' | '30d';

export const TTL_PRESET_SECONDS: Record<TtlPreset, number> = {
  '10m': 10 * 60,
  '1h': 60 * 60,
  '24h': 24 * 60 * 60,
  '7d': 7 * 24 * 60 * 60,
  '30d': 30 * 24 * 60 * 60,
};

export type RetrievalLimit = 1 | 3 | null;

export type EncryptionMode = 'none' | 'pin' | 'passphrase';

export interface EncryptedEnvelope {
  encrypted: boolean;
  ciphertextB64: string; // Base64 AES-256-GCM ciphertext (or UTF-8 base64 if encrypted === false)
  ivB64?: string; // 12-byte IV when encrypted === true
}

export interface CapsuleBlobRef {
  blobId: string;
  objectKey: string;
  sizeBytes: number;
  ivB64?: string;
}

export interface CapsuleSummary {
  itemCount: number;
  fileCount: number;
  totalBytes: number;
  hasText: boolean;
}

export interface CapsuleRecord {
  id: string;
  lookupKind: 'auto' | 'custom';
  displayCode?: string;
  encryption: {
    mode: EncryptionMode;
    saltB64?: string;
    iterations?: number;
    proofHash?: string;
  };
  lifecycle: {
    createdAt: number;
    expiresAt: number;
    maxViews: RetrievalLimit;
    remainingViews: number | null;
  };
  summary: CapsuleSummary;
  payload: EncryptedEnvelope;
  blobs: CapsuleBlobRef[];
  revokeTokenHash: string;
  failedAttempts: number;
}

export interface StreamMetaRecord {
  streamId: string;
  authTokenHash: string;
  createdAt: number;
  updatedAt: number;
}

export interface StreamItemRecord {
  id: string;
  streamId: string;
  createdAt: number;
  expiresAt: number | null; // null when pinned === true
  pinned: boolean;
  summary: CapsuleSummary;
  payload: EncryptedEnvelope;
  blobs: CapsuleBlobRef[];
}

export interface PairingTicketRecord {
  code: string;
  initiatorTokenHash: string;
  initiatorPubKeyJwk: Record<string, unknown>;
  responderPubKeyJwk?: Record<string, unknown>;
  encryptedSecret?: EncryptedEnvelope;
  status: 'waiting' | 'handshake' | 'ready' | 'consumed';
  createdAt: number;
  expiresAt: number;
  attempts: number;
}

export interface AirBridgeHttpRequest {
  method: string;
  route: string; // e.g. "/capsules", "/capsules/A7K92P/preview"
  query: URLSearchParams;
  headers: Record<string, string | undefined>;
  bodyText: string;
  bodyBytes?: Uint8Array;
  clientIp: string;
  originBase: string;
}

export interface AirBridgeHttpResponse {
  status: number;
  headers?: Record<string, string>;
  json?: unknown;
  bytes?: Uint8Array;
}
