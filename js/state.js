// アプリの状態。画像はメモリ上だけで持ち、再読み込みすると消える。
import { getSetting, setSetting } from './storage.js';
import { DEFAULT_PRESET_ID, getPreset, isPresetId } from './presets.js';
import { releaseCanvas, resizeImage } from './canvas.js';

const PREVIEW_MAX = 2048;

export const state = {
  presetId: getSetting('preset', DEFAULT_PRESET_ID, isPresetId),
  /** @type {null | {bitmap: ImageBitmap, preview: ImageBitmap, width: number, height: number, origin: string, cropHint: null | {x:number,y:number,w:number,h:number}}} */
  source: null,
  /** 幾何変換 {cx, cy, k, angle}。cx,cy は枠の中心に来る元画像の座標、k は作業画像px／元画像px。 */
  transform: null,
  /** @type {HTMLCanvasElement | null} 作業画像 */
  work: null,
};

export function currentPreset() {
  return getPreset(state.presetId);
}

export function setPreset(id) {
  if (!isPresetId(id) || id === state.presetId) return;
  state.presetId = id;
  setSetting('preset', id);
  state.transform = null;
  clearWork();
}

async function makePreview(bitmap) {
  const long = Math.max(bitmap.width, bitmap.height);
  if (long <= PREVIEW_MAX) return bitmap;
  const s = PREVIEW_MAX / long;
  const c = resizeImage(bitmap, bitmap.width, bitmap.height, Math.round(bitmap.width * s), Math.round(bitmap.height * s));
  const preview = await createImageBitmap(c);
  releaseCanvas(c);
  return preview;
}

export async function setSource(bitmap, { origin, cropHint = null }) {
  const preview = await makePreview(bitmap);
  clearSource();
  state.source = { bitmap, preview, width: bitmap.width, height: bitmap.height, origin, cropHint };
  state.transform = null;
  clearWork();
}

export function clearSource() {
  const s = state.source;
  if (!s) return;
  if (s.preview !== s.bitmap) s.preview.close?.();
  s.bitmap.close?.();
  state.source = null;
}

export function setWork(canvas) {
  clearWork();
  state.work = canvas;
}

export function clearWork() {
  releaseCanvas(state.work);
  state.work = null;
}
