import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FiArrowLeft,
  FiTrash2,
  FiAlertCircle,
  FiCopy,
  FiPaperclip,
  FiDownload,
  FiCode,
  FiFileText,
} from 'react-icons/fi';
import { WorkspaceLayout } from '../../../shared/ui/WorkspaceLayout';
import { Surface } from '../../../shared/ui/Surface';
import { Button } from '../../../shared/ui/Button';
import { Badge } from '../../../shared/ui/Badge';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { useAlert } from '../../../shared/context/AlertContext';
import { useTheme } from '../../../shared/context/ThemeContext';
import { copyToClipboard as writeClipboard } from '../../../shared/utils/clipboard';
import { EmailDetail, normalizeProviderId } from '../types';
import { PROVIDER_ADAPTERS, PROVIDERS_META } from '../providers';
import { getLang, tr } from '../../../shared/i18n';

export interface EmailDetailPageProps {
  onOpenCommandPalette: () => void;
}

export const EmailDetailPage: React.FC<EmailDetailPageProps> = ({ onOpenCommandPalette }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const id = searchParams.get('id');
  const provider = normalizeProviderId(searchParams.get('provider'));
  const adapter = PROVIDER_ADAPTERS[provider];
  const meta = PROVIDERS_META[provider];

  const { showToast } = useAlert();
  const { theme } = useTheme();
  const isLight = theme === 'light';

  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [email, setEmail] = useState<EmailDetail | null>(null);
  const [showHtml, setShowHtml] = useState(true);

  const fetchEmailDetails = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      const detail = await adapter.fetchMessageDetail(id);
      setEmail(detail);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr('Failed to load email details. Please try again.', 'تعذر تحميل تفاصيل الرسالة. حاول مرة أخرى.');
      showToast({
        title: tr('Load Failed', 'فشل التحميل'),
        message: msg,
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [id, adapter, showToast]);

  useEffect(() => {
    if (!id) {
      showToast({
        title: tr('Invalid Email', 'رسالة غير صالحة'),
        message: tr('Missing email identifier.', 'معرّف الرسالة مفقود.'),
        type: 'error',
      });
      navigate('/temp-mail', { replace: true });
      return;
    }

    fetchEmailDetails();
  }, [id, fetchEmailDetails, navigate, showToast]);

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const handleBack = () => {
    navigate(`/temp-mail/inbox?provider=${encodeURIComponent(provider)}`);
  };

  const handleDeleteEmail = async () => {
    if (!email || !adapter.capabilities.supportsDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setConfirmDelete(false);
    try {
      await adapter.deleteMessage(email.id);
      showToast({
        title: tr('Email Deleted', 'تم حذف الرسالة'),
        message: tr('Message removed from inbox.', 'أُزيلت من صندوق الوارد.'),
        type: 'info',
      });
      handleBack();
    } catch {
      showToast({
        title: tr('Delete Failed', 'فشل الحذف'),
        message: tr('Failed to delete email. Please try again.', 'تعذر حذف الرسالة. حاول مرة أخرى.'),
        type: 'error',
      });
    }
  };

  const formatDate = (rawString: string) => {
    if (!rawString) return '';
    const date = new Date(rawString);
    if (Number.isNaN(date.getTime())) {
      return rawString.length <= 24 ? rawString : '';
    }
    return date.toLocaleString(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const copyToClipboard = async (text: string) => {
    try {
      await writeClipboard(text);
      showToast({
        title: tr('Copied', 'تم النسخ'),
        message: tr('Content copied to clipboard.', 'تم نسخ المحتوى.'),
        type: 'success',
      });
    } catch {
      showToast({
        title: tr('Copy Failed', 'فشل النسخ'),
        message: tr('Failed to copy text to clipboard.', 'تعذر نسخ النص.'),
        type: 'error',
      });
    }
  };

  const iframeText = isLight ? '#1C1917' : '#F4F1EC';
  const iframeBg = isLight ? '#FFFFFF' : '#0E0E11';
  const iframeBorder = isLight ? 'rgba(28, 25, 23, 0.09)' : 'rgba(255, 255, 255, 0.08)';
  const iframeLink = isLight ? '#C25938' : '#D97757';

  const htmlWrapper = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <base target="_blank" rel="noopener noreferrer" />
    <style>
      body {
        font-family: 'Inter', system-ui, -apple-system, sans-serif;
        color: ${iframeText};
        background-color: ${iframeBg};
        padding: 18px;
        margin: 0;
        font-size: 14px;
        line-height: 1.6;
        word-break: break-word;
      }
      a { color: ${iframeLink}; }
      img { max-width: 100%; height: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid ${iframeBorder}; padding: 8px; }
      pre, code { font-family: 'JetBrains Mono', monospace; color: inherit; }
    </style>
  </head>
  <body>
    ${email?.html || ''}
  </body>
</html>`;

  const senderInitial = ((email?.fromName || email?.fromAddress || '?').charAt(0) || '?').toUpperCase();

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle={email?.subject || tr('Message Detail', 'تفاصيل الرسالة')}
      accent="slate"
      width="medium"
    >
      <div
        className="ui-row--between animate-enter"
        style={{ ['--stagger-index' as string]: 0 }}
      >
        <div className="ui-row">
          <Button variant="secondary" size="sm" onClick={handleBack}>
            <FiArrowLeft size={13} className="flip-rtl" />
            <span>{tr('Back to Inbox', 'العودة للوارد')}</span>
          </Button>
          <Badge tone="slate" pill>
            {meta.label}
          </Badge>
        </div>

        {email && (
          <div className="ui-row ui-row--wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowHtml(!showHtml)}
            >
              {showHtml ? <FiFileText size={13} /> : <FiCode size={13} />}
              <span>{tr('View ', 'عرض ')}{showHtml ? tr('Plain Text', 'نص عادي') : 'HTML'}</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => copyToClipboard(email.text)}
            >
              <FiCopy size={13} />
              <span>{tr('Copy Content', 'نسخ المحتوى')}</span>
            </Button>
            {adapter.capabilities.supportsDelete && (
              <Button variant="danger" size="sm" onClick={handleDeleteEmail}>
                <FiTrash2 size={13} />
                <span>{confirmDelete ? tr('Confirm Delete?', 'تأكيد الحذف؟') : tr('Delete', 'حذف')}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <Surface accent="slate" padded={false}>
          <div className="inbox-loading-well">
            <div className="spinner" />
            <span className="ui-section-subtitle">{tr('Loading email content...', 'جارٍ تحميل محتوى الرسالة...')}</span>
          </div>
        </Surface>
      ) : !email ? (
        <EmptyState
          icon={<FiAlertCircle size={20} color="var(--status-danger)" />}
          title={tr('Failed to load email', 'تعذر تحميل الرسالة')}
          description={tr('The requested message could not be retrieved from the provider.', 'تعذر جلب الرسالة المطلوبة من المزود.')}
          action={
            <Button variant="primary" size="sm" onClick={fetchEmailDetails}>{tr('Try Again', 'إعادة المحاولة')}</Button>
          }
        />
      ) : (
        <>
          <Surface
            accent="slate"
            padded
            className="animate-enter"
            style={{ ['--stagger-index' as string]: 1 }}
          >
            <div className="ui-stack ui-stack--md">
              <h1 className="email-detail-subject">{email.subject || tr('(No subject)', '(بدون عنوان)')}</h1>

              <div className="ui-row--between email-detail-meta">
                <div className="ui-row ui-row--md ui-flex-1">
                  <div className="avatar-circle">{senderInitial}</div>
                  <div className="ui-flex-1">
                    <div className="message-row__sender">{email.fromName || tr('Unknown', 'غير معروف')}</div>
                    <div className="mono ui-section-subtitle" style={{ wordBreak: 'break-all' }}>
                      {email.fromAddress}
                    </div>
                  </div>
                </div>

                <span className="mono ui-meta-label">{formatDate(email.receivedAt)}</span>
              </div>

              {email.toAddresses.length > 0 && (
                <div className="ui-section-subtitle">
                  <span className="ui-meta-label">{tr('To: ', 'إلى: ')}</span>
                  <span className="mono">{email.toAddresses.join(', ')}</span>
                </div>
              )}
            </div>
          </Surface>

          <Surface padded={false} className="email-detail-frame-wrap">
            {showHtml ? (
              <iframe
                title={tr('Email Content', 'محتوى الرسالة')}
                className="email-detail-iframe"
                srcDoc={htmlWrapper}
                sandbox="allow-popups allow-popups-to-escape-sandbox"
              />
            ) : (
              <div
                className="mono email-detail-plain"
                onContextMenu={(e) => {
                  e.preventDefault();
                  copyToClipboard(email.text);
                }}
              >
                {email.text || tr('No content available', 'لا يوجد محتوى')}
              </div>
            )}
          </Surface>

          {email.attachments.length > 0 && adapter.downloadAttachment && (
            <Surface padded>
              <div className="ui-stack ui-stack--sm">
                <div className="ui-section-title">{tr('Attachments (', 'المرفقات (')}{email.attachments.length})
                </div>
                <div className="ui-stack ui-stack--sm">
                  {email.attachments.map((attachment) => (
                    <button
                      key={attachment.id}
                      type="button"
                      onClick={async () => {
                        try {
                          await adapter.downloadAttachment!(
                            attachment.downloadUrl,
                            attachment.filename
                          );
                        } catch {
                          showToast({
                            title: tr('Download Failed', 'فشل التحميل'),
                            message: tr('Failed to download attachment.', 'تعذر تحميل المرفق.'),
                            type: 'error',
                          });
                        }
                      }}
                      className="ui-surface--recessed attachment-row-btn"
                    >
                      <div className="ui-row ui-row--md ui-flex-1">
                        <FiPaperclip
                          size={14}
                          strokeWidth={1.6}
                          className="attachment-row-icon"
                        />
                        <div className="ui-flex-1">
                          <div className="message-row__sender ui-truncate">
                            {attachment.filename}
                          </div>
                          {attachment.size > 0 && (
                            <div className="mono ui-meta-label">
                              {(attachment.size / 1024).toFixed(0)} KB
                            </div>
                          )}
                        </div>
                      </div>
                      <FiDownload
                        size={14}
                        strokeWidth={1.6}
                        className="attachment-row-icon"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </Surface>
          )}
        </>
      )}
    </WorkspaceLayout>
  );
};
