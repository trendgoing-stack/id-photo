// 調整 ② 背景：背景色の選択、境界のぼかし、表示の切り替え、修正ブラシ。
//
// プレビューは作業画像と同じ解像度（W×H）の canvas に描き、CSS の transform で拡大・移動する。
// ブラシで塗っている間は、変更した範囲だけを合成し直して描く（1フレームに1回）。
import { h } from '../dom.js';
import { state } from '../state.js';
import { getSetting, oneOf, setSetting } from '../storage.js';
import { BG_COLORS, composePixels, composeRegion, maskOverlayPixels, maskOverlayRegion } from '../compose.js';
import { composeOptions, workImageData } from '../compositor.js';
import { grayFromRGBA } from '../mask.js';
import { BRUSH_SIZES, BrushEngine, DEFAULT_BRUSH_SIZE } from '../mask-brush.js';
import { closeSegmenter } from '../segmenter.js';
import { createCanvas, releaseCanvas } from '../canvas.js';
import { segmented } from './components.js';
import { confirmDialog } from './feedback.js';

const COLOR_KEYS = Object.keys(BG_COLORS);
const COMPARE_DELAY = 180; // ms：これより長く押している間は元の画像を表示
const ZOOM_MIN = 1;
const ZOOM_MAX = 8;
const LOUPE_CSS = 120; // ルーペの直径（CSS px）
const LOUPE_MAG = 2; // ルーペの倍率（今の表示に対して）

