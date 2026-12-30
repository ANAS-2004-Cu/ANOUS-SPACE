import { useCallback, useEffect, useRef, useState } from 'react';
import { getItem, setItem } from '../../../shared/utils/storage';
import {
  AirBridgeApiError,
  ackBurnedCapsule,
  checkCustomKeyAvailability,
  claimCapsule,
  createCapsule,
  fetchCapsuleStatus,
  presignCapsuleUploads,
  previewCapsule,
  revokeCapsule,
} from '../lib/apiClient';
import { downloadFilesAsZip, triggerBlobDownload } from '../lib/bundleZip';
import { parseReceiveInput } from '../lib/contentDetect';
import {
  PBKDF2_ITERATIONS,
  base64ToBytes,
  bytesToBase64,
  computeCustomKeyLookupHash,
  computeLegacyCustomKeyLookupHash,
  decodePlainEnvelope,
  decryptJsonEnvelope,
  derivePassphraseKeys,
  detectDeviceLabel,
  encodePlainEnvelope,
  encryptJsonEnvelope,
  randomBytes,
} from '../lib/crypto';
import { downloadFile, isAbortError, uploadFiles } from '../lib/transfer';
import { describeProgress, percentOf } from '../lib/progress';
import {
  AddressMode,
  BundleItemManifest,
  CapsuleBundleManifest,
  CapsulePreviewData,
  DecryptedFileArtifact,
  EncryptionMode,
  RetrievalLimit,
  RevealedCapsule,
  SenderReceipt,
  StagedFile,
  TtlPreset,
} from '../types';
import { tr } from '../../../shared/i18n';

const RECEIPTS_STORAGE_KEY = 'anous_airbridge_receipts_v1';

async function previewCustomKey(key: string) {
  const hash = await computeCustomKeyLookupHash(key);
  try {
    return { lookupId: hash, data: await previewCapsule('custom', hash) };
  } catch (err) {
    if (!(err instanceof AirBridgeApiError) || err.status !== 404) throw err;
    const legacy = await computeLegacyCustomKeyLookupHash(key);
    return { lookupId: legacy, data: await previewCapsule('custom', legacy) };
  }
}

export type CustomKeyStatus = 'idle' | 'too_short' | 'checking' | 'available' | 'taken' | 'error';

function loadStoredReceipts(): SenderReceipt[] {
  try {
    const raw = getItem(RECEIPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return (parsed as SenderReceipt[])
      .filter((r) => r && r.id && r.revokeToken)
      .map((r) => (r.status === 'live' && r.expiresAt <= now ? { ...r, status: 'expired' as const } : r))
      .slice(0, 12);
  } catch {
    return [];
  }
}

function saveStoredReceipts(receipts: SenderReceipt[]): void {
  setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(receipts.slice(0, 12)));
}

