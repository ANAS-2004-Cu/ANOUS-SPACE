import { tr } from '../../../shared/i18n';

export class ProviderHttpError extends Error {
  status: number;
  code: 'unauthorized' | 'network' | 'upstream';

  constructor(
    message: string,
    status: number,
    code: 'unauthorized' | 'network' | 'upstream' = 'upstream'
  ) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
    this.code = code;
  }
}

export async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ProviderHttpError(
      tr('Unable to reach mail server. Check your connection and try again.', 'تعذر الوصول إلى خادم البريد. تحقق من اتصالك وحاول مرة أخرى.'),
      0,
      'network'
    );
  }

  const rawText = await response.text();
  let data: unknown = null;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = rawText;
    }
  }

  if (!response.ok) {
    const errObj = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null;
    const rawDetail =
      errObj &&
      (typeof errObj.detail === 'string'
        ? errObj.detail
        : typeof errObj['hydra:description'] === 'string'
          ? String(errObj['hydra:description'])
          : typeof errObj.message === 'string'
            ? errObj.message
            : typeof errObj.error === 'string'
              ? errObj.error
              : undefined);

    const textFallback =
      !rawDetail && typeof data === 'string' && data.trim() && !data.trim().startsWith('<')
        ? data.trim().slice(0, 200)
        : undefined;

    const extracted = rawDetail || textFallback;
    const message = extracted
      ? extracted.includes(String(response.status))
        ? extracted
        : tr(`HTTP ${response.status}: ${extracted}`, `HTTP ${response.status}: ${extracted}`)
      : response.status === 429
        ? tr('HTTP 429: Rate limit reached (10 requests/min). Please wait a few seconds and retry.', 'HTTP 429: بلغت حد الطلبات (10 في الدقيقة). انتظر ثوانٍ وحاول مرة أخرى.')
        : response.status === 401
          ? tr('HTTP 401: Session expired or unauthorized.', 'HTTP 401: الجلسة انتهت أو غير مصرح بها.')
          : response.status === 403
            ? tr('HTTP 403: Upstream server rejected the request.', 'HTTP 403: الخادم رفض الطلب.')
            : tr(`Request failed with status ${response.status}`, `فشل الطلب برمز ${response.status}`);

    throw new ProviderHttpError(
      message,
      response.status,
      response.status === 401 || response.status === 403 ? 'unauthorized' : 'upstream'
    );
  }

  return data as T;
}

export async function fetchBinary(url: string, options: RequestInit = {}): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ProviderHttpError(tr('Failed to download attachment.', 'تعذر تحميل المرفق.'), 0, 'network');
  }

  if (!response.ok) {
    throw new ProviderHttpError(
      tr(`Attachment download failed (${response.status}).`, `فشل تحميل المرفق (${response.status}).`),
      response.status,
      'upstream'
    );
  }

  return response.blob();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename || 'attachment';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

export function generateRandomUsername(length = 10): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/@.*/, '')
    .replace(/[^a-z0-9._-]/g, '');
  return cleaned || generateRandomUsername(10);
}

export function parseSender(raw: unknown): { name: string; address: string } {
  if (!raw) {
    return { name: tr('Unknown', 'غير معروف'), address: '' };
  }

  if (Array.isArray(raw)) {
    return parseSender(raw[0]);
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const address = String(obj.address || obj.email || obj.mail || '').trim();
    const name = String(obj.name || obj.fromName || address.split('@')[0] || tr('Unknown', 'غير معروف')).trim();
    return { name: name || address || tr('Unknown', 'غير معروف'), address };
  }

  const str = String(raw).trim();
  if (!str) return { name: tr('Unknown', 'غير معروف'), address: '' };

  const match = str.match(/^(?:"?([^"<]*)"?\s*)?<([^>]+)>$/);
  if (match) {
    const address = match[2].trim();
    const name = match[1]?.trim() || address.split('@')[0] || address;
    return { name, address };
  }

  if (str.includes('@')) {
    return { name: str.split('@')[0] || str, address: str };
  }

  return { name: str, address: '' };
}

export function safeIsoDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number') {
    const ms = raw < 10_000_000_000 ? raw * 1000 : raw;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }

  const str = String(raw).trim();
  if (!str) return '';

  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const ms = num < 10_000_000_000 ? num * 1000 : num;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }

  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(str)
    ? `${str.replace(' ', 'T')}Z`
    : str;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? str : parsed.toISOString();
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function wrapPlainTextAsHtml(text: string): string {
  const safe = escapeHtml(text || '').replace(/\n/g, '<br/>');
  return `<div style="font-family: 'Inter', system-ui, sans-serif; line-height: 1.65;">${safe || tr('<p>(No content)</p>', '<p>(لا يوجد محتوى)</p>')}</div>`;
}
