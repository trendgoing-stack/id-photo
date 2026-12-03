// 作業画像から仕上がりの画像を作る（色の補正 → 背景との合成はフェーズ3で追加）。
import { createCanvas, ctx2d } from './canvas.js';
import { applyLuts, buildLuts, computeLevels, isNeutral } from './adjust.js';
import { state } from './state.js';

/** 作業画像の自動補正の範囲（キャッシュする）。 */
export function workLevels() {
  if (!state.work) return null;
  if (!state.levels) {
    const c = state.work;
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    state.levels = computeLevels(data);
  }
  return state.levels;
}

/** ImageData に補正をかける（src と同じサイズの新しい ImageData を返す）。 */
export function adjustImageData(src, adjust, levels) {
  const out = new ImageData(src.width, src.height);
  applyLuts(src.data, out.data, buildLuts(adjust, levels));
  return out;
}

/** 作業画像と同じ解像度の仕上がり画像（canvas）を作る。 */
export function renderFinal() {
  const work = state.work;
  const c = createCanvas(work.width, work.height);
  const g = ctx2d(c, { willReadFrequently: true });
  g.drawImage(work, 0, 0);
  const levels = state.adjust.auto ? workLevels() : null;
  if (isNeutral(state.adjust, levels)) return c;
  const id = g.getImageData(0, 0, c.width, c.height);
  applyLuts(id.data, id.data, buildLuts(state.adjust, levels));
  g.putImageData(id, 0, 0);
  return c;
}
