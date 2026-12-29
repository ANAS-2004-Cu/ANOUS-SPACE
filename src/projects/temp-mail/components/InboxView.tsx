import React from 'react';
import {
  FiArrowLeft,
  FiRefreshCw,
  FiAlertTriangle,
  FiInbox,
  FiCopy,
  FiPlus,
  FiClock,
} from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Button } from '../../../shared/ui/Button';
import { Badge, BadgeTone } from '../../../shared/ui/Badge';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { EmailSummary } from '../types';
import { MessageRow } from './MessageRow';
import { tr } from '../../../shared/i18n';

export interface InboxViewProps {
  providerLabel: string;
  capabilityBadges?: Array<{ label: string; tone: BadgeTone }>;
  supportsDelete: boolean;
  address: string | null;
  hasScrambledAlias?: boolean;
  scrambledEnabled?: boolean;
  onToggleScrambled?: (next: boolean) => void;
  emails: EmailSummary[];
  loading: boolean;
  refreshing: boolean;
  autoRefresh: boolean;
  autoRefreshSeconds?: number;
  sessionError?: boolean;
  creatingNew?: boolean;
  emptyDescription?: string;
  onBack: () => void;
  onCopyAddress: (address: string) => void;
  onToggleAutoRefresh: () => void;
  onRefresh: () => void;
  onNewAddress?: () => void;
  onOpenEmail: (id: string) => void;
  onDeleteEmail: (id: string, e: React.MouseEvent) => void;
  onResetSession?: () => void;
}

