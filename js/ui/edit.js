// 調整画面（#/edit）。フェーズ1は ① 位置（移動・拡大）のみ。
import { h } from '../dom.js';
import { workSize } from '../presets.js';
import { currentPreset, setWork, state } from '../state.js';
import { goBack, navigate } from '../router.js';
import { applyTransform, centerFor, clampTransform, initialTransform, renderWork, rotateInv, scaleRange, screenToSource } from '../geometry.js';
import { trackPointers } from '../gestures.js';
import { debugSet } from '../debug.js';
import { hideBusy, nextFrame, showBusy, toast } from './feedback.js';

let teardown = null;

function mount(root) {
  const preset = currentPreset();
  const { w: W, h: H } = workSize(preset);
  const src = state.source;
  const iw = src.width;
  const ih = src.height;

  if (!state.transform) state.transform = initialTransform(W, H, iw, ih, src.cropHint);
  let t = clampTransform(state.transform, W, H, iw, ih);

  const canvas = h('canvas', { class: 'edit-canvas', role: 'img', 'aria-label': '写真の位置合わせ。ドラッグで移動、ピンチで拡大・縮小' });
  const stage = h('div', { class: 'edit-stage' }, [canvas]);
  const ctx = canvas.getContext('2d');

  const zoom = h('input', { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': '拡大率', onInput: onZoomInput });

  const steps = h('nav', { class: 'steps', 'aria-label': '調整のステップ' }, [
    h('button', { class: 'step', type: 'button', 'aria-current': 'step' }, ['① 位置']),
    h('button', { class: 'step', type: 'button', disabled: true }, ['② 背景']),
    h('button', { class: 'step', type: 'button', disabled: true }, ['③ 色']),
  ]);

  root.append(h('main', { class: 'view edit' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack('/') }, ['‹']),
      steps,
      h('span'),
    ]),
    stage,
    h('div', { class: 'panel' }, [
      h('label', { class: 'field' }, [h('span', { class: 'field-label' }, ['拡大・縮小']), zoom]),
      h('p', { class: 'note', text: '頭のてっぺんとあごを2本の線に、顔の中心を縦の線に合わせてください。ドラッグで移動、ピンチ（PCはホイール）で拡大・縮小できます。' }),
      h('button', { class: 'btn primary block large', type: 'button', onClick: onNext }, ['次へ']),
    ]),
  ]));

  // ---- 表示 ----
  let frame = { x: 0, y: 0, w: 1, h: 1 };
  let cssW = 1;
  let cssH = 1;
  let raf = 0;

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    cssW = r.width;
    cssH = r.height;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const margin = 20;
    const aspect = W / H;
    const fw = Math.min(cssW - margin * 2, (cssH - margin * 2) * aspect);
    const fh = fw / aspect;
    frame = { x: (cssW - fw) / 2, y: (cssH - fh) / 2, w: fw, h: fh };
    draw();
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  }

  function draw() {
    const dpr = canvas.width / cssW;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, cssW, cssH);

    const d = frame.w / W;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    applyTransform(ctx, t, frame.x + frame.w / 2, frame.y + frame.h / 2, d);
    ctx.drawImage(src.preview, 0, 0, iw, ih);
    ctx.restore();

    // 枠の外を暗くする
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.rect(0, 0, cssW, cssH);
    ctx.rect(frame.x, frame.y, frame.w, frame.h);
    ctx.fill('evenodd');

    // 枠とガイド線
    const { x, y, w, h: fh } = frame;
    const yTop = y + (fh * preset.topMm) / preset.heightMm;
    const yChin = y + (fh * preset.chinMm) / preset.heightMm;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, fh);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, yTop); ctx.lineTo(x + w, yTop);
    ctx.moveTo(x, yChin); ctx.lineTo(x + w, yChin);
    ctx.stroke();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + fh);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.fillText('頭頂', x + 4, yTop - 2);
    ctx.fillText('あご', x + 4, yChin - 2);
  }

  // ---- 操作 ----
  function commit(next) {
    t = clampTransform(next, W, H, iw, ih);
    state.transform = t;
    schedule();
  }

  function syncZoom() {
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    zoom.value = kmax > kmin ? String(Math.round((1000 * Math.log(t.k / kmin)) / Math.log(kmax / kmin))) : '0';
    debugSet('zoom', `k=${t.k.toFixed(3)} 切り抜き幅=${Math.round(W / t.k)}px`);
  }

  function zoomAt(scale, x, y, prevX = x, prevY = y) {
    const d = frame.w / W;
    const fc = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
    const p = screenToSource(t, fc, d, prevX, prevY);
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    const k = Math.min(kmax, Math.max(kmin, t.k * scale));
    const next = { ...t, k };
    Object.assign(next, centerFor(next, fc, d, p, x, y));
    commit(next);
    syncZoom();
  }

  function onZoomInput() {
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    const k = kmin * Math.pow(kmax / kmin, Number(zoom.value) / 1000);
    zoomAt(k / t.k, frame.x + frame.w / 2, frame.y + frame.h / 2);
  }

  const detach = trackPointers(canvas, {
    onPan(dx, dy) {
      const sc = t.k * (frame.w / W);
      const v = rotateInv(t.angle, dx, dy);
      commit({ ...t, cx: t.cx - v.x / sc, cy: t.cy - v.y / sc });
    },
    onPinch({ scale, x, y, prevX, prevY }) {
      zoomAt(scale, x, y, prevX, prevY);
    },
  });

  function onWheel(e) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }
  canvas.addEventListener('wheel', onWheel, { passive: false });

  async function onNext() {
    showBusy('切り抜いています…');
    await nextFrame();
    try {
      const t0 = performance.now();
      setWork(renderWork(src.bitmap, t, W, H));
      debugSet('work', `${W}×${H} ${Math.round(performance.now() - t0)}ms`);
      navigate('/export');
    } catch (e) {
      console.error(e);
      toast('画像の作成に失敗しました。もう一度お試しください。');
    } finally {
      hideBusy();
    }
  }

  const ro = new ResizeObserver(layout);
  ro.observe(stage);
  syncZoom();
  layout();
  debugSet('source', `${iw}×${ih} (${src.origin})`);

  teardown = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    detach();
    canvas.removeEventListener('wheel', onWheel);
    canvas.width = 0;
    canvas.height = 0;
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const editView = { mount, unmount };
