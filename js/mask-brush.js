// マスクの修正ブラシ。DOM に依存しない純粋なロジック。
//
// 1回の筆（stroke）の間は「筆を始めた時点のマスク（base）」と「筆が通った強さ（coverage、0〜255）」を持ち、
//   mask = base + (目標 − base) × coverage
// で計算する。点が重なっても coverage は最大値をとるだけなので、強さ 50% は1回の筆で50%を超えない。
import { guidedFilter } from './mask.js';

export const BRUSH_SIZES = Object.freeze([6, 12, 24, 48, 96]); // 直径（作業画像の px）
export const DEFAULT_BRUSH_SIZE = 24;
export const HISTORY_LIMIT = 20;
const REFINE_RADIUS = 4;
const REFINE_EPS = 0.001;

/** 2点の外接矩形を合わせる */
function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

function clipRect(r, W, H) {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(W, Math.ceil(r.x + r.w));
  const y1 = Math.min(H, Math.ceil(r.y + r.h));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** 中心からの距離 d（半径 r）での筆の強さ（0〜1） */
export function brushWeight(d, r, hard) {
  if (hard) {
    if (d <= r - 0.5) return 1;
    if (d >= r + 0.5) return 0;
    return r + 0.5 - d; // 縁の1pxだけなめらかに
  }
  if (d >= r) return 0;
  const t = d / r;
  return 1 - t * t * (3 - 2 * t); // 中心 1 → 縁 0 へなめらかに
}

export function copyRect(src, W, r) {
  const out = new Uint8Array(r.w * r.h);
  for (let y = 0; y < r.h; y++) out.set(src.subarray((r.y + y) * W + r.x, (r.y + y) * W + r.x + r.w), y * r.w);
  return out;
}

export function pasteRect(dst, W, r, data) {
  for (let y = 0; y < r.h; y++) dst.set(data.subarray(y * r.w, (y + 1) * r.w), (r.y + y) * W + r.x);
}

export class BrushEngine {
  /**
   * @param {Uint8Array} mask 書き換える対象
   * @param {number} W
   * @param {number} H
   * @param {Float32Array} guide なじませる用の明るさ（0〜1）
   */
  constructor(mask, W, H, guide) {
    this.mask = mask;
    this.W = W;
    this.H = H;
    this.guide = guide;
    this.base = new Uint8Array(W * H);
    this.coverage = new Uint8Array(W * H);
    this.refined = null; // なじませる用：base にガイデッドフィルタをかけた結果
    this.stroke = null;
  }

  /**
   * @param {{mode: 'person'|'background'|'refine', size: number, hard: boolean, strength: number}} opts
   */
  begin(x, y, opts) {
    this.base.set(this.mask);
    this.stroke = { ...opts, last: null, rect: null };
    if (opts.mode === 'refine' && !this.refined) this.refined = new Uint8Array(this.W * this.H);
    return this.moveTo(x, y);
  }

  /** 筆を (x, y) まで進める。点の間は太さの1/4以下の間隔で補間する。@returns 変更した範囲 */
  moveTo(x, y) {
    const s = this.stroke;
    if (!s) return null;
    const r = s.size / 2;
    const step = Math.max(1, s.size / 4);
    const pts = [];
    if (!s.last) {
      pts.push([x, y]);
    } else {
      const dx = x - s.last[0];
      const dy = y - s.last[1];
      const n = Math.ceil(Math.hypot(dx, dy) / step);
      for (let i = 1; i <= n; i++) pts.push([s.last[0] + (dx * i) / n, s.last[1] + (dy * i) / n]);
    }
    s.last = [x, y];
    let rect = null;
    for (const [px, py] of pts) rect = unionRect(rect, this.#stamp(px, py, r, s));
    rect = rect && clipRect(rect, this.W, this.H);
    if (!rect) return null;
    this.#apply(rect, s);
    s.rect = unionRect(s.rect, rect);
    return rect;
  }

  #stamp(cx, cy, r, s) {
    const { W, H, coverage } = this;
    const ext = s.hard ? r + 0.5 : r;
    const rect = clipRect({ x: cx - ext, y: cy - ext, w: ext * 2 + 1, h: ext * 2 + 1 }, W, H);
    if (!rect) return null;
    const amp = 255 * s.strength;
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const w = brushWeight(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), r, s.hard);
        if (w <= 0) continue;
        const v = Math.round(w * amp);
        const i = y * W + x;
        if (v > coverage[i]) coverage[i] = v;
      }
    }
    return rect;
  }

  #apply(rect, s) {
    const { W, mask, base, coverage } = this;
    let target = null;
    if (s.mode === 'refine') {
      // なぞった範囲だけ、ガイデッドフィルタ（半径4px）をかけ直す。結果は base から計算する
      guidedFilter(this.guide, base, W, this.H, REFINE_RADIUS, REFINE_EPS, rect, this.refined);
      target = this.refined;
    }
    const fixed = s.mode === 'person' ? 255 : 0;
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      for (let x = rect.x; x < rect.x + rect.w; x++) {
        const i = y * W + x;
        const c = coverage[i];
        if (c === 0) continue;
        const b = base[i];
        const t = target ? target[i] : fixed;
        mask[i] = b + Math.round(((t - b) * c) / 255);
      }
    }
  }

  /** 筆を取り消す（2本目の指が触れたときなど）。@returns 戻した範囲 */
  cancel() {
    const s = this.stroke;
    this.stroke = null;
    if (!s?.rect) return null;
    pasteRect(this.mask, this.W, s.rect, copyRect(this.base, this.W, s.rect));
    this.#clearCoverage(s.rect);
    return s.rect;
  }

  /** 筆を終える。@returns 元に戻す用の差分 {rect, before, after}（変更がなければ null） */
  end() {
    const s = this.stroke;
    this.stroke = null;
    if (!s?.rect) return null;
    const before = copyRect(this.base, this.W, s.rect);
    const after = copyRect(this.mask, this.W, s.rect);
    this.#clearCoverage(s.rect);
    return { rect: s.rect, before, after };
  }

  #clearCoverage(r) {
    for (let y = r.y; y < r.y + r.h; y++) this.coverage.fill(0, y * this.W + r.x, y * this.W + r.x + r.w);
  }
}

/** 元に戻す／やり直しの履歴（1回の筆ごとに、変更した範囲の差分を保存する） */
export class MaskHistory {
  constructor(limit = HISTORY_LIMIT) {
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
  }

  push(entry) {
    if (!entry) return;
    this.undoStack.push(entry);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  /** @returns 戻した範囲 */
  undo(mask, W) {
    const e = this.undoStack.pop();
    if (!e) return null;
    pasteRect(mask, W, e.rect, e.before);
    this.redoStack.push(e);
    return e.rect;
  }

  redo(mask, W) {
    const e = this.redoStack.pop();
    if (!e) return null;
    pasteRect(mask, W, e.rect, e.after);
    this.undoStack.push(e);
    return e.rect;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
}
