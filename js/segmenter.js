// MediaPipe ImageSegmenter（selfie_segmenter）で人物の確信度マスクを得る。
// CPU で動かす（iPhone の実測で GPU より速かったため。?ml=gpu で GPU を試せる。GPU で失敗したら CPU で作り直す）。
// 背景のステップを離れたら close() で解放する。
import { ML_BASE, mlUrl } from './ml-cache.js';
import { debugSet } from './debug.js';

// 比較用：?ml=gpu で GPU を先に試す
const PREFER_CPU = new URLSearchParams(location.search).get('ml') !== 'gpu';

let vision = null;
let segmenter = null;
let delegate = null;

export class SegmenterInitError extends Error {}

async function loadVision() {
  if (!vision) vision = await import(mlUrl('vision_bundle.mjs'));
  return vision;
}

async function create(kind) {
  const { FilesetResolver, ImageSegmenter } = await loadVision();
  const fileset = await FilesetResolver.forVisionTasks(new URL('wasm', ML_BASE).href);
  return ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: mlUrl('models/selfie_segmenter.tflite'), delegate: kind },
    runningMode: 'IMAGE',
    outputCategoryMask: false,
    outputConfidenceMasks: true,
  });
}

async function ensure(preferCpu = PREFER_CPU) {
  if (segmenter) return;
  const t0 = performance.now();
  if (!preferCpu) {
    try {
      segmenter = await create('GPU');
      delegate = 'GPU';
    } catch (e) {
      console.warn('GPU での初期化に失敗。CPU で再試行します', e);
    }
  }
  if (!segmenter) {
    try {
      segmenter = await create('CPU');
      delegate = 'CPU';
    } catch (e) {
      throw new SegmenterInitError(e?.message ?? String(e));
    }
  }
  debugSet('segmenter', `${delegate} 初期化 ${Math.round(performance.now() - t0)}ms`);
}

function run(image) {
  const result = segmenter.segment(image);
  const masks = result.confidenceMasks ?? [];
  if (masks.length === 0) throw new Error('confidence mask がありません');
  // selfie_segmenter はラベルが1つ（人物）。2つある場合は後ろが人物
  const m = masks[masks.length - 1];
  const out = { data: m.getAsFloat32Array().slice(), width: m.width, height: m.height };
  for (const mask of masks) mask.close();
  result.close?.();
  return out;
}

/**
 * @param {HTMLCanvasElement} image 作業画像
 * @returns {Promise<{data: Float32Array, width: number, height: number, delegate: string, ms: number}>}
 */
export async function segmentPerson(image) {
  await ensure();
  const t0 = performance.now();
  let out;
  try {
    out = run(image);
  } catch (e) {
    if (delegate !== 'GPU') throw e;
    // GPU で初期化できても推論で失敗することがあるため、CPU で作り直す
    console.warn('GPU での推論に失敗。CPU で再試行します', e);
    closeSegmenter();
    await ensure(true);
    out = run(image);
  }
  const ms = Math.round(performance.now() - t0);
  debugSet('segment', `${delegate} ${out.width}×${out.height} ${ms}ms`);
  return { ...out, delegate, ms };
}

export function closeSegmenter() {
  try {
    segmenter?.close();
  } catch (e) {
    console.warn(e);
  }
  segmenter = null;
}
