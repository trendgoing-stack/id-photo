// 撮影画面（#/camera）
import { h, svg } from '../dom.js';
import { getSetting, isBool, oneOf, setSetting } from '../storage.js';
import { clearBurst, currentPreset, setBurst, setSource } from '../state.js';
import { goBack, navigate } from '../router.js';
import { attachStream, captureFrame, countVideoInputs, openCamera, stopStream, takePendingCamera } from '../camera.js';
import { beep, countdown, primeAudio, wait } from '../timer.js';
import { debugSet } from '../debug.js';
import { segmented } from './components.js';
import { pickPhoto } from './pick-photo.js';
import { toast } from './feedback.js';

const TIMER_VALUES = [0, 3, 5, 10];
const TIMER_DEFAULT = { user: 5, environment: 0 };
const BURST_COUNT = 3;
const BURST_INTERVAL = 700; // ms

const timerKey = (facing) => `timer.${facing}`;
const loadTimer = (facing) => getSetting(timerKey(facing), TIMER_DEFAULT[facing], oneOf(...TIMER_VALUES));

let teardown = null;

function buildGuide(p) {
  const { widthMm: w, heightMm: hh, topMm, chinMm } = p;
  const ry = (chinMm - topMm) / 2;
  return svg('svg', { viewBox: `0 0 ${w} ${hh}`, 'aria-hidden': 'true' }, [
    svg('line', { class: 'guide-line', x1: 0, x2: w, y1: topMm, y2: topMm }),
    svg('line', { class: 'guide-line', x1: 0, x2: w, y1: chinMm, y2: chinMm }),
    svg('line', { class: 'guide-center', x1: w / 2, x2: w / 2, y1: 0, y2: hh }),
    svg('ellipse', { class: 'guide-face', cx: w / 2, cy: topMm + ry, rx: ry * 0.72, ry }),
    svg('text', { class: 'guide-label', x: 0.8, y: topMm - 0.8, text: '頭頂' }),
    svg('text', { class: 'guide-label', x: 0.8, y: chinMm - 0.8, text: 'あご' }),
  ]);
}

