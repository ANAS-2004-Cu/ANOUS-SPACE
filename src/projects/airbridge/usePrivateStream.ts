import { useCallback, useEffect, useRef, useState } from 'react';
import { getItem, removeItem, setItem } from '../../shared/utils/storage';
import {
  deleteStreamItem,
  downloadBlobBytes,
  fetchStreamItems,
  presignStreamUploads,
  pushStreamItem,
  requestStreamDownloads,
  toggleStreamItemPin,
  uploadBlobDirect,
} from './apiClient';
import { downloadFilesAsZip, triggerBlobDownload } from './bundleZip';
import {
  decryptBytes,
  decryptJsonEnvelope,
  deriveChannelMasterSecret,
  deriveStreamIdentity,
  detectDeviceLabel,
  encryptBytes,
  encryptJsonEnvelope,
  generateMasterSecretHex,
} from './crypto';
import {
  BundleItemManifest,
  CapsuleBundleManifest,
  DecryptedFileArtifact,
  DecryptedStreamItem,
  StagedFile,
  StreamProfile,
  StreamProfileKind,
} from './types';

const ANON_SECRET_KEY = 'anous_airbridge_anon_stream_secret_v1';
const CUSTOM_CHANNEL_KEY = 'anous_airbridge_custom_channel_v1';

interface StoredChannel {
  channelName: string;
  masterSecretHex: string;
}

function getOrCreateAnonymousSecret(): string {
  const existing = getItem(ANON_SECRET_KEY);
  if (existing && /^[0-9a-f]{64}$/i.test(existing)) {
    return existing;
  }
  const fresh = generateMasterSecretHex();
  setItem(ANON_SECRET_KEY, fresh);
  return fresh;
}

