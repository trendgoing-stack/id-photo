// セルフタイマーのカウントダウンと電子音（Web Audio API）
let audioCtx = null;

/** タップのイベントの中で呼び、AudioContext を使える状態にする。 */
export function primeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
}

export function beep(freq = 880, duration = 0.09) {
  if (!audioCtx || audioCtx.state !== 'running') return;
  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

/**
 * seconds 秒カウントダウンする。onTick(n) は n = seconds … 1 で呼ばれる。
 * signal が中止されたら AbortError で reject する。
 */
export function countdown(seconds, onTick, signal) {
  return new Promise((resolve, reject) => {
    let n = seconds;
    let timer = 0;
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    const tick = () => {
      if (n <= 0) {
        signal?.removeEventListener('abort', abort);
        resolve();
        return;
      }
      onTick(n);
      n -= 1;
      timer = setTimeout(tick, 1000);
    };
    tick();
  });
}

export function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true });
  });
}
