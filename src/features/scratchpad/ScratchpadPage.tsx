import React from 'react';
import {
  FiCopy,
  FiTrash2,
  FiUpload,
  FiDownload,
  FiCheckCircle,
  FiAlertCircle,
  FiCode,
  FiFileText,
} from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { Surface } from '../../shared/ui/Surface';
import { Button } from '../../shared/ui/Button';
import { Input } from '../../shared/ui/Input';
import { Badge } from '../../shared/ui/Badge';
import { PRESET_EXTENSIONS, useScratchpad } from './hooks/useScratchpad';
import { tr } from '../../shared/i18n';

export interface ScratchpadPageProps {
  onOpenCommandPalette: () => void;
}

export const ScratchpadPage: React.FC<ScratchpadPageProps> = ({ onOpenCommandPalette }) => {
  const {
    fileInputRef,
    textareaRef,
    gutterRef,
    content,
    filename,
    selectedExt,
    customExt,
    copied,
    confirmClear,
    isDragging,
    jsonStatus,
    looksLikeJson,
    stats,
    lineNumbers,
    resolvedFullFilename,
    setFilename,
    setSelectedExt,
    setCustomExt,
    setIsDragging,
    updateContent,
    handleScrollSync,
    handleCopy,
    handleClear,
    handleFileChange,
    handleDrop,
    handleFormatJson,
    handleMinifyJson,
    handleValidateJson,
    handleDownloadFile,
    handleEditorKeyDown,
  } = useScratchpad();

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle={tr('Scratchpad', 'المفكرة')}
      accent="slate"
      width="wide"
    >
      <ToolBanner
        toolId="scratchpad"
        accent="slate"
        eyebrow={tr('Text & Code Utility', 'أداة نصوص وأكواد')}
        title={tr('Quick Scratchpad & File Maker', 'مفكرة سريعة وصانع ملفات')}
        description={tr('Persistent text and code scratchpad with JSON formatting, file import, and multi-extension export.', 'مفكرة دائمة للنصوص والأكواد مع تنسيق JSON واستيراد الملفات والتصدير بامتدادات متعددة.')}
        actions={
          <Badge tone="slate" pill>{tr('Auto-Saved Locally', 'حفظ تلقائي على جهازك')}</Badge>
        }
      />

      {/* Main Editor Surface */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={[
          'editor-window',
          'animate-enter',
          isDragging ? 'editor-window--dragging' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ ['--stagger-index' as string]: 1 }}
      >
        {/* Top Toolbar */}
        <div className="editor-toolbar">
          <div className="ui-row ui-row--md">
            <Badge tone="slate">
              <FiFileText size={12} />
              <span>{resolvedFullFilename}</span>
            </Badge>
            <span className="mono ui-meta-label hide-on-mobile">{tr('Drag & drop supported', 'يمكنك السحب والإفلات')}</span>
          </div>

          <div className="ui-row ui-row--wrap">
            <input ref={fileInputRef} type="file" onChange={handleFileChange} hidden />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <FiUpload size={13} strokeWidth={1.6} />
              <span>{tr('Import File', 'استيراد ملف')}</span>
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCopy}
              disabled={!content}
            >
              <FiCopy size={13} strokeWidth={1.6} />
              <span>{copied ? tr('Copied', 'تم النسخ') : tr('Copy', 'نسخ')}</span>
            </Button>

            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleClear}
              disabled={!content}
            >
              <FiTrash2 size={13} strokeWidth={1.6} />
              <span>{confirmClear ? tr('Confirm Clear?', 'تأكيد المسح؟') : tr('Clear', 'مسح')}</span>
            </Button>
          </div>
        </div>

        {/* JSON Studio Bar */}
        {looksLikeJson && (
          <div className="editor-json-bar">
            <div className="ui-row ui-row--md ui-row--wrap">
              <span className="mono editor-json-bar__label">
                <FiCode size={13} strokeWidth={1.6} />
                <span>{tr('JSON Tools', 'أدوات JSON')}</span>
              </span>

              {jsonStatus && (
                <Badge tone={jsonStatus.type === 'valid' ? 'success' : 'danger'} pill>
                  {jsonStatus.type === 'valid' ? (
                    <FiCheckCircle size={12} strokeWidth={1.6} />
                  ) : (
                    <FiAlertCircle size={12} strokeWidth={1.6} />
                  )}
                  <span>{jsonStatus.message}</span>
                </Badge>
              )}
            </div>

            <div className="ui-row ui-row--sm">
              <Button type="button" variant="secondary" size="sm" onClick={handleFormatJson}>{tr('Format', 'تنسيق')}</Button>
              <Button type="button" variant="secondary" size="sm" onClick={handleMinifyJson}>{tr('Minify', 'تصغير')}</Button>
              <Button type="button" variant="primary" size="sm" onClick={handleValidateJson}>{tr('Validate JSON', 'فحص JSON')}</Button>
            </div>
          </div>
        )}

        {/* Editor Body with Synchronized Gutter */}
        <div className="editor-body">
          <div ref={gutterRef} aria-hidden="true" className="editor-gutter">
            {lineNumbers.map((n) => (
              <div key={n}>{n}</div>
            ))}
          </div>

          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => updateContent(e.target.value)}
            onScroll={handleScrollSync}
            onKeyDown={handleEditorKeyDown}
            placeholder={tr('Paste code, JSON, .env variables, or markdown notes here... (or drag & drop a file)', 'الصق كودًا أو JSON أو متغيرات .env أو ملاحظات Markdown هنا... (أو أفلت ملفًا)')}
            spellCheck={false}
            className="editor-textarea"
          />
        </div>

        {/* Status Bar */}
        <div className="editor-statusbar">
          <div className="ui-row ui-row--md">
            <span>{tr('Ln ', 'سطر ')}{stats.lines}</span>
            <span>{tr('Words ', 'كلمات ')}{stats.words}</span>
            <span>{tr('Chars ', 'حروف ')}{stats.chars}</span>
            <span>{stats.bytes} B</span>
          </div>
          <div className="ui-row ui-row--md">
            <span>UTF-8</span>
            <span>{tr('Spaces: 2', 'مسافات: 2')}</span>
            <span className="editor-statusbar__saved">{tr('Auto-Saved', 'محفوظ تلقائيًا')}</span>
          </div>
        </div>
      </section>

      {/* File Exporter Dock */}
      <Surface
        accent="slate"
        padded
        className="animate-enter"
        style={{ ['--stagger-index' as string]: 2 }}
      >
        <div className="ui-stack ui-stack--lg">
          <div className="ui-row--between">
            <div>
              <h2 className="ui-section-title">{tr('Export File', 'تصدير ملف')}</h2>
              <p className="ui-section-subtitle">{tr('Choose a filename and extension to download your notes as a file.', 'اختر اسم الملف وامتداده لتحميل ملاحظاتك كملف.')}</p>
            </div>
            <Badge tone="slate">{resolvedFullFilename}</Badge>
          </div>

          <div className="ui-row ui-row--sm ui-row--wrap">
            {PRESET_EXTENSIONS.map((ext) => {
              const active = selectedExt === ext;
              return (
                <button
                  key={ext}
                  type="button"
                  onClick={() => setSelectedExt(ext)}
                  className={['ext-pill', active ? 'ext-pill--active' : '']
                    .filter(Boolean)
                    .join(' ')}
                >
                  {ext === 'custom' ? tr('Custom...', 'مخصص...') : ext}
                </button>
              );
            })}
          </div>

          <div className="ui-row ui-row--wrap">
            <div className="editor-filename-input">
              <Input
                type="text"
                mono
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={tr('Filename (e.g. config)', 'اسم الملف (مثل config)')}
                aria-label={tr('Filename', 'اسم الملف')}
              />
            </div>

            {selectedExt === 'custom' && (
              <div className="editor-custom-ext">
                <Input
                  type="text"
                  mono
                  value={customExt}
                  onChange={(e) => setCustomExt(e.target.value)}
                  placeholder=".yaml"
                  aria-label={tr('Custom file extension', 'امتداد ملف مخصص')}
                />
              </div>
            )}

            <Button type="button" variant="primary" size="md" onClick={handleDownloadFile}>
              <FiDownload size={14} />
              <span>{tr('Download ', 'تحميل ')}{resolvedFullFilename}</span>
            </Button>
          </div>
        </div>
      </Surface>
    </WorkspaceLayout>
  );
};
