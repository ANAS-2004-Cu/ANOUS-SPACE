import React, { useEffect, useState } from 'react';
import {
  FiAlertTriangle,
  FiClock,
  FiDownload,
  FiEye,
  FiLock,
  FiPackage,
  FiShield,
  FiUnlock,
  FiX,
} from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { formatBytes, formatCountdown } from '../contentDetect';
import {
  BundleItemManifest,
  CapsulePreviewData,
  DecryptedFileArtifact,
  RevealedCapsule,
} from '../types';
import { SmartFileCard, SmartTextCard } from './SmartContentCard';

export interface CapsuleRevealGateProps {
  preview: CapsulePreviewData | null;
  prefilledSecret: string;
  revealed: RevealedCapsule | null;
  error: string | null;
  isClaiming: boolean;
  artifacts: Record<string, DecryptedFileArtifact>;
  downloadingIds: Record<string, number>;
  isZippingAll: boolean;
  onReveal: (secret?: string) => void;
  onPreviewFile: (item: BundleItemManifest) => void;
  onDownloadFile: (item: BundleItemManifest) => void;
  onDownloadAll: () => void;
  onClose: () => void;
}

export const CapsuleRevealGate: React.FC<CapsuleRevealGateProps> = ({
  preview,
  prefilledSecret,
  revealed,
  error,
  isClaiming,
  artifacts,
  downloadingIds,
  isZippingAll,
  onReveal,
  onPreviewFile,
  onDownloadFile,
  onDownloadAll,
  onClose,
}) => {
  const [secretInput, setSecretInput] = useState(prefilledSecret);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setSecretInput(prefilledSecret);
  }, [prefilledSecret, preview?.id]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!preview && !revealed && !error) return null;

  // Error-only banner (e.g. 404 / 423 locked / 429 rate-limited)
  if (!preview && !revealed && error) {
    return (
      <Surface variant="default" padded className="ab-receive-error animate-enter">
        <div className="ui-row--between">
          <div className="ui-row ui-row--md">
            <FiAlertTriangle size={18} color="var(--status-danger)" />
            <div>
              <div className="ui-section-title">Unable to Open Capsule</div>
              <p className="ui-section-subtitle">{error}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={onClose}
            aria-label="Dismiss error"
          >
            <FiX size={13} />
          </button>
        </div>
      </Surface>
    );
  }

  // Step 1: Bot-Safe Preview & Confirmation Gate (View has NOT been decremented yet!)
  if (preview) {
    const needsSecret = preview.encryption.mode !== 'none';
    const isSingleBurn = preview.lifecycle.remainingViews === 1;

    return (
      <Surface
        variant="elevated"
        accent="terracotta"
        padded
        className="ab-reveal-gate animate-enter"
      >
        <div className="ui-stack ui-stack--lg">
          <div className="ui-row--between">
            <div className="ui-row ui-row--sm ui-row--wrap">
              <Badge tone="accent" pill>
                <FiPackage size={11} />
                <span>Capsule Ready</span>
              </Badge>
              {preview.displayCode && (
                <Badge tone="slate">{preview.displayCode}</Badge>
              )}
              {needsSecret && (
                <Badge tone="sage">
                  <FiShield size={11} />
                  <span>
                    {preview.encryption.mode === 'pin' ? 'PIN Protected E2EE' : 'Passphrase E2EE'}
                  </span>
                </Badge>
              )}
            </div>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              onClick={onClose}
              aria-label="Close preview"
            >
              <FiX size={13} />
            </button>
          </div>

          <div className="ab-reveal-gate__summary ui-surface--recessed">
            <div className="ab-reveal-gate__headline">
              {preview.summary.itemCount} {preview.summary.itemCount === 1 ? 'item' : 'items'} ·{' '}
              {formatBytes(preview.summary.totalBytes)}
            </div>
            <div className="ui-row ui-row--md ui-row--wrap">
              <span className="ab-telemetry-pill mono">
                <FiClock size={12} />
                <span>Expires in {formatCountdown(preview.lifecycle.expiresAt, now)}</span>
              </span>
              <span className="ab-telemetry-pill mono">
                <FiEye size={12} />
                <span>
                  {preview.lifecycle.remainingViews === null
                    ? 'Unlimited views'
                    : `${preview.lifecycle.remainingViews} ${
                        preview.lifecycle.remainingViews === 1 ? 'view' : 'views'
                      } remaining`}
                </span>
              </span>
              {preview.summary.fileCount > 0 && (
                <span className="ab-telemetry-pill mono">
                  {preview.summary.fileCount}{' '}
                  {preview.summary.fileCount === 1 ? 'file' : 'files'}
                </span>
              )}
            </div>
            {isSingleBurn && (
              <div className="ab-burn-notice">
                <FiAlertTriangle size={13} />
                <span>
                  Burn after reading: clicking Reveal will permanently consume this capsule&apos;s final view.
                </span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onReveal(needsSecret ? secretInput : undefined);
            }}
            className="ui-stack ui-stack--md"
          >
            {needsSecret && (
              <Input
                type="password"
                mono
                label={
                  <>
                    <FiLock size={12} />
                    <span>
                      {preview.encryption.mode === 'pin'
                        ? 'Enter Capsule PIN'
                        : 'Confirm Custom Passphrase'}
                    </span>
                  </>
                }
                hint={`${preview.maxFailedAttempts - preview.failedAttempts} attempts left`}
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder={
                  preview.encryption.mode === 'pin'
                    ? 'Enter PIN to decrypt...'
                    : 'Enter custom key passphrase...'
                }
                error={error}
                autoFocus
              />
            )}

            {!needsSecret && error && <div className="ui-field__error">{error}</div>}

            <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" size="md" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={isClaiming}
                disabled={needsSecret && !secretInput.trim()}
              >
                <FiUnlock size={14} />
                <span>Reveal &amp; Download</span>
              </Button>
            </div>
          </form>
        </div>
      </Surface>
    );
  }

  // Step 2: Decrypted Bundle Stage
  if (revealed) {
    const textItems = revealed.manifest.items.filter(
      (it) => it.kind === 'text' && it.textContent
    );
    const fileItems = revealed.manifest.items.filter((it) => it.kind === 'file');

    return (
      <Surface
        variant="elevated"
        accent="terracotta"
        padded
        className="ab-revealed animate-enter"
      >
        <div className="ui-stack ui-stack--lg">
          <div className="ui-row--between">
            <div className="ui-row ui-row--sm ui-row--wrap">
              <Badge tone="success" pill>
                <FiUnlock size={11} />
                <span>Capsule Unlocked</span>
              </Badge>
              {revealed.displayCode && <Badge tone="slate">{revealed.displayCode}</Badge>}
              {revealed.encryptionMode !== 'none' && (
                <Badge tone="sage">
                  <FiShield size={11} />
                  <span>Decrypted Locally</span>
                </Badge>
              )}
              {revealed.burnedNow && (
                <Badge tone="warning">Burned on Server</Badge>
              )}
            </div>

            <div className="ui-row ui-row--sm">
              {fileItems.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onDownloadAll}
                  loading={isZippingAll}
                >
                  <FiDownload size={13} />
                  <span>
                    {fileItems.length === 1
                      ? 'Download File'
                      : `Download All (${fileItems.length} ZIP)`}
                  </span>
                </Button>
              )}
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={onClose}
                aria-label="Close capsule view"
              >
                <FiX size={13} />
              </button>
            </div>
          </div>

          {revealed.burnedNow && (
            <div className="ab-burn-notice">
              <FiAlertTriangle size={13} />
              <span>
                This capsule has been permanently burned from the server. Save any text or files you need before closing this view.
              </span>
            </div>
          )}

          {/* Smart Text Cards */}
          {textItems.map((item) => (
            <SmartTextCard key={item.id} text={item.textContent || ''} />
          ))}

          {/* Smart File & Inline Image Cards */}
          {fileItems.length > 0 && (
            <div className="ui-stack ui-stack--sm">
              {fileItems.map((item) => (
                <SmartFileCard
                  key={item.id}
                  item={item}
                  artifact={artifacts[item.id]}
                  downloadProgress={downloadingIds[item.id]}
                  onPreviewLoad={() => onPreviewFile(item)}
                  onDownload={() => onDownloadFile(item)}
                />
              ))}
            </div>
          )}
        </div>
      </Surface>
    );
  }

  return null;
};
