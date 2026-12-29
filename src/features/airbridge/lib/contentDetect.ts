import { isJsonLikeContent, parseJsonWithDiagnostic } from '../../scratchpad/lib/jsonUtils';
import { SmartContentKind } from '../types';
import { tr } from '../../../shared/i18n';

const UNAMBIGUOUS_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface ColorSwatchInfo {
  hex: string;
  rgb: string;
  hsl: string;
  isLight: boolean;
}

export interface DetectedLink {
  url: string;
  host: string;
  path: string;
}

export interface SmartDetectionResult {
  kind: SmartContentKind;
  jsonData?: unknown;
  colors?: ColorSwatchInfo[];
  links?: DetectedLink[];
  codeLanguage?: string;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

export function formatCountdown(expiresAt: number, nowMs = Date.now()): string {
  const diff = Math.max(0, expiresAt - nowMs);
  if (diff <= 0) return tr('Expired', 'انتهت');
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatRelativeTime(timestamp: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
  if (diffSec < 15) return tr('Just now', 'الآن');
  if (diffSec < 60) return tr(`${diffSec}s ago`, `منذ ${diffSec} ث`);
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return tr(`${mins}m ago`, `منذ ${mins} د`);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return tr(`${hrs}h ago`, `منذ ${hrs} س`);
  const days = Math.floor(hrs / 24);
  return tr(`${days}d ago`, `منذ ${days} يوم`);
}

export function isUnambiguousAutoCode(raw: string): boolean {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 6) return false;
  for (let i = 0; i < clean.length; i += 1) {
    if (!UNAMBIGUOUS_ALPHABET.includes(clean[i])) return false;
  }
  return true;
}

export function formatAutoCodeDisplay(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export interface ParsedReceiveQuery {
  kind: 'auto' | 'custom';
  normalizedCode?: string;
  customKey?: string;
}

export function parseReceiveInput(raw: string): ParsedReceiveQuery | null {
  let input = raw.trim();
  if (!input) return null;

  // Support pasting full AirBridge direct links (e.g., https://.../airbridge/c/A7K-92P)
  const linkMatch = input.match(/\/airbridge\/c\/([^/?#]+)/i);
  if (linkMatch) {
    input = decodeURIComponent(linkMatch[1]).trim();
  }

  // Check if it looks like a 6-char unambiguous auto-generated code (with or without dash)
  const stripped = input.replace(/[\s-]/g, '');
  if (
    /^[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}$/.test(input.trim()) &&
    isUnambiguousAutoCode(stripped)
  ) {
    return {
      kind: 'auto',
      normalizedCode: stripped.toUpperCase(),
    };
  }

  return {
    kind: 'custom',
    customKey: input,
  };
}

// ============================================================================
// Hex Color Swatch Parser
// ============================================================================
function parseHexColor(hexRaw: string): ColorSwatchInfo | null {
  const hex = hexRaw.trim();
  const match = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!match) return null;
  let body = match[1];
  if (body.length === 3) {
    body = body
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const r = parseInt(body.slice(0, 2), 16);
  const g = parseInt(body.slice(2, 4), 16);
  const b = parseInt(body.slice(4, 6), 16);
  const alpha = body.length === 8 ? parseInt(body.slice(6, 8), 16) / 255 : 1;

  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rf:
        h = (gf - bf) / d + (gf < bf ? 6 : 0);
        break;
      case gf:
        h = (bf - rf) / d + 2;
        break;
      default:
        h = (rf - gf) / d + 4;
        break;
    }
    h /= 6;
  }

  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  const normalizedHex = `#${body.toUpperCase()}`;
  const rgb =
    alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})` : `rgb(${r}, ${g}, ${b})`;
  const hsl = `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;

  return {
    hex: normalizedHex,
    rgb,
    hsl,
    isLight: luminance > 155,
  };
}

function extractColorPalette(text: string): ColorSwatchInfo[] | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 600) return null;
  const tokens = trimmed
    .split(/[\s,;|\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > 16) return null;
  const swatches: ColorSwatchInfo[] = [];
  for (const tok of tokens) {
    const parsed = parseHexColor(tok);
    if (!parsed) return null;
    swatches.push(parsed);
  }
  return swatches;
}

// ============================================================================
// URL Detector
// ============================================================================
function extractLinksOnly(text: string): DetectedLink[] | null {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0 || lines.length > 10) return null;
  const links: DetectedLink[] = [];
  for (const line of lines) {
    if (!/^https?:\/\/[^\s]+$/i.test(line)) return null;
    try {
      const u = new URL(line);
      links.push({
        url: u.toString(),
        host: u.host,
        path: `${u.pathname}${u.search}${u.hash}`,
      });
    } catch {
      return null;
    }
  }
  return links;
}

