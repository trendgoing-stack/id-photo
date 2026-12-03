// カメラの開始・停止・撮影
import { createCanvas, ctx2d, releaseCanvas } from './canvas.js';

export class CameraError extends Error {
  /** @param {'denied'|'notfound'|'busy'|'unsupported'|'unknown'} kind */
  constructor(kind, cause) {
    super(kind);
    this.kind = kind;
    this.cause = cause;
  }
}

function classify(e) {
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError('denied', e);
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError('notfound', e);
    case 'NotReadableError':
    case 'AbortError':
      return new CameraError('busy', e);
    default:
      return new CameraError('unknown', e);
  }
}

/** @param {'user'|'environment'} facing */
export async function openCamera(facing) {
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported');
  const gum = (video) => navigator.mediaDevices.getUserMedia({ audio: false, video });
  try {
    return await gum({ facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } });
  } catch (e) {
    if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') {
      // 解像度の指定をなくして1回だけ再試行
      try {
        return await gum({ facingMode: facing });
      } catch (e2) {
        throw classify(e2);
      }
    }
    throw classify(e);
  }
}

// ホームの「撮影する」のタップの中で getUserMedia を呼び、撮影画面で受け取る
let pending = null;

export function requestCamera(facing) {
  pending = { facing, promise: openCamera(facing) };
  pending.promise.catch(() => {}); // 未処理の拒否の警告を防ぐ（撮影画面で処理する）
}

export function takePendingCamera(facing) {
  const p = pending;
  pending = null;
  if (p && p.facing === facing) return p.promise;
  if (p) p.promise.then(stopStream, () => {});
  return null;
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export async function attachStream(video, stream) {
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // autoplay で再生されることがあるので無視
  }
  if (!video.videoWidth) {
    await new Promise((resolve) => {
      const done = () => resolve();
      video.addEventListener('loadedmetadata', done, { once: true });
      video.addEventListener('resize', done, { once: true });
      setTimeout(done, 3000);
    });
  }
}

export async function countVideoInputs() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput').length;
  } catch {
    return 0;
  }
}

/** 映像のフレームを元の解像度のまま取り出す。mirror が true のときだけ左右反転する。 */
export async function captureFrame(video, mirror) {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) throw new Error('video not ready');
  const c = createCanvas(w, h);
  const ctx = ctx2d(c);
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  const bitmap = await createImageBitmap(c);
  releaseCanvas(c);
  return bitmap;
}
