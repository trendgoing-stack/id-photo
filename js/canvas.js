// canvas の生成・解放と、高品質な縮小。
// iOS では canvas の合計面積に上限があるため、使い終わったら必ず releaseCanvas で解放する。

export function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function releaseCanvas(c) {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

export function ctx2d(canvas, opts = {}) {
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb', ...opts });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/**
 * src（canvas／ImageBitmap など）を w×h に縮小した新しい canvas を返す。
 * 2倍を超える縮小は半分ずつ段階的に行い、ジャギーを防ぐ。
 */
export function resizeImage(src, srcW, srcH, w, h) {
  let cur = src;
  let cw = srcW;
  let ch = srcH;
  let tmp = null;
  while (cw / 2 >= w && ch / 2 >= h) {
    const nw = Math.round(cw / 2);
    const nh = Math.round(ch / 2);
    const c = createCanvas(nw, nh);
    ctx2d(c).drawImage(cur, 0, 0, nw, nh);
    if (tmp) releaseCanvas(tmp);
    tmp = c;
    cur = c;
    cw = nw;
    ch = nh;
  }
  const out = createCanvas(w, h);
  ctx2d(out).drawImage(cur, 0, 0, w, h);
  if (tmp) releaseCanvas(tmp);
  return out;
}