function mount(root) {
  const preset = currentPreset();
  let facing = 'user';
  let stream = null;
  let startToken = 0;
  let mounted = true;
  let abortCtl = null;
  let capturing = false;
  let frameRect = null;
  let timerSec = loadTimer(facing);
  let soundOn = getSetting('beep', true, isBool);
  const mirrorSave = getSetting('mirrorSave', false, isBool);

  const video = h('video', { class: 'cam-video', playsinline: true, muted: true, autoplay: true, 'aria-label': 'カメラの映像' });
  video.muted = true;
  video.playsInline = true;

  const guide = h('div', { class: 'cam-guide' }, [buildGuide(preset)]);
  const count = h('div', { class: 'cam-count', 'aria-live': 'assertive', hidden: true });
  const flash = h('div', { class: 'cam-flash' });
  const msg = h('div', { class: 'cam-msg', role: 'alert', hidden: true });
  const rotate = h('div', { class: 'cam-rotate' }, ['縦向きで撮影してください']);
  const stage = h('div', { class: 'cam-stage' }, [video, guide, count, flash, msg, rotate]);

  const soundBtn = h('button', { class: 'cam-pill', type: 'button', onClick: toggleSound });
  const topBar = h('div', { class: 'cam-top' }, [
    h('button', { class: 'cam-pill', type: 'button', onClick: () => goBack('/') }, ['‹ 戻る']),
    soundBtn,
  ]);

  const timerSeg = segmented({
    label: 'セルフタイマー',
    hideLabel: true,
    className: 'cam-timer',
    options: TIMER_VALUES.map((v) => ({ value: v, label: v === 0 ? 'なし' : `${v}秒` })),
    value: timerSec,
    onChange: (v) => {
      timerSec = v;
      setSetting(timerKey(facing), v);
    },
  });
  timerSeg.classList.add('cam-timer');

  const resLabel = h('span', { class: 'cam-res', 'aria-hidden': 'true' });
  const shutter = h('button', { class: 'shutter', type: 'button', 'aria-label': '撮影', onClick: onShutter, disabled: true });
  const switchBtn = h('button', { class: 'cam-pill cam-switch', type: 'button', onClick: switchCamera, hidden: true }, ['⇄ 切替']);
  const bottomBar = h('div', { class: 'cam-bottom' }, [
    timerSeg,
    h('div', { class: 'cam-row' }, [resLabel, shutter, switchBtn]),
  ]);

  root.append(h('main', { class: 'view camera' }, [stage, topBar, bottomBar]));
  updateSoundBtn();

  function updateSoundBtn() {
    soundBtn.textContent = soundOn ? '♪ 音 オン' : '♪ 音 オフ';
    soundBtn.setAttribute('aria-pressed', String(soundOn));
  }

  function toggleSound() {
    soundOn = !soundOn;
    setSetting('beep', soundOn);
    updateSoundBtn();
  }

  function layout() {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const topH = topBar.getBoundingClientRect().bottom - r.top;
    const botH = r.bottom - bottomBar.getBoundingClientRect().top;
    const availW = r.width;
    const availH = Math.max(100, r.height - topH - botH - 16);
    const aspect = preset.widthMm / preset.heightMm;
    const fw = Math.min(availW * 0.84, availH * aspect);
    const fh = fw / aspect;
    const fx = (r.width - fw) / 2;
    const fy = topH + 8 + (availH - fh) / 2;
    Object.assign(guide.style, { left: `${fx}px`, top: `${fy}px`, width: `${fw}px`, height: `${fh}px` });
    frameRect = { x: fx, y: fy, w: fw, h: fh, sw: r.width, sh: r.height };
  }

  /** ガイド枠を、保存する画像の座標に変換する（調整画面の初期位置に使う）。 */
  function cropHint() {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!frameRect || !vw || !vh) return null;
    const { x, y, w, h: fh, sw, sh } = frameRect;
    const sc = Math.max(sw / vw, sh / vh); // object-fit: cover
    const ox = (sw - vw * sc) / 2;
    const oy = (sh - vh * sc) / 2;
    let hx = (x - ox) / sc;
    const hy = (y - oy) / sc;
    const hw = w / sc;
    const hh = fh / sc;
    const displayMirrored = facing === 'user';
    const savedMirrored = facing === 'user' && mirrorSave;
    if (displayMirrored !== savedMirrored) hx = vw - hx - hw;
    return { x: hx, y: hy, w: hw, h: hh };
  }

  function showMessage(text, buttons = []) {
    if (!text) {
      msg.hidden = true;
      msg.replaceChildren();
      return;
    }
    msg.replaceChildren(h('p', { text }), ...buttons);
    msg.hidden = false;
  }

  function showError(err) {
    const kind = err?.kind ?? 'unknown';
    const pickBtn = h('button', { class: 'btn primary block', type: 'button', onClick: pickPhoto }, ['写真を選ぶ']);
    const retryBtn = h('button', { class: 'btn block', type: 'button', onClick: () => start() }, ['再試行']);
    if (kind === 'denied') {
      showMessage('カメラの使用が許可されていません。Safari の場合は、アドレスバーの「ぁあ」メニュー →「Webサイトの設定」→「カメラ」で「許可」を選んでから、「再試行」を押してください。カメラを使わずに、写真を選んで作ることもできます。', [pickBtn, retryBtn]);
    } else if (kind === 'notfound') {
      showMessage('カメラを起動できませんでした。「写真を選ぶ」から、撮影済みの写真で作ることができます。', [pickBtn, retryBtn]);
    } else if (kind === 'busy') {
      showMessage('他のアプリがカメラを使用中の可能性があります。他のアプリを閉じてから「再試行」を押してください。', [retryBtn, pickBtn]);
    } else if (kind === 'unsupported') {
      showMessage('このブラウザではカメラを使えません（HTTPS での接続が必要です）。「写真を選ぶ」から作ることができます。', [pickBtn]);
    } else {
      showMessage('カメラを起動できませんでした。', [retryBtn, pickBtn]);
    }
    console.warn('camera error', err?.cause ?? err);
  }

  async function start(initialPromise = null) {
    const token = ++startToken;
    stopCurrent();
    showMessage(null);
    shutter.disabled = true;
    try {
      const s = await (initialPromise ?? openCamera(facing));
      if (token !== startToken || !mounted || document.hidden) {
        stopStream(s);
        return;
      }
      stream = s;
      video.classList.toggle('mirror', facing === 'user');
      await attachStream(video, s);
      if (token !== startToken) return;
      layout();
      shutter.disabled = false;
      const res = `${video.videoWidth}×${video.videoHeight}`;
      resLabel.textContent = res;
      const settings = s.getVideoTracks()[0]?.getSettings?.() ?? {};
      debugSet('camera', `${facing} ${res} (settings ${settings.width ?? '?'}×${settings.height ?? '?'})`);
      if (switchBtn.hidden) switchBtn.hidden = (await countVideoInputs()) < 2;
    } catch (e) {
      if (token !== startToken || !mounted) return;
      showError(e);
    }
  }

  function stopCurrent() {
    stopStream(stream);
    stream = null;
    video.srcObject = null;
  }

  function cancelCountdown() {
    abortCtl?.abort();
    abortCtl = null;
  }

  async function switchCamera() {
    if (capturing) return;
    cancelCountdown();
    facing = facing === 'user' ? 'environment' : 'user';
    timerSec = loadTimer(facing);
    timerSeg.setValue(timerSec);
    await start();
  }

  function doFlash() {
    flash.classList.remove('on');
    void flash.offsetWidth;
    flash.classList.add('on');
  }

  async function onShutter() {
    if (abortCtl) {
      cancelCountdown(); // カウントダウン中のタップは中止
      return;
    }
    if (capturing || !stream) return;
    if (soundOn) primeAudio();
    abortCtl = new AbortController();
    const { signal } = abortCtl;
    try {
      if (timerSec > 0) {
        shutter.classList.add('counting');
        shutter.setAttribute('aria-label', '中止');
        shutter.textContent = '中止';
        count.hidden = false;
        await countdown(timerSec, (n) => {
          count.textContent = String(n);
          if (soundOn) beep(880);
        }, signal);
      }
      count.hidden = true;
      capturing = true;
      const mirror = facing === 'user' && mirrorSave;
      const burst = timerSec >= 1 && getSetting('burst', true, isBool);
      const shots = [];
      try {
        const t0 = performance.now();
        for (let i = 0; i < (burst ? BURST_COUNT : 1); i++) {
          if (i > 0) await wait(Math.max(0, t0 + BURST_INTERVAL * i - performance.now()), signal);
          if (soundOn) beep(1320, 0.15);
          const hint = cropHint();
          shots.push({ bitmap: await captureFrame(video, mirror), cropHint: hint });
          doFlash();
        }
      } catch (e) {
        shots.forEach((s) => s.bitmap.close?.());
        throw e;
      }
      await new Promise((r) => setTimeout(r, 150)); // 白く光らせてから遷移
      if (burst) {
        setBurst(shots);
        if (mounted) navigate('/pick');
      } else {
        clearBurst();
        await setSource(shots[0].bitmap, { origin: 'camera', cropHint: shots[0].cropHint });
        if (mounted) navigate('/edit');
      }
    } catch (e) {
      if (e?.name !== 'AbortError') {
        console.error(e);
        toast('撮影に失敗しました。もう一度お試しください。');
      }
    } finally {
      abortCtl = null;
      capturing = false;
      count.hidden = true;
      shutter.classList.remove('counting');
      shutter.setAttribute('aria-label', '撮影');
      shutter.textContent = '';
    }
  }

  function onVisibility() {
    if (document.hidden) {
      cancelCountdown();
      startToken++;
      stopCurrent();
      shutter.disabled = true;
    } else if (mounted && !stream) {
      start();
    }
  }

  const ro = new ResizeObserver(layout);
  ro.observe(stage);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', stopCurrent);

  teardown = () => {
    mounted = false;
    startToken++;
    cancelCountdown();
    stopCurrent();
    ro.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', stopCurrent);
  };

  layout();
  start(takePendingCamera(facing));
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const cameraView = { mount, unmount };
