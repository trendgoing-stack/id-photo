import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confidenceToMask, featherMask, guidedFilter, personRatio, resizeMask } from '../js/mask.js';
import { BG_COLORS, composePixels, maskOverlayPixels } from '../js/compose.js';
import { NEUTRAL_ADJUST } from '../js/adjust.js';

test('確信度マスクを双線形補間で拡大する', () => {
  const conf = Float32Array.from([0, 1, 0, 1]); // 2×2：左が背景、右が人物
  const m = confidenceToMask(conf, 2, 2, 8, 8);
  assert.equal(m.length, 64);
  assert.equal(m[0], 0);
  assert.equal(m[7], 255);
  assert.ok(m[3] > 0 && m[3] < 255, '中央は中間の値');
});

test('ガイデッドフィルタ：境界が手がかりの画像の境界に寄る', () => {
  const W = 40, H = 10;
  const guide = new Float32Array(W * H);
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    guide[y * W + x] = x < 20 ? 0.1 : 0.9; // 画像の境界は x=20
    mask[y * W + x] = x < 17 ? 0 : 255; // マスクの境界はずれている（x=17）
  }
  guidedFilter(guide, mask, W, H, 4, 0.001);
  const row = (x) => mask[5 * W + x];
  // 画像の境界（x=19→20）で大きく切り替わり、平らな部分はなめらかになる
  assert.ok(row(20) - row(19) > 60, `段差 ${row(19)}→${row(20)}`);
  assert.ok(row(20) - row(19) > row(18) - row(17), '段差は画像の境界の方が大きい');
  assert.ok(row(25) > 240);
  assert.ok(row(5) < 10);
});

test('ガイデッドフィルタ：範囲指定のときは範囲外を変えない', () => {
  const W = 30, H = 30;
  const guide = new Float32Array(W * H).fill(0.5);
  const mask = new Uint8Array(W * H);
  for (let i = 0; i < mask.length; i++) mask[i] = (i % W) < 15 ? 0 : 255;
  const before = mask.slice();
  guidedFilter(guide, mask, W, H, 3, 0.001, { x: 10, y: 10, w: 10, h: 10 });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x < 10 || x >= 20 || y < 10 || y >= 20) assert.equal(mask[y * W + x], before[y * W + x]);
  }
});

test('人物の割合', () => {
  const m = new Uint8Array(100);
  m.fill(255, 0, 1);
  assert.equal(personRatio(m), 0.01);
});

test('ぼかし：0なら同じ配列、正なら境界がなめらか', () => {
  const W = 20, H = 5;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = (i % W) < 10 ? 0 : 255;
  assert.equal(featherMask(m, W, H, 0), m);
  const f = featherMask(m, W, H, 4);
  assert.ok(f[2 * W + 9] > 0 && f[2 * W + 9] < 255);
  assert.equal(f[2 * W + 0], 0);
});

test('合成：背景は指定の色のまま、明るさの補正は人物だけにかかる', () => {
  const src = Uint8ClampedArray.from([100, 100, 100, 255, 100, 100, 100, 255]);
  const dst = new Uint8ClampedArray(8);
  composePixels(src, dst, {
    w: 2, h: 1, adjust: { ...NEUTRAL_ADJUST, brightness: 50 }, levels: null,
    mask: Uint8Array.from([0, 255]), bg: BG_COLORS.blue.rgb, feather: 0,
  });
  assert.deepEqual([...dst.subarray(0, 3)], BG_COLORS.blue.rgb);
  assert.ok(dst[4] > 100);
});

test('マスク表示：背景を赤く、人物はそのまま', () => {
  const src = Uint8ClampedArray.from([100, 100, 100, 255, 100, 100, 100, 255]);
  const dst = new Uint8ClampedArray(8);
  maskOverlayPixels(src, dst, Uint8Array.from([0, 255]));
  assert.ok(dst[0] > 100 && dst[1] < 100);
  assert.deepEqual([...dst.subarray(4, 7)], [100, 100, 100]);
});

test('マスクの縮小', () => {
  const m = new Uint8Array(16).fill(255);
  assert.deepEqual([...resizeMask(m, 4, 4, 2, 2)], [255, 255, 255, 255]);
});

test('範囲だけの合成は、全体の合成と同じ結果になる', async () => {
  const { composeRegion } = await import('../js/compose.js');
  const w = 40, h = 30;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < src.length; i++) src[i] = (i * 37) % 256;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = ((i % w) + Math.floor(i / w)) % 7 < 3 ? 255 : 0;
  const o = { w, h, adjust: { ...NEUTRAL_ADJUST, contrast: 20 }, levels: null, mask, bg: BG_COLORS.gray.rgb, feather: 4 };
  const full = composePixels(src, new Uint8ClampedArray(src.length), o);
  const part = composeRegion(src, new Uint8ClampedArray(src.length), { x: 10, y: 8, w: 15, h: 12 }, o);
  for (let y = 8; y < 20; y++) for (let x = 10; x < 25; x++) {
    const i = (y * w + x) * 4;
    assert.deepEqual([...part.subarray(i, i + 4)], [...full.subarray(i, i + 4)], `(${x},${y})`);
  }
});
