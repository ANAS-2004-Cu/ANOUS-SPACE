import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FiBookmark, FiRadio, FiSend, FiShield, FiUnlock } from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { SegmentedControl } from '../../shared/ui/SegmentedControl';
import { Badge } from '../../shared/ui/Badge';
import { useAlert } from '../../shared/context/AlertContext';
import { useVault } from '../../shared/context/VaultContext';
import { recordRecentProject } from '../../shared/utils/recentTools';
import { CapsuleOptionsBar } from './components/CapsuleOptionsBar';
import { CapsuleRevealGate } from './components/CapsuleRevealGate';
import { DevicePairingModal } from './components/DevicePairingModal';
import { DropPasteComposer } from './components/DropPasteComposer';
import { PrivateStreamFeed } from './components/PrivateStreamFeed';
import { QuickReceiveBar } from './components/QuickReceiveBar';
import { SenderReceiptCard } from './components/SenderReceiptCard';
import { AIRBRIDGE_UI_LIMITS, AirBridgeMode, StagedFile } from './types';
import { usePrivateStream } from './hooks/usePrivateStream';
import { useQuickCapsule } from './hooks/useQuickCapsule';
import { count, tr } from '../../shared/i18n';

export interface AirBridgePageProps {
  onOpenCommandPalette: () => void;
}

