export type AirBridgeMode = 'capsule' | 'stream';

export type TtlPreset = '10m' | '1h' | '24h' | '7d' | '30d';
export type RetrievalLimit = 1 | 3 | null;
export type AddressMode = 'auto' | 'custom';
export type EncryptionMode = 'none' | 'pin' | 'passphrase';

export const AIRBRIDGE_UI_LIMITS = {
  MAX_BUNDLE_BYTES: 200 * 1024 * 1024, // 200 MB
  MAX_FILES_PER_BUNDLE: 25,
  MAX_STREAM_ITEMS: 150,
} as const;

export interface EncryptedEnvelope {
  encrypted: boolean;
  ciphertextB64: string;
  ivB64?: string;
}

export interface StagedFile {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  mimeType: string;
  previewUrl?: string; // Object URL for image preview while staged
}

export interface BundleItemManifest {
  id: string;
  kind: 'text' | 'file';
  name?: string;
  mimeType?: string;
  sizeBytes: number;
  textContent?: string;
  /** Ordered parts of a file. */
  chunks?: Array<{ blobId: string; ivB64?: string }>;
  /** Single-object format, kept so capsules created before chunking still open. */
  blobId?: string;
  ivB64?: string;
}

export interface CapsuleBundleManifest {
  version: 1;
  createdAt: number;
  deviceLabel?: string;
  items: BundleItemManifest[];
}

export interface CapsuleSummary {
  itemCount: number;
  fileCount: number;
  totalBytes: number;
  hasText: boolean;
}

export interface CapsulePreviewData {
  id: string;
  lookupKind: 'auto' | 'custom';
  lookupId: string;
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
  failedAttempts: number;
  maxFailedAttempts: number;
}

export interface BlobDownloadDescriptor {
  blobId: string;
  url: string;
  sizeBytes: number;
  ivB64?: string;
  relayToken?: string;
}

export interface DecryptedFileArtifact {
  itemId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  objectUrl: string;
}

export interface RevealedCapsule {
  id: string;
  lookupKind: 'auto' | 'custom';
  displayCode?: string;
  encryptionMode: EncryptionMode;
  lifecycle: {
    createdAt: number;
    expiresAt: number;
    maxViews: RetrievalLimit;
    remainingViews: number | null;
  };
  burnedNow: boolean;
  manifest: CapsuleBundleManifest;
  downloads: BlobDownloadDescriptor[];
  encKey: CryptoKey | null;
  ackToken?: string;
}

export interface SenderReceipt {
  id: string;
  lookupKind: 'auto' | 'custom';
  lookupId: string;
  displayCode?: string;
  customKeyHint?: string;
  shareUrl: string;
  encryptionMode: EncryptionMode;
  createdAt: number;
  expiresAt: number;
  maxViews: RetrievalLimit;
  remainingViews: number | null;
  revokeToken: string;
  summary: CapsuleSummary;
  status: 'live' | 'burned' | 'expired' | 'revoked';
}

export type StreamProfileKind = 'anonymous' | 'channel' | 'vault';

export interface StreamProfile {
  kind: StreamProfileKind;
  label: string;
  channelName?: string;
  masterSecretHex: string;
  streamId: string;
  authToken: string;
  encKey: CryptoKey;
}

export interface RawStreamItem {
  id: string;
  streamId: string;
  createdAt: number;
  expiresAt: number | null;
  pinned: boolean;
  summary: CapsuleSummary;
  payload: EncryptedEnvelope;
  blobs: Array<{
    blobId: string;
    objectKey: string;
    sizeBytes: number;
    ivB64?: string;
  }>;
}

export interface DecryptedStreamItem {
  id: string;
  streamId: string;
  createdAt: number;
  expiresAt: number | null;
  pinned: boolean;
  summary: CapsuleSummary;
  manifest: CapsuleBundleManifest | null;
  decryptionError?: string;
  blobs: RawStreamItem['blobs'];
}

export type SmartContentKind = 'json' | 'colors' | 'url' | 'code' | 'text';
