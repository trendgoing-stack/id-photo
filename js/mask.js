// マスク（Uint8Array、0＝背景、255＝人物）の生成と加工。DOM に依存しない純粋関数。

/** 確信度（0〜1、cw×ch）を W×H の 8bit マスクに双線形補間で拡大する。 */
export function confidenceToMask(conf, cw, ch, W, H) {
  const out = new Uint8Array(W * H);
  const sx = cw / W;
  const sy = ch / H;
  for (let y = 0; y < H; y++) {
    const fy = Math.min(ch - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = fy | 0;
    const y1 = Math.min(ch - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = fx | 0;
      const x1 = Math.min(cw - 1, x0 + 1);
      const wx = fx - x0;
      const top = conf[y0 * cw + x0] * (1 - wx) + conf[y0 * cw + x1] * wx;
      const bot = conf[y1 * cw + x0] * (1 - wx) + conf[y1 * cw + x1] * wx;
      const v = top * (1 - wy) + bot * wy;
      out[y * W + x] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
    }
  }
  return out;
}

/** マスクを nw×nh に双線形補間で縮小・拡大する（プレビュー用）。 */
export function resizeMask(mask, W, H, nw, nh) {
  const f = new Float32Array(W * H);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] / 255;
  return confidenceToMask(f, W, H, nw, nh);
}

/** RGBA から明るさ（0〜1）を作る。ガイデッドフィルタの手がかりに使う。 */
export function grayFromRGBA(data) {
  const n = data.length >> 2;
  const g = new Float32Array(n);
  for (let i = 0, p = 0; p < n; i += 4, p++) g[p] = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
  return g;
}

/** 半径 r の平均（端は有効な画素だけで割る）。src → out。 */
function boxMean(src, w, h, r, out, tmp) {
  // 横方向
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) sum += src[row + x];
    for (let x = 0; x < w; x++) {
      const lo = x - r - 1;
      const hi = x + r;
      if (x > 0) {
        if (hi < w) sum += src[row + hi];
        if (lo >= 0) sum -= src[row + lo];
      }
      const n = Math.min(w - 1, hi) - Math.max(0, x - r) + 1;
      tmp[row + x] = sum / n;
    }
  }
  // 縦方向
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) sum += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const lo = y - r - 1;
      const hi = y + r;
      if (y > 0) {
        if (hi < h) sum += tmp[hi * w + x];
        if (lo >= 0) sum -= tmp[lo * w + x];
      }
      const n = Math.min(h - 1, hi) - Math.max(0, y - r) + 1;
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

/**
 * ガイデッドフィルタ（He et al.）でマスクの境界を整える。
 * guide: 明るさ（0〜1、W×H）。結果は out（省略時は mask を書き換え）に書く。
 * rect を指定すると、その範囲だけを計算し直す（周囲 2r の画素を参照する）。
 */
export function guidedFilter(guide, mask, W, H, r, eps, rect = null, out = mask) {
  const R = rect ?? { x: 0, y: 0, w: W, h: H };
  const x0 = Math.max(0, Math.floor(R.x) - 2 * r);
  const y0 = Math.max(0, Math.floor(R.y) - 2 * r);
  const x1 = Math.min(W, Math.ceil(R.x + R.w) + 2 * r);
  const y1 = Math.min(H, Math.ceil(R.y + R.h) + 2 * r);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return mask;
  const n = w * h;
  const I = new Float32Array(n);
  const p = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = (y + y0) * W + (x + x0);
      I[y * w + x] = guide[s];
      p[y * w + x] = mask[s] / 255;
    }
  }
  const tmp = new Float32Array(n);
  const meanI = boxMean(I, w, h, r, new Float32Array(n), tmp);
  const meanP = boxMean(p, w, h, r, new Float32Array(n), tmp);
  const prod = new Float32Array(n);
  for (let i = 0; i < n; i++) prod[i] = I[i] * I[i];
  const corrI = boxMean(prod, w, h, r, new Float32Array(n), tmp);
  for (let i = 0; i < n; i++) prod[i] = I[i] * p[i];
  const corrIp = boxMean(prod, w, h, r, new Float32Array(n), tmp);
  const a = prod; // 使い回す
  const b = corrI; // 使い回す（corrI は以後使わない）
  for (let i = 0; i < n; i++) {
    const varI = corrI[i] - meanI[i] * meanI[i];
    const cov = corrIp[i] - meanI[i] * meanP[i];
    const ai = cov / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }
  const meanA = boxMean(a, w, h, r, meanI, tmp);
  const meanB = boxMean(b, w, h, r, meanP, tmp);
  const rx0 = Math.max(0, Math.floor(R.x));
  const ry0 = Math.max(0, Math.floor(R.y));
  const rx1 = Math.min(W, Math.ceil(R.x + R.w));
  const ry1 = Math.min(H, Math.ceil(R.y + R.h));
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const i = (y - y0) * w + (x - x0);
      const q = meanA[i] * I[i] + meanB[i];
      out[y * W + x] = q <= 0 ? 0 : q >= 1 ? 255 : Math.round(q * 255);
    }
  }
  return out;
}

/** 人物（128以上）の割合 */
export function personRatio(mask) {
  let c = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) c++;
  return mask.length ? c / mask.length : 0;
}

/** 境界のぼかし：半径 radius（px）のガウスぼかしを3回の平均で近似する。新しいマスクを返す。 */
export function featherBox(radius) {
  const sigma = radius / 2;
  return Math.max(1, Math.round((Math.sqrt((12 * sigma * sigma) / 3 + 1) - 1) / 2));
}

export function featherMask(mask, W, H, radius) {
  if (radius <= 0) return mask;
  const box = featherBox(radius);
  let a = Float32Array.from(mask);
  let b = new Float32Array(a.length);
  const tmp = new Float32Array(a.length);
  for (let i = 0; i < 3; i++) {
    boxMean(a, W, H, box, b, tmp);
    [a, b] = [b, a];
  }
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(a[i]);
  return out;
}
