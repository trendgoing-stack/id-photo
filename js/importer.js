// 写真ファイルを ImageBitmap に読み込む。向き（EXIF）を反映し、長辺を 4000px 以下にする。
import { createCanvas, ctx2d, releaseCanvas } from './canvas.js';

export const MAX_SIDE = 4000;
export const IMPORT_ERROR_MESSAGE = 'この画像は読み込めません。JPEGかPNGで試してください';

export class ImportError extends Error {}

function loadImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImportError(IMPORT_ERROR_MESSAGE));
    };
    img.src = url;
  });
}

/**
 * 1. <img> で寸法を調べる（主要ブラウザは EXIF の向きを反映した寸法を返す）
 * 2. createImageBitmap(file, { imageOrientation: 'from-image' [, resize…] }) を試す
 *    寸法が 1. と食い違う（向きや縮小が反映されていない）場合は使わない
 * 3. うまくいかなければ <img> を canvas に描いて作る
 * @returns {Promise<{bitmap: ImageBitmap, info: Record<string,string>}>}
 */
export async function importImage(file) {
  if (file.type && !file.type.startsWith('image/')) throw new ImportError(IMPORT_ERROR_MESSAGE);
  const info = {};
  const { img, url } = await loadImg(file);
  try {
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!nw || !nh) throw new ImportError(IMPORT_ERROR_MESSAGE);
    const scale = Math.min(1, MAX_SIDE / Math.max(nw, nh));
    const tw = Math.max(1, Math.round(nw * scale));
    const th = Math.max(1, Math.round(nh * scale));
    info.natural = `${nw}×${nh}`;

    let bitmap = null;
    try {
      const opts = { imageOrientation: 'from-image' };
      if (scale < 1) Object.assign(opts, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
      bitmap = await createImageBitmap(file, opts);
      if (bitmap.width !== tw || bitmap.height !== th) {
        info.mismatch = `${bitmap.width}×${bitmap.height}`;
        bitmap.close();
        bitmap = null;
      } else {
        info.path = scale < 1 ? 'createImageBitmap（縮小）' : 'createImageBitmap';
      }
    } catch (e) {
      info.cibError = e?.name ?? 'error';
      bitmap = null;
    }

    if (!bitmap) {
      const c = createCanvas(tw, th);
      ctx2d(c).drawImage(img, 0, 0, tw, th);
      bitmap = await createImageBitmap(c);
      releaseCanvas(c);
      info.path = '<img> → canvas';
    }
    info.result = `${bitmap.width}×${bitmap.height}`;
    return { bitmap, info };
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError(IMPORT_ERROR_MESSAGE);
  } finally {
    URL.revokeObjectURL(url);
  }
}
