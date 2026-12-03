// 背景処理用データ（MediaPipe の JS・wasm・モデル）の取得と状態。
// 取得したファイルは専用のキャッシュ（idphoto-ml-<版>）に入れる。画像はここに入れない。

export const ML_VERSION = '0.10.35';
export const ML_CACHE = `idphoto-ml-${ML_VERSION}`;
export const ML_BASE = new URL(`../vendor/mediapipe/${ML_VERSION}/`, import.meta.url);

// 同梱したファイルのサイズ（バイト）。vendor を更新したら合わせて更新する。
const FILES = {
  bundle: ['vision_bundle.mjs', 136993],
  model: ['models/selfie_segmenter.tflite', 249537],
  simd: [['wasm/vision_wasm_internal.js', 322044], ['wasm/vision_wasm_internal.wasm', 11153617]],
  nosimd: [['wasm/vision_wasm_nosimd_internal.js', 321847], ['wasm/vision_wasm_nosimd_internal.wasm', 10481398]],
};

// WebAssembly SIMD に対応しているか（MediaPipe の FilesetResolver と同じ判定で、使う wasm を決める）
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
export const SIMD = (() => {
  try {
    return WebAssembly.validate(SIMD_TEST);
  } catch {
    return false;
  }
})();

/** この端末で必要なファイル [相対パス, サイズ] */
export function mlFiles() {
  return [FILES.bundle, FILES.model, ...(SIMD ? FILES.simd : FILES.nosimd)];
}

export const mlUrl = (path) => new URL(path, ML_BASE).href;

export function downloadBytes() {
  return mlFiles().reduce((sum, [, size]) => sum + size, 0);
}

export function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

/** すべてのファイルが ML 用のキャッシュにあるか */
export async function isPrepared() {
  if (!('caches' in self)) return false;
  try {
    if (!(await caches.has(ML_CACHE))) return false;
    const cache = await caches.open(ML_CACHE);
    for (const [path] of mlFiles()) {
      if (!(await cache.match(mlUrl(path)))) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class MlDownloadError extends Error {}

/** ファイルを取得して ML 用のキャッシュに入れる。onProgress(読んだバイト数, 合計) */
export async function prepareMl(onProgress = () => {}) {
  const total = downloadBytes();
  let done = 0;
  const cache = 'caches' in self ? await caches.open(ML_CACHE) : null;
  for (const [path, size] of mlFiles()) {
    const url = mlUrl(path);
    if (cache && (await cache.match(url))) {
      done += size;
      onProgress(done, total);
      continue;
    }
    let res;
    try {
      res = await fetch(url, { cache: 'no-cache' });
    } catch (e) {
      throw new MlDownloadError(e?.message ?? 'network');
    }
    if (!res.ok) throw new MlDownloadError(`HTTP ${res.status}`);
    if (cache) await cache.put(url, res.clone());
    await res.arrayBuffer(); // 読み終えるまで待つ（ブラウザのキャッシュにも載る）
    done += size;
    onProgress(done, total);
  }
}

export async function removeMl() {
  if ('caches' in self) await caches.delete(ML_CACHE);
}
