// 色の補正（明るさ・コントラスト・色味・自動レベル補正）。
// ルックアップテーブル（LUT）で処理し、ctx.filter は使わない。DOM に依存しない純粋関数。

export const NEUTRAL_ADJUST = Object.freeze({ brightness: 0, contrast: 0, warmth: 0, auto: false });
export const ADJUST_RANGE = 50;
const LEVELS_CLIP = 0.005; // 上下0.5%を切り捨てる

export function isNeutral(a, levels = null) {
  return a.brightness === 0 && a.contrast === 0 && a.warmth === 0 && !(a.auto && levels && (levels.lo > 0 || levels.hi < 255));
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * @param {{brightness:number, contrast:number, warmth:number, auto:boolean}} a  各 −50〜+50
 * @param {{lo:number, hi:number} | null} levels 自動補正の範囲（a.auto のときだけ使う）
 * @returns {{r: Uint8ClampedArray, g: Uint8ClampedArray, b: Uint8ClampedArray}}
 */
export function buildLuts(a, levels = null) {
  const r = new Uint8ClampedArray(256);
  const g = new Uint8ClampedArray(256);
  const b = new Uint8ClampedArray(256);
  const useLevels = a.auto && levels && levels.hi > levels.lo;
  // 明るさ：ガンマで調整し、黒と白の点は動かさない（白い背景が灰色にならないように）
  const gamma = Math.pow(2, -a.brightness / 60);
  // コントラスト：中間（128）を中心に傾きを変える
  const contrast = 1 + a.contrast / 100;
  // 色味：赤と青を逆向きにずらす（+で暖色）
  const warm = a.warmth * 0.4;
  for (let i = 0; i < 256; i++) {
    let v = i;
    if (useLevels) v = ((v - levels.lo) * 255) / (levels.hi - levels.lo);
    v = clamp255(v);
    v = 255 * Math.pow(v / 255, gamma);
    v = (v - 128) * contrast + 128;
    r[i] = clamp255(v + warm);
    g[i] = clamp255(v);
    b[i] = clamp255(v - warm);
  }
  return { r, g, b };
}

/**
 * src の RGBA に LUT をかけて dst に書く（src と dst は同じ配列でもよい）。
 * mask（0〜255、画素数の長さ）を渡すと、補正の強さをマスクの値で重み付けする。
 */
export function applyLuts(src, dst, luts, mask = null) {
  const { r, g, b } = luts;
  const n = src.length;
  if (!mask) {
    for (let i = 0; i < n; i += 4) {
      dst[i] = r[src[i]];
      dst[i + 1] = g[src[i + 1]];
      dst[i + 2] = b[src[i + 2]];
      dst[i + 3] = src[i + 3];
    }
    return dst;
  }
  for (let i = 0, p = 0; i < n; i += 4, p++) {
    const m = mask[p];
    const R = src[i];
    const G = src[i + 1];
    const B = src[i + 2];
    if (m === 255) {
      dst[i] = r[R]; dst[i + 1] = g[G]; dst[i + 2] = b[B];
    } else if (m === 0) {
      dst[i] = R; dst[i + 1] = G; dst[i + 2] = B;
    } else {
      dst[i] = R + (((r[R] - R) * m + 127) / 255 | 0);
      dst[i + 1] = G + (((g[G] - G) * m + 127) / 255 | 0);
      dst[i + 2] = B + (((b[B] - B) * m + 127) / 255 | 0);
    }
    dst[i + 3] = src[i + 3];
  }
  return dst;
}

/**
 * 明るさのヒストグラムから、上下0.5%を切り捨てた範囲を求める。
 * mask を渡すと、マスクが128以上の画素だけで計算する。
 * @returns {{lo:number, hi:number}}
 */
export function computeLevels(data, mask = null) {
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    if (mask && mask[p] < 128) continue;
    hist[(77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2]) >> 8]++;
    total++;
  }
  if (total === 0) return { lo: 0, hi: 255 };
  const cut = total * LEVELS_CLIP;
  let lo = 0;
  let acc = 0;
  while (lo < 255 && acc + hist[lo] <= cut) acc += hist[lo++];
  let hi = 255;
  acc = 0;
  while (hi > 0 && acc + hist[hi] <= cut) acc += hist[hi--];
  if (hi - lo < 16) return { lo: 0, hi: 255 }; // ほぼ単色の画像は補正しない
  return { lo, hi };
}
