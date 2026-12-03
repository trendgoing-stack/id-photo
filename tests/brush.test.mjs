import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BrushEngine, brushWeight, HISTORY_LIMIT, MaskHistory } from '../js/mask-brush.js';

const W = 100, H = 100;
const make = (fill = 0) => {
  const mask = new Uint8Array(W * H).fill(fill);
  const guide = new Float32Array(W * H).fill(0.5);
  return { mask, engine: new BrushEngine(mask, W, H, guide) };
};
const at = (m, x, y) => m[y * W + x];
const opts = (o = {}) => ({ mode: 'person', size: 24, hard: true, strength: 1, ...o });

test('人物に戻す：硬いブラシは縁まで100%', () => {
  const { mask, engine } = make(0);
  engine.begin(50, 50, opts());
  engine.end();
  assert.equal(at(mask, 50, 50), 255);
  assert.equal(at(mask, 50 + 10, 50), 255);
  assert.equal(at(mask, 50 + 14, 50), 0);
});

test('背景にする', () => {
  const { mask, engine } = make(255);
  engine.begin(50, 50, opts({ mode: 'background' }));
  engine.end();
  assert.equal(at(mask, 50, 50), 0);
});

test('やわらかいブラシは中心から外側に向けて弱くなる', () => {
  const { mask, engine } = make(0);
  engine.begin(50, 50, opts({ hard: false }));
  engine.end();
  assert.ok(at(mask, 50, 50) > 240);
  assert.ok(at(mask, 57, 50) > 0 && at(mask, 57, 50) < at(mask, 50, 50));
  assert.equal(at(mask, 63, 50), 0);
  assert.equal(brushWeight(0, 10, false), 1);
  assert.equal(brushWeight(10, 10, false), 0);
});

test('強さ50%は、同じ筆で何度なぞっても50%を超えない', () => {
  const { mask, engine } = make(0);
  engine.begin(40, 50, opts({ strength: 0.5 }));
  for (let i = 0; i < 5; i++) { engine.moveTo(60, 50); engine.moveTo(40, 50); }
  engine.end();
  assert.ok(Math.abs(at(mask, 50, 50) - 128) <= 1, `${at(mask, 50, 50)}`);
});

test('点の間を補間して線が途切れない', () => {
  const { mask, engine } = make(0);
  engine.begin(10, 50, opts({ size: 6 }));
  engine.moveTo(90, 50);
  engine.end();
  for (let x = 10; x <= 90; x++) assert.equal(at(mask, x, 50), 255, `x=${x}`);
});

test('筆の取り消しで元に戻る', () => {
  const { mask, engine } = make(0);
  engine.begin(50, 50, opts());
  engine.moveTo(70, 70);
  engine.cancel();
  assert.ok(mask.every((v) => v === 0));
});

test('なじませる：なぞった範囲の外は変わらない', () => {
  const { mask, engine } = make(0);
  for (let i = 0; i < mask.length; i++) mask[i] = (i % W) < 50 ? 0 : 255;
  const before = mask.slice();
  engine.begin(50, 50, opts({ mode: 'refine', size: 12 }));
  engine.end();
  assert.equal(at(mask, 50, 20), at(before, 50, 20));
  assert.notEqual(at(mask, 49, 50), at(before, 49, 50), '境界付近は変わる');
});

test('元に戻す／やり直しを20回まで', () => {
  const { mask, engine } = make(0);
  const hist = new MaskHistory();
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
    engine.begin(4 + i * 3, 50, opts({ size: 6 }));
    hist.push(engine.end());
  }
  const painted = mask.slice();
  let n = 0;
  while (hist.undo(mask, W)) n++;
  assert.equal(n, HISTORY_LIMIT);
  assert.equal(at(mask, 4 + 24 * 3, 50), 0, '最後の筆は戻っている');
  assert.equal(at(mask, 4, 50), 255, '21回以上前の筆は戻らない');
  while (hist.redo(mask, W)) n--;
  assert.equal(n, 0);
  assert.deepEqual(mask, painted);
});
