// アプリの状態。画像はメモリ上だけで持ち、再読み込みすると消える。
import { getSetting, setSetting } from './storage.js';
import { DEFAULT_PRESET_ID, getPreset, isPresetId } from './presets.js';
import { releaseCanvas, resizeImage } from './canvas.js';
import { NEUTRAL_ADJUST } from './adjust.js';
import { MaskHistory } from './mask-brush.js';

const PREVIEW_MAX = 2048;

export const state = {
  presetId: getSetting('preset', DEFAULT_PRESET_ID, isPresetId),
  /** @type {null | {bitmap: ImageBitmap, preview: ImageBitmap, width: number, height: number, origin: string, cropHint: null | {x:number,y:number,w:number,h:number}}} */
  source: null,
  /** 連写した3枚 [{bitmap, cropHint}] */
  burst: [],
  /** 幾何変換 {cx, cy, k, angle}。cx,cy は枠の中心に来る元画像の座標、k は作業画像px／元画像px。 */
  transform: null,
  /** @type {HTMLCanvasElement | null} 作業画像 */
  work: null,
  /** 作業画像を作ったときの変換（変更の検出用） */
  workKey: null,
  /** 作業画像を作ったときの変換そのもの（① の変更を取り消すときに戻す） */
  workTransform: null,
  /** 自動補正の範囲（必要になったときに計算）。plain：画像全体、masked：人物の部分だけ */
  levels: { plain: null, masked: null },
  /** 背景：'none' | 'white' | 'gray' | 'blue' */
  bg: 'none',
  /** 背景のマスク（作業画像と同じ解像度、0＝背景〜255＝人物） */
  mask: null,
  /** 自動で生成したマスク（「自動の結果に戻す」用） */
  autoMask: null,
  /** 境界のぼかし（作業画像の px） */
  feather: 2,
  /** ブラシの元に戻す／やり直し */
  maskHistory: new MaskHistory(),
  /** 色の補正 */
  adjust: { ...NEUTRAL_ADJUST },
  /** 調整画面のステップ：'position' | 'background' | 'color' */
  editStep: 'position',
};

export function currentPreset() {
  return getPreset(state.presetId);
}

export function setPreset(id) {
  if (!isPresetId(id) || id === state.presetId) return;
  state.presetId = id;
  setSetting('preset', id);
  state.transform = null;
  state.editStep = 'position';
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
  state.adjust = { ...NEUTRAL_ADJUST };
  state.editStep = 'position';
  state.bg = 'none';
  state.feather = 2;
  clearWork();
}

export function clearSource() {
  const s = state.source;
  if (!s) return;
  if (s.preview !== s.bitmap) s.preview.close?.();
  s.bitmap.close?.();
  state.source = null;
}

export function setBurst(shots) {
  clearBurst();
  state.burst = shots;
}

export function clearBurst() {
  for (const s of state.burst) s.bitmap.close?.();
  state.burst = [];
}

export function transformKey(t) {
  return t ? `${t.cx.toFixed(3)},${t.cy.toFixed(3)},${t.k.toFixed(6)},${t.angle.toFixed(6)}` : null;
}

export function setWork(canvas, transform) {
  clearWork();
  state.work = canvas;
  state.workKey = transformKey(transform);
  state.workTransform = { ...transform };
}

/** 作業画像と、それに付随するマスク・修正の履歴を破棄する（背景色の選択は残す）。 */
export function clearWork() {
  releaseCanvas(state.work);
  state.work = null;
  state.workKey = null;
  state.workTransform = null;
  clearMask();
  state.levels = { plain: null, masked: null };
}

export function setMask(mask, { auto = false } = {}) {
  state.mask = mask;
  if (auto) {
    state.autoMask = mask.slice();
    state.maskHistory.clear();
  }
  state.levels.masked = null;
}

/** マスクと修正の履歴を破棄する */
export function clearMask() {
  state.mask = null;
  state.autoMask = null;
  state.maskHistory?.clear();
  if (state.levels) state.levels.masked = null;
}
