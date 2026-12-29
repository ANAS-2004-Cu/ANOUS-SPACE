import React, { useRef } from 'react';
import {
  FiClipboard,
  FiFile,
  FiImage,
  FiPaperclip,
  FiSend,
  FiTrash2,
  FiUploadCloud,
  FiX,
} from 'react-icons/fi';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { formatBytes } from '../lib/contentDetect';
import { AIRBRIDGE_UI_LIMITS, AirBridgeMode, StagedFile } from '../types';
import { tr } from '../../../shared/i18n';

export interface DropPasteComposerProps {
  mode: AirBridgeMode;
  text: string;
  onTextChange: (next: string) => void;
  files: StagedFile[];
  onAddFiles: (incoming: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  onClearAll: () => void;
  isDragging: boolean;
  isBusy: boolean;
  busyPhase: string;
  progress: number;
  submitLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
  optionsSlot?: React.ReactNode;
}

export const DropPasteComposer: React.FC<DropPasteComposerProps> = ({
  mode,
  text,
  onTextChange,
  files,
  onAddFiles,
  onRemoveFile,
  onClearAll,
  isDragging,
  isBusy,
  busyPhase,
  progress,
  submitLabel,
  onSubmit,
  onCancel,
  optionsSlot,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalFileBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
  const textBytes = text ? new TextEncoder().encode(text).byteLength : 0;
  const totalBytes = totalFileBytes + textBytes;
  const hasContent = Boolean(text.trim() || files.length > 0);
  const pctQuota = Math.min(100, Math.round((totalBytes / AIRBRIDGE_UI_LIMITS.MAX_BUNDLE_BYTES) * 100));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && hasContent && !isBusy) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <section
      className={[
        'ab-composer',
        'animate-enter',
        isDragging ? 'ab-composer--dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ ['--stagger-index' as string]: 2 }}
    >
      {/* Drag Overlay */}
      {isDragging && (
        <div className="ab-composer__drop-overlay" aria-hidden="true">
          <div className="ab-composer__drop-pill">
            <FiUploadCloud size={22} />
            <span>{tr('Drop files or screenshots anywhere to stage', 'أفلت الملفات أو لقطات الشاشة في أي مكان لإضافتها')}</span>
          </div>
        </div>
      )}

      {/* Composer Header */}
      <div className="ab-composer__head">
        <div className="ui-row ui-row--sm ui-row--wrap">
          <Badge tone="accent">
            <FiClipboard size={11} />
            <span>{mode === 'capsule' ? tr('Quick Capsule Bundle', 'مجموعة الكبسولة السريعة') : tr('Encrypted Stream Push', 'إرسال مشفّر للقناة')}</span>
          </Badge>
          <span className="mono ui-meta-label hide-on-mobile">{tr('Drop files or press Ctrl/Cmd+V anywhere', 'أفلت الملفات أو اضغط Ctrl/Cmd+V في أي مكان')}</span>
        </div>

        <div className="ui-row ui-row--sm">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={isBusy || files.length >= AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE}
          >
            <FiPaperclip size={13} />
            <span>{tr('Add Files', 'إضافة ملفات')}</span>
          </Button>
          {hasContent && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearAll}
              disabled={isBusy}
            >
              <FiTrash2 size={13} />
              <span>{tr('Clear', 'مسح')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Text / Snippet / Paste Input */}
      <div className="ab-composer__body">
        <textarea
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            mode === 'capsule'
              ? tr('Type or paste text, URLs, JSON, hex colors, or code snippets here — or drop/paste screenshots & files (up to 25 files · 200 MB)...', 'اكتب أو الصق نصًا أو روابط أو JSON أو ألوانًا أو أكوادًا هنا، أو أفلت/الصق لقطات وملفات (حتى 25 ملفًا · 200 ميجا)...')
              : tr('Drop files, paste a screenshot, or type a note to sync across all your linked devices (end-to-end encrypted)...', 'أفلت ملفات أو الصق لقطة أو اكتب ملاحظة لمزامنتها مع كل أجهزتك (بتشفير تام)...')
          }
          className="ab-composer__textarea"
          rows={files.length > 0 ? 4 : 5}
          disabled={isBusy}
        />

        {/* Staged Multi-File Tray */}
        {files.length > 0 && (
          <div className="ab-staged-tray">
            {files.map((item) => {
              const isImg = item.mimeType.startsWith('image/');
              return (
                <div key={item.id} className="ab-staged-chip">
                  {isImg && item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      className="ab-staged-chip__thumb"
                    />
                  ) : (
                    <span className="ab-staged-chip__icon">
                      {isImg ? <FiImage size={14} /> : <FiFile size={14} />}
                    </span>
                  )}
                  <div className="ab-staged-chip__meta">
                    <span className="ab-staged-chip__name ui-truncate" title={item.name}>
                      {item.name}
                    </span>
                    <span className="mono ui-meta-label">{formatBytes(item.sizeBytes)}</span>
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--ghost-danger"
                    onClick={() => onRemoveFile(item.id)}
                    aria-label={tr(`Remove ${item.name}`, `إزالة ${item.name}`)}
                    disabled={isBusy}
                  >
                    <FiX size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mode-specific inline options (Addressing, PIN, TTL, Views, or Stream Pin toggle) */}
      {optionsSlot && <div className="ab-composer__options">{optionsSlot}</div>}

      {/* Progress Bar when uploading / encrypting */}
      {isBusy && (
        <div className="ab-composer__progress">
          <div className="ui-row--between">
            <span className="mono ui-meta-label">{busyPhase || tr('Working...', 'جارٍ العمل...')}</span>
            <div className="ui-row ui-row--sm">
              {progress > 0 && <span className="mono ui-meta-label">{progress}%</span>}
              <button type="button" className="ab-mini-pill" onClick={onCancel}>
                <FiX size={11} />
                <span>{tr('Cancel', 'إلغاء')}</span>
              </button>
            </div>
          </div>
          <div className="ab-progress-track">
            <div
              className="ab-progress-fill"
              style={{ width: `${Math.max(8, progress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Footer Quota & Primary Action */}
      <div className="ab-composer__footer">
        <div className="ui-row ui-row--md ui-row--wrap">
          <span className="mono ui-meta-label">
            {files.length}/{AIRBRIDGE_UI_LIMITS.MAX_FILES_PER_BUNDLE}{tr(' files · ', ' ملفات · ')}{formatBytes(totalBytes)}{tr(' / 200 MB', ' / 200 ميجا')}</span>
          {pctQuota > 0 && (
            <div className="ab-quota-bar" aria-hidden="true">
              <div className="ab-quota-bar__fill" style={{ width: `${pctQuota}%` }} />
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="primary"
          size="md"
          onClick={onSubmit}
          loading={isBusy}
          disabled={!hasContent}
        >
          <FiSend size={14} />
          <span>{submitLabel}</span>
        </Button>
      </div>
    </section>
  );
};
