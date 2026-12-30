import React, { useMemo, useState } from 'react';
import {
  FiBookmark,
  FiClock,
  FiDownload,
  FiHash,
  FiLink,
  FiRadio,
  FiRefreshCw,
  FiRotateCcw,
  FiShield,
  FiTrash2,
  FiUnlock,
} from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { formatBytes, formatCountdown, formatRelativeTime } from '../lib/contentDetect';
import {
  AIRBRIDGE_UI_LIMITS,
  BundleItemManifest,
  DecryptedFileArtifact,
  DecryptedStreamItem,
  StreamProfile,
  StreamProfileKind,
} from '../types';
import { SmartFileCard, SmartTextCard } from './SmartContentCard';
import { tr } from '../../../shared/i18n';

type StreamFilter = 'all' | 'pinned' | 'text' | 'files';

export interface PrivateStreamFeedProps {
  profile: StreamProfile | null;
  preferredKind: StreamProfileKind;
  onSelectKind: (kind: StreamProfileKind) => void;
  hasCustomChannel: boolean;
  customChannelName?: string;
  isVaultUnlocked: boolean;
  items: DecryptedStreamItem[];
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  error: string | null;
  artifacts: Record<string, DecryptedFileArtifact>;
  downloadingIds: Record<string, number>;
  onSyncNow: () => void;
  onOpenPairing: () => void;
  onRegenerateAnon: () => void;
  onTogglePin: (item: DecryptedStreamItem) => void;
  onDeleteItem: (itemId: string) => void;
  onPreviewFile: (streamItem: DecryptedStreamItem, fileItem: BundleItemManifest) => void;
  onDownloadFile: (streamItem: DecryptedStreamItem, fileItem: BundleItemManifest) => void;
  onDownloadAllFiles: (streamItem: DecryptedStreamItem) => void;
}

