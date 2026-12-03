// 作業画像から仕上がり画像・プレビューを作る（DOM 側）。
import { createCanvas, ctx2d, releaseCanvas, resizeImage } from './canvas.js';
import { computeLevels } from './adjust.js';
import { BG_COLORS, composePixels } from './compose.js';
import { resizeMask } from './mask.js';
import { state } from './state.js';

/** 背景を置き換えるか（色が選ばれていて、マスクがある） */
export function usesMask() {
  return state.bg !== 'none' && state.mask !== null;
}

let workDataCache = { work: null, data: null };

/** 作業画像の ImageData（作業画像が変わるまでキャッシュ） */
export function workImageData() {
  if (workDataCache.work !== state.work) {
    const c = state.work;
    workDataCache = { work: c, data: c.getContext('2d').getImageData(0, 0, c.width, c.height) };
  }
  return workDataCache.data;
}

/** 自動補正の範囲。背景を置き換える場合はマスクが128以上の画素だけで計算する。 */
export function workLevels() {
  if (!state.work) return null;
  const masked = usesMask();
  const key = masked ? 'masked' : 'plain';
  if (!state.levels[key]) state.levels[key] = computeLevels(workImageData().data, masked ? state.mask : null);
  return state.levels[key];
}

/** 現在の設定での合成オプション（scale はプレビューの縮小率） */
export function composeOptions(w, h, mask, scale = 1) {
  const masked = usesMask();
  return {
    w, h,
    adjust: state.adjust,
    levels: state.adjust.auto ? workLevels() : null,
    mask: masked ? mask : null,
    bg: masked ? BG_COLORS[state.bg].rgb : null,
    feather: state.feather * scale,
  };
}

/** 作業画像と同じ解像度の仕上がり画像（canvas）を作る。 */
export function renderFinal() {
  const src = workImageData();
  const { width: w, height: h } = src;
  const c = createCanvas(w, h);
  const g = ctx2d(c, { willReadFrequently: true });
  const out = g.createImageData(w, h);
  composePixels(src.data, out.data, composeOptions(w, h, state.mask, 1));
  g.putImageData(out, 0, 0);
  return c;
}

/**
 * プレビュー用の縮小した元データ。幅 pw ごと・マスクごとにキャッシュする。
 * @returns {{base: ImageData, mask: Uint8Array|null, scale: number}}
 */
export function createPreviewSource() {
  let cache = { pw: 0, work: null, base: null, maskSrc: null, mask: null };
  return function get(pw) {
    const W = state.work.width;
    const H = state.work.height;
    const ph = Math.round((pw * H) / W);
    if (cache.pw !== pw || cache.work !== state.work) {
      const small = resizeImage(state.work, W, H, pw, ph);
      cache = { pw, work: state.work, base: ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, pw, ph), maskSrc: null, mask: null };
      releaseCanvas(small);
    }
    if (cache.maskSrc !== state.mask) {
      cache.maskSrc = state.mask;
      cache.mask = state.mask ? resizeMask(state.mask, W, H, pw, ph) : null;
    }
    return { base: cache.base, mask: cache.mask, scale: pw / W };
  };
}

/** プレビューの仕上がりを ImageData で返す。 */
export function composePreview(src) {
  const { base, mask, scale } = src;
  const out = new ImageData(base.width, base.height);
  composePixels(base.data, out.data, composeOptions(base.width, base.height, mask, scale));
  return out;
}
