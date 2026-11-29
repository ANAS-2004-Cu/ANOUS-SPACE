import React, { useEffect, useState } from 'react';
import {
  FiCheck,
  FiClock,
  FiCopy,
  FiEye,
  FiGrid,
  FiLink2,
  FiRefreshCw,
  FiShield,
  FiTrash2,
  FiX,
} from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { copyText } from '../../../shared/utils/clipboard';
import { useAlert } from '../../../shared/context/AlertContext';
import { formatBytes, formatCountdown } from '../contentDetect';
import { SenderReceipt } from '../types';
import { QrPopoverModal } from './QrPopoverModal';

export interface SenderReceiptCardProps {
  receipt: SenderReceipt;
  allReceipts: SenderReceipt[];
  onSelectReceipt: (id: string) => void;
  onRefreshStatus: (receipt: SenderReceipt) => void;
  onRevoke: (receipt: SenderReceipt) => Promise<{ ok: boolean; error?: string }>;
  onDismiss: (id: string) => void;
}

export const SenderReceiptCard: React.FC<SenderReceiptCardProps> = ({
  receipt,
  allReceipts,
  onSelectReceipt,
  onRefreshStatus,
  onRevoke,
  onDismiss,
}) => {
  const { showToast } = useAlert();
  const [now, setNow] = useState(() => Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isExpired = receipt.status === 'live' && receipt.expiresAt <= now;
  const effectiveStatus = isExpired ? 'expired' : receipt.status;

  const handleCopyCode = async () => {
    if (!receipt.displayCode) return;
    await copyText(receipt.displayCode);
    setCopiedCode(true);
    showToast({ title: 'Code Copied', message: receipt.displayCode, type: 'success' });
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleCopyLink = async () => {
    await copyText(receipt.shareUrl);
    setCopiedLink(true);
    showToast({ title: 'Direct Link Copied', message: 'Shareable capsule URL copied.', type: 'success' });
    window.setTimeout(() => setCopiedLink(false), 1600);
  };

  const handleRevoke = async () => {
    setRevoking(true);
    const res = await onRevoke(receipt);
    setRevoking(false);
    if (res.ok) {
      showToast({
        title: 'Capsule Revoked',
        message: 'Metadata and encrypted files were permanently purged.',
        type: 'success',
      });
    } else {
      showToast({ title: 'Revoke Failed', message: res.error, type: 'error' });
    }
  };

  return (
    <>
      <Surface
        variant="elevated"
        accent="terracotta"
        padded
        className="ab-receipt animate-enter"
        style={{ ['--stagger-index' as string]: 3 }}
      >
        <div className="ui-stack ui-stack--md">
          <div className="ui-row--between">
            <div className="ui-row ui-row--sm ui-row--wrap">
              <Badge
                tone={
                  effectiveStatus === 'live'
                    ? 'success'
                    : effectiveStatus === 'revoked'
                      ? 'danger'
                      : 'warning'
                }
                pill
              >
                {effectiveStatus === 'live'
                  ? 'Active Capsule'
                  : effectiveStatus === 'burned'
                    ? 'Burned'
                    : effectiveStatus === 'revoked'
                      ? 'Revoked'
                      : 'Expired'}
              </Badge>
              {receipt.encryptionMode !== 'none' && (
                <Badge tone="sage">
                  <FiShield size={11} />
                  <span>
                    {receipt.encryptionMode === 'passphrase' ? 'Custom Key E2EE' : 'PIN E2EE'}
                  </span>
                </Badge>
              )}
              <span className="mono ui-meta-label">
                {receipt.summary.itemCount} {receipt.summary.itemCount === 1 ? 'item' : 'items'} ·{' '}
                {formatBytes(receipt.summary.totalBytes)}
              </span>
            </div>

            <div className="ui-row ui-row--sm">
              {effectiveStatus === 'live' && (
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  onClick={() => onRefreshStatus(receipt)}
                  title="Refresh live capsule status"
                  aria-label="Refresh capsule status"
                >
                  <FiRefreshCw size={13} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => onDismiss(receipt.id)}
                title="Dismiss receipt"
                aria-label="Dismiss receipt"
              >
                <FiX size={13} />
              </button>
            </div>
          </div>

          {/* Primary Credentials Well */}
          <div className="ab-receipt__well ui-surface--recessed">
            <div className="ab-receipt__credential">
              {receipt.lookupKind === 'auto' && receipt.displayCode ? (
                <>
                  <span className="ui-meta-label">Transfer Code</span>
                  <div className="mono ab-receipt__big-code">{receipt.displayCode}</div>
                </>
              ) : (
                <>
                  <span className="ui-meta-label">Custom Passphrase Capsule</span>
                  <div className="mono ab-receipt__custom-hint">
                    Key: {receipt.customKeyHint || '••••••'}
                  </div>
                  <span className="ui-field__hint">
                    Enter this exact custom key in the Receive Bar on any device to decrypt.
                  </span>
                </>
              )}
            </div>

            <div className="ui-row ui-row--sm ui-row--wrap">
              {receipt.lookupKind === 'auto' && receipt.displayCode && (
                <Button variant="primary" size="sm" onClick={handleCopyCode}>
                  {copiedCode ? <FiCheck size={13} /> : <FiCopy size={13} />}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={handleCopyLink}>
                {copiedLink ? <FiCheck size={13} /> : <FiLink2 size={13} />}
                <span>{copiedLink ? 'Copied Link' : 'Copy Direct Link'}</span>
              </Button>
              {receipt.lookupKind === 'auto' && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setQrOpen(true)}
                  title="Show QR code"
                  aria-label="Show QR code"
                >
                  <FiGrid size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Live Lifecycle Telemetry + Revoke */}
          <div className="ui-row--between">
            <div className="ui-row ui-row--md ui-row--wrap">
              <span className="ab-telemetry-pill mono">
                <FiClock size={12} />
                <span>
                  {effectiveStatus === 'live'
                    ? `Expires in ${formatCountdown(receipt.expiresAt, now)}`
                    : effectiveStatus === 'burned'
                      ? 'Destroyed after reading'
                      : effectiveStatus === 'revoked'
                        ? 'Purged by sender'
                        : 'Expired'}
                </span>
              </span>

              <span className="ab-telemetry-pill mono">
                <FiEye size={12} />
                <span>
                  {receipt.maxViews === null
                    ? 'Unlimited views'
                    : `${receipt.remainingViews ?? 0} / ${receipt.maxViews} views left`}
                </span>
              </span>
            </div>

            {effectiveStatus === 'live' && (
              <Button
                variant="danger"
                size="sm"
                onClick={handleRevoke}
                loading={revoking}
              >
                <FiTrash2 size={13} />
                <span>Revoke / Delete Now</span>
              </Button>
            )}
          </div>

          {/* Multi-Receipt Switcher if user has sent multiple capsules */}
          {allReceipts.length > 1 && (
            <div className="ab-receipt-tabs">
              <span className="mono ui-meta-label">Recent Sent:</span>
              {allReceipts.slice(0, 6).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectReceipt(r.id)}
                  className={[
                    'ab-mini-pill mono',
                    r.id === receipt.id ? 'ab-mini-pill--active' : '',
                  ].join(' ')}
                >
                  {r.displayCode || r.customKeyHint || 'Custom'}
                  {r.status !== 'live' ? ` (${r.status})` : ''}
                </button>
              ))}
            </div>
          )}
        </div>
      </Surface>

      <QrPopoverModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        value={receipt.shareUrl}
        title="Capsule QR Code"
        codeDisplay={receipt.displayCode}
        subtitle="Scan from any phone or tablet to open the bot-safe capsule preview."
      />
    </>
  );
};