export const PrivateStreamFeed: React.FC<PrivateStreamFeedProps> = ({
  profile,
  preferredKind,
  onSelectKind,
  hasCustomChannel,
  customChannelName,
  isVaultUnlocked,
  items,
  isLoading,
  isSyncing,
  lastSyncedAt,
  error,
  artifacts,
  downloadingIds,
  onSyncNow,
  onOpenPairing,
  onRegenerateAnon,
  onTogglePin,
  onDeleteItem,
  onPreviewFile,
  onDownloadFile,
  onDownloadAllFiles,
}) => {
  const [filter, setFilter] = useState<StreamFilter>('all');

  const filteredItems = useMemo(() => {
    const sorted = [...items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.createdAt - a.createdAt;
    });
    if (filter === 'pinned') return sorted.filter((it) => it.pinned);
    if (filter === 'text') return sorted.filter((it) => it.summary.hasText);
    if (filter === 'files') return sorted.filter((it) => it.summary.fileCount > 0);
    return sorted;
  }, [items, filter]);

  const pinnedCount = items.filter((i) => i.pinned).length;

  return (
    <div className="ui-stack ui-stack--md animate-enter" style={{ ['--stagger-index' as string]: 3 }}>
      {/* Stream Control & Identity Bar */}
      <Surface variant="default" padded className="ab-stream-bar">
        <div className="ui-stack ui-stack--md">
          <div className="ui-row--between">
            <div className="ui-row ui-row--sm ui-row--wrap">
              <Badge tone="sage" pill>
                <FiShield size={11} />
                <span>{tr('E2EE Private Stream', 'القناة الخاصة المشفّرة')}</span>
              </Badge>
              <span className="ab-stream-bar__name">{profile?.label || tr('Initializing...', 'جارٍ التهيئة...')}</span>
              {profile && (
                <span className="mono ui-meta-label">{tr('ID: ', 'المعرّف: ')}{profile.streamId.slice(0, 8)}… · {items.length}/
                  {AIRBRIDGE_UI_LIMITS.MAX_STREAM_ITEMS}
                </span>
              )}
            </div>

            <div className="ui-row ui-row--sm ui-row--wrap">
              <Button variant="secondary" size="sm" onClick={onOpenPairing}>
                <FiLink size={13} />
                <span>{tr('Link Device', 'ربط جهاز')}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={onSyncNow} loading={isSyncing}>
                <FiRefreshCw size={13} />
                <span>{tr('Sync', 'مزامنة')}</span>
              </Button>
            </div>
          </div>

          {/* Quick Stream Switcher (Vault Shortcut / Paired Device / Custom Channel) */}
          <div className="ui-row--between">
            <div className="ui-row ui-row--sm ui-row--wrap">
              {isVaultUnlocked && (
                <button
                  type="button"
                  onClick={() => onSelectKind('vault')}
                  className={[
                    'ab-pill',
                    preferredKind === 'vault' ? 'ab-pill--sage' : '',
                  ].join(' ')}
                >
                  <FiUnlock size={11} />
                  <span>{tr('Vault Personal', 'قناة الـ Vault الشخصية')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectKind('anonymous')}
                className={[
                  'ab-pill',
                  preferredKind === 'anonymous' ? 'ab-pill--active' : '',
                ].join(' ')}
              >
                <FiRadio size={11} />
                <span>{tr('Paired Device Room', 'غرفة أجهزة مرتبطة')}</span>
              </button>
              {hasCustomChannel && customChannelName && (
                <button
                  type="button"
                  onClick={() => onSelectKind('channel')}
                  className={[
                    'ab-pill',
                    preferredKind === 'channel' ? 'ab-pill--active' : '',
                  ].join(' ')}
                >
                  <FiHash size={11} />
                  <span>{customChannelName}</span>
                </button>
              )}
              {preferredKind === 'anonymous' && (
                <button
                  type="button"
                  className="ab-mini-pill"
                  onClick={onRegenerateAnon}
                  title={tr('Generate a fresh isolated anonymous stream key on this device', 'إنشاء مفتاح قناة مجهولة جديدة على هذا الجهاز')}
                >
                  <FiRotateCcw size={11} />
                  <span>{tr('New Room', 'غرفة جديدة')}</span>
                </button>
              )}
            </div>

            <div className="ui-row ui-row--sm ui-row--wrap">
              {(['all', 'pinned', 'text', 'files'] as StreamFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={['ab-mini-pill', filter === f ? 'ab-mini-pill--active' : ''].join(' ')}
                >
                  {f === 'all'
                    ? tr(`All (${items.length})`, `الكل (${items.length})`)
                    : f === 'pinned'
                      ? tr(`Pinned (${pinnedCount})`, `المثبت (${pinnedCount})`)
                      : f === 'text'
                        ? tr('Text', 'النصوص')
                        : tr('Files', 'الملفات')}
                </button>
              ))}
              {lastSyncedAt && (
                <span className="mono ui-meta-label hide-on-mobile">{tr('Synced ', 'متزامن ')}{formatRelativeTime(lastSyncedAt)}
                </span>
              )}
            </div>
          </div>
        </div>
      </Surface>

      {error && (
        <Surface variant="default" padded className="ab-receive-error">
          <span className="ui-field__error">{error}</span>
        </Surface>
      )}

      {/* Feed Items */}
      {isLoading && items.length === 0 ? (
        <Surface variant="default" padded>
          <div className="ui-empty-state">
            <span className="mono ui-meta-label">{tr('Decrypting Private Stream...', 'جارٍ فك تشفير القناة...')}</span>
          </div>
        </Surface>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<FiRadio size={18} />}
          title={items.length === 0 ? tr('Your Private Stream is empty', 'قناتك الخاصة فارغة') : tr('No items match this filter', 'لا توجد عناصر تطابق الفلتر')}
          description={
            items.length === 0
              ? tr('Drop files, paste screenshots, or send notes above. Link another phone or desktop via a 6-digit code or channel passphrase for instant E2EE sync.', 'أفلت ملفات أو الصق لقطات أو أرسل ملاحظات من الأعلى. اربط هاتفًا أو كمبيوتر آخر بكود من 6 أرقام أو بعبارة سرية لمزامنة مشفّرة فورية.')
              : tr('Switch filters above to view all synced items.', 'غيّر الفلتر بالأعلى لعرض كل العناصر.')
          }
          action={
            items.length === 0 ? (
              <Button variant="secondary" size="sm" onClick={onOpenPairing}>
                <FiLink size={13} />
                <span>{tr('Link Another Device', 'ربط جهاز آخر')}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="ui-stack ui-stack--md">
          {filteredItems.map((item) => {
            const textEntries =
              item.manifest?.items.filter((m) => m.kind === 'text' && m.textContent) || [];
            const fileEntries =
              item.manifest?.items.filter((m) => m.kind === 'file') || [];

            return (
              <Surface
                key={item.id}
                variant="default"
                padded
                className={['ab-stream-item', item.pinned ? 'ab-stream-item--pinned' : ''].join(' ')}
              >
                <div className="ui-stack ui-stack--md">
                  <div className="ui-row--between">
                    <div className="ui-row ui-row--sm ui-row--wrap">
                      {item.pinned && (
                        <Badge tone="ochre" pill>
                          <FiBookmark size={11} />
                          <span>{tr('Pinned · Never Expires', 'مثبت · لا ينتهي')}</span>
                        </Badge>
                      )}
                      {item.manifest?.deviceLabel && (
                        <Badge tone="slate">{item.manifest.deviceLabel}</Badge>
                      )}
                      <span className="mono ui-meta-label">
                        {formatRelativeTime(item.createdAt)} · {formatBytes(item.summary.totalBytes)}
                      </span>
                      {!item.pinned && item.expiresAt && (
                        <span className="mono ui-meta-label ab-inline-meta">
                          <FiClock size={11} />
                          <span>{formatCountdown(item.expiresAt)}{tr(' left', ' متبقية')}</span>
                        </span>
                      )}
                    </div>

                    <div className="ui-row ui-row--sm">
                      {fileEntries.length > 1 && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onDownloadAllFiles(item)}
                        >
                          <FiDownload size={12} />
                          <span>{tr('ZIP (', 'ZIP (')}{fileEntries.length})</span>
                        </Button>
                      )}
                      <Button
                        variant={item.pinned ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => onTogglePin(item)}
                        title={
                          item.pinned
                            ? tr('Unpin (returns to 30-day rolling retention)', 'إلغاء التثبيت (يعود للحذف بعد 30 يومًا)')
                            : tr('Pin permanently so this item never expires', 'تثبيت دائم حتى لا تنتهي صلاحيته')
                        }
                      >
                        <FiBookmark size={12} />
                        <span>{item.pinned ? tr('Pinned', 'مثبت') : tr('Pin', 'تثبيت')}</span>
                      </Button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--ghost-danger"
                        onClick={() => onDeleteItem(item.id)}
                        title={tr('Delete item permanently', 'حذف العنصر نهائيًا')}
                        aria-label={tr('Delete item', 'حذف العنصر')}
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {item.decryptionError ? (
                    <div className="ui-field__error">{item.decryptionError}</div>
                  ) : (
                    <>
                      {textEntries.map((t) => (
                        <SmartTextCard key={t.id} text={t.textContent || ''} />
                      ))}
                      {fileEntries.length > 0 && (
                        <div className="ui-stack ui-stack--sm">
                          {fileEntries.map((f) => {
                            const key = `${item.id}:${f.id}`;
                            return (
                              <SmartFileCard
                                key={f.id}
                                item={f}
                                artifact={artifacts[key]}
                                downloadProgress={downloadingIds[key]}
                                onPreviewLoad={() => onPreviewFile(item, f)}
                                onDownload={() => onDownloadFile(item, f)}
                              />
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
};