function loadStoredChannel(): StoredChannel | null {
  try {
    const raw = getItem(CUSTOM_CHANNEL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredChannel;
    if (
      parsed &&
      typeof parsed.channelName === 'string' &&
      /^[0-9a-f]{64}$/i.test(parsed.masterSecretHex || '')
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupt
  }
  return null;
}

export function usePrivateStream(options: {
  active: boolean;
  isVaultUnlocked: boolean;
  vaultStreamSeed: string | null;
}) {
  const { active, isVaultUnlocked, vaultStreamSeed } = options;

  const [preferredKind, setPreferredKind] = useState<StreamProfileKind>(() =>
    isVaultUnlocked && vaultStreamSeed ? 'vault' : 'anonymous'
  );
  const [profile, setProfile] = useState<StreamProfile | null>(null);
  const [storedChannel, setStoredChannel] = useState<StoredChannel | null>(() =>
    loadStoredChannel()
  );

  const [items, setItems] = useState<DecryptedStreamItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPushing, setIsPushing] = useState(false);
  const [pushPhase, setPushPhase] = useState('');
  const [pushProgress, setPushProgress] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Cached decrypted file artifacts keyed by `${streamItemId}:${fileItemId}`
  const [artifacts, setArtifacts] = useState<Record<string, DecryptedFileArtifact>>({});
  const [downloadingIds, setDownloadingIds] = useState<Record<string, number>>({});
  const artifactsRef = useRef(artifacts);
  artifactsRef.current = artifacts;

  const clearStreamArtifacts = useCallback(() => {
    for (const art of Object.values(artifactsRef.current)) {
      URL.revokeObjectURL(art.objectUrl);
    }
    setArtifacts({});
    setDownloadingIds({});
  }, []);

  useEffect(() => {
    return () => {
      for (const art of Object.values(artifactsRef.current)) {
        URL.revokeObjectURL(art.objectUrl);
      }
    };
  }, []);

  // Automatically switch to Vault Personal Stream when Vault unlocks (convenience shortcut),
  // and cleanly fall back to anonymous stream when Vault locks
  const prevVaultRef = useRef(isVaultUnlocked);
  useEffect(() => {
    if (isVaultUnlocked && vaultStreamSeed && !prevVaultRef.current) {
      setPreferredKind('vault');
    } else if (!isVaultUnlocked && preferredKind === 'vault') {
      setPreferredKind('anonymous');
    }
    prevVaultRef.current = isVaultUnlocked;
  }, [isVaultUnlocked, vaultStreamSeed, preferredKind]);

  // Derive active cryptographic stream profile
  useEffect(() => {
    let cancelled = false;

    const resolveProfile = async () => {
      let kind: StreamProfileKind = preferredKind;
      let masterSecretHex = '';
      let label = 'Device Stream';
      let channelName: string | undefined;

      if (kind === 'vault' && isVaultUnlocked && vaultStreamSeed) {
        masterSecretHex = vaultStreamSeed;
        label = 'Vault Personal Stream';
      } else if (kind === 'channel' && storedChannel) {
        masterSecretHex = storedChannel.masterSecretHex;
        channelName = storedChannel.channelName;
        label = `#${storedChannel.channelName}`;
      } else {
        kind = 'anonymous';
        masterSecretHex = getOrCreateAnonymousSecret();
        label = 'Paired Device Stream';
      }

      const derived = await deriveStreamIdentity(masterSecretHex);
      if (!cancelled) {
        clearStreamArtifacts();
        setItems([]);
        setStreamError(null);
        setProfile({
          kind,
          label,
          channelName,
          masterSecretHex,
          streamId: derived.streamId,
          authToken: derived.authToken,
          encKey: derived.encKey,
        });
      }
    };

    void resolveProfile();
    return () => {
      cancelled = true;
    };
  }, [preferredKind, isVaultUnlocked, vaultStreamSeed, storedChannel, clearStreamArtifacts]);

  const syncStream = useCallback(
    async (silent = false) => {
      if (!profile) return;
      if (!silent) setIsLoading(true);
      setIsSyncing(true);
      try {
        const res = await fetchStreamItems(profile.streamId, profile.authToken);
        const decrypted: DecryptedStreamItem[] = await Promise.all(
          res.items.map(async (raw) => {
            try {
              const manifest = await decryptJsonEnvelope<CapsuleBundleManifest>(
                raw.payload,
                profile.encKey
              );
              return {
                id: raw.id,
                streamId: raw.streamId,
                createdAt: raw.createdAt,
                expiresAt: raw.expiresAt,
                pinned: raw.pinned,
                summary: raw.summary,
                manifest,
                blobs: raw.blobs,
              };
            } catch {
              return {
                id: raw.id,
                streamId: raw.streamId,
                createdAt: raw.createdAt,
                expiresAt: raw.expiresAt,
                pinned: raw.pinned,
                summary: raw.summary,
                manifest: null,
                decryptionError: 'Unable to decrypt item with current stream key.',
                blobs: raw.blobs,
              };
            }
          })
        );
        setItems(decrypted);
        setLastSyncedAt(Date.now());
        setStreamError(null);
      } catch (err) {
        setStreamError(err instanceof Error ? err.message : 'Unable to sync Private Stream.');
      } finally {
        setIsLoading(false);
        setIsSyncing(false);
      }
    },
    [profile]
  );

  // Sync immediately on profile switch or entering stream tab + adaptive 5s polling while visible
  useEffect(() => {
    if (!profile || !active) return;
    void syncStream(false);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncStream(true);
      }
    }, 5000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncStream(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [profile, active, syncStream]);

  // Push E2EE text/files bundle to Private Stream
  const pushToStream = useCallback(
    async (
      text: string,
      files: StagedFile[],
      pinned = false
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) return { ok: false, error: 'Stream not initialized yet.' };
      const trimmedText = text.trim();
      if (!trimmedText && files.length === 0) {
        return { ok: false, error: 'Paste text or attach files to push to your Private Stream.' };
      }

      setIsPushing(true);
      setPushProgress(0);
      setPushPhase('Encrypting for Private Stream...');

      try {
        const manifestItems: BundleItemManifest[] = [];
        const uploadedBlobs: Array<{
          blobId: string;
          objectKey: string;
          sizeBytes: number;
          ivB64?: string;
        }> = [];

        if (trimmedText) {
          manifestItems.push({
            id: `stxt_${Date.now()}`,
            kind: 'text',
            sizeBytes: new TextEncoder().encode(trimmedText).byteLength,
            textContent: trimmedText,
          });
        }

        if (files.length > 0) {
          const encryptedFiles: Array<{
            staged: StagedFile;
            blobId: string;
            ciphertext: Uint8Array;
            ivB64: string;
          }> = [];

          for (let i = 0; i < files.length; i += 1) {
            const staged = files[i];
            setPushPhase(`Encrypting ${staged.name} (${i + 1}/${files.length})...`);
            const raw = new Uint8Array(await staged.file.arrayBuffer());
            const { ciphertext, ivB64 } = await encryptBytes(raw, profile.encKey);
            encryptedFiles.push({
              staged,
              blobId: `sf${i + 1}_${staged.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}`,
              ciphertext,
              ivB64,
            });
          }

          setPushPhase('Requesting direct upload URLs...');
          const presign = await presignStreamUploads(
            profile.streamId,
            profile.authToken,
            encryptedFiles.map((ef) => ({
              blobId: ef.blobId,
              sizeBytes: ef.ciphertext.byteLength,
            }))
          );

          const totalBytes = encryptedFiles.reduce((s, ef) => s + ef.ciphertext.byteLength, 0) || 1;
          let completed = 0;

          for (let i = 0; i < encryptedFiles.length; i += 1) {
            const ef = encryptedFiles[i];
            const target = presign.uploads.find((u) => u.blobId === ef.blobId) || presign.uploads[i];
            setPushPhase(`Uploading ${ef.staged.name} (${i + 1}/${encryptedFiles.length})...`);

            await uploadBlobDirect(target, ef.ciphertext, (loaded) => {
              setPushProgress(Math.min(99, Math.round(((completed + loaded) / totalBytes) * 100)));
            });
            completed += ef.ciphertext.byteLength;
            setPushProgress(Math.min(99, Math.round((completed / totalBytes) * 100)));

            uploadedBlobs.push({
              blobId: target.blobId,
              objectKey: target.objectKey,
              sizeBytes: ef.ciphertext.byteLength,
              ivB64: ef.ivB64,
            });

            manifestItems.push({
              id: ef.staged.id,
              kind: 'file',
              name: ef.staged.name,
              mimeType: ef.staged.mimeType || 'application/octet-stream',
              sizeBytes: ef.staged.sizeBytes,
              blobId: target.blobId,
              ivB64: ef.ivB64,
            });
          }
        }

        setPushPhase('Syncing encrypted envelope...');
        const manifest: CapsuleBundleManifest = {
          version: 1,
          createdAt: Date.now(),
          deviceLabel: detectDeviceLabel(),
          items: manifestItems,
        };
        const payload = await encryptJsonEnvelope(manifest, profile.encKey);
        const totalSize = manifestItems.reduce((sum, it) => sum + it.sizeBytes, 0);

        const res = await pushStreamItem(profile.streamId, profile.authToken, {
          pinned,
          summary: {
            itemCount: manifestItems.length,
            fileCount: files.length,
            totalBytes: totalSize,
            hasText: Boolean(trimmedText),
          },
          payload,
          blobs: uploadedBlobs,
        });

        setPushProgress(100);
        const newDecrypted: DecryptedStreamItem = {
          id: res.item.id,
          streamId: res.item.streamId,
          createdAt: res.item.createdAt,
          expiresAt: res.item.expiresAt,
          pinned: res.item.pinned,
          summary: res.item.summary,
          manifest,
          blobs: res.item.blobs,
        };
        setItems((prev) => [newDecrypted, ...prev]);
        setLastSyncedAt(Date.now());
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to push item to Private Stream.',
        };
      } finally {
        setIsPushing(false);
        setPushPhase('');
        setPushProgress(0);
      }
    },
    [profile]
  );

  const handleTogglePin = useCallback(
    async (item: DecryptedStreamItem): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) return { ok: false, error: 'Stream unavailable.' };
      const nextPinned = !item.pinned;
      try {
        const res = await toggleStreamItemPin(
          profile.streamId,
          profile.authToken,
          item.id,
          nextPinned
        );
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, pinned: res.item.pinned, expiresAt: res.item.expiresAt }
              : it
          )
        );
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to update pin.' };
      }
    },
    [profile]
  );

  const handleDeleteItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) return { ok: false, error: 'Stream unavailable.' };
      try {
        await deleteStreamItem(profile.streamId, profile.authToken, itemId);
        setItems((prev) => prev.filter((it) => it.id !== itemId));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to delete item.' };
      }
    },
    [profile]
  );

  const fetchAndDecryptStreamFile = useCallback(
    async (
      streamItem: DecryptedStreamItem,
      fileItem: BundleItemManifest
    ): Promise<DecryptedFileArtifact> => {
      if (!profile) throw new Error('Stream unavailable.');
      if (!fileItem.blobId) throw new Error('Missing file blob reference.');
      const cacheKey = `${streamItem.id}:${fileItem.id}`;
      const existing = artifactsRef.current[cacheKey];
      if (existing) return existing;

      setDownloadingIds((prev) => ({ ...prev, [cacheKey]: 1 }));
      try {
        const { downloads } = await requestStreamDownloads(
          profile.streamId,
          profile.authToken,
          streamItem.id
        );
        const dl = downloads.find((d) => d.blobId === fileItem.blobId);
        if (!dl) throw new Error('Download URL not found for file.');

        const cipherBytes = await downloadBlobBytes(dl.url, (loaded, total) => {
          const pct = total > 0 ? Math.min(98, Math.round((loaded / total) * 100)) : 50;
          setDownloadingIds((prev) => ({ ...prev, [cacheKey]: pct }));
        });

        const ivB64 = fileItem.ivB64 || dl.ivB64;
        if (!ivB64) throw new Error('Missing file decryption IV.');
        const plainBytes = await decryptBytes(cipherBytes, ivB64, profile.encKey);

        const copy = new Uint8Array(plainBytes.byteLength);
        copy.set(plainBytes);
        const blob = new Blob([copy.buffer], {
          type: fileItem.mimeType || 'application/octet-stream',
        });
        const objectUrl = URL.createObjectURL(blob);

        const artifact: DecryptedFileArtifact = {
          itemId: fileItem.id,
          blobId: fileItem.blobId,
          name: fileItem.name || 'download',
          mimeType: fileItem.mimeType || 'application/octet-stream',
          sizeBytes: blob.size,
          blob,
          objectUrl,
        };

        setArtifacts((prev) => ({ ...prev, [cacheKey]: artifact }));
        return artifact;
      } finally {
        setDownloadingIds((prev) => {
          const next = { ...prev };
          delete next[cacheKey];
          return next;
        });
      }
    },
    [profile]
  );

  const downloadStreamFile = useCallback(
    async (streamItem: DecryptedStreamItem, fileItem: BundleItemManifest) => {
      const art = await fetchAndDecryptStreamFile(streamItem, fileItem);
      triggerBlobDownload(art.blob, art.name);
    },
    [fetchAndDecryptStreamFile]
  );

  const downloadAllStreamItemFiles = useCallback(
    async (streamItem: DecryptedStreamItem) => {
      if (!streamItem.manifest) return;
      const files = streamItem.manifest.items.filter((it) => it.kind === 'file');
      if (files.length === 0) return;
      if (files.length === 1) {
        await downloadStreamFile(streamItem, files[0]);
        return;
      }
      const entries: Array<{ name: string; blob: Blob }> = [];
      for (const f of files) {
        const art = await fetchAndDecryptStreamFile(streamItem, f);
        entries.push({ name: art.name, blob: art.blob });
      }
      await downloadFilesAsZip(entries, `airbridge-stream-${streamItem.id.slice(0, 8)}.zip`);
    },
    [downloadStreamFile, fetchAndDecryptStreamFile]
  );

  // Pair via 6-digit One-Time ECDH handshake
  const adoptPairedSecret = useCallback((masterSecretHex: string, channelName?: string) => {
    if (channelName) {
      const next: StoredChannel = { channelName, masterSecretHex };
      setItem(CUSTOM_CHANNEL_KEY, JSON.stringify(next));
      setStoredChannel(next);
      setPreferredKind('channel');
    } else {
      setItem(ANON_SECRET_KEY, masterSecretHex);
      setPreferredKind('anonymous');
      // Force re-derivation by creating a fresh reference via state toggle
      setProfile(null);
      void deriveStreamIdentity(masterSecretHex).then((derived) => {
        setProfile({
          kind: 'anonymous',
          label: 'Paired Device Stream',
          masterSecretHex,
          streamId: derived.streamId,
          authToken: derived.authToken,
          encKey: derived.encKey,
        });
      });
    }
  }, []);

  // Join or switch to a Custom Channel + Passphrase room
  const connectCustomChannel = useCallback(
    async (channelName: string, passphrase: string): Promise<{ ok: boolean; error?: string }> => {
      const cleanName = channelName.trim();
      const cleanPass = passphrase.trim();
      if (cleanName.length < 3) {
        return { ok: false, error: 'Channel name must be at least 3 characters.' };
      }
      if (cleanPass.length < 6) {
        return { ok: false, error: 'Passphrase must be at least 6 characters.' };
      }
      const secretHex = await deriveChannelMasterSecret(cleanName, cleanPass);
      const next: StoredChannel = { channelName: cleanName, masterSecretHex: secretHex };
      setItem(CUSTOM_CHANNEL_KEY, JSON.stringify(next));
      setStoredChannel(next);
      setPreferredKind('channel');
      return { ok: true };
    },
    []
  );

  const leaveCustomChannel = useCallback(() => {
    removeItem(CUSTOM_CHANNEL_KEY);
    setStoredChannel(null);
    setPreferredKind(isVaultUnlocked && vaultStreamSeed ? 'vault' : 'anonymous');
  }, [isVaultUnlocked, vaultStreamSeed]);

  const regenerateAnonymousRoom = useCallback(() => {
    const fresh = generateMasterSecretHex();
    setItem(ANON_SECRET_KEY, fresh);
    setPreferredKind('anonymous');
    void deriveStreamIdentity(fresh).then((derived) => {
      clearStreamArtifacts();
      setItems([]);
      setProfile({
        kind: 'anonymous',
        label: 'Paired Device Stream',
        masterSecretHex: fresh,
        streamId: derived.streamId,
        authToken: derived.authToken,
        encKey: derived.encKey,
      });
    });
  }, [clearStreamArtifacts]);

  return {
    profile,
    preferredKind,
    setPreferredKind,
    storedChannel,
    items,
    isLoading,
    isSyncing,
    isPushing,
    pushPhase,
    pushProgress,
    lastSyncedAt,
    streamError,
    artifacts,
    downloadingIds,
    syncStream,
    pushToStream,
    handleTogglePin,
    handleDeleteItem,
    fetchAndDecryptStreamFile,
    downloadStreamFile,
    downloadAllStreamItemFiles,
    adoptPairedSecret,
    connectCustomChannel,
    leaveCustomChannel,
    regenerateAnonymousRoom,
  };
}
