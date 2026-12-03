// 調整 ② 背景：背景色の選択、境界のぼかし、表示の切り替え（仕上がり／マスク表示／長押しで比較）。
import { h } from '../dom.js';
import { state } from '../state.js';
import { getSetting, oneOf, setSetting } from '../storage.js';
import { BG_COLORS, maskOverlayPixels } from '../compose.js';
import { composePreview, createPreviewSource } from '../compositor.js';
import { closeSegmenter } from '../segmenter.js';
import { createCanvas, releaseCanvas } from '../canvas.js';
import { segmented } from './components.js';

const COLOR_KEYS = Object.keys(BG_COLORS);
const COMPARE_DELAY = 180; // ms：これより長く押している間は元の画像を表示

export function createBackgroundStep(ctx) {
  const { W, H, stage } = ctx;
  let view = 'result'; // 'result' | 'mask'
  let comparing = false;
  let compareTimer = 0;

  const modeSeg = segmented({
    label: '背景',
    hideLabel: true,
    options: [{ value: 'none', label: 'なし（元のまま）' }, { value: 'replace', label: '置き換える' }],
    value: state.bg === 'none' ? 'none' : 'replace',
    onChange: (v) => setBg(v === 'none' ? 'none' : getSetting('bgColor', 'white', oneOf(...COLOR_KEYS))),
  });

  const swatches = COLOR_KEYS.map((key) => {
    const c = BG_COLORS[key];
    return h('button', {
      class: 'swatch', type: 'button', 'aria-pressed': 'false', 'aria-label': `背景を${c.label}にする`,
      onClick: () => setBg(key),
    }, [h('span', { class: 'swatch-chip', style: { background: c.hex }, 'aria-hidden': 'true' }), c.label]);
  });

  const feather = h('input', {
    type: 'range', min: '0', max: '10', step: '1', 'aria-label': '境界のぼかし（px）',
    onInput: () => {
      state.feather = Number(feather.value);
      featherValue.textContent = `${state.feather}px`;
      schedule();
    },
  });
  const featherValue = h('output', { class: 'slider-value' });

  const viewBtn = h('button', {
    class: 'btn small', type: 'button', 'aria-pressed': 'false',
    onClick: () => {
      view = view === 'mask' ? 'result' : 'mask';
      viewBtn.setAttribute('aria-pressed', String(view === 'mask'));
      viewBtn.classList.toggle('on', view === 'mask');
      schedule();
    },
  }, ['マスク表示']);

  const replaceControls = h('div', { class: 'step-panel' }, [
    h('div', { class: 'slider-row' }, [h('span', { class: 'slider-label' }, ['ぼかし', h('br'), featherValue]), feather, viewBtn]),
    h('p', { class: 'note', text: '自動の切り抜きは髪の毛などの境界が不正確な場合があります。マスク表示で確認し、ブラシで修正してください。長押しで元の画像を表示します。' }),
  ]);

  const panel = h('div', { class: 'step-panel' }, [
    modeSeg,
    h('div', { class: 'swatches', role: 'group', 'aria-label': '背景色' }, swatches),
    replaceControls,
    h('button', { class: 'btn primary block large', type: 'button', onClick: () => ctx.next('background') }, ['次へ']),
  ]);

  let canvas = null;
  let g = null;
  let raf = 0;
  let ro = null;
  const previewSource = createPreviewSource();
  let pw = 0;

  function syncControls() {
    modeSeg.setValue(state.bg === 'none' ? 'none' : 'replace');
    swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(COLOR_KEYS[i] === state.bg)));
    replaceControls.hidden = state.bg === 'none' || !state.mask;
    feather.value = String(state.feather);
    featherValue.textContent = `${state.feather}px`;
  }

  async function setBg(key) {
    const prev = state.bg;
    state.bg = key;
    if (key !== 'none') setSetting('bgColor', key);
    syncControls();
    // 色を変えてもマスクは作り直さない（合成だけやり直す）
    if (key !== 'none' && !state.mask && prev !== key) await ctx.ensureMask();
    syncControls();
    schedule();
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height || !canvas) return;
    const margin = 20;
    const fw = Math.max(10, Math.min(r.width - margin * 2, (r.height - margin * 2) * (W / H)));
    const fh = (fw * H) / W;
    Object.assign(canvas.style, { width: `${fw}px`, height: `${fh}px`, left: `${(r.width - fw) / 2}px`, top: `${(r.height - fh) / 2}px` });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    pw = Math.min(W, Math.round(fw * dpr));
    draw();
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  }

  function draw() {
    if (!canvas || !pw || !state.work) return;
    const src = previewSource(pw);
    if (canvas.width !== src.base.width) {
      canvas.width = src.base.width;
      canvas.height = src.base.height;
    }
    if (comparing) {
      g.putImageData(src.base, 0, 0);
    } else if (view === 'mask' && src.mask && state.bg !== 'none') {
      const out = new ImageData(src.base.width, src.base.height);
      maskOverlayPixels(src.base.data, out.data, src.mask);
      g.putImageData(out, 0, 0);
    } else {
      g.putImageData(composePreview(src), 0, 0);
    }
  }

  function onPointerDown(e) {
    clearTimeout(compareTimer);
    compareTimer = setTimeout(() => {
      comparing = true;
      draw();
    }, COMPARE_DELAY);
    canvas.setPointerCapture?.(e.pointerId);
  }

  function onPointerUp() {
    clearTimeout(compareTimer);
    if (comparing) {
      comparing = false;
      draw();
    }
  }

  function activate() {
    canvas = createCanvas(1, 1);
    canvas.className = 'color-canvas compare-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '背景のプレビュー。長押しで元の画像を表示');
    g = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.append(canvas);
    syncControls();
    ro = new ResizeObserver(layout);
    ro.observe(stage);
    layout();
    if (state.bg !== 'none' && !state.mask) {
      ctx.ensureMask().then(() => { syncControls(); schedule(); });
    }
  }

  function deactivate() {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(compareTimer);
    comparing = false;
    ro?.disconnect();
    if (canvas) {
      canvas.remove();
      releaseCanvas(canvas);
    }
    canvas = null;
    g = null;
    // 背景のステップを離れたら ImageSegmenter を解放する（次に使うときに作り直す）
    closeSegmenter();
  }

  return { panel, activate, deactivate, refresh: () => { syncControls(); schedule(); } };
}
