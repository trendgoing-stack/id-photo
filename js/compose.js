// 色の補正と背景色との合成。DOM に依存しない純粋関数（ImageData 互換の {data,width,height} を扱う）。
import { applyLuts, buildLuts } from './adjust.js';
import { featherBox, featherMask } from './mask.js';

export const BG_COLORS = Object.freeze({
  white: { label: '白', hex: '#FFFFFF', rgb: [255, 255, 255] },
  gray: { label: 'グレー', hex: '#E6E6E6', rgb: [230, 230, 230] },
  blue: { label: 'ブルー', hex: '#A9CCE3', rgb: [169, 204, 227] },
});

/**
 * パイプラインの 4〜5：色の補正 → 背景色と合成（境界のぼかしを適用）。
 * @param {Uint8ClampedArray} src RGBA
 * @param {Uint8ClampedArray} dst RGBA（src と同じ長さ）
 * @param {{w:number,h:number, adjust:object, levels:object|null, mask?:Uint8Array|null, bg?:number[]|null, feather?:number}} o
 */
export function composePixels(src, dst, { w, h, adjust, levels, mask = null, bg = null, feather = 0 }) {
  const luts = buildLuts(adjust, levels);
  if (!mask || !bg) {
    applyLuts(src, dst, luts);
    return dst;
  }
  const m = featherMask(mask, w, h, feather);
  const { r, g, b } = luts;
  const [br, bgG, bb] = bg;
  for (let i = 0, p = 0; p < m.length; i += 4, p++) {
    const a = m[p];
    if (a === 0) {
      dst[i] = br; dst[i + 1] = bgG; dst[i + 2] = bb;
    } else if (a === 255) {
      dst[i] = r[src[i]]; dst[i + 1] = g[src[i + 1]]; dst[i + 2] = b[src[i + 2]];
    } else {
      const ia = 255 - a;
      dst[i] = (r[src[i]] * a + br * ia + 127) / 255;
      dst[i + 1] = (g[src[i + 1]] * a + bgG * ia + 127) / 255;
      dst[i + 2] = (b[src[i + 2]] * a + bb * ia + 127) / 255;
    }
    dst[i + 3] = 255;
  }
  return dst;
}

/** マスク表示：背景と判定された部分（マスクの値が小さいほど）に半透明の赤（最大40%）を重ねる。 */
export function maskOverlayPixels(src, dst, mask) {
  for (let i = 0, p = 0; p < mask.length; i += 4, p++) {
    const a = (0.4 * (255 - mask[p])) / 255;
    dst[i] = src[i] + (255 - src[i]) * a;
    dst[i + 1] = src[i + 1] * (1 - a);
    dst[i + 2] = src[i + 2] * (1 - a);
    dst[i + 3] = 255;
  }
  return dst;
}

/**
 * 画像の一部（rect）だけを合成し直す（ブラシで塗っている間の描画用）。
 * src・dst は画像全体の RGBA（幅 w）、mask も画像全体。ぼかしの及ぶ範囲を含めて計算する。
 */
export function composeRegion(src, dst, rect, { w, h, adjust, levels, mask = null, bg = null, feather = 0 }) {
  const luts = buildLuts(adjust, levels);
  const { r, g, b } = luts;
  const rx1 = rect.x + rect.w;
  const ry1 = rect.y + rect.h;
  if (!mask || !bg) {
    for (let y = rect.y; y < ry1; y++) {
      for (let x = rect.x, i = (y * w + x) * 4; x < rx1; x++, i += 4) {
        dst[i] = r[src[i]]; dst[i + 1] = g[src[i + 1]]; dst[i + 2] = b[src[i + 2]]; dst[i + 3] = 255;
      }
    }
    return dst;
  }
  // ぼかしは3回の平均なので、影響は半径 3×box まで。その分を含めた部分マスクでぼかす
  const margin = feather > 0 ? 3 * featherBox(feather) + 1 : 0;
  const sx0 = Math.max(0, rect.x - margin);
  const sy0 = Math.max(0, rect.y - margin);
  const sx1 = Math.min(w, rx1 + margin);
  const sy1 = Math.min(h, ry1 + margin);
  const sw = sx1 - sx0;
  const sh = sy1 - sy0;
  let sub = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) sub.set(mask.subarray((sy0 + y) * w + sx0, (sy0 + y) * w + sx1), y * sw);
  sub = featherMask(sub, sw, sh, feather);
  const [br, bgG, bb] = bg;
  for (let y = rect.y; y < ry1; y++) {
    for (let x = rect.x, i = (y * w + x) * 4; x < rx1; x++, i += 4) {
      const a = sub[(y - sy0) * sw + (x - sx0)];
      const ia = 255 - a;
      dst[i] = (r[src[i]] * a + br * ia + 127) / 255;
      dst[i + 1] = (g[src[i + 1]] * a + bgG * ia + 127) / 255;
      dst[i + 2] = (b[src[i + 2]] * a + bb * ia + 127) / 255;
      dst[i + 3] = 255;
    }
  }
  return dst;
}

/** マスク表示の一部（rect）だけを描き直す。 */
export function maskOverlayRegion(src, dst, mask, w, rect) {
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const p = y * w + x;
      const i = p * 4;
      const a = (0.4 * (255 - mask[p])) / 255;
      dst[i] = src[i] + (255 - src[i]) * a;
      dst[i + 1] = src[i + 1] * (1 - a);
      dst[i + 2] = src[i + 2] * (1 - a);
      dst[i + 3] = 255;
    }
  }
  return dst;
}
