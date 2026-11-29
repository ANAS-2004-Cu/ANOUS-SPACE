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
import { formatBytes, formatCountdown, formatRelativeTime } from '../contentDetect';
import {
  AIRBRIDGE_UI_LIMITS,
  BundleItemManifest,
  DecryptedFileArtifact,
  DecryptedStreamItem,
  StreamProfile,
  StreamProfileKind,
} from '../types';
import { SmartFileCard, SmartTextCard } from './SmartContentCard';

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
                <span>E2EE Private Stream</span>
              </Badge>
              <span className="ab-stream-bar__name">{profile?.label || 'Initializing...'}</span>
              {profile && (
                <span className="mono ui-meta-label">
                  ID: {profile.streamId.slice(0, 8)}… · {items.length}/
                  {AIRBRIDGE_UI_LIMITS.MAX_STREAM_ITEMS}
                </span>
              )}
            </div>

            <div className="ui-row ui-row--sm ui-row--wrap">
              <Button variant="secondary" size="sm" onClick={onOpenPairing}>
                <FiLink size={13} />
                <span>Link Device</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={onSyncNow} loading={isSyncing}>
                <FiRefreshCw size={13} />
                <span>Sync</span>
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
                  <span>Vault Personal</span>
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
                <span>Paired Device Room</span>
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
                  title="Generate a fresh isolated anonymous stream key on this device"
                >
                  <FiRotateCcw size={11} />
                  <span>New Room</span>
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
                    ? `All (${items.length})`
                    : f === 'pinned'
                      ? `Pinned (${pinnedCount})`
                      : f === 'text'
                        ? 'Text'
                        : 'Files'}
                </button>
              ))}
              {lastSyncedAt && (
                <span className="mono ui-meta-label hide-on-mobile">
                  Synced {formatRelativeTime(lastSyncedAt)}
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
            <span className="mono ui-meta-label">Decrypting Private Stream...</span>
          </div>
        </Surface>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<FiRadio size={18} />}
          title={items.length === 0 ? 'Your Private Stream is empty' : 'No items match this filter'}
          description={
            items.length === 0
              ? 'Drop files, paste screenshots, or send notes above. Link another phone or desktop via a 6-digit code or channel passphrase for instant E2EE sync.'
              : 'Switch filters above to view all synced items.'
          }
          action={
            items.length === 0 ? (
              <Button variant="secondary" size="sm" onClick={onOpenPairing}>
                <FiLink size={13} />
                <span>Link Another Device</span>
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
                          <span>Pinned · Never Expires</span>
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
                          <span>{formatCountdown(item.expiresAt)} left</span>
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
                          <span>ZIP ({fileEntries.length})</span>
                        </Button>
                      )}
                      <Button
                        variant={item.pinned ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => onTogglePin(item)}
                        title={
                          item.pinned
                            ? 'Unpin (returns to 30-day rolling retention)'
                            : 'Pin permanently so this item never expires'
                        }
                      >
                        <FiBookmark size={12} />
                        <span>{item.pinned ? 'Pinned' : 'Pin'}</span>
                      </Button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--ghost-danger"
                        onClick={() => onDeleteItem(item.id)}
                        title="Delete item permanently"
                        aria-label="Delete item"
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
