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
import { usePrivateStream } from './usePrivateStream';
import { useQuickCapsule } from './useQuickCapsule';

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
          title: '200 MB Limit',
          message: 'Some files were skipped because the bundle exceeds 200 MB.',
          type: 'warning',
        });
      } else if (skippedCount > 0) {
        showToast({
          title: '25 File Limit',
          message: `Maximum ${AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE} files allowed per bundle.`,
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
          title: 'Clipboard Captured',
          message: `Staged ${pastedFiles.length} ${pastedFiles.length === 1 ? 'item' : 'items'} from clipboard.`,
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
          title: 'Text Pasted',
          message: 'Clipboard text staged in AirBridge.',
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
          title: 'Capsule Created',
          message: res.receipt.displayCode
            ? `Code ${res.receipt.displayCode} is ready to share.`
            : 'Encrypted custom-key capsule is live.',
          type: 'success',
        });
      } else {
        showToast({ title: 'Transfer Failed', message: res.error, type: 'error' });
      }
    } else {
      const res = await stream.pushToStream(composerText, stagedFiles, streamPinOnPush);
      if (res.ok) {
        clearComposer();
        setStreamPinOnPush(false);
        showToast({
          title: 'Synced to Stream',
          message: 'Encrypted item pushed across all linked devices.',
          type: 'success',
        });
      } else {
        showToast({ title: 'Sync Failed', message: res.error, type: 'error' });
      }
    }
  };

  const handleReceiveSubmit = async (query: string) => {
    const res = await capsule.lookupCapsule(query);
    if (!res.ok && res.error) {
      showToast({ title: 'Lookup Failed', message: res.error, type: 'error' });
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
        eyebrow="Omnidirectional Zero-Friction Transfer & Sync"
        title="AirBridge"
        description="Move text, links, code, screenshots, and multi-file bundles across any devices in seconds — with Zero-Knowledge E2EE, bot-safe self-destructing capsules, and live Private Streams."
        actions={
          <div className="ui-row ui-row--sm ui-row--wrap">
            {isVaultUnlocked && (
              <Badge tone="sage" pill>
                <FiUnlock size={11} />
                <span>Vault Shortcut Ready</span>
              </Badge>
            )}
            <Badge tone="accent" pill>
              <FiShield size={11} />
              <span>200 MB · E2EE</span>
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
                  <span>Quick Capsule</span>
                </>
              ),
            },
            {
              value: 'stream' as AirBridgeMode,
              label: (
                <>
                  <FiRadio size={13} />
                  <span>Private Stream</span>
                </>
              ),
            },
          ]}
          value={mode}
          onChange={setMode}
          accentActive
          ariaLabel="Switch AirBridge mode"
        />

        <span className="mono ui-meta-label hide-on-mobile">
          {mode === 'capsule'
            ? 'Stateless 6-char codes or custom E2EE keys · Burn after reading'
            : 'Persistent E2EE multi-device sync · 30d retention + Permanent Pins'}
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
                title: 'Preview Failed',
                message: err instanceof Error ? err.message : 'Unable to load preview.',
                type: 'error',
              })
            );
          }
        }}
        onDownloadFile={(item) =>
          void capsule.downloadSingleFile(item).catch((err) =>
            showToast({
              title: 'Download Failed',
              message: err instanceof Error ? err.message : 'Unable to download file.',
              type: 'error',
            })
          )
        }
        onDownloadAll={() =>
          void capsule.downloadAllBundleFiles().catch((err) =>
            showToast({
              title: 'Bundle Download Failed',
              message: err instanceof Error ? err.message : 'Unable to build ZIP bundle.',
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
        submitLabel={mode === 'capsule' ? 'Create Capsule' : 'Push to Stream'}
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
                  <span>{streamPinOnPush ? 'Pin Permanently: On' : 'Pin Permanently'}</span>
                </button>
                <span className="ui-field__hint">
                  {streamPinOnPush
                    ? 'Pinned items never auto-expire.'
                    : 'Unpinned items auto-expire after 30 days.'}
                </span>
              </div>
              <span className="mono ui-meta-label">
                Target: {stream.profile?.label || 'Private Stream'}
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
              title: 'New Room Generated',
              message: 'Created a fresh isolated anonymous stream key on this device.',
              type: 'info',
            });
          }}
          onTogglePin={(item) =>
            void stream.handleTogglePin(item).then((res) => {
              if (!res.ok) {
                showToast({ title: 'Pin Failed', message: res.error, type: 'error' });
              }
            })
          }
          onDeleteItem={(id) =>
            void stream.handleDeleteItem(id).then((res) => {
              if (res.ok) {
                showToast({ title: 'Deleted', message: 'Item purged from stream.', type: 'success' });
              } else {
                showToast({ title: 'Delete Failed', message: res.error, type: 'error' });
              }
            })
          }
          onPreviewFile={(sItem, fItem) =>
            void stream.fetchAndDecryptStreamFile(sItem, fItem).catch((err) =>
              showToast({
                title: 'Preview Failed',
                message: err instanceof Error ? err.message : 'Unable to decrypt image.',
                type: 'error',
              })
            )
          }
          onDownloadFile={(sItem, fItem) =>
            void stream.downloadStreamFile(sItem, fItem).catch((err) =>
              showToast({
                title: 'Download Failed',
                message: err instanceof Error ? err.message : 'Unable to decrypt file.',
                type: 'error',
              })
            )
          }
          onDownloadAllFiles={(sItem) =>
            void stream.downloadAllStreamItemFiles(sItem).catch((err) =>
              showToast({
                title: 'ZIP Download Failed',
                message: err instanceof Error ? err.message : 'Unable to package files.',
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