export function useQuickCapsule() {
  // Addressing & security options
  const [addressMode, setAddressMode] = useState<AddressMode>('auto');
  const [customKey, setCustomKey] = useState('');
  const [customKeyStatus, setCustomKeyStatus] = useState<CustomKeyStatus>('idle');
  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinValue, setPinValue] = useState('');

  // Dual self-destruct lifecycle
  const [ttlPreset, setTtlPreset] = useState<TtlPreset>('1h');
  const [maxViews, setMaxViews] = useState<RetrievalLimit>(1);

  // Sending progress & receipts
  const [isSending, setIsSending] = useState(false);
  const [sendPhase, setSendPhase] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [receipts, setReceipts] = useState<SenderReceipt[]>(() => loadStoredReceipts());
  const [activeReceiptId, setActiveReceiptId] = useState<string | null>(() => {
    const stored = loadStoredReceipts();
    const live = stored.find((r) => r.status === 'live');
    return live ? live.id : null;
  });

  // Receiving state (Two-step bot-safe reveal)
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [preview, setPreview] = useState<CapsulePreviewData | null>(null);
  const [prefilledSecret, setPrefilledSecret] = useState<string>('');
  const [revealed, setRevealed] = useState<RevealedCapsule | null>(null);

  // Decrypted file artifacts cache (for revealed capsule)
  const [artifacts, setArtifacts] = useState<Record<string, DecryptedFileArtifact>>({});
  const [downloadingIds, setDownloadingIds] = useState<Record<string, number>>({});
  const [isZippingAll, setIsZippingAll] = useState(false);

  const artifactsRef = useRef(artifacts);
  artifactsRef.current = artifacts;
  const ackedIdsRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef(new Map<string, Promise<DecryptedFileArtifact>>());
  const uploadAbortRef = useRef<AbortController | null>(null);

  const cancelSend = useCallback(() => uploadAbortRef.current?.abort(), []);

  // Clean up object URLs on unmount or when revealed capsule resets
  const clearArtifacts = useCallback(() => {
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

  // Persist receipts
  useEffect(() => {
    saveStoredReceipts(receipts);
  }, [receipts]);

  // Debounced real-time custom key availability check
  useEffect(() => {
    if (addressMode !== 'custom') {
      setCustomKeyStatus('idle');
      return;
    }
    const trimmed = customKey.trim();
    if (!trimmed) {
      setCustomKeyStatus('idle');
      return;
    }
    if (trimmed.length < 6) {
      setCustomKeyStatus('too_short');
      return;
    }

    let cancelled = false;
    setCustomKeyStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const hash = await computeCustomKeyLookupHash(trimmed);
        const res = await checkCustomKeyAvailability(hash);
        if (!cancelled) {
          setCustomKeyStatus(res.available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) {
          setCustomKeyStatus('error');
        }
      }
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addressMode, customKey]);

  const activeReceipt = receipts.find((r) => r.id === activeReceiptId) || null;

  // Poll live status of the currently displayed sender receipt
  const refreshReceiptStatus = useCallback(async (receipt: SenderReceipt) => {
    if (receipt.status !== 'live') return;
    try {
      const status = await fetchCapsuleStatus(
        receipt.lookupKind,
        receipt.lookupId,
        receipt.revokeToken
      );
      setReceipts((prev) =>
        prev.map((r) => {
          if (r.id !== receipt.id) return r;
          if (!status.active) {
            return {
              ...r,
              status: status.status === 'expired' ? 'expired' : 'burned',
              remainingViews: r.maxViews !== null ? 0 : r.remainingViews,
            };
          }
          return {
            ...r,
            remainingViews:
              status.remainingViews !== undefined ? status.remainingViews : r.remainingViews,
            expiresAt: status.expiresAt ?? r.expiresAt,
          };
        })
      );
    } catch {
      // Ignore transient polling failures
    }
  }, []);

  useEffect(() => {
    if (!activeReceipt || activeReceipt.status !== 'live') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshReceiptStatus(activeReceipt);
      }
    }, 8000);
    return () => window.clearInterval(interval);
  }, [activeReceipt, refreshReceiptStatus]);

  // Create & upload Quick Capsule
  const sendCapsule = useCallback(
    async (
      text: string,
      files: StagedFile[]
    ): Promise<{ ok: true; receipt: SenderReceipt } | { ok: false; error: string }> => {
      const trimmedText = text.trim();
      if (!trimmedText && files.length === 0) {
        return { ok: false, error: tr('Add text, paste content, or attach files to create a capsule.', 'أضف نصًا أو الصق محتوى أو أرفق ملفات لإنشاء Capsule.') };
      }

      if (addressMode === 'custom') {
        if (customKey.trim().length < 6) {
          return { ok: false, error: tr('Custom key must be at least 6 characters.', 'المفتاح المخصص يجب ألا يقل عن 6 خانات.') };
        }
        if (customKeyStatus === 'taken') {
          return { ok: false, error: tr('That custom key is already in use. Choose another key.', 'هذا المفتاح مستخدم بالفعل. اختر غيره.') };
        }
      }

      if (addressMode === 'auto' && pinEnabled && pinValue.trim().length < 4) {
        return { ok: false, error: tr('PIN must be at least 4 characters.', 'رمز PIN يجب ألا يقل عن 4 خانات.') };
      }

      setIsSending(true);
      setUploadProgress(0);
      setSendPhase(tr('Preparing bundle...', 'جارٍ تجهيز المجموعة...'));
      const controller = new AbortController();
      uploadAbortRef.current = controller;

      try {
        const encMode: EncryptionMode =
          addressMode === 'custom' ? 'passphrase' : pinEnabled ? 'pin' : 'none';

        let encKey: CryptoKey | null = null;
        let saltB64: string | undefined;
        let proofHash: string | undefined;
        let customKeyHash: string | undefined;

        if (encMode !== 'none') {
          setSendPhase(tr('Deriving Zero-Knowledge E2EE key...', 'جارٍ اشتقاق مفتاح التشفير...'));
          const secret = encMode === 'passphrase' ? customKey.trim() : pinValue.trim();
          const salt = randomBytes(16);
          saltB64 = bytesToBase64(salt);
          const derived = await derivePassphraseKeys(secret, salt, PBKDF2_ITERATIONS);
          encKey = derived.encKey;
          proofHash = derived.proofHash;
        }

        if (addressMode === 'custom') {
          customKeyHash = await computeCustomKeyLookupHash(customKey.trim());
        }

        const manifestItems: BundleItemManifest[] = [];

        if (trimmedText) {
          const textBytes = new TextEncoder().encode(trimmedText).byteLength;
          manifestItems.push({
            id: `txt_${Date.now()}`,
            kind: 'text',
            sizeBytes: textBytes,
            textContent: trimmedText,
          });
        }

        let uploadedBlobs: Array<{ blobId: string; objectKey: string; sizeBytes: number }> = [];
        if (files.length > 0) {
          setSendPhase(tr('Uploading...', 'جارٍ الرفع...'));
          const uploaded = await uploadFiles({
            files,
            encKey,
            presign: presignCapsuleUploads,
            signal: controller.signal,
            onProgress: (p) => {
              setUploadProgress(Math.min(99, percentOf(p)));
              setSendPhase(describeProgress(tr('Uploading', 'جارٍ الرفع'), p));
            },
          });
          uploadedBlobs = uploaded.blobs;
          manifestItems.push(...uploaded.items);
        }

        setSendPhase(tr('Sealing capsule...', 'جارٍ إغلاق الـ Capsule...'));
        const manifest: CapsuleBundleManifest = {
          version: 1,
          createdAt: Date.now(),
          deviceLabel: detectDeviceLabel(),
          items: manifestItems,
        };

        const payload = encKey
          ? await encryptJsonEnvelope(manifest, encKey)
          : encodePlainEnvelope(manifest);

        const totalBytes = manifestItems.reduce((sum, item) => sum + item.sizeBytes, 0);
        const created = await createCapsule({
          lookupKind: addressMode,
          customKeyHash,
          ttlPreset,
          maxViews,
          encryption: {
            mode: encMode,
            saltB64,
            iterations: encMode !== 'none' ? PBKDF2_ITERATIONS : undefined,
            proofHash,
          },
          summary: {
            itemCount: manifestItems.length,
            fileCount: files.length,
            totalBytes,
            hasText: Boolean(trimmedText),
          },
          payload,
          blobs: uploadedBlobs,
        });

        setUploadProgress(100);

        const shareUrl =
          created.lookupKind === 'auto' && created.displayCode
            ? `${window.location.origin}/airbridge/c/${created.displayCode}`
            : `${window.location.origin}/airbridge`;

        const receipt: SenderReceipt = {
          id: created.id,
          lookupKind: created.lookupKind,
          lookupId: created.lookupId,
          displayCode: created.displayCode,
          customKeyHint:
            created.lookupKind === 'custom'
              ? `${customKey.trim().slice(0, 2)}•••${customKey.trim().slice(-2)}`
              : undefined,
          shareUrl,
          encryptionMode: encMode,
          createdAt: Date.now(),
          expiresAt: created.expiresAt,
          maxViews: created.maxViews,
          remainingViews: created.remainingViews,
          revokeToken: created.revokeToken,
          summary: created.summary,
          status: 'live',
        };

        setReceipts((prev) => [receipt, ...prev].slice(0, 12));
        setActiveReceiptId(receipt.id);
        setPreview(null);
        setRevealed(null);
        clearArtifacts();

        if (addressMode === 'custom') {
          setCustomKey('');
          setCustomKeyStatus('idle');
        }
        if (pinEnabled) {
          setPinValue('');
        }

        return { ok: true, receipt };
      } catch (err) {
        if (isAbortError(err)) return { ok: false, error: tr('Upload cancelled.', 'تم إلغاء الرفع.') };
        const message =
          err instanceof Error ? err.message : tr('Failed to create Quick Capsule.', 'تعذر إنشاء الـ Capsule.');
        return { ok: false, error: message };
      } finally {
        setIsSending(false);
        setSendPhase('');
        setUploadProgress(0);
      }
    },
    [addressMode, customKey, customKeyStatus, pinEnabled, pinValue, ttlPreset, maxViews, clearArtifacts]
  );

  const handleRevokeReceipt = useCallback(
    async (receipt: SenderReceipt): Promise<{ ok: boolean; error?: string }> => {
      try {
        await revokeCapsule(receipt.lookupKind, receipt.lookupId, receipt.revokeToken);
        setReceipts((prev) =>
          prev.map((r) => (r.id === receipt.id ? { ...r, status: 'revoked', remainingViews: 0 } : r))
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : tr('Unable to revoke capsule.', 'تعذر إلغاء الـ Capsule.'),
        };
      }
    },
    []
  );

  const dismissReceipt = useCallback((receiptId: string) => {
    setReceipts((prev) => prev.filter((r) => r.id !== receiptId));
    setActiveReceiptId((curr) => (curr === receiptId ? null : curr));
  }, []);

  // Step 1: Bot-Safe Preview Lookup (never burns views!)
  const lookupCapsule = useCallback(
    async (rawInput: string): Promise<{ ok: boolean; error?: string }> => {
      const parsed = parseReceiveInput(rawInput);
      if (!parsed) {
        return { ok: false, error: tr('Enter a 6-character code, custom key, or AirBridge link.', 'أدخل كودًا من 6 خانات أو مفتاحًا مخصصًا أو رابط AirBridge.') };
      }

      setIsLookingUp(true);
      setReceiveError(null);
      setPreview(null);
      setRevealed(null);
      clearArtifacts();

      try {
        if (parsed.kind === 'auto' && parsed.normalizedCode) {
          try {
            const data = await previewCapsule('auto', parsed.normalizedCode);
            setPreview({ ...data, lookupId: parsed.normalizedCode });
            setPrefilledSecret('');
            return { ok: true };
          } catch (err) {
            // If someone chose a 6-char custom key that happens to match the auto-code charset, fall back to custom lookup
            if (err instanceof AirBridgeApiError && err.status === 404) {
              const { data, lookupId } = await previewCustomKey(rawInput.trim());
              setPreview({ ...data, lookupId });
              setPrefilledSecret(rawInput.trim());
              return { ok: true };
            }
            throw err;
          }
        } else if (parsed.customKey) {
          const { data, lookupId } = await previewCustomKey(parsed.customKey);
          setPreview({ ...data, lookupId });
          setPrefilledSecret(parsed.customKey);
          return { ok: true };
        }
        return { ok: false, error: tr('Invalid capsule code or key.', 'كود أو مفتاح غير صالح.') };
      } catch (err) {
        const msg = err instanceof Error ? err.message : tr('Capsule not found or expired.', 'الـ Capsule غير موجودة أو انتهت.');
        setReceiveError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsLookingUp(false);
      }
    },
    [clearArtifacts]
  );

  // Download and decrypt a single file from the revealed capsule
  const fetchAndDecryptFile = useCallback(
    async (
      capsule: RevealedCapsule,
      item: BundleItemManifest
    ): Promise<DecryptedFileArtifact> => {
      const existing = artifactsRef.current[item.id];
      if (existing) return existing;
      const pending = inFlightRef.current.get(item.id);
      if (pending) return pending;

      const task = (async () => {
        setDownloadingIds((prev) => ({ ...prev, [item.id]: 1 }));
        try {
          const blob = await downloadFile({
            item,
            downloads: capsule.downloads,
            encKey: capsule.encKey,
            onProgress: (p) =>
              setDownloadingIds((prev) => ({
                ...prev,
                [item.id]: Math.max(1, Math.min(98, percentOf(p))),
              })),
          });
          const artifact: DecryptedFileArtifact = {
            itemId: item.id,
            name: item.name || 'download',
            mimeType: item.mimeType || 'application/octet-stream',
            sizeBytes: blob.size,
            blob,
            objectUrl: URL.createObjectURL(blob),
          };

          // If this capsule was burned and ALL files are now local, acknowledge for immediate cleanup
          const next = { ...artifactsRef.current, [item.id]: artifact };
          artifactsRef.current = next;
          setArtifacts(next);
          const fileItems = capsule.manifest.items.filter((it) => it.kind === 'file');
          if (
            capsule.burnedNow &&
            capsule.ackToken &&
            !ackedIdsRef.current.has(capsule.id) &&
            fileItems.every((it) => next[it.id])
          ) {
            ackedIdsRef.current.add(capsule.id);
            void ackBurnedCapsule(capsule.id, capsule.ackToken).catch(() => {});
          }
          return artifact;
        } finally {
          inFlightRef.current.delete(item.id);
          setDownloadingIds((prev) => {
            const next = { ...prev };
            delete next[item.id];
            return next;
          });
        }
      })();
      inFlightRef.current.set(item.id, task);
      return task;
    },
    []
  );

  // Step 2: Explicit User Reveal & Atomic Claim
  const revealPreviewedCapsule = useCallback(
    async (secretOverride?: string): Promise<{ ok: boolean; error?: string }> => {
      if (!preview) return { ok: false, error: tr('No capsule ready to reveal.', 'لا توجد Capsule جاهزة للعرض.') };

      setIsClaiming(true);
      setReceiveError(null);
      try {
        let encKey: CryptoKey | null = null;
        let proofHash: string | undefined;

        if (preview.encryption.mode !== 'none') {
          const secret = (secretOverride ?? prefilledSecret).trim();
          if (!secret) {
            setIsClaiming(false);
            return {
              ok: false,
              error:
                preview.encryption.mode === 'pin'
                  ? tr('Enter the capsule PIN to unlock.', 'أدخل رمز الـ Capsule لفتحها.')
                  : tr('Enter the custom passphrase to unlock.', 'أدخل العبارة السرية لفتحها.'),
            };
          }
          if (!preview.encryption.saltB64) {
            throw new Error(tr('Capsule encryption salt is missing.', 'بيانات تشفير الـ Capsule مفقودة.'));
          }
          const saltBytes = base64ToBytes(preview.encryption.saltB64);
          const derived = await derivePassphraseKeys(
            secret,
            saltBytes,
            preview.encryption.iterations || PBKDF2_ITERATIONS
          );
          encKey = derived.encKey;
          proofHash = derived.proofHash;
        }

        const claimed = await claimCapsule(preview.lookupKind, preview.lookupId, proofHash);

        let manifest: CapsuleBundleManifest;
        if (claimed.payload.encrypted) {
          if (!encKey) throw new Error(tr('Missing decryption key.', 'مفتاح فك التشفير مفقود.'));
          manifest = await decryptJsonEnvelope<CapsuleBundleManifest>(claimed.payload, encKey);
        } else {
          manifest = decodePlainEnvelope<CapsuleBundleManifest>(claimed.payload);
        }

        const nextRevealed: RevealedCapsule = {
          id: claimed.id,
          lookupKind: claimed.lookupKind,
          displayCode: claimed.displayCode,
          encryptionMode: claimed.encryption.mode,
          lifecycle: claimed.lifecycle,
          burnedNow: claimed.burnedNow,
          manifest,
          downloads: claimed.downloads,
          encKey,
          ackToken: claimed.ackToken,
        };

        setRevealed(nextRevealed);
        setPreview(null);

        // Automatically preload inline images (<= 15 MB) so they render immediately with Copy Image support,
        // and auto-download all files on burned capsules so they aren't lost after the grace window.
        const fileItems = manifest.items.filter((it) => it.kind === 'file');
        const autoFetchItems = fileItems.filter(
          (it) =>
            (claimed.burnedNow && it.sizeBytes <= 25 * 1024 * 1024) ||
            ((it.mimeType || '').startsWith('image/') && it.sizeBytes <= 15 * 1024 * 1024)
        );

        for (const item of autoFetchItems) {
          void fetchAndDecryptFile(nextRevealed, item).catch(() => {});
        }

        return { ok: true };
      } catch (err) {
        if (err instanceof AirBridgeApiError) {
          if (err.status === 423 || err.status === 404) {
            setPreview(null);
          } else if (err.status === 403 && typeof err.data?.failedAttempts === 'number') {
            setPreview((prev) =>
              prev ? { ...prev, failedAttempts: Number(err.data?.failedAttempts) } : null
            );
          }
          setReceiveError(err.message);
          return { ok: false, error: err.message };
        }
        const msg =
          err instanceof Error ? err.message : tr('Unable to decrypt or reveal this capsule.', 'تعذر فك تشفير الـ Capsule أو عرضها.');
        setReceiveError(msg);
        return { ok: false, error: msg };
      } finally {
        setIsClaiming(false);
      }
    },
    [preview, prefilledSecret, fetchAndDecryptFile]
  );

  const downloadSingleFile = useCallback(
    async (item: BundleItemManifest) => {
      if (!revealed) return;
      const art = await fetchAndDecryptFile(revealed, item);
      triggerBlobDownload(art.blob, art.name);
    },
    [revealed, fetchAndDecryptFile]
  );

  const downloadAllBundleFiles = useCallback(async () => {
    if (!revealed) return;
    const fileItems = revealed.manifest.items.filter((it) => it.kind === 'file');
    if (fileItems.length === 0) return;

    if (fileItems.length === 1) {
      await downloadSingleFile(fileItems[0]);
      return;
    }

    setIsZippingAll(true);
    try {
      const resolved: Array<{ name: string; blob: Blob }> = [];
      for (const item of fileItems) {
        const art = await fetchAndDecryptFile(revealed, item);
        resolved.push({ name: art.name, blob: art.blob });
      }
      const zipLabel = revealed.displayCode
        ? `airbridge-${revealed.displayCode.toLowerCase()}.zip`
        : `airbridge-bundle-${Date.now().toString(36)}.zip`;
      await downloadFilesAsZip(resolved, zipLabel);
    } finally {
      setIsZippingAll(false);
    }
  }, [revealed, downloadSingleFile, fetchAndDecryptFile]);

  const closeReceiveView = useCallback(() => {
    setPreview(null);
    setRevealed(null);
    setReceiveError(null);
    setPrefilledSecret('');
    clearArtifacts();
  }, [clearArtifacts]);

  return {
    addressMode,
    setAddressMode,
    customKey,
    setCustomKey,
    customKeyStatus,
    pinEnabled,
    setPinEnabled,
    pinValue,
    setPinValue,
    ttlPreset,
    setTtlPreset,
    maxViews,
    setMaxViews,
    isSending,
    sendPhase,
    uploadProgress,
    receipts,
    activeReceipt,
    setActiveReceiptId,
    sendCapsule,
    cancelSend,
    refreshReceiptStatus,
    handleRevokeReceipt,
    dismissReceipt,
    isLookingUp,
    isClaiming,
    receiveError,
    preview,
    prefilledSecret,
    revealed,
    artifacts,
    downloadingIds,
    isZippingAll,
    lookupCapsule,
    revealPreviewedCapsule,
    fetchAndDecryptFile,
    downloadSingleFile,
    downloadAllBundleFiles,
    closeReceiveView,
  };
}
