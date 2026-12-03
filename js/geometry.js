// 幾何変換（移動・拡大・傾き）と作業画像の生成
//
// 変換 t = { cx, cy, k, angle }
//   cx, cy : 切り抜き枠の中心に来る元画像の座標（px）
//   k      : 作業画像 px ／ 元画像 px（拡大率）
//   angle  : 傾き（ラジアン、正で時計回り）
// 元画像の点 p は作業画像上で  (W/2, H/2) + R(angle)·k·(p − c)  に描かれる。
import { createCanvas, ctx2d, releaseCanvas } from './canvas.js';

export const MAX_ZOOM = 5;
const CANVAS_AREA_LIMIT = 16_000_000;

/** 角度 angle で、W×H の枠が iw×ih の画像からはみ出さない最小の k。 */
export function minScale(W, H, iw, ih, angle) {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return Math.max((W * c + H * s) / iw, (W * s + H * c) / ih);
}

export function scaleRange(W, H, iw, ih, angle) {
  const kmin = minScale(W, H, iw, ih, angle);
  const kmax = Math.max(kmin, MAX_ZOOM * minScale(W, H, iw, ih, 0));
  return { kmin, kmax };
}

/** 枠の外に余白ができないよう、k と中心を制限した新しい変換を返す。 */
export function clampTransform(t, W, H, iw, ih) {
  const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
  const k = Math.min(kmax, Math.max(kmin, t.k));
  const c = Math.abs(Math.cos(t.angle));
  const s = Math.abs(Math.sin(t.angle));
  const ex = Math.min(iw / 2, (W * c + H * s) / (2 * k));
  const ey = Math.min(ih / 2, (W * s + H * c) / (2 * k));
  const cx = Math.min(iw - ex, Math.max(ex, t.cx));
  const cy = Math.min(ih - ey, Math.max(ey, t.cy));
  return { cx, cy, k, angle: t.angle };
}

/**
 * 初期の変換。hint（元画像上の矩形。撮影時のガイド枠）があればそれに合わせ、
 * なければ画像全体に収まる最小の倍率で中央に置く。
 */
export function initialTransform(W, H, iw, ih, hint = null) {
  if (hint && hint.w > 0 && hint.h > 0) {
    return clampTransform({ cx: hint.x + hint.w / 2, cy: hint.y + hint.h / 2, k: W / hint.w, angle: 0 }, W, H, iw, ih);
  }
  return clampTransform({ cx: iw / 2, cy: ih / 2, k: 0, angle: 0 }, W, H, iw, ih);
}

/** 画面上の差分ベクトル (dx, dy) を、元画像の座標系に戻す（R(−angle) をかける）。 */
export function rotateInv(angle, dx, dy) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: c * dx + s * dy, y: -s * dx + c * dy };
}

/**
 * 画面上の点 (x, y) にある元画像の座標。
 * fc は画面上の枠の中心、d は 画面px ／ 作業画像px。
 */
export function screenToSource(t, fc, d, x, y) {
  const v = rotateInv(t.angle, x - fc.x, y - fc.y);
  return { x: t.cx + v.x / (t.k * d), y: t.cy + v.y / (t.k * d) };
}

/** 画面上の (x, y) に元画像の点 p が来るような中心を求める。 */
export function centerFor(t, fc, d, p, x, y) {
  const v = rotateInv(t.angle, x - fc.x, y - fc.y);
  return { cx: p.x - v.x / (t.k * d), cy: p.y - v.y / (t.k * d) };
}

/** ctx に変換を設定する。ox, oy は枠の中心、scale は追加の倍率。 */
export function applyTransform(ctx, t, ox, oy, scale = 1) {
  ctx.translate(ox, oy);
  ctx.rotate(t.angle);
  ctx.scale(t.k * scale, t.k * scale);
  ctx.translate(-t.cx, -t.cy);
}

/** 元画像から W×H の作業画像を作る。大きく縮小する場合は2倍で描いてから半分にする。 */
export function renderWork(src, t, W, H) {
  let m = t.k < 0.5 ? 2 : 1;
  if (W * m * H * m > CANVAS_AREA_LIMIT) m = 1;
  const big = createCanvas(W * m, H * m);
  const g = ctx2d(big, { alpha: false });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, big.width, big.height);
  applyTransform(g, t, (W * m) / 2, (H * m) / 2, m);
  g.drawImage(src, 0, 0);
  if (m === 1) return big;
  const out = createCanvas(W, H);
  ctx2d(out, { alpha: false }).drawImage(big, 0, 0, W, H);
  releaseCanvas(big);
  return out;
}
