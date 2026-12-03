// 調整 ③ 色：明るさ・コントラスト・色味・自動補正。
// プレビューは表示サイズの縮小画像で描き、スライダーの操作中は requestAnimationFrame で間引く。
import { h } from '../dom.js';
import { state } from '../state.js';
import { ADJUST_RANGE, NEUTRAL_ADJUST } from '../adjust.js';
import { adjustImageData, workLevels } from '../compositor.js';
import { createCanvas, ctx2d, releaseCanvas, resizeImage } from '../canvas.js';

const SLIDERS = [
  { key: 'brightness', label: '明るさ' },
  { key: 'contrast', label: 'コントラスト' },
  { key: 'warmth', label: '色味', hint: '寒色 ↔ 暖色' },
];

export function createColorStep(ctx) {
  const { W, H, stage } = ctx;

  const inputs = {};
  const outputs = {};
  const rows = SLIDERS.map(({ key, label, hint }) => {
    outputs[key] = h('output', { class: 'slider-value' });
    inputs[key] = h('input', {
      type: 'range', min: String(-ADJUST_RANGE), max: String(ADJUST_RANGE), step: '1',
      'aria-label': hint ? `${label}（${hint}）` : label,
      onInput: () => {
        state.adjust = { ...state.adjust, [key]: Number(inputs[key].value) };
        syncValues();
        schedule();
      },
    });
    return h('div', { class: 'slider-row' }, [
      h('span', { class: 'slider-label' }, [label, h('br'), outputs[key]]),
      inputs[key],
      hint ? h('span', { class: 'slider-hint' }, [hint]) : h('span'),
    ]);
  });

  const autoBtn = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onClick: toggleAuto }, ['自動補正']);
  const resetBtn = h('button', { class: 'btn', type: 'button', onClick: resetAll }, ['すべて戻す']);

  const panel = h('div', { class: 'step-panel' }, [
    ...rows,
    h('div', { class: 'btn-row' }, [autoBtn, resetBtn]),
    h('button', { class: 'btn primary block large', type: 'button', onClick: () => ctx.next('color') }, ['次へ']),
  ]);

  let canvas = null;
  let g = null;
  let base = null; // 縮小した作業画像の ImageData
  let raf = 0;
  let ro = null;

  function syncValues() {
    for (const { key } of SLIDERS) {
      const v = state.adjust[key];
      inputs[key].value = String(v);
      outputs[key].textContent = v > 0 ? `+${v}` : String(v);
    }
    autoBtn.setAttribute('aria-pressed', String(state.adjust.auto));
    autoBtn.classList.toggle('on', state.adjust.auto);
    autoBtn.textContent = state.adjust.auto ? '自動補正：オン' : '自動補正';
  }

  function toggleAuto() {
    state.adjust = { ...state.adjust, auto: !state.adjust.auto };
    syncValues();
    schedule();
  }

  function resetAll() {
    state.adjust = { ...NEUTRAL_ADJUST };
    syncValues();
    schedule();
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height || !canvas) return;
    const margin = 20;
    const aspect = W / H;
    const fw = Math.max(10, Math.min(r.width - margin * 2, (r.height - margin * 2) * aspect));
    const fh = fw / aspect;
    Object.assign(canvas.style, { width: `${fw}px`, height: `${fh}px`, left: `${(r.width - fw) / 2}px`, top: `${(r.height - fh) / 2}px` });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pw = Math.min(W, Math.round(fw * dpr));
    const ph = Math.round((pw * H) / W);
    if (!base || base.width !== pw) {
      const small = resizeImage(state.work, W, H, pw, ph);
      base = ctx2d(small, { willReadFrequently: true }).getImageData(0, 0, pw, ph);
      releaseCanvas(small);
      canvas.width = pw;
      canvas.height = ph;
    }
    draw();
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  }

  function draw() {
    if (!canvas || !base) return;
    const levels = state.adjust.auto ? workLevels() : null;
    g.putImageData(adjustImageData(base, state.adjust, levels), 0, 0);
  }

  function activate() {
    canvas = createCanvas(1, 1);
    canvas.className = 'color-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '色の補正のプレビュー');
    g = canvas.getContext('2d');
    stage.append(canvas);
    base = null;
    syncValues();
    ro = new ResizeObserver(layout);
    ro.observe(stage);
    layout();
  }

  function deactivate() {
    cancelAnimationFrame(raf);
    raf = 0;
    ro?.disconnect();
    if (canvas) {
      canvas.remove();
      releaseCanvas(canvas);
    }
    canvas = null;
    g = null;
    base = null;
  }

  return { panel, activate, deactivate };
}
