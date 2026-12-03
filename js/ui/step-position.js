// 調整 ① 位置：移動・拡大・傾き。切り抜き枠は画面に固定し、画像の側を動かす。
import { h } from '../dom.js';
import { state } from '../state.js';
import { applyTransform, centerFor, clampTransform, initialTransform, rotateInv, scaleRange, screenToSource } from '../geometry.js';
import { trackPointers } from '../gestures.js';
import { debugSet } from '../debug.js';
import { SIZE_OPTIONS } from '../exporter.js';

export const QUALITY_RATIO = 0.8;
const TILT_MAX = 10;
const DEG = Math.PI / 180;

/** 切り抜く範囲の元画像の幅（px）が、出力の幅の0.8倍未満なら true。 */
export function isLowResolution(t, W, outputWidth) {
  return t && W / t.k < outputWidth * QUALITY_RATIO;
}

export function createPositionStep(ctx) {
  const { preset, W, H, src, stage } = ctx;
  const iw = src.width;
  const ih = src.height;

  if (!state.transform) state.transform = initialTransform(W, H, iw, ih, src.cropHint);
  let t = clampTransform(state.transform, W, H, iw, ih);
  state.transform = t;

  // ---- パネル ----
  const zoom = h('input', { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': '拡大率', onInput: onZoomInput });
  const tilt = h('input', {
    type: 'range', min: String(-TILT_MAX), max: String(TILT_MAX), step: '0.5', value: '0',
    'aria-label': '傾き（度）', onInput: () => setAngle(Number(tilt.value)),
  });
  const tiltValue = h('output', { class: 'slider-value' });
  const warning = h('p', { class: 'warn', role: 'status', hidden: true }, ['拡大しすぎのため、画質が粗くなる可能性があります']);

  const panel = h('div', { class: 'step-panel' }, [
    h('div', { class: 'slider-row' }, [h('span', { class: 'slider-label' }, ['拡大']), zoom, h('span')]),
    h('div', { class: 'slider-row' }, [
      h('span', { class: 'slider-label' }, ['傾き', h('br'), tiltValue]),
      tilt,
      h('button', { class: 'btn small', type: 'button', onClick: () => setAngle(0) }, ['0に戻す']),
    ]),
    h('p', { class: 'note', text: '頭のてっぺんとあごを2本の線に、顔の中心を縦の線に合わせます。ドラッグで移動、ピンチ（PCはホイール）で拡大・縮小。' }),
    warning,
    h('button', { class: 'btn primary block large', type: 'button', onClick: () => ctx.next('position') }, ['次へ']),
  ]);

  // ---- 表示 ----
  let canvas = null;
  let g = null;
  let frame = { x: 0, y: 0, w: 1, h: 1 };
  let cssW = 1;
  let cssH = 1;
  let raf = 0;
  let ro = null;
  let detach = null;

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height || !canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    cssW = r.width;
    cssH = r.height;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const margin = 20;
    const aspect = W / H;
    const fw = Math.max(10, Math.min(cssW - margin * 2, (cssH - margin * 2) * aspect));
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
    if (!canvas) return;
    const dpr = canvas.width / cssW;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#111';
    g.fillRect(0, 0, cssW, cssH);

    const d = frame.w / W;
    g.save();
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    applyTransform(g, t, frame.x + frame.w / 2, frame.y + frame.h / 2, d);
    g.drawImage(src.preview, 0, 0, iw, ih);
    g.restore();

    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.beginPath();
    g.rect(0, 0, cssW, cssH);
    g.rect(frame.x, frame.y, frame.w, frame.h);
    g.fill('evenodd');

    const { x, y, w, h: fh } = frame;
    const yTop = y + (fh * preset.topMm) / preset.heightMm;
    const yChin = y + (fh * preset.chinMm) / preset.heightMm;
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 2;
    g.strokeRect(x, y, w, fh);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, yTop); g.lineTo(x + w, yTop);
    g.moveTo(x, yChin); g.lineTo(x + w, yChin);
    g.stroke();
    g.setLineDash([5, 5]);
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + fh);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.font = '600 11px system-ui, sans-serif';
    g.textBaseline = 'bottom';
    g.fillText('頭頂', x + 4, yTop - 2);
    g.fillText('あご', x + 4, yChin - 2);
  }

  // ---- 操作 ----
  function commit(next) {
    t = clampTransform(next, W, H, iw, ih);
    state.transform = t;
    updateWarning();
    schedule();
  }

  function updateWarning() {
    warning.hidden = !isLowResolution(t, W, SIZE_OPTIONS.standard.width);
    debugSet('crop', `k=${t.k.toFixed(3)} 切り抜き幅=${Math.round(W / t.k)}px 角度=${(t.angle / DEG).toFixed(1)}°`);
  }

  function syncControls() {
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    zoom.value = kmax > kmin ? String(Math.round((1000 * Math.log(t.k / kmin)) / Math.log(kmax / kmin))) : '0';
    const deg = Math.round((t.angle / DEG) * 2) / 2;
    tilt.value = String(deg);
    tiltValue.textContent = `${deg > 0 ? '+' : ''}${deg.toFixed(1)}°`;
    tilt.setAttribute('aria-valuetext', `${deg}度`);
  }

  function fc() {
    return { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
  }

  function zoomAt(scale, x, y, prevX = x, prevY = y) {
    const d = frame.w / W;
    const p = screenToSource(t, fc(), d, prevX, prevY);
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    const k = Math.min(kmax, Math.max(kmin, t.k * scale));
    const next = { ...t, k };
    Object.assign(next, centerFor(next, fc(), d, p, x, y));
    commit(next);
    syncControls();
  }

  function onZoomInput() {
    const { kmin, kmax } = scaleRange(W, H, iw, ih, t.angle);
    const k = kmin * Math.pow(kmax / kmin, Number(zoom.value) / 1000);
    const c = fc();
    zoomAt(k / t.k, c.x, c.y);
  }

  function setAngle(deg) {
    const angle = Math.max(-TILT_MAX, Math.min(TILT_MAX, deg)) * DEG;
    // 枠の中心を軸に回す。余白ができる場合は clampTransform が倍率を上げる
    commit({ ...t, angle });
    syncControls();
  }

  function onWheel(e) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  }

  function activate() {
    canvas = h('canvas', { class: 'edit-canvas', role: 'img', 'aria-label': '写真の位置合わせ。ドラッグで移動、ピンチで拡大・縮小' });
    g = canvas.getContext('2d');
    stage.append(canvas);
    detach = trackPointers(canvas, {
      onPan(dx, dy) {
        const sc = t.k * (frame.w / W);
        const v = rotateInv(t.angle, dx, dy);
        commit({ ...t, cx: t.cx - v.x / sc, cy: t.cy - v.y / sc });
      },
      onPinch({ scale, x, y, prevX, prevY }) {
        zoomAt(scale, x, y, prevX, prevY);
      },
    });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    ro = new ResizeObserver(layout);
    ro.observe(stage);
    t = clampTransform(state.transform, W, H, iw, ih);
    syncControls();
    updateWarning();
    layout();
  }

  function deactivate() {
    cancelAnimationFrame(raf);
    raf = 0;
    ro?.disconnect();
    detach?.();
    if (canvas) {
      canvas.removeEventListener('wheel', onWheel);
      canvas.remove();
      canvas.width = 0;
      canvas.height = 0;
    }
    canvas = null;
    g = null;
  }

  return { panel, activate, deactivate };
}
