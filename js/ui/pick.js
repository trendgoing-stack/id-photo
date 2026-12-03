// 連写から選ぶ（#/pick）：3枚のうち1枚を選ぶ。まばたきの確認用に顔のあたりを拡大して見せる。
import { h } from '../dom.js';
import { currentPreset, setSource, state } from '../state.js';
import { goBack, navigate } from '../router.js';
import { ctx2d, releaseCanvas } from '../canvas.js';
import { hideBusy, showBusy, toast } from './feedback.js';

let teardown = null;

/** 撮影時のガイド枠の範囲（少し広め）を、元画像の中に収めて返す。 */
function viewRect(shot, aspect) {
  const { width: iw, height: ih } = shot.bitmap;
  let { x, y, w, h: hh } = shot.cropHint ?? { x: 0, y: 0, w: iw, h: ih };
  const cx = x + w / 2;
  const cy = y + hh / 2;
  w *= 1.15;
  hh = w / aspect;
  if (w > iw) { w = iw; hh = w / aspect; }
  if (hh > ih) { hh = ih; w = hh * aspect; }
  x = Math.min(iw - w, Math.max(0, cx - w / 2));
  y = Math.min(ih - hh, Math.max(0, cy - hh / 2));
  return { x, y, w, h: hh };
}

function drawShot(canvas, shot, aspect, width) {
  const r = viewRect(shot, aspect);
  canvas.width = Math.round(width);
  canvas.height = Math.round(width / aspect);
  ctx2d(canvas).drawImage(shot.bitmap, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
}

function mount(root) {
  const preset = currentPreset();
  const aspect = preset.widthMm / preset.heightMm;
  const shots = state.burst;
  let selected = 0;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  const big = h('canvas', { role: 'img', 'aria-label': '選択中の写真' });
  const thumbs = shots.map((shot, i) => {
    const c = h('canvas', { 'aria-hidden': 'true' });
    drawShot(c, shot, aspect, 120 * dpr);
    return h('button', { class: 'thumb', type: 'button', 'aria-label': `${i + 1}枚目`, 'aria-pressed': 'false', onClick: () => select(i) }, [c]);
  });

  root.append(h('main', { class: 'view pick' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '撮り直す', onClick: () => goBack('/camera') }, ['‹']),
      h('h1', { text: '3枚から選ぶ' }),
      h('span'),
    ]),
    h('div', { class: 'pick-main' }, [big]),
    h('div', { class: 'thumbs' }, thumbs),
    h('p', { class: 'note', text: '目を閉じていない写真を選んでください。タップで大きく表示します。' }),
    h('div', { class: 'actions' }, [
      h('button', { class: 'btn primary large block', type: 'button', onClick: choose }, ['これにする']),
      h('button', { class: 'btn large block', type: 'button', onClick: () => goBack('/camera') }, ['撮り直す']),
    ]),
  ]));

  function select(i) {
    selected = i;
    thumbs.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    drawShot(big, shots[i], aspect, Math.min(600, window.innerWidth * 0.8) * dpr);
    big.style.aspectRatio = `${aspect}`;
  }

  async function choose() {
    const shot = shots[selected];
    showBusy('準備しています…');
    try {
      // 連写の3枚は「戻る」で選び直せるよう残し、選んだ1枚を複製して使う
      const copy = await createImageBitmap(shot.bitmap);
      await setSource(copy, { origin: 'camera', cropHint: shot.cropHint });
      navigate('/edit');
    } catch (e) {
      console.error(e);
      toast('写真の準備に失敗しました。もう一度お試しください。');
    } finally {
      hideBusy();
    }
  }

  select(0);

  teardown = () => {
    releaseCanvas(big);
    for (const b of thumbs) releaseCanvas(b.firstChild);
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const pickView = { mount, unmount };
