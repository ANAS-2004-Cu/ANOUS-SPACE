import { useCallback, useEffect, useRef, useState } from 'react';
import { getItem, removeItem, setItem } from '../../../shared/utils/storage';
import {
  deleteStreamItem,
  fetchStreamItems,
  presignStreamUploads,
  pushStreamItem,
  requestStreamDownloads,
  toggleStreamItemPin,
} from '../lib/apiClient';
import { downloadFilesAsZip, triggerBlobDownload } from '../lib/bundleZip';
import {
  decryptJsonEnvelope,
  deriveChannelMasterSecret,
  deriveStreamIdentity,
  detectDeviceLabel,
  encryptJsonEnvelope,
  generateMasterSecretHex,
} from '../lib/crypto';
import { downloadFile, isAbortError, uploadFiles } from '../lib/transfer';
import { describeProgress, percentOf } from '../lib/progress';
import {
  BundleItemManifest,
  CapsuleBundleManifest,
  DecryptedFileArtifact,
  DecryptedStreamItem,
  StagedFile,
  StreamProfile,
  StreamProfileKind,
} from '../types';
import { tr } from '../../../shared/i18n';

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
  const inFlightRef = useRef(new Map<string, Promise<DecryptedFileArtifact>>());
  const uploadAbortRef = useRef<AbortController | null>(null);
  const lastSignatureRef = useRef('');

  const cancelPush = useCallback(() => uploadAbortRef.current?.abort(), []);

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
      let label = tr('Device Stream', 'قناة الجهاز');
      let channelName: string | undefined;

      if (kind === 'vault' && isVaultUnlocked && vaultStreamSeed) {
        masterSecretHex = vaultStreamSeed;
        label = tr('Vault Personal Stream', 'قناة الـ Vault الشخصية');
      } else if (kind === 'channel' && storedChannel) {
        masterSecretHex = storedChannel.masterSecretHex;
        channelName = storedChannel.channelName;
        label = `#${storedChannel.channelName}`;
      } else {
        kind = 'anonymous';
        masterSecretHex = getOrCreateAnonymousSecret();
        label = tr('Paired Device Stream', 'قناة الأجهزة المرتبطة');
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
      if (!profile) return false;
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
                decryptionError: tr('Unable to decrypt item with current stream key.', 'تعذر فك تشفير العنصر بمفتاح القناة الحالي.'),
                blobs: raw.blobs,
              };
            }
          })
        );
        const signature = `${profile.streamId}|${res.items
          .map((it) => `${it.id}:${it.pinned}`)
          .join(',')}`;
        const changed = signature !== lastSignatureRef.current;
        lastSignatureRef.current = signature;
        setItems(decrypted);
        setLastSyncedAt(Date.now());
        setStreamError(null);
        return changed;
      } catch (err) {
        setStreamError(err instanceof Error ? err.message : tr('Unable to sync Private Stream.', 'تعذرت مزامنة القناة الخاصة.'));
        return false;
      } finally {
        setIsLoading(false);
        setIsSyncing(false);
      }
    },
    [profile]
  );

  // Sync on profile switch / tab entry, then poll with backoff (5s → 30s while nothing changes)
  useEffect(() => {
    if (!profile || !active) return;
    let timer = 0;
    let delay = 5000;
    let stopped = false;

    const tick = async (silent: boolean) => {
      window.clearTimeout(timer);
      if (document.visibilityState === 'visible') {
        const changed = await syncStream(silent);
        delay = changed ? 5000 : Math.min(30_000, delay * 1.5);
      }
      if (stopped) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void tick(true), delay);
    };

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      delay = 5000;
      void tick(true);
    };

    void tick(false);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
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
      if (!profile) return { ok: false, error: tr('Stream not initialized yet.', 'القناة لم تتم تهيئتها بعد.') };
      const trimmedText = text.trim();
      if (!trimmedText && files.length === 0) {
        return { ok: false, error: tr('Paste text or attach files to push to your Private Stream.', 'الصق نصًا أو أرفق ملفات لإرسالها إلى قناتك الخاصة.') };
      }

      setIsPushing(true);
      setPushProgress(0);
      setPushPhase(tr('Encrypting for Private Stream...', 'جارٍ التشفير للقناة الخاصة...'));
      const controller = new AbortController();
      uploadAbortRef.current = controller;

      try {
        const manifestItems: BundleItemManifest[] = [];
        let uploadedBlobs: Array<{ blobId: string; objectKey: string; sizeBytes: number }> = [];

        if (trimmedText) {
          manifestItems.push({
            id: `stxt_${Date.now()}`,
            kind: 'text',
            sizeBytes: new TextEncoder().encode(trimmedText).byteLength,
            textContent: trimmedText,
          });
        }

        if (files.length > 0) {
          const uploaded = await uploadFiles({
            files,
            encKey: profile.encKey,
            presign: (parts) =>
              presignStreamUploads(profile.streamId, profile.authToken, parts),
            signal: controller.signal,
            onProgress: (p) => {
              setPushProgress(Math.min(99, percentOf(p)));
              setPushPhase(describeProgress(tr('Uploading', 'جارٍ الرفع'), p));
            },
          });
          uploadedBlobs = uploaded.blobs;
          manifestItems.push(...uploaded.items);
        }

        setPushPhase(tr('Syncing encrypted envelope...', 'جارٍ مزامنة البيانات المشفّرة...'));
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
        if (isAbortError(err)) return { ok: false, error: tr('Upload cancelled.', 'تم إلغاء الرفع.') };
        return {
          ok: false,
          error: err instanceof Error ? err.message : tr('Failed to push item to Private Stream.', 'تعذر إرسال العنصر إلى القناة.'),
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
      if (!profile) return { ok: false, error: tr('Stream unavailable.', 'القناة غير متاحة.') };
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
        return { ok: false, error: err instanceof Error ? err.message : tr('Unable to update pin.', 'تعذر تحديث التثبيت.') };
      }
    },
    [profile]
  );

  const handleDeleteItem = useCallback(
    async (itemId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!profile) return { ok: false, error: tr('Stream unavailable.', 'القناة غير متاحة.') };
      try {
        await deleteStreamItem(profile.streamId, profile.authToken, itemId);
        setItems((prev) => prev.filter((it) => it.id !== itemId));
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : tr('Unable to delete item.', 'تعذر حذف العنصر.') };
      }
    },
    [profile]
  );

  const fetchAndDecryptStreamFile = useCallback(
    async (
      streamItem: DecryptedStreamItem,
      fileItem: BundleItemManifest
    ): Promise<DecryptedFileArtifact> => {
      if (!profile) throw new Error(tr('Stream unavailable.', 'القناة غير متاحة.'));
      const cacheKey = `${streamItem.id}:${fileItem.id}`;
      const existing = artifactsRef.current[cacheKey];
      if (existing) return existing;
      const pending = inFlightRef.current.get(cacheKey);
      if (pending) return pending;

      const task = (async () => {
        setDownloadingIds((prev) => ({ ...prev, [cacheKey]: 1 }));
        try {
          const { downloads } = await requestStreamDownloads(
            profile.streamId,
            profile.authToken,
            streamItem.id
          );
          const blob = await downloadFile({
            item: fileItem,
            downloads,
            encKey: profile.encKey,
            onProgress: (p) =>
              setDownloadingIds((prev) => ({
                ...prev,
                [cacheKey]: Math.max(1, Math.min(98, percentOf(p))),
              })),
          });
          const artifact: DecryptedFileArtifact = {
            itemId: fileItem.id,
            name: fileItem.name || 'download',
            mimeType: fileItem.mimeType || 'application/octet-stream',
            sizeBytes: blob.size,
            blob,
            objectUrl: URL.createObjectURL(blob),
          };
          artifactsRef.current = { ...artifactsRef.current, [cacheKey]: artifact };
          setArtifacts(artifactsRef.current);
          return artifact;
        } finally {
          inFlightRef.current.delete(cacheKey);
          setDownloadingIds((prev) => {
            const next = { ...prev };
            delete next[cacheKey];
            return next;
          });
        }
      })();
      inFlightRef.current.set(cacheKey, task);
      return task;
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
          label: tr('Paired Device Stream', 'قناة الأجهزة المرتبطة'),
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
        return { ok: false, error: tr('Channel name must be at least 3 characters.', 'اسم القناة يجب ألا يقل عن 3 خانات.') };
      }
      if (cleanPass.length < 6) {
        return { ok: false, error: tr('Passphrase must be at least 6 characters.', 'العبارة السرية يجب ألا تقل عن 6 خانات.') };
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
        label: tr('Paired Device Stream', 'قناة الأجهزة المرتبطة'),
        masterSecretHex: fresh,
        streamId: derived.streamId,
        authToken: derived.authToken,
        encKey: derived.encKey,
      });
    });
  }, [clearStreamArtifacts]);

  // The stored label was picked in whatever language was active when the stream was derived.
  const localizedProfile = profile && {
    ...profile,
    label:
      profile.kind === 'vault'
        ? tr('Vault Personal Stream', 'قناة الـ Vault الشخصية')
        : profile.kind === 'channel'
          ? profile.label
          : tr('Paired Device Stream', 'قناة الأجهزة المرتبطة'),
  };

  return {
    profile: localizedProfile,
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
    cancelPush,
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