function unionRect(a, b) {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function createBackgroundStep(ctx) {
  const { W, H, stage } = ctx;
  let view = 'result'; // 'result' | 'mask'
  let brushOn = false;
  const brush = { mode: 'person', size: DEFAULT_BRUSH_SIZE, hard: false, strength: 1 };

  // ================= パネル（通常） =================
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

  const featherValue = h('output', { class: 'slider-value' });
  const feather = h('input', {
    type: 'range', min: '0', max: '10', step: '1', 'aria-label': '境界のぼかし（px）',
    onInput: () => {
      state.feather = Number(feather.value);
      featherValue.textContent = `${state.feather}px`;
      scheduleFull();
    },
  });

  const viewBtns = [];
  const makeViewBtn = () => {
    const b = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false', onClick: () => setView(view === 'mask' ? 'result' : 'mask') }, ['マスク表示']);
    viewBtns.push(b);
    return b;
  };

  const replaceControls = h('div', { class: 'step-panel' }, [
    h('div', { class: 'slider-row' }, [h('span', { class: 'slider-label' }, ['ぼかし', h('br'), featherValue]), feather, makeViewBtn()]),
    h('p', { class: 'note', text: '自動の切り抜きは髪の毛などの境界が不正確な場合があります。マスク表示で確認し、ブラシで修正してください。長押しで元の画像を表示します。' }),
    h('button', { class: 'btn block', type: 'button', onClick: () => setBrush(true) }, ['ブラシで修正']),
  ]);

  const mainPanel = h('div', { class: 'step-panel' }, [
    modeSeg,
    h('div', { class: 'swatches', role: 'group', 'aria-label': '背景色' }, swatches),
    replaceControls,
    h('button', { class: 'btn primary block large', type: 'button', onClick: () => ctx.next('background') }, ['次へ']),
  ]);

  // ================= パネル（ブラシ） =================
  const brushModeSeg = segmented({
    label: 'ブラシ', hideLabel: true,
    options: [{ value: 'person', label: '人物に戻す' }, { value: 'background', label: '背景にする' }, { value: 'refine', label: '境界をなじませる' }],
    value: brush.mode,
    onChange: (v) => { brush.mode = v; },
  });
  const sizeSeg = segmented({
    label: '太さ', hideLabel: true,
    options: BRUSH_SIZES.map((s) => ({ value: s, label: `${s}` })),
    value: brush.size,
    onChange: (v) => { brush.size = v; },
  });
  const hardSeg = segmented({
    label: '硬さ', hideLabel: true,
    options: [{ value: 'soft', label: 'やわらかい' }, { value: 'hard', label: '硬い' }],
    value: brush.hard ? 'hard' : 'soft',
    onChange: (v) => { brush.hard = v === 'hard'; },
  });
  const strengthSeg = segmented({
    label: '強さ', hideLabel: true,
    options: [{ value: 1, label: '100%' }, { value: 0.5, label: '50%' }],
    value: brush.strength,
    onChange: (v) => { brush.strength = v; },
  });
  const undoBtn = h('button', { class: 'btn small', type: 'button', onClick: undo }, ['↶ 元に戻す']);
  const redoBtn = h('button', { class: 'btn small', type: 'button', onClick: redo }, ['↷ やり直し']);
  const resetBtn = h('button', { class: 'btn small', type: 'button', onClick: resetToAuto }, ['自動の結果に戻す']);

  const brushPanel = h('div', { class: 'step-panel' }, [
    brushModeSeg,
    h('div', { class: 'brush-row' }, [h('span', { class: 'slider-label' }, ['太さ']), sizeSeg]),
    h('div', { class: 'btn-row' }, [hardSeg, strengthSeg]),
    h('div', { class: 'btn-row three' }, [undoBtn, redoBtn, resetBtn]),
    h('div', { class: 'btn-row three' }, [
      makeViewBtn(),
      h('button', { class: 'btn small', type: 'button', onClick: () => { zoom = 1; layout(); } }, ['全体表示']),
      h('button', { class: 'btn small primary', type: 'button', onClick: () => setBrush(false) }, ['完了']),
    ]),
    h('p', { class: 'note', text: '1本指で塗り、2本指で拡大・移動します。' }),
  ]);

  const panel = h('div', { class: 'step-panel' }, [mainPanel, brushPanel]);

  // ================= 表示 =================
  let canvas = null;
  let g = null;
  let out = null; // 表示中の画像（W×H）
  let cursor = null;
  let loupe = null;
  let loupeG = null;
  let ro = null;
  let raf = 0;
  let pendingFull = false;
  let pendingRect = null;
  let comparing = false;
  let compareTimer = 0;
  let fit = 1;
  let zoom = 1;
  let vcx = W / 2;
  let vcy = H / 2;
  let stageW = 1;
  let stageH = 1;
  let engine = null;
  let guide = null;
  let guideWork = null;

  const canEdit = () => state.bg !== 'none' && state.mask !== null;
  const ds = () => fit * zoom; // 作業画像 1px あたりの CSS px

  function syncControls() {
    modeSeg.setValue(state.bg === 'none' ? 'none' : 'replace');
    swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(COLOR_KEYS[i] === state.bg)));
    replaceControls.hidden = !canEdit();
    if (!canEdit()) brushOn = false;
    mainPanel.hidden = brushOn;
    brushPanel.hidden = !brushOn;
    feather.value = String(state.feather);
    featherValue.textContent = `${state.feather}px`;
    for (const b of viewBtns) {
      b.setAttribute('aria-pressed', String(view === 'mask'));
      b.classList.toggle('on', view === 'mask');
    }
    undoBtn.disabled = !state.maskHistory.canUndo;
    redoBtn.disabled = !state.maskHistory.canRedo;
    canvas?.classList.toggle('brushing', brushOn);
  }

  function setView(v) {
    view = v;
    syncControls();
    scheduleFull();
  }

  function setBrush(on) {
    brushOn = on && canEdit();
    if (brushOn) view = 'mask'; // 修正中はマスク表示の方が境界を確かめやすい
    else {
      zoom = 1;
      layout();
    }
    syncControls();
    scheduleFull();
  }

  async function setBg(key) {
    const prev = state.bg;
    state.bg = key;
    if (key !== 'none') setSetting('bgColor', key);
    syncControls();
    scheduleFull();
    // 色を変えてもマスクは作り直さない（合成だけやり直す）
    if (key !== 'none' && !state.mask && prev !== key) await ctx.ensureMask();
    syncControls();
    scheduleFull();
  }

  // ---- 描画 ----
  function scheduleFull() {
    pendingFull = true;
    requestDraw();
  }

  function scheduleRect(r) {
    pendingRect = unionRect(pendingRect, r);
    requestDraw();
  }

  function requestDraw() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      if (pendingFull) drawFull();
      else if (pendingRect) drawRect(pendingRect);
      pendingFull = false;
      pendingRect = null;
    });
  }

  function drawFull() {
    if (!canvas || !state.work) return;
    const src = workImageData();
    if (comparing) {
      g.putImageData(src, 0, 0);
      return;
    }
    if (view === 'mask' && canEdit()) maskOverlayPixels(src.data, out.data, state.mask);
    else composePixels(src.data, out.data, composeOptions(W, H, state.mask));
    g.putImageData(out, 0, 0);
  }

  function drawRect(r) {
    if (!canvas || !state.work || comparing) return;
    const src = workImageData();
    if (view === 'mask' && canEdit()) maskOverlayRegion(src.data, out.data, state.mask, W, r);
    else composeRegion(src.data, out.data, r, composeOptions(W, H, state.mask));
    g.putImageData(out, 0, 0, r.x, r.y, r.w, r.h);
  }

  // ---- 拡大・移動 ----
  function clampView() {
    const visW = stageW / ds();
    const visH = stageH / ds();
    vcx = W <= visW ? W / 2 : Math.min(W - visW / 2, Math.max(visW / 2, vcx));
    vcy = H <= visH ? H / 2 : Math.min(H - visH / 2, Math.max(visH / 2, vcy));
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height || !canvas) return;
    stageW = r.width;
    stageH = r.height;
    const margin = 20;
    fit = Math.max(0.01, Math.min((stageW - margin * 2) / W, (stageH - margin * 2) / H));
    if (zoom === 1) { vcx = W / 2; vcy = H / 2; }
    clampView();
    canvas.style.width = `${W * fit}px`;
    canvas.style.height = `${H * fit}px`;
    applyView();
  }

  function applyView() {
    const tx = stageW / 2 - vcx * ds();
    const ty = stageH / 2 - vcy * ds();
    canvas.style.transform = `translate(${tx}px, ${ty}px) scale(${zoom})`;
  }

  /** ステージ上の点 → 作業画像の座標 */
  function toWork(p) {
    const tx = stageW / 2 - vcx * ds();
    const ty = stageH / 2 - vcy * ds();
    return { x: (p.x - tx) / ds(), y: (p.y - ty) / ds() };
  }

  function zoomAround(scale, px, py, prevX = px, prevY = py) {
    const before = toWork({ x: prevX, y: prevY });
    zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom * scale));
    // 指の下の点が動かないように中心を決める
    vcx = before.x - (px - stageW / 2) / ds();
    vcy = before.y - (py - stageH / 2) / ds();
    clampView();
    applyView();
  }

  // ---- カーソルとルーペ ----
  function showCursor(p) {
    const r = (brush.size / 2) * ds();
    Object.assign(cursor.style, { left: `${p.x - r}px`, top: `${p.y - r}px`, width: `${r * 2}px`, height: `${r * 2}px` });
    cursor.hidden = false;
  }

  function showLoupe(p, wp) {
    // 指と反対側の上の隅に出す（指で隠れないように）
    const right = p.x < stageW / 2;
    loupe.style.left = right ? '' : '8px';
    loupe.style.right = right ? '8px' : '';
    loupe.hidden = false;
    const L = loupe.width;
    const span = LOUPE_CSS / (LOUPE_MAG * ds()); // ルーペに映す範囲（作業画像の px）
    loupeG.fillStyle = '#111';
    loupeG.fillRect(0, 0, L, L);
    loupeG.imageSmoothingEnabled = false;
    loupeG.drawImage(canvas, wp.x - span / 2, wp.y - span / 2, span, span, 0, 0, L, L);
    const br = (brush.size / 2) * (L / span);
    loupeG.lineWidth = Math.max(1, L / 120);
    loupeG.strokeStyle = 'rgba(0,0,0,0.6)';
    loupeG.beginPath();
    loupeG.arc(L / 2, L / 2, br + loupeG.lineWidth, 0, Math.PI * 2);
    loupeG.stroke();
    loupeG.strokeStyle = 'rgba(255,255,255,0.95)';
    loupeG.beginPath();
    loupeG.arc(L / 2, L / 2, br, 0, Math.PI * 2);
    loupeG.stroke();
  }

  function hideBrushUi() {
    if (cursor) cursor.hidden = true;
    if (loupe) loupe.hidden = true;
  }

  // ---- ブラシ ----
  function getEngine() {
    if (guideWork !== state.work) {
      guide = grayFromRGBA(workImageData().data);
      guideWork = state.work;
    }
    if (!engine || engine.mask !== state.mask || engine.guide !== guide) engine = new BrushEngine(state.mask, W, H, guide);
    return engine;
  }

  function maskChanged() {
    state.levels.masked = null; // 自動補正の範囲はマスクから計算し直す
    syncControls();
  }

  function undo() {
    const r = state.maskHistory.undo(state.mask, W);
    if (r) { maskChanged(); scheduleFull(); }
  }

  function redo() {
    const r = state.maskHistory.redo(state.mask, W);
    if (r) { maskChanged(); scheduleFull(); }
  }

  async function resetToAuto() {
    if (!state.autoMask) return;
    const ok = await confirmDialog('手動の修正をすべて破棄して、自動で切り抜いた結果に戻します。よろしいですか？', { ok: '戻す' });
    if (!ok) return;
    state.mask.set(state.autoMask);
    state.maskHistory.clear();
    maskChanged();
    scheduleFull();
  }

  // ---- ポインタ ----
  const pts = new Map();
  let mode = 'idle'; // 'idle' | 'paint' | 'compare' | 'gesture'
  let last = null;

  const local = (e) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const snapshot = () => {
    const [a, b] = [...pts.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pts.size >= 2) return;
    e.preventDefault();
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // 取れなくても動作は続ける
    }
    const p = local(e);
    pts.set(e.pointerId, p);
    if (pts.size === 1) {
      if (brushOn && canEdit()) {
        mode = 'paint';
        const wp = toWork(p);
        const r = getEngine().begin(wp.x, wp.y, brush);
        if (r) scheduleRect(r);
        showCursor(p);
        requestAnimationFrame(() => mode === 'paint' && showLoupe(p, wp));
      } else {
        mode = 'compare';
        clearTimeout(compareTimer);
        compareTimer = setTimeout(() => {
          comparing = true;
          drawFull();
        }, COMPARE_DELAY);
      }
    } else {
      // 2本目の指が触れたら、その筆の描画は取り消して拡大・移動に切り替える
      if (mode === 'paint') {
        const r = engine?.cancel();
        if (r) scheduleRect(r);
        hideBrushUi();
      }
      endCompare();
      mode = 'gesture';
      last = snapshot();
    }
  }

  function onMove(e) {
    if (!pts.has(e.pointerId)) {
      // マウスで塗る前の位置合わせ用に、カーソルだけ表示する
      if (e.pointerType === 'mouse' && brushOn && canEdit() && cursor) showCursor(local(e));
      return;
    }
    const p = local(e);
    pts.set(e.pointerId, p);
    if (mode === 'paint') {
      const wp = toWork(p);
      const r = engine.moveTo(wp.x, wp.y);
      if (r) scheduleRect(r);
      showCursor(p);
      requestAnimationFrame(() => mode === 'paint' && showLoupe(p, wp));
    } else if (mode === 'gesture' && pts.size >= 2) {
      const cur = snapshot();
      zoomAround(cur.dist / last.dist, cur.x, cur.y, last.x, last.y);
      last = cur;
    }
  }

  function onUp(e) {
    if (!pts.delete(e.pointerId)) return;
    if (mode === 'paint' && pts.size === 0) {
      state.maskHistory.push(engine.end());
      maskChanged();
      hideBrushUi();
      if (e.pointerType === 'mouse' && brushOn) showCursor(local(e));
      mode = 'idle';
    } else if (mode === 'compare' && pts.size === 0) {
      endCompare();
      mode = 'idle';
    } else if (mode === 'gesture') {
      if (pts.size >= 2) last = snapshot();
      if (pts.size === 0) mode = 'idle';
      // 1本だけ残っても塗らない（誤って塗られるのを防ぐ）
    }
  }

  function onLeave(e) {
    if (e.pointerType === 'mouse' && pts.size === 0) hideBrushUi();
  }

  function endCompare() {
    clearTimeout(compareTimer);
    if (comparing) {
      comparing = false;
      drawFull();
    }
  }

  function onWheel(e) {
    e.preventDefault();
    const p = local(e);
    zoomAround(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
  }

  function onKey(e) {
    if (!brushOn || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  }

  const preventMenu = (e) => e.preventDefault();
  const listeners = [
    ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp],
    ['pointerleave', onLeave], ['contextmenu', preventMenu],
  ];

  function activate() {
    canvas = createCanvas(W, H);
    canvas.className = 'bg-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '背景のプレビュー。長押しで元の画像を表示');
    g = canvas.getContext('2d');
    out = g.createImageData(W, H);
    cursor = h('div', { class: 'brush-cursor', hidden: true, 'aria-hidden': 'true' });
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    loupe = createCanvas(LOUPE_CSS * dpr, LOUPE_CSS * dpr);
    loupe.className = 'loupe';
    loupe.hidden = true;
    loupe.setAttribute('aria-hidden', 'true');
    loupeG = loupe.getContext('2d');
    stage.append(canvas, cursor, loupe);
    for (const [type, fn] of listeners) stage.addEventListener(type, fn);
    stage.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    zoom = 1;
    syncControls();
    ro = new ResizeObserver(layout);
    ro.observe(stage);
    layout();
    drawFull();
    if (state.bg !== 'none' && !state.mask) {
      ctx.ensureMask().then(() => { syncControls(); scheduleFull(); });
    }
  }

  function deactivate() {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(compareTimer);
    comparing = false;
    pts.clear();
    mode = 'idle';
    if (engine?.stroke) engine.cancel();
    ro?.disconnect();
    for (const [type, fn] of listeners) stage.removeEventListener(type, fn);
    stage.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKey);
    canvas?.remove();
    releaseCanvas(canvas);
    cursor?.remove();
    loupe?.remove();
    releaseCanvas(loupe);
    canvas = g = out = cursor = loupe = loupeG = null;
    engine = null;
    guide = null;
    guideWork = null;
    brushOn = false;
    // 背景のステップを離れたら ImageSegmenter を解放する（次に使うときに作り直す）
    closeSegmenter();
  }

  return { panel, activate, deactivate, refresh: () => { syncControls(); scheduleFull(); } };
}
