import React, { useMemo, useState } from 'react';
import {
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiCode,
  FiCopy,
  FiDownload,
  FiExternalLink,
  FiFile,
  FiImage,
  FiLink2,
  FiSliders,
} from 'react-icons/fi';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { copyText } from '../../../shared/utils/clipboard';
import { useAlert } from '../../../shared/context/AlertContext';
import { copyImageBlobToClipboard } from '../bundleZip';
import {
  ColorSwatchInfo,
  detectSmartContent,
  formatBytes,
  tokenizeCodeLine,
} from '../contentDetect';
import { BundleItemManifest, DecryptedFileArtifact } from '../types';

// ============================================================================
// Collapsible JSON Tree Node
// ============================================================================
interface JsonTreeNodeProps {
  label?: string;
  value: unknown;
  depth?: number;
}

const JsonTreeNode: React.FC<JsonTreeNodeProps> = ({ label, value, depth = 0 }) => {
  const [collapsed, setCollapsed] = useState(depth >= 2);

  if (value === null) {
    return (
      <div className="ab-json-line">
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-null">null</span>
      </div>
    );
  }

  if (typeof value === 'boolean') {
    return (
      <div className="ab-json-line">
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-bool">{String(value)}</span>
      </div>
    );
  }

  if (typeof value === 'number') {
    return (
      <div className="ab-json-line">
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-num">{value}</span>
      </div>
    );
  }

  if (typeof value === 'string') {
    return (
      <div className="ab-json-line">
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-str">"{value}"</span>
      </div>
    );
  }

  const isArr = Array.isArray(value);
  const entries = isArr
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const openBracket = isArr ? '[' : '{';
  const closeBracket = isArr ? ']' : '}';

  if (entries.length === 0) {
    return (
      <div className="ab-json-line">
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-punct">
          {openBracket}
          {closeBracket}
        </span>
      </div>
    );
  }

  return (
    <div className="ab-json-branch">
      <button
        type="button"
        className="ab-json-toggle"
        onClick={() => setCollapsed((c) => !c)}
      >
        {collapsed ? <FiChevronRight size={12} /> : <FiChevronDown size={12} />}
        {label !== undefined && <span className="ab-json-key">"{label}": </span>}
        <span className="ab-json-punct">{openBracket}</span>
        {collapsed && (
          <span className="ab-json-summary">
            {entries.length} {entries.length === 1 ? 'item' : 'items'} {closeBracket}
          </span>
        )}
      </button>
      {!collapsed && (
        <div className="ab-json-children">
          {entries.map(([k, v]) => (
            <JsonTreeNode
              key={k}
              label={isArr ? undefined : k}
              value={v}
              depth={depth + 1}
            />
          ))}
          <div className="ab-json-line ab-json-punct">{closeBracket}</div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// Smart Text Item Card
// ============================================================================
export interface SmartTextCardProps {
  text: string;
}

export const SmartTextCard: React.FC<SmartTextCardProps> = ({ text }) => {
  const { showToast } = useAlert();
  const [copied, setCopied] = useState(false);
  const [jsonView, setJsonView] = useState<'tree' | 'pretty'>('tree');
  const [copiedColor, setCopiedColor] = useState<string | null>(null);

  const detected = useMemo(() => detectSmartContent(text), [text]);

  const handleCopyAll = async () => {
    const out =
      detected.kind === 'json' && jsonView === 'pretty'
        ? JSON.stringify(detected.jsonData, null, 2)
        : text;
    await copyText(out);
    setCopied(true);
    showToast({ title: 'Copied', message: 'Text copied to clipboard.', type: 'success' });
    window.setTimeout(() => setCopied(false), 1600);
  };

  const handleCopyColor = async (value: string) => {
    await copyText(value);
    setCopiedColor(value);
    showToast({ title: 'Color Copied', message: value, type: 'success' });
    window.setTimeout(() => setCopiedColor(null), 1400);
  };

  // --- JSON Card ---
  if (detected.kind === 'json') {
    const prettyJson = JSON.stringify(detected.jsonData, null, 2);
    return (
      <div className="ab-smart-card">
        <div className="ab-smart-card__head">
          <div className="ui-row ui-row--sm">
            <Badge tone="slate">
              <FiCode size={11} />
              <span>JSON</span>
            </Badge>
            <button
              type="button"
              className={['ab-mini-pill', jsonView === 'tree' ? 'ab-mini-pill--active' : ''].join(
                ' '
              )}
              onClick={() => setJsonView('tree')}
            >
              Tree
            </button>
            <button
              type="button"
              className={['ab-mini-pill', jsonView === 'pretty' ? 'ab-mini-pill--active' : ''].join(
                ' '
              )}
              onClick={() => setJsonView('pretty')}
            >
              Pretty
            </button>
          </div>
          <Button variant="secondary" size="sm" onClick={handleCopyAll}>
            {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
            <span>{copied ? 'Copied' : 'Copy JSON'}</span>
          </Button>
        </div>

        <div className="ab-smart-card__code-well mono">
          {jsonView === 'tree' ? (
            <JsonTreeNode value={detected.jsonData} />
          ) : (
            <pre className="ab-pre">{prettyJson}</pre>
          )}
        </div>
      </div>
    );
  }

  // --- Hex Color Swatch Card ---
  if (detected.kind === 'colors' && detected.colors) {
    return (
      <div className="ab-smart-card">
        <div className="ab-smart-card__head">
          <Badge tone="accent">
            <FiSliders size={11} />
            <span>
              Color {detected.colors.length === 1 ? 'Swatch' : `Palette (${detected.colors.length})`}
            </span>
          </Badge>
          <Button variant="secondary" size="sm" onClick={handleCopyAll}>
            {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
            <span>{copied ? 'Copied' : 'Copy All'}</span>
          </Button>
        </div>

        <div className="ab-color-grid">
          {detected.colors.map((c: ColorSwatchInfo, idx: number) => (
            <div key={`${c.hex}-${idx}`} className="ab-color-tile">
              <button
                type="button"
                className="ab-color-tile__swatch"
                style={{
                  backgroundColor: c.hex,
                  color: c.isLight ? '#141210' : '#FAF8F5',
                }}
                onClick={() => handleCopyColor(c.hex)}
                title={`Copy ${c.hex}`}
              >
                <span className="mono">{copiedColor === c.hex ? 'Copied' : c.hex}</span>
              </button>
              <div className="ab-color-tile__meta mono">
                <button
                  type="button"
                  className="ab-color-copy-line"
                  onClick={() => handleCopyColor(c.rgb)}
                >
                  {c.rgb}
                </button>
                <button
                  type="button"
                  className="ab-color-copy-line"
                  onClick={() => handleCopyColor(c.hsl)}
                >
                  {c.hsl}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- Clickable Link Preview Card ---
  if (detected.kind === 'url' && detected.links) {
    return (
      <div className="ab-smart-card">
        <div className="ab-smart-card__head">
          <Badge tone="slate">
            <FiLink2 size={11} />
            <span>{detected.links.length === 1 ? 'Link' : `${detected.links.length} Links`}</span>
          </Badge>
          <Button variant="secondary" size="sm" onClick={handleCopyAll}>
            {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </Button>
        </div>

        <div className="ab-link-list">
          {detected.links.map((link, idx) => (
            <div key={`${link.url}-${idx}`} className="ab-link-row">
              <div className="ab-link-row__info">
                <div className="ab-link-row__host mono">{link.host}</div>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ab-link-row__url ui-truncate"
                >
                  {link.url}
                </a>
              </div>
              <div className="ui-row ui-row--sm">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void copyText(link.url);
                    showToast({ title: 'URL Copied', message: link.host, type: 'success' });
                  }}
                >
                  <FiCopy size={12} />
                </Button>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-btn ui-btn--secondary ui-btn--sm"
                >
                  <span>Open</span>
                  <FiExternalLink size={12} />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // --- Syntax-Highlighted Code Block ---
  if (detected.kind === 'code') {
    const lines = text.split(/\r?\n/);
    return (
      <div className="ab-smart-card">
        <div className="ab-smart-card__head">
          <Badge tone="ochre">
            <FiCode size={11} />
            <span>{(detected.codeLanguage || 'code').toUpperCase()}</span>
          </Badge>
          <Button variant="secondary" size="sm" onClick={handleCopyAll}>
            {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </Button>
        </div>

        <div className="ab-smart-card__code-well ab-code-block mono">
          {lines.map((line, idx) => {
            const tokens = tokenizeCodeLine(line);
            return (
              <div key={idx} className="ab-code-line">
                <span className="ab-code-ln">{idx + 1}</span>
                <span className="ab-code-src">
                  {tokens.length === 0
                    ? ' '
                    : tokens.map((tok, tIdx) => (
                        <span key={tIdx} className={`ab-tok--${tok.type}`}>
                          {tok.value}
                        </span>
                      ))}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // --- Plain Text Card ---
  return (
    <div className="ab-smart-card">
      <div className="ab-smart-card__head">
        <Badge tone="neutral">Text Note</Badge>
        <Button variant="secondary" size="sm" onClick={handleCopyAll}>
          {copied ? <FiCheck size={12} /> : <FiCopy size={12} />}
          <span>{copied ? 'Copied' : 'Copy Text'}</span>
        </Button>
      </div>
      <div className="ab-text-body">{text}</div>
    </div>
  );
};

// ============================================================================
// Smart File / Inline Image Card
// ============================================================================
export interface SmartFileCardProps {
  item: BundleItemManifest;
  artifact?: DecryptedFileArtifact;
  downloadProgress?: number;
  onPreviewLoad?: () => void;
  onDownload: () => void;
}

export const SmartFileCard: React.FC<SmartFileCardProps> = ({
  item,
  artifact,
  downloadProgress,
  onPreviewLoad,
  onDownload,
}) => {
  const { showToast } = useAlert();
  const [copyingImg, setCopyingImg] = useState(false);

  const isImage = (item.mimeType || '').startsWith('image/');
  const isBusy = downloadProgress !== undefined;

  const handleCopyImage = async () => {
    if (!artifact) return;
    setCopyingImg(true);
    try {
      await copyImageBlobToClipboard(artifact.blob);
      showToast({
        title: 'Image Copied',
        message: 'Image copied to clipboard as PNG.',
        type: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Copy Unavailable',
        message: err instanceof Error ? err.message : 'Browser blocked image clipboard write.',
        type: 'warning',
      });
    } finally {
      setCopyingImg(false);
    }
  };

  return (
    <div className="ab-file-card">
      {isImage && artifact && (
        <div className="ab-file-card__image-wrap">
          <img
            src={artifact.objectUrl}
            alt={item.name || 'Transferred image'}
            className="ab-file-card__image"
          />
        </div>
      )}

      <div className="ab-file-card__bar">
        <div className="ui-row ui-row--md ui-flex-1">
          <span className="ab-file-card__icon">
            {isImage ? <FiImage size={16} /> : <FiFile size={16} />}
          </span>
          <div className="ui-flex-1">
            <div className="ab-file-card__name ui-truncate" title={item.name}>
              {item.name || 'Untitled file'}
            </div>
            <div className="mono ui-meta-label">
              {formatBytes(item.sizeBytes)} · {item.mimeType || 'application/octet-stream'}
            </div>
          </div>
        </div>

        <div className="ui-row ui-row--sm">
          {isImage && !artifact && onPreviewLoad && (
            <Button variant="secondary" size="sm" onClick={onPreviewLoad} loading={isBusy}>
              <FiImage size={12} />
              <span>Preview</span>
            </Button>
          )}
          {isImage && artifact && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCopyImage}
              loading={copyingImg}
            >
              <FiCopy size={12} />
              <span>Copy Image</span>
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={onDownload} loading={isBusy}>
            <FiDownload size={12} />
            <span>{isBusy ? `${downloadProgress}%` : 'Download'}</span>
          </Button>
        </div>
      </div>

      {isBusy && (
        <div className="ab-progress-track">
          <div className="ab-progress-fill" style={{ width: `${downloadProgress}%` }} />
        </div>
      )}
    </div>
  );
};
