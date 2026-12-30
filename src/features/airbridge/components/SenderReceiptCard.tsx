import React, { useEffect, useState } from 'react';
import {
  FiCheck,
  FiClock,
  FiCopy,
  FiEye,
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
import { formatBytes, formatCountdown } from '../lib/contentDetect';
import { SenderReceipt } from '../types';
import { QrPopoverModal } from './QrPopoverModal';
import { QrCode } from './QrCode';
import { count, tr } from '../../../shared/i18n';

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
    showToast({ title: tr('Code Copied', 'تم نسخ الكود'), message: receipt.displayCode, type: 'success' });
    window.setTimeout(() => setCopiedCode(false), 1600);
  };

  const handleCopyLink = async () => {
    await copyText(receipt.shareUrl);
    setCopiedLink(true);
    showToast({ title: tr('Direct Link Copied', 'تم نسخ الرابط المباشر'), message: tr('Shareable capsule URL copied.', 'تم نسخ رابط الـ Capsule.'), type: 'success' });
    window.setTimeout(() => setCopiedLink(false), 1600);
  };

  const handleRevoke = async () => {
    setRevoking(true);
    const res = await onRevoke(receipt);
    setRevoking(false);
    if (res.ok) {
      showToast({
        title: tr('Capsule Revoked', 'تم إلغاء الـ Capsule'),
        message: tr('Metadata and encrypted files were permanently purged.', 'تم حذف البيانات والملفات المشفّرة نهائيًا.'),
        type: 'success',
      });
    } else {
      showToast({ title: tr('Revoke Failed', 'فشل الإلغاء'), message: res.error, type: 'error' });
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
                  ? tr('Active Capsule', 'Capsule نشطة')
                  : effectiveStatus === 'burned'
                    ? tr('Burned', 'استُهلكت')
                    : effectiveStatus === 'revoked'
                      ? tr('Revoked', 'أُلغيت')
                      : tr('Expired', 'انتهت')}
              </Badge>
              {receipt.encryptionMode !== 'none' && (
                <Badge tone="sage">
                  <FiShield size={11} />
                  <span>
                    {receipt.encryptionMode === 'passphrase' ? tr('Custom Key E2EE', 'مشفّرة بمفتاح مخصص') : tr('PIN E2EE', 'مشفّرة برمز PIN')}
                  </span>
                </Badge>
              )}
              <span className="mono ui-meta-label">
                {count(receipt.summary.itemCount, ['item', 'items'], ['عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا'])} ·{' '}
                {formatBytes(receipt.summary.totalBytes)}
              </span>
            </div>

            <div className="ui-row ui-row--sm">
              {effectiveStatus === 'live' && (
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  onClick={() => onRefreshStatus(receipt)}
                  title={tr('Refresh live capsule status', 'تحديث حالة الـ Capsule')}
                  aria-label={tr('Refresh capsule status', 'تحديث حالة الـ Capsule')}
                >
                  <FiRefreshCw size={13} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => onDismiss(receipt.id)}
                title={tr('Dismiss receipt', 'إخفاء الإيصال')}
                aria-label={tr('Dismiss receipt', 'إخفاء الإيصال')}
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
                  <span className="ui-meta-label">{tr('Transfer Code', 'كود النقل')}</span>
                  <div className="mono ab-receipt__big-code">{receipt.displayCode}</div>
                </>
              ) : (
                <>
                  <span className="ui-meta-label">{tr('Custom Passphrase Capsule', 'Capsule بعبارة سرية')}</span>
                  <div className="mono ab-receipt__custom-hint">{tr('Key: ', 'المفتاح: ')}{receipt.customKeyHint || '••••••'}
                  </div>
                  <span className="ui-field__hint">{tr('Enter this exact custom key in the Receive Bar on any device to decrypt.', 'اكتب هذا المفتاح نفسه في خانة الاستلام على أي جهاز لفك التشفير.')}</span>
                </>
              )}
            </div>

            <div className="ui-row ui-row--sm ui-row--wrap">
              {receipt.lookupKind === 'auto' && receipt.displayCode && (
                <Button variant="primary" size="sm" onClick={handleCopyCode}>
                  {copiedCode ? <FiCheck size={13} /> : <FiCopy size={13} />}
                  <span>{copiedCode ? tr('Copied', 'تم النسخ') : tr('Copy Code', 'نسخ الكود')}</span>
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={handleCopyLink}>
                {copiedLink ? <FiCheck size={13} /> : <FiLink2 size={13} />}
                <span>{copiedLink ? tr('Copied Link', 'تم نسخ الرابط') : tr('Copy Direct Link', 'نسخ الرابط المباشر')}</span>
              </Button>
            </div>

            {receipt.lookupKind === 'auto' && effectiveStatus === 'live' && (
              <button
                type="button"
                className="ab-receipt__qr"
                onClick={() => setQrOpen(true)}
                title={tr('Enlarge QR code', 'تكبير رمز QR')}
              >
                <QrCode value={receipt.shareUrl} className="ab-qr--sm" />
                <span className="ui-field__hint">{tr('Scan to receive', 'امسح للاستلام')}</span>
              </button>
            )}
          </div>

          {/* Live Lifecycle Telemetry + Revoke */}
          <div className="ui-row--between">
            <div className="ui-row ui-row--md ui-row--wrap">
              <span className="ab-telemetry-pill mono">
                <FiClock size={12} />
                <span>
                  {effectiveStatus === 'live'
                    ? tr(`Expires in ${formatCountdown(receipt.expiresAt, now)}`, `تنتهي خلال ${formatCountdown(receipt.expiresAt, now)}`)
                    : effectiveStatus === 'burned'
                      ? tr('Destroyed after reading', 'حُذفت بعد القراءة')
                      : effectiveStatus === 'revoked'
                        ? tr('Purged by sender', 'حذفها المرسل')
                        : tr('Expired', 'انتهت')}
                </span>
              </span>

              <span className="ab-telemetry-pill mono">
                <FiEye size={12} />
                <span>
                  {receipt.maxViews === null
                    ? tr('Unlimited views', 'مشاهدات بلا حدود')
                    : tr(`${receipt.remainingViews ?? 0} / ${receipt.maxViews} views left`, `متبقي ${receipt.remainingViews ?? 0} من ${receipt.maxViews} مشاهدات`)}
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
                <span>{tr('Revoke / Delete Now', 'إلغاء وحذف الآن')}</span>
              </Button>
            )}
          </div>

          {/* Multi-Receipt Switcher if user has sent multiple capsules */}
          {allReceipts.length > 1 && (
            <div className="ab-receipt-tabs">
              <span className="mono ui-meta-label">{tr('Recent Sent:', 'المرسلة مؤخرًا:')}</span>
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
                  {r.displayCode || r.customKeyHint || tr('Custom', 'مخصص')}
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
        title={tr('Capsule QR Code', 'رمز QR للـ Capsule')}
        codeDisplay={receipt.displayCode}
        subtitle={tr('Scan from any phone or tablet to open the bot-safe capsule preview.', 'امسحه من أي هاتف أو تابلت لفتح معاينة الـ Capsule.')}
      />
    </>
  );
};