export const InboxView: React.FC<InboxViewProps> = ({
  providerLabel,
  capabilityBadges = [],
  supportsDelete,
  address,
  hasScrambledAlias = false,
  scrambledEnabled = false,
  onToggleScrambled,
  emails,
  loading,
  refreshing,
  autoRefresh,
  autoRefreshSeconds = 10,
  sessionError = false,
  creatingNew = false,
  emptyDescription = tr('Incoming messages for this disposable address will appear here automatically when auto-refresh is on.', 'ستظهر الرسائل الواردة لهذا العنوان هنا تلقائيًا عند تفعيل التحديث التلقائي.'),
  onBack,
  onCopyAddress,
  onToggleAutoRefresh,
  onRefresh,
  onNewAddress,
  onOpenEmail,
  onDeleteEmail,
  onResetSession,
}) => {
  return (
    <div className="ui-stack ui-stack--md">
      {/* Unified Inbox Toolbar */}
      <Surface
        accent="slate"
        padded={false}
        className="inbox-toolbar animate-enter"
        style={{ ['--stagger-index' as string]: 0 }}
      >
        <div className="ui-row--between">
          <div className="ui-row ui-row--wrap">
            <Button
              variant="secondary"
              size="sm"
              onClick={onBack}
              aria-label={tr('Back to Providers', 'العودة للمزودين')}
            >
              <FiArrowLeft size={13} className="flip-rtl" />
              <span>{tr('Providers', 'المزودون')}</span>
            </Button>

            <Badge tone="slate" pill>
              {providerLabel}
            </Badge>

            {capabilityBadges.slice(0, 2).map((badge) => (
              <Badge key={badge.label} tone={badge.tone} pill>
                {badge.label}
              </Badge>
            ))}

            {sessionError && <Badge tone="danger">{tr('Session Expired', 'انتهت الجلسة')}</Badge>}
          </div>

          <div className="ui-row ui-row--wrap">
            <button
              type="button"
              onClick={onToggleAutoRefresh}
              data-enabled={autoRefresh}
              className="auto-refresh-toggle"
              aria-pressed={autoRefresh}
              title={
                autoRefresh
                  ? tr(`Pause ${autoRefreshSeconds}s auto-refresh`, `إيقاف التحديث كل ${autoRefreshSeconds} ث`)
                  : tr(`Enable ${autoRefreshSeconds}s auto-refresh`, `تفعيل التحديث كل ${autoRefreshSeconds} ث`)
              }
            >
              <FiClock size={12} />
              <span>{autoRefresh ? tr(`Auto ${autoRefreshSeconds}s: ON`, `تلقائي ${autoRefreshSeconds}ث: يعمل`) : tr('Auto: OFF', 'تلقائي: متوقف')}</span>
            </button>

            <Button
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              disabled={refreshing || creatingNew}
              aria-label={tr('Refresh Inbox', 'تحديث الصندوق')}
            >
              <FiRefreshCw size={13} className={refreshing ? 'icon-spin' : undefined} />
              <span>{tr('Refresh', 'تحديث')}</span>
            </Button>

            {onNewAddress && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onNewAddress}
                loading={creatingNew}
                aria-label={tr('Generate New Address', 'إنشاء عنوان جديد')}
              >
                <FiPlus size={13} />
                <span>{tr('New Address', 'عنوان جديد')}</span>
              </Button>
            )}
          </div>
        </div>

        {address && (
          <Surface
            as="div"
            variant="recessed"
            padded={false}
            className="inbox-address-bar"
          >
            <div className="ui-row ui-flex-1">
              <span className="live-dot" />
              <span className="mono inbox-address-text ui-truncate">{address}</span>
            </div>

            <div className="ui-row ui-row--wrap">
              {hasScrambledAlias && onToggleScrambled && (
                <label
                  className="scrambled-toggle"
                  data-enabled={scrambledEnabled}
                  title={tr('Display and copy the scrambled alias while keeping the same inbox session', 'عرض ونسخ العنوان المموّه مع الاحتفاظ بنفس الصندوق')}
                >
                  <input
                    type="checkbox"
                    checked={scrambledEnabled}
                    onChange={(e) => onToggleScrambled(e.target.checked)}
                  />
                  <span>{tr('Scrambled Address', 'عنوان مموّه')}</span>
                </label>
              )}

              <Button
                variant="secondary"
                size="sm"
                onClick={() => onCopyAddress(address)}
                title={tr('Copy Email Address', 'نسخ عنوان البريد')}
              >
                <FiCopy size={13} />
                <span>{tr('Copy', 'نسخ')}</span>
              </Button>
            </div>
          </Surface>
        )}
      </Surface>

      {/* Optional Session Error Banner */}
      {sessionError && !loading && onResetSession && (
        <button
          type="button"
          onClick={onResetSession}
          className="inbox-session-error-btn animate-enter"
        >
          <FiAlertTriangle size={15} strokeWidth={1.6} className="inbox-error-icon" />
          <span>{tr('Session expired or unreachable. Click here to create a fresh session.', 'الجلسة انتهت أو غير متاحة. اضغط هنا لإنشاء جلسة جديدة.')}</span>
        </button>
      )}

      {/* Message List / Loading / Empty State */}
      {loading && !refreshing ? (
        <Surface accent="slate" padded={false}>
          <div className="inbox-loading-well">
            <div className="spinner" />
            <span className="ui-section-subtitle">{tr('Loading messages...', 'جارٍ تحميل الرسائل...')}</span>
          </div>
        </Surface>
      ) : emails.length === 0 ? (
        <EmptyState
          icon={<FiInbox size={20} strokeWidth={1.6} />}
          title={sessionError ? tr('Session Unavailable', 'الجلسة غير متاحة') : tr('Inbox is ready and listening', 'الصندوق جاهز وفي الانتظار')}
          description={
            sessionError
              ? tr('Your temporary session may have expired. Create a new address or return to providers.', 'قد تكون جلستك المؤقتة انتهت. أنشئ عنوانًا جديدًا أو عد للمزودين.')
              : emptyDescription
          }
          action={
            sessionError && onResetSession ? (
              <Button variant="primary" size="sm" onClick={onResetSession}>{tr('Create Fresh Session', 'إنشاء جلسة جديدة')}</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="ui-stack ui-stack--sm">
          {emails.map((item, idx) => (
            <MessageRow
              key={item.id}
              message={item}
              index={idx}
              supportsDelete={supportsDelete}
              onOpen={onOpenEmail}
              onDelete={onDeleteEmail}
            />
          ))}
        </div>
      )}
    </div>
  );
};
