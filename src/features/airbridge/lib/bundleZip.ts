import { zipSync } from 'fflate';
import { tr } from '../../../shared/i18n';

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadFilesAsZip(
  entries: Array<{ name: string; blob: Blob }>,
  zipFilename: string
): Promise<void> {
  const filesMap: Record<string, Uint8Array> = {};
  const usedNames = new Map<string, number>();

  for (const entry of entries) {
    let safeName = entry.name.replace(/[/\\:*?"<>|]/g, '_').trim() || 'file';
    const seen = usedNames.get(safeName) || 0;
    usedNames.set(safeName, seen + 1);
    if (seen > 0) {
      const dot = safeName.lastIndexOf('.');
      safeName =
        dot > 0
          ? `${safeName.slice(0, dot)} (${seen})${safeName.slice(dot)}`
          : `${safeName} (${seen})`;
    }
    const buf = await entry.blob.arrayBuffer();
    filesMap[safeName] = new Uint8Array(buf);
  }

  // Level 0 (store) keeps ZIP packaging instant even for large already-compressed media files
  const zipped = zipSync(filesMap, { level: 0 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const zipBlob = new Blob([copy.buffer], { type: 'application/zip' });
  triggerBlobDownload(zipBlob, zipFilename);
}

export async function copyImageBlobToClipboard(blob: Blob): Promise<void> {
  if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem === 'undefined') {
    throw new Error(tr('Image clipboard copy is not supported in this browser.', 'نسخ الصور إلى الـ Clipboard غير مدعوم في هذا المتصفح.'));
  }

  let pngBlob = blob;
  if (blob.type !== 'image/png') {
    pngBlob = await convertImageBlobToPng(blob);
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

function convertImageBlobToPng(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(tr('Canvas context unavailable.', 'تعذر الوصول إلى Canvas.')));
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((out) => {
          URL.revokeObjectURL(url);
          if (out) resolve(out);
          else reject(new Error(tr('Failed to encode image as PNG.', 'تعذر تحويل الصورة إلى PNG.')));
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(tr('Failed to decode image for clipboard copy.', 'تعذر قراءة الصورة لنسخها.')));
    };
    img.src = url;
  });
}
