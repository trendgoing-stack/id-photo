import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, PAPERS, slotToPx, mmToPx, MARGIN_MM } from '../js/layout.js';
import { PRESETS } from '../js/presets.js';
import { applyLuts, buildLuts, computeLevels, isNeutral, NEUTRAL_ADJUST } from '../js/adjust.js';
import { printFileName } from '../js/exporter.js';

const byId = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

test('面付けの枚数と向きが期待値どおり', () => {
  const expected = [
    ['rirekisho', 'L', 6, 'landscape'],
    ['rirekisho', '2L', 12, 'portrait'],
    ['passport', 'L', 4, 'portrait'],
    ['passport', '2L', 9, 'portrait'],
    ['license', 'L', 9, 'portrait'],
    ['license', '2L', 20, 'portrait'],
  ];
  for (const [id, paper, count, orientation] of expected) {
    const l = computeLayout(PAPERS[paper], byId[id]);
    assert.equal(l.count, count, `${id} ${paper}`);
    assert.equal(l.orientation, orientation, `${id} ${paper}`);
    assert.equal(l.slots.length, count);
  }
});

test('用紙のピクセル数（350dpi）', () => {
  assert.deepEqual([computeLayout(PAPERS.L, byId.passport).widthPx, computeLayout(PAPERS.L, byId.passport).heightPx], [1226, 1750]);
  assert.deepEqual([computeLayout(PAPERS.L, byId.rirekisho).widthPx, computeLayout(PAPERS.L, byId.rirekisho).heightPx], [1750, 1226]);
  const l2 = computeLayout(PAPERS['2L'], byId.rirekisho);
  assert.deepEqual([l2.widthPx, l2.heightPx], [1750, 2453]);
});

test('写真のまとまりが中央にあり、余白が3mm以上', () => {
  for (const p of PRESETS) {
    for (const paper of Object.values(PAPERS)) {
      const l = computeLayout(paper, p);
      const minX = Math.min(...l.slots.map((s) => s.x));
      const maxX = Math.max(...l.slots.map((s) => s.x + s.w));
      const minY = Math.min(...l.slots.map((s) => s.y));
      const maxY = Math.max(...l.slots.map((s) => s.y + s.h));
      assert.ok(Math.abs(minX - (l.paperW - maxX)) < 1e-9);
      assert.ok(Math.abs(minY - (l.paperH - maxY)) < 1e-9);
      assert.ok(minX >= MARGIN_MM - 1e-9 && minY >= MARGIN_MM - 1e-9);
    }
  }
});

test('写真の寸法の誤差は0.5mm未満', () => {
  const l = computeLayout(PAPERS.L, byId.rirekisho);
  for (const s of l.slots) {
    const px = slotToPx(s);
    assert.ok(Math.abs(px.w - mmToPx(30)) < 1);
    assert.ok(Math.abs(px.h - mmToPx(40)) < 1);
  }
});

test('補正なしの LUT は恒等', () => {
  const l = buildLuts(NEUTRAL_ADJUST);
  for (let i = 0; i < 256; i++) {
    assert.equal(l.r[i], i);
    assert.equal(l.g[i], i);
    assert.equal(l.b[i], i);
  }
  assert.ok(isNeutral(NEUTRAL_ADJUST));
});

test('明るさは黒と白を動かさず、中間を明るくする', () => {
  const l = buildLuts({ ...NEUTRAL_ADJUST, brightness: 50 });
  assert.equal(l.g[0], 0);
  assert.equal(l.g[255], 255);
  assert.ok(l.g[128] > 150);
});

test('色味＋は赤を上げて青を下げる', () => {
  const l = buildLuts({ ...NEUTRAL_ADJUST, warmth: 50 });
  assert.ok(l.r[128] > 128 && l.b[128] < 128 && l.g[128] === 128);
});

test('マスクが0の画素は変わらない', () => {
  const src = Uint8ClampedArray.from([100, 100, 100, 255, 100, 100, 100, 255]);
  const dst = new Uint8ClampedArray(8);
  applyLuts(src, dst, buildLuts({ ...NEUTRAL_ADJUST, brightness: 50 }), Uint8Array.from([0, 255]));
  assert.deepEqual([...dst.subarray(0, 3)], [100, 100, 100]);
  assert.ok(dst[4] > 100);
});

test('自動補正の範囲（上下0.5%を切り捨て）', () => {
  const n = 1000;
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const v = i < 3 ? 0 : i >= n - 3 ? 255 : 50 + Math.floor((i / n) * 150);
    data.set([v, v, v, 255], i * 4);
  }
  const { lo, hi } = computeLevels(data);
  assert.ok(lo >= 49 && lo <= 52, `lo=${lo}`);
  assert.ok(hi >= 196 && hi <= 200, `hi=${hi}`);
  const masked = computeLevels(data, new Uint8Array(n).fill(0));
  assert.deepEqual(masked, { lo: 0, hi: 255 });
});

test('印刷用のファイル名', () => {
  const d = new Date(2026, 11, 3, 9, 5, 7);
  assert.equal(printFileName('2L', byId.license, d), 'print_2L_30x24mm_20261203-090507.jpg');
});