// ============================================================================
// Lightweight Heuristic Code Detector & Syntax Tokenizer
// ============================================================================
function detectCodeLanguage(text: string): string | null {
  const trimmed = text.trim();
  const lines = trimmed.split(/\r?\n/);

  // Explicit fenced code block or clear programming signatures
  if (/^\s*<!DOCTYPE html|<html|<div|<section|<svg/i.test(trimmed)) return 'html';
  if (/^\s*(SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE TABLE)\b/im.test(trimmed)) return 'sql';
  if (/^\s*#!\/bin\/(ba)?sh|\b(curl|docker|git|npm|pnpm|yarn|sudo|export)\s+/m.test(trimmed) && lines.length <= 40 && !/[.!?]\s+[A-Z]/.test(trimmed)) {
    return 'bash';
  }
  if (/\b(def\s+\w+\s*\(|import\s+\w+\s+as\s+|from\s+[\w.]+\s+import|elif\s+)/m.test(trimmed)) {
    return 'python';
  }
  if (
    /\b(interface\s+\w+|type\s+\w+\s*=|const\s+\w+:\s*\w+|export\s+(default\s+)?(async\s+)?(function|const|class)|import\s+.*\s+from\s+['"])/m.test(
      trimmed
    )
  ) {
    return 'typescript';
  }
  if (/\b(function\s+\w*\s*\(|const\s+\w+\s*=|let\s+\w+\s*=|=>\s*\{)/m.test(trimmed)) {
    return 'javascript';
  }
  if (/^[.#]?[a-zA-Z0-9_-]+\s*\{[\s\S]*?:[\s\S]*?;\s*\}/m.test(trimmed)) {
    return 'css';
  }
  if (/\b(fn\s+\w+|let\s+mut\s+|impl\s+\w+|pub\s+struct)/m.test(trimmed)) return 'rust';
  if (/\b(package\s+main|func\s+\w+\(|fmt\.Print)/m.test(trimmed)) return 'go';

  // Multi-line indented code with symbols
  if (lines.length >= 2) {
    const codeSymbolLines = lines.filter((l) => /[{}();=<>]|^\s{2,}/.test(l)).length;
    if (codeSymbolLines / lines.length >= 0.6) {
      return 'code';
    }
  }
  return null;
}

export interface CodeToken {
  type: 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'func';
  value: string;
}

const CODE_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case',
  'break', 'continue', 'import', 'export', 'from', 'default', 'async', 'await', 'try', 'catch',
  'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface', 'type', 'enum',
  'public', 'private', 'protected', 'readonly', 'true', 'false', 'null', 'undefined', 'void',
  'def', 'elif', 'lambda', 'pass', 'with', 'as', 'in', 'not', 'and', 'or', 'None', 'True', 'False',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE',
  'TABLE', 'JOIN', 'LEFT', 'INNER', 'ON', 'GROUP', 'BY', 'ORDER', 'LIMIT', 'fn', 'mut', 'pub',
  'struct', 'impl', 'match', 'package', 'func', 'defer', 'go', 'chan',
]);

export function tokenizeCodeLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  const regex =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: line.slice(lastIndex, match.index) });
    }
    const val = match[0];
    if (val.startsWith('//') || val.startsWith('#')) {
      tokens.push({ type: 'comment', value: val });
    } else if (val.startsWith('"') || val.startsWith("'") || val.startsWith('`')) {
      tokens.push({ type: 'string', value: val });
    } else if (/^\d/.test(val)) {
      tokens.push({ type: 'number', value: val });
    } else if (CODE_KEYWORDS.has(val)) {
      tokens.push({ type: 'keyword', value: val });
    } else if (line[regex.lastIndex] === '(') {
      tokens.push({ type: 'func', value: val });
    } else {
      tokens.push({ type: 'plain', value: val });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIndex) });
  }
  return tokens;
}

export function detectSmartContent(text: string): SmartDetectionResult {
  const trimmed = text.trim();
  if (!trimmed) return { kind: 'text' };

  // 1. JSON detection reusing Scratchpad's jsonUtils
  if (isJsonLikeContent(trimmed, '')) {
    const diag = parseJsonWithDiagnostic(trimmed);
    if (diag.ok) {
      return { kind: 'json', jsonData: diag.data };
    }
  }

  // 2. Hex color swatch detection
  const colors = extractColorPalette(trimmed);
  if (colors && colors.length > 0) {
    return { kind: 'colors', colors };
  }

  // 3. Clickable URL preview detection
  const links = extractLinksOnly(trimmed);
  if (links && links.length > 0) {
    return { kind: 'url', links };
  }

  // 4. Syntax-highlighted code block detection
  const lang = detectCodeLanguage(trimmed);
  if (lang) {
    return { kind: 'code', codeLanguage: lang };
  }

  return { kind: 'text' };
}
