// node --test tests/ で実行する（ブラウザ不要の純粋関数のテスト）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setJfifDensity, readJfifDensity } from '../js/jfif.js';
import { clampTransform, initialTransform, minScale, scaleRange } from '../js/geometry.js';
import { PRESETS, sizeForWidth, workSize } from '../js/presets.js';
import { photoFileName, timestamp } from '../js/exporter.js';

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];
const jfifSeg = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
const exifSeg = [0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00];

test('JFIF があれば解像度を書き換える', () => {
  const src = Uint8Array.from([...SOI, ...jfifSeg, ...EOI]);
  const out = setJfifDensity(src, 350);
  assert.equal(out.length, src.length);
  assert.deepEqual(readJfifDensity(out), { units: 1, x: 350, y: 350 });
  assert.deepEqual(readJfifDensity(src), { units: 0, x: 1, y: 1 }, '元の配列は変更しない');
});

test('JFIF がなければ SOI の直後に挿入する', () => {
  const src = Uint8Array.from([...SOI, ...exifSeg, ...EOI]);
  const out = setJfifDensity(src, 350);
  assert.equal(out.length, src.length + 18);
  assert.equal(out[2], 0xff);
  assert.equal(out[3], 0xe0);
  assert.deepEqual(readJfifDensity(out), { units: 1, x: 350, y: 350 });
  assert.deepEqual([...out.subarray(20)], [...exifSeg, ...EOI]);
});

test('JPEG でなければ例外', () => {
  assert.throws(() => setJfifDensity(Uint8Array.from([1, 2, 3, 4]), 350));
});

test('作業画像と出力のサイズ', () => {
  const [r, p, l] = PRESETS;
  assert.deepEqual(workSize(r), { w: 900, h: 1200 });
  assert.deepEqual(sizeForWidth(r, 600), { w: 600, h: 800 });
  assert.deepEqual(workSize(p), { w: 900, h: 1157 });
  assert.deepEqual(workSize(l), { w: 900, h: 1125 });
});

test('最小倍率：角度0なら短い方で決まる', () => {
  assert.equal(minScale(900, 1200, 3000, 4000, 0), 0.3);
  assert.equal(minScale(900, 1200, 4000, 3000, 0), 0.4);
});

test('傾けると最小倍率が上がる', () => {
  const a = (10 * Math.PI) / 180;
  assert.ok(minScale(900, 1200, 3000, 4000, a) > 0.3);
});

function corners(t, W, H) {
  const c = Math.cos(-t.angle), s = Math.sin(-t.angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = (sx * W) / 2 / t.k, y = (sy * H) / 2 / t.k;
    return { x: t.cx + c * x - s * y, y: t.cy + s * x + c * y };
  });
}

test('clampTransform：どんな入力でも枠の四隅が画像内に収まる', () => {
  const W = 900, H = 1200, iw = 1920, ih = 1080;
  for (let i = 0; i < 500; i++) {
    const angle = ((Math.random() * 20 - 10) * Math.PI) / 180;
    const t = clampTransform({ cx: Math.random() * 4000 - 1000, cy: Math.random() * 3000 - 1000, k: Math.random() * 3, angle }, W, H, iw, ih);
    const { kmin, kmax } = scaleRange(W, H, iw, ih, angle);
    assert.ok(t.k >= kmin - 1e-9 && t.k <= kmax + 1e-9);
    for (const p of corners(t, W, H)) {
      assert.ok(p.x >= -1e-6 && p.x <= iw + 1e-6 && p.y >= -1e-6 && p.y <= ih + 1e-6, JSON.stringify({ t, p }));
    }
  }
});

test('initialTransform：ヒントがあればその矩形に合わせる', () => {
  const t = initialTransform(900, 1200, 1080, 1920, { x: 240, y: 400, w: 600, h: 800 });
  assert.equal(t.k, 1.5);
  assert.equal(t.cx, 540);
  assert.equal(t.cy, 800);
});

test('ファイル名', () => {
  const d = new Date(2026, 11, 3, 9, 5, 7);
  assert.equal(timestamp(d), '20261203-090507');
  assert.equal(photoFileName(PRESETS[0], d), 'photo_40x30mm_20261203-090507.jpg');
});
