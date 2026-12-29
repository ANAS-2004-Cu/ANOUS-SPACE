import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { WorkspaceLayout } from '../../../shared/ui/WorkspaceLayout';
import { useAlert } from '../../../shared/context/AlertContext';
import { copyToClipboard as writeClipboard } from '../../../shared/utils/clipboard';
import { EmailSummary, TempAccount, normalizeProviderId } from '../types';
import {
  PROVIDER_ADAPTERS,
  PROVIDERS_META,
  getCapabilityBadges,
  resolveGuerrillaDisplayAddress,
} from '../providers';
import { ProviderHttpError } from '../providers/http';
import { writeAccountStorage } from '../lib/storage';
import { InboxView } from '../components/InboxView';
import { tr } from '../../../shared/i18n';

export interface TempMailInboxPageProps {
  onOpenCommandPalette: () => void;
}

const DEFAULT_AUTO_REFRESH_MS = 10_000;

export const TempMailInboxPage: React.FC<TempMailInboxPageProps> = ({ onOpenCommandPalette }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeProvider = normalizeProviderId(searchParams.get('provider'));
  const adapter = PROVIDER_ADAPTERS[activeProvider];
  const meta = PROVIDERS_META[activeProvider];
  const capabilityBadges = getCapabilityBadges(activeProvider);

  const { showToast } = useAlert();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingNew, setCreatingNew] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [account, setAccount] = useState<TempAccount | null>(null);

  const isSyncingRef = useRef(false);

  const syncMessages = useCallback(
    async (silent = false) => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;

      if (!silent) {
        setRefreshing(true);
      }

      try {
        const messages = await adapter.fetchMessages();
        setEmails(messages);
        setSessionError(false);
      } catch (err) {
        if (err instanceof ProviderHttpError && err.status === 429) {
          if (!silent) {
            showToast({
              title: tr('Rate Limit Reached', 'تم بلوغ الحد'),
              message: err.message || tr('Provider rate limit reached. Retrying shortly.', 'بلغت حد الطلبات لدى المزود. ستتم إعادة المحاولة قريبًا.'),
              type: 'warning',
            });
          }
          return;
        }

        setSessionError(true);
        if (!silent) {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : tr('Failed to sync inbox. Please try again.', 'تعذرت مزامنة الصندوق. حاول مرة أخرى.');
          showToast({
            title: tr('Inbox Sync Failed', 'فشلت مزامنة الصندوق'),
            message: msg,
            type: 'error',
          });
        }
      } finally {
        isSyncingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [adapter, showToast]
  );

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setSessionError(false);
    setEmails([]);

    const init = async () => {
      try {
        const stored = await adapter.getStoredAccount();
        if (!mounted) return;

        if (!stored?.address) {
          if (!adapter.capabilities.supportsCustomUsername) {
            const created = await adapter.createAccount();
            if (!mounted) return;
            setAccount(created);
            await syncMessages(true);
            return;
          }

          showToast({
            title: tr('No Active Inbox', 'لا يوجد صندوق نشط'),
            message: tr(`No active ${meta.label} address found. Set up an address first.`, `لا يوجد عنوان ${meta.label} نشط. أنشئ عنوانًا أولًا.`),
            type: 'warning',
          });
          navigate(`/temp-mail?provider=${encodeURIComponent(activeProvider)}`, {
            replace: true,
          });
          return;
        }

        setAccount(stored);
        await syncMessages(false);
      } catch (err) {
        if (!mounted) return;
        setSessionError(true);
        setLoading(false);
        const msg =
          err instanceof Error && err.message
            ? err.message
            : tr('Failed to load inbox session. Please try again.', 'تعذر تحميل جلسة الصندوق. حاول مرة أخرى.');
        showToast({
          title: tr('Session Error', 'خطأ في الجلسة'),
          message: msg,
          type: 'error',
        });
      }
    };

    init();
    return () => {
      mounted = false;
    };
  }, [activeProvider, adapter, meta.label, navigate, showToast, syncMessages]);

  useEffect(() => {
    if (!autoRefresh || !account?.address || sessionError) return;
    const timer = window.setInterval(() => {
      void syncMessages(true);
    }, DEFAULT_AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, account?.address, sessionError, syncMessages]);

  const displayedAddress = account ? resolveGuerrillaDisplayAddress(account) : null;

  const handleToggleScrambled = async (next: boolean) => {
    if (!account || activeProvider !== 'guerrillamail') return;
    const updated: TempAccount = { ...account, useScrambled: next };
    setAccount(updated);
    await writeAccountStorage(updated);
  };

  const handleCopyAddress = async (target: string) => {
    try {
      await writeClipboard(target);
      showToast({
        title: tr('Copied', 'تم النسخ'),
        message: tr('Email address copied to clipboard.', 'تم نسخ عنوان البريد.'),
        type: 'success',
      });
    } catch {
      showToast({
        title: tr('Copy Failed', 'فشل النسخ'),
        message: tr('Failed to copy email address.', 'تعذر نسخ عنوان البريد.'),
        type: 'error',
      });
    }
  };

  const handleRefresh = useCallback(() => {
    void syncMessages(false);
  }, [syncMessages]);

  const handleNewAddress = async () => {
    if (adapter.capabilities.supportsCustomUsername) {
      navigate(`/temp-mail?provider=${encodeURIComponent(activeProvider)}`);
      return;
    }

    setCreatingNew(true);
    try {
      const fresh = await adapter.createAccount();
      setAccount(fresh);
      setEmails([]);
      setSessionError(false);
      showToast({
        title: tr('New Address Ready', 'العنوان الجديد جاهز'),
        message: fresh.address,
        type: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr(`Failed to generate a new ${meta.label} address.`, `تعذر إنشاء عنوان ${meta.label} جديد.`);
      showToast({
        title: tr('Session Reset Failed', 'فشلت إعادة تعيين الجلسة'),
        message: msg,
        type: 'error',
      });
    } finally {
      setCreatingNew(false);
    }
  };

  const handleResetSession = async () => {
    if (adapter.resetSession) {
      await adapter.resetSession();
    }
    if (!adapter.capabilities.supportsCustomUsername) {
      await handleNewAddress();
    } else {
      navigate(`/temp-mail?provider=${encodeURIComponent(activeProvider)}`);
    }
  };

  const handleDeleteEmail = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!adapter.capabilities.supportsDelete) return;
    try {
      await adapter.deleteMessage(id);
      setEmails((prev) => prev.filter((item) => item.id !== id));
      showToast({
        title: tr('Message Deleted', 'تم حذف الرسالة'),
        message: tr('Removed from inbox.', 'أُزيلت من الصندوق.'),
        type: 'info',
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : tr('Failed to delete email. Please try again.', 'تعذر حذف الرسالة. حاول مرة أخرى.');
      showToast({
        title: tr('Delete Failed', 'فشل الحذف'),
        message: msg,
        type: 'error',
      });
    }
  };

  const openDetail = (emailId: string) => {
    navigate(
      `/temp-mail/detail?id=${encodeURIComponent(emailId)}&provider=${encodeURIComponent(activeProvider)}`
    );
  };

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle={tr(`${meta.label} Inbox`, `صندوق ${meta.label}`)}
      accent="slate"
      width="medium"
    >
      <InboxView
        providerLabel={meta.label}
        capabilityBadges={capabilityBadges}
        supportsDelete={adapter.capabilities.supportsDelete}
        address={displayedAddress}
        hasScrambledAlias={Boolean(activeProvider === 'guerrillamail' && account?.alias)}
        scrambledEnabled={Boolean(account?.useScrambled)}
        onToggleScrambled={handleToggleScrambled}
        emails={emails}
        loading={loading}
        refreshing={refreshing}
        autoRefresh={autoRefresh}
        autoRefreshSeconds={DEFAULT_AUTO_REFRESH_MS / 1000}
        sessionError={sessionError}
        creatingNew={creatingNew}
        onBack={() => navigate(`/temp-mail?provider=${encodeURIComponent(activeProvider)}`)}
        onCopyAddress={handleCopyAddress}
        onToggleAutoRefresh={() => setAutoRefresh((prev) => !prev)}
        onRefresh={handleRefresh}
        onNewAddress={handleNewAddress}
        onOpenEmail={openDetail}
        onDeleteEmail={handleDeleteEmail}
        onResetSession={handleResetSession}
      />
    </WorkspaceLayout>
  );
};
