// 出力：縮小 → JPEG 化 → JFIF を 350dpi に書き換え → ファイル名
import { setJfifDensity } from './jfif.js';
import { createCanvas, ctx2d, releaseCanvas, resizeImage } from './canvas.js';
import { CUT_LINE_MM, mmToPx, slotToPx } from './layout.js';

/** 仕上がり画像を面付けした印刷用シートを作る（用紙は白、各写真の外側にカット用の枠線）。 */
export function renderSheet(finalCanvas, layout) {
  const c = createCanvas(layout.widthPx, layout.heightPx);
  const g = ctx2d(c, { alpha: false });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  if (layout.slots.length === 0) return c;
  const first = slotToPx(layout.slots[0]);
  const photo = resizeImage(finalCanvas, finalCanvas.width, finalCanvas.height, first.w, first.h);
  const lw = mmToPx(CUT_LINE_MM);
  g.strokeStyle = '#BBBBBB';
  g.lineWidth = lw;
  for (const s of layout.slots) {
    const p = slotToPx(s);
    g.drawImage(photo, p.x, p.y, p.w, p.h);
    g.strokeRect(p.x - lw / 2, p.y - lw / 2, p.w + lw, p.h + lw);
  }
  releaseCanvas(photo);
  return c;
}

export const DPI = 350;

export const SIZE_OPTIONS = Object.freeze({
  standard: { label: '標準', width: 600 },
  high: { label: '高画質', width: 900 },
});

export const QUALITY_OPTIONS = Object.freeze({
  high: { label: '高', q: 0.92 },
  normal: { label: '標準', q: 0.85 },
  light: { label: '軽量', q: 0.75 },
});

export function timestamp(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`;
}

export function photoFileName(preset, d = new Date()) {
  return `photo_${preset.heightMm}x${preset.widthMm}mm_${timestamp(d)}.jpg`;
}

export function printFileName(paperId, preset, d = new Date()) {
  return `print_${paperId}_${preset.heightMm}x${preset.widthMm}mm_${timestamp(d)}.jpg`;
}

export const PRINT_QUALITY = 0.95;

function toBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), type, quality);
  });
}

/** canvas を JPEG にし、JFIF の解像度を dpi に書き換える（失敗したら書き換えずに返す）。 */
export async function encodeJpeg(canvas, quality, dpi = DPI) {
  const blob = await toBlob(canvas, 'image/jpeg', quality);
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return new Blob([setJfifDensity(bytes, dpi)], { type: 'image/jpeg' });
  } catch (e) {
    console.warn('JFIF の書き換えに失敗', e);
    return blob;
  }
}

export function formatKB(bytes) {
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('ja-JP')} KB`;
}