export const AirBridgePage: React.FC<AirBridgePageProps> = ({ onOpenCommandPalette }) => {
  const { code: routeCode, pairCode: routePairCode } = useParams<{
    code?: string;
    pairCode?: string;
  }>();
  const navigate = useNavigate();
  const { showToast } = useAlert();
  const { isUnlocked: isVaultUnlocked, vaultStreamSeed } = useVault();

  const [mode, setMode] = useState<AirBridgeMode>(() => (routePairCode ? 'stream' : 'capsule'));
  const [composerText, setComposerText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [streamPinOnPush, setStreamPinOnPush] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [pairingModalOpen, setPairingModalOpen] = useState(Boolean(routePairCode));

  const dragDepthRef = useRef(0);
  const stagedFilesRef = useRef(stagedFiles);
  stagedFilesRef.current = stagedFiles;

  const capsule = useQuickCapsule();
  const stream = usePrivateStream({
    active: mode === 'stream',
    isVaultUnlocked,
    vaultStreamSeed,
  });

  useEffect(() => {
    recordRecentProject('airbridge');
  }, []);

  // Revoke preview URLs on unmount
  useEffect(() => {
    return () => {
      for (const f of stagedFilesRef.current) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
    };
  }, []);

  // Handle direct capsule links (/airbridge/c/:code) via bot-safe Step-1 preview
  const lastLoadedCodeRef = useRef<string>('');
  useEffect(() => {
    if (routeCode && routeCode !== lastLoadedCodeRef.current) {
      lastLoadedCodeRef.current = routeCode;
      setMode('capsule');
      void capsule.lookupCapsule(routeCode);
    }
  }, [routeCode, capsule.lookupCapsule]);

  useEffect(() => {
    if (routePairCode) {
      setMode('stream');
      setPairingModalOpen(true);
    }
  }, [routePairCode]);

  const addFilesToStage = useCallback(
    (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const current = stagedFilesRef.current;
      let runningBytes = current.reduce((sum, f) => sum + f.sizeBytes, 0);
      const nextEntries: StagedFile[] = [];
      let skippedCount = 0;
      let sizeExceeded = false;

      for (const file of list) {
        if (current.length + nextEntries.length >= AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE) {
          skippedCount += 1;
          continue;
        }
        if (runningBytes + file.size > AIRBRIDGE_UI_LIMITS.MAX_BUNDLE_BYTES) {
          sizeExceeded = true;
          continue;
        }
        runningBytes += file.size;
        const mime = file.type || 'application/octet-stream';
        const previewUrl = mime.startsWith('image/') ? URL.createObjectURL(file) : undefined;
        nextEntries.push({
          id: `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          file,
          name: file.name || `clipboard-${Date.now().toString(36)}.bin`,
          sizeBytes: file.size,
          mimeType: mime,
          previewUrl,
        });
      }

      if (nextEntries.length > 0) {
        setStagedFiles((prev) => [...prev, ...nextEntries]);
      }
      if (sizeExceeded) {
        showToast({
          title: tr('200 MB Limit', 'الحد 200 MB'),
          message: tr('Some files were skipped because the bundle exceeds 200 MB.', 'تم تجاهل بعض الملفات لأن المجموعة تتجاوز 200 MB.'),
          type: 'warning',
        });
      } else if (skippedCount > 0) {
        showToast({
          title: tr('25 File Limit', 'الحد 25 ملفًا'),
          message: tr(`Maximum ${AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE} files allowed per bundle.`, `الحد الأقصى ${AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE} ملفًا في المجموعة الواحدة.`),
          type: 'warning',
        });
      }
    },
    [showToast]
  );

  const removeStagedFile = useCallback((id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const clearComposer = useCallback(() => {
    setComposerText('');
    setStagedFiles((prev) => {
      for (const f of prev) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
      return [];
    });
  }, []);

  // Global drag-and-drop across the entire AirBridge workspace
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        addFilesToStage(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [addFilesToStage]);

  // Global Ctrl+V / Cmd+V capture for screenshots, files, URLs, and text snippets
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (pairingModalOpen) return;
      const dt = e.clipboardData;
      if (!dt) return;

      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
      );

      // Extract pasted files / screenshots (even if focus is inside the composer textarea)
      const pastedFiles: File[] = [];
      if (dt.items && dt.items.length > 0) {
        for (let i = 0; i < dt.items.length; i += 1) {
          const item = dt.items[i];
          if (item.kind === 'file') {
            const f = item.getAsFile();
            if (f) {
              const renamed =
                !f.name || f.name === 'image.png'
                  ? new File([f], `screenshot-${Date.now().toString(36)}.png`, {
                      type: f.type || 'image/png',
                    })
                  : f;
              pastedFiles.push(renamed);
            }
          }
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        addFilesToStage(pastedFiles);
        showToast({
          title: tr('Clipboard Captured', 'تم التقاط الـ Clipboard'),
          message: tr(`Staged ${count(pastedFiles.length, ['item', 'items'], ['عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا'])} from clipboard.`, `تمت إضافة ${count(pastedFiles.length, ['item', 'items'], ['عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا'])} من الـ Clipboard.`),
          type: 'info',
        });
        return;
      }

      // If user is typing in an input or textarea, let native text paste behave normally
      if (isEditable) return;

      const pastedText = dt.getData('text/plain');
      if (pastedText && pastedText.trim()) {
        e.preventDefault();
        setComposerText((prev) => (prev ? `${prev}\n${pastedText}` : pastedText));
        showToast({
          title: tr('Text Pasted', 'تم لصق النص'),
          message: tr('Clipboard text staged in AirBridge.', 'تمت إضافة نص الـ Clipboard إلى AirBridge.'),
          type: 'info',
        });
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFilesToStage, pairingModalOpen, showToast]);

  const handleSubmitComposer = async () => {
    if (mode === 'capsule') {
      const res = await capsule.sendCapsule(composerText, stagedFiles);
      if (res.ok) {
        clearComposer();
        showToast({
          title: tr('Capsule Created', 'تم إنشاء الـ Capsule'),
          message: res.receipt.displayCode
            ? tr(`Code ${res.receipt.displayCode} is ready to share.`, `الكود ${res.receipt.displayCode} جاهز للمشاركة.`)
            : tr('Encrypted custom-key capsule is live.', 'الـ Capsule المشفّرة بالمفتاح المخصص أصبحت متاحة.'),
          type: 'success',
        });
      } else {
        showToast({ title: tr('Transfer Failed', 'فشل الإرسال'), message: res.error, type: 'error' });
      }
    } else {
      const res = await stream.pushToStream(composerText, stagedFiles, streamPinOnPush);
      if (res.ok) {
        clearComposer();
        setStreamPinOnPush(false);
        showToast({
          title: tr('Synced to Stream', 'تمت المزامنة'),
          message: tr('Encrypted item pushed across all linked devices.', 'تم إرسال العنصر المشفّر لكل الأجهزة المرتبطة.'),
          type: 'success',
        });
      } else {
        showToast({ title: tr('Sync Failed', 'فشلت المزامنة'), message: res.error, type: 'error' });
      }
    }
  };

  const handleReceiveSubmit = async (query: string) => {
    const res = await capsule.lookupCapsule(query);
    if (!res.ok && res.error) {
      showToast({ title: tr('Lookup Failed', 'فشل البحث'), message: res.error, type: 'error' });
    }
  };

  const handleCloseReceive = () => {
    capsule.closeReceiveView();
    if (routeCode) {
      navigate('/airbridge', { replace: true });
    }
  };

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle="AirBridge"
      accent="terracotta"
      width="wide"
    >
      {/* Editorial Flagship Banner */}
      <ToolBanner
        toolId="airbridge"
        accent="terracotta"
        eyebrow={tr('Omnidirectional Zero-Friction Transfer & Sync', 'نقل ومزامنة سريعة من أي جهاز')}
        title="AirBridge"
        description={tr('Move text, links, code, screenshots, and multi-file bundles across any devices in seconds — with Zero-Knowledge E2EE, bot-safe self-destructing capsules, and live Private Streams.', 'انقل النصوص والروابط والأكواد ولقطات الشاشة ومجموعات الملفات بين أي أجهزة في ثوانٍ، بتشفير لا يعرف فيه الخادم محتواك، وCapsules تحذف نفسها، وقناة خاصة مباشرة.')}
        actions={
          <div className="ui-row ui-row--sm ui-row--wrap">
            {isVaultUnlocked && (
              <Badge tone="sage" pill>
                <FiUnlock size={11} />
                <span>{tr('Vault Shortcut Ready', 'اختصار الـ Vault جاهز')}</span>
              </Badge>
            )}
            <Badge tone="accent" pill>
              <FiShield size={11} />
              <span>{tr('200 MB · E2EE', '200 MB · E2EE')}</span>
            </Badge>
          </div>
        }
      />

      {/* Mode Switcher Bar */}
      <div
        className="ab-mode-row animate-enter"
        style={{ ['--stagger-index' as string]: 1 }}
      >
        <SegmentedControl
          options={[
            {
              value: 'capsule' as AirBridgeMode,
              label: (
                <>
                  <FiSend size={13} />
                  <span>{tr('Quick Capsule', 'Capsule سريعة')}</span>
                </>
              ),
            },
            {
              value: 'stream' as AirBridgeMode,
              label: (
                <>
                  <FiRadio size={13} />
                  <span>{tr('Private Stream', 'القناة الخاصة')}</span>
                </>
              ),
            },
          ]}
          value={mode}
          onChange={setMode}
          accentActive
          ariaLabel={tr('Switch AirBridge mode', 'تبديل وضع AirBridge')}
        />

        <span className="mono ui-meta-label hide-on-mobile">
          {mode === 'capsule'
            ? tr('Stateless 6-char codes or custom E2EE keys · Burn after reading', 'أكواد من 6 خانات أو مفتاح مشفّر مخصص · حذف بعد القراءة')
            : tr('Persistent E2EE multi-device sync · 30d retention + Permanent Pins', 'مزامنة مشفّرة دائمة بين أجهزتك · تُحفظ 30 يومًا + تثبيت دائم')}
        </span>
      </div>

      {/* Top: Always-Accessible Quick Receive Bar */}
      <QuickReceiveBar loading={capsule.isLookingUp} onReceive={handleReceiveSubmit} />

      {/* Active Bot-Safe Two-Step Reveal Gate / Decrypted Bundle */}
      <CapsuleRevealGate
        preview={capsule.preview}
        prefilledSecret={capsule.prefilledSecret}
        revealed={capsule.revealed}
        error={capsule.receiveError}
        isClaiming={capsule.isClaiming}
        artifacts={capsule.artifacts}
        downloadingIds={capsule.downloadingIds}
        isZippingAll={capsule.isZippingAll}
        onReveal={(secret) => void capsule.revealPreviewedCapsule(secret)}
        onPreviewFile={(item) => {
          if (capsule.revealed) {
            void capsule.fetchAndDecryptFile(capsule.revealed, item).catch((err) =>
              showToast({
                title: tr('Preview Failed', 'فشلت المعاينة'),
                message: err instanceof Error ? err.message : tr('Unable to load preview.', 'تعذر تحميل المعاينة.'),
                type: 'error',
              })
            );
          }
        }}
        onDownloadFile={(item) =>
          void capsule.downloadSingleFile(item).catch((err) =>
            showToast({
              title: tr('Download Failed', 'فشل التحميل'),
              message: err instanceof Error ? err.message : tr('Unable to download file.', 'تعذر تحميل الملف.'),
              type: 'error',
            })
          )
        }
        onDownloadAll={() =>
          void capsule.downloadAllBundleFiles().catch((err) =>
            showToast({
              title: tr('Bundle Download Failed', 'فشل تحميل المجموعة'),
              message: err instanceof Error ? err.message : tr('Unable to build ZIP bundle.', 'تعذر إنشاء ملف ZIP.'),
              type: 'error',
            })
          )
        }
        onClose={handleCloseReceive}
      />

      {/* Center: Global Drop & Paste Workspace Composer */}
      <DropPasteComposer
        mode={mode}
        text={composerText}
        onTextChange={setComposerText}
        files={stagedFiles}
        onAddFiles={addFilesToStage}
        onRemoveFile={removeStagedFile}
        onClearAll={clearComposer}
        isDragging={isDragging}
        isBusy={mode === 'capsule' ? capsule.isSending : stream.isPushing}
        busyPhase={mode === 'capsule' ? capsule.sendPhase : stream.pushPhase}
        progress={mode === 'capsule' ? capsule.uploadProgress : stream.pushProgress}
        submitLabel={mode === 'capsule' ? tr('Create Capsule', 'إنشاء Capsule') : tr('Push to Stream', 'إرسال للقناة')}
        onSubmit={handleSubmitComposer}
        onCancel={mode === 'capsule' ? capsule.cancelSend : stream.cancelPush}
        optionsSlot={
          mode === 'capsule' ? (
            <CapsuleOptionsBar
              addressMode={capsule.addressMode}
              onAddressModeChange={capsule.setAddressMode}
              customKey={capsule.customKey}
              onCustomKeyChange={capsule.setCustomKey}
              customKeyStatus={capsule.customKeyStatus}
              pinEnabled={capsule.pinEnabled}
              onPinEnabledChange={capsule.setPinEnabled}
              pinValue={capsule.pinValue}
              onPinValueChange={capsule.setPinValue}
              ttlPreset={capsule.ttlPreset}
              onTtlChange={capsule.setTtlPreset}
              maxViews={capsule.maxViews}
              onMaxViewsChange={capsule.setMaxViews}
              disabled={capsule.isSending}
            />
          ) : (
            <div className="ui-row--between">
              <div className="ui-row ui-row--sm ui-row--wrap">
                <button
                  type="button"
                  onClick={() => setStreamPinOnPush((p) => !p)}
                  className={['ab-pill', streamPinOnPush ? 'ab-pill--ochre' : ''].join(' ')}
                  disabled={stream.isPushing}
                >
                  <FiBookmark size={12} />
                  <span>{streamPinOnPush ? tr('Pin Permanently: On', 'التثبيت الدائم: مفعّل') : tr('Pin Permanently', 'تثبيت دائم')}</span>
                </button>
                <span className="ui-field__hint">
                  {streamPinOnPush
                    ? tr('Pinned items never auto-expire.', 'العناصر المثبتة لا تنتهي صلاحيتها.')
                    : tr('Unpinned items auto-expire after 30 days.', 'العناصر غير المثبتة تُحذف بعد 30 يومًا.')}
                </span>
              </div>
              <span className="mono ui-meta-label">{tr('Target: ', 'الوجهة: ')}{stream.profile?.label || tr('Private Stream', 'القناة الخاصة')}
              </span>
            </div>
          )
        }
      />

      {/* Bottom: Active Sender Receipt (Quick Capsule Mode) OR Live Encrypted Feed (Private Stream Mode) */}
      {mode === 'capsule' && capsule.activeReceipt && (
        <SenderReceiptCard
          receipt={capsule.activeReceipt}
          allReceipts={capsule.receipts}
          onSelectReceipt={capsule.setActiveReceiptId}
          onRefreshStatus={capsule.refreshReceiptStatus}
          onRevoke={capsule.handleRevokeReceipt}
          onDismiss={capsule.dismissReceipt}
        />
      )}

      {mode === 'stream' && (
        <PrivateStreamFeed
          profile={stream.profile}
          preferredKind={stream.preferredKind}
          onSelectKind={stream.setPreferredKind}
          hasCustomChannel={Boolean(stream.storedChannel)}
          customChannelName={stream.storedChannel?.channelName}
          isVaultUnlocked={isVaultUnlocked}
          items={stream.items}
          isLoading={stream.isLoading}
          isSyncing={stream.isSyncing}
          lastSyncedAt={stream.lastSyncedAt}
          error={stream.streamError}
          artifacts={stream.artifacts}
          downloadingIds={stream.downloadingIds}
          onSyncNow={() => void stream.syncStream(false)}
          onOpenPairing={() => setPairingModalOpen(true)}
          onRegenerateAnon={() => {
            stream.regenerateAnonymousRoom();
            showToast({
              title: tr('New Room Generated', 'تم إنشاء غرفة جديدة'),
              message: tr('Created a fresh isolated anonymous stream key on this device.', 'تم إنشاء مفتاح قناة مجهولة ومعزولة على هذا الجهاز.'),
              type: 'info',
            });
          }}
          onTogglePin={(item) =>
            void stream.handleTogglePin(item).then((res) => {
              if (!res.ok) {
                showToast({ title: tr('Pin Failed', 'فشل التثبيت'), message: res.error, type: 'error' });
              }
            })
          }
          onDeleteItem={(id) =>
            void stream.handleDeleteItem(id).then((res) => {
              if (res.ok) {
                showToast({ title: tr('Deleted', 'تم الحذف'), message: tr('Item purged from stream.', 'تم حذف العنصر من القناة.'), type: 'success' });
              } else {
                showToast({ title: tr('Delete Failed', 'فشل الحذف'), message: res.error, type: 'error' });
              }
            })
          }
          onPreviewFile={(sItem, fItem) =>
            void stream.fetchAndDecryptStreamFile(sItem, fItem).catch((err) =>
              showToast({
                title: tr('Preview Failed', 'فشلت المعاينة'),
                message: err instanceof Error ? err.message : tr('Unable to decrypt image.', 'تعذر فك تشفير الصورة.'),
                type: 'error',
              })
            )
          }
          onDownloadFile={(sItem, fItem) =>
            void stream.downloadStreamFile(sItem, fItem).catch((err) =>
              showToast({
                title: tr('Download Failed', 'فشل التحميل'),
                message: err instanceof Error ? err.message : tr('Unable to decrypt file.', 'تعذر فك تشفير الملف.'),
                type: 'error',
              })
            )
          }
          onDownloadAllFiles={(sItem) =>
            void stream.downloadAllStreamItemFiles(sItem).catch((err) =>
              showToast({
                title: tr('ZIP Download Failed', 'فشل تحميل ZIP'),
                message: err instanceof Error ? err.message : tr('Unable to package files.', 'تعذر تجميع الملفات.'),
                type: 'error',
              })
            )
          }
        />
      )}

      {/* Device Linking Modal (6-Digit ECDH Pairing + Channel Passphrase) */}
      <DevicePairingModal
        open={pairingModalOpen}
        onClose={() => {
          setPairingModalOpen(false);
          if (routePairCode) {
            navigate('/airbridge', { replace: true });
          }
        }}
        profile={stream.profile}
        initialPairCode={routePairCode}
        onPairedSecret={stream.adoptPairedSecret}
        onConnectChannel={stream.connectCustomChannel}
      />
    </WorkspaceLayout>
  );
};
