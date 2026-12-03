// 調整画面（#/edit）。① 位置 → ② 背景 → ③ 色 のステップを切り替える枠組み。
import { h } from '../dom.js';
import { workSize } from '../presets.js';
import { currentPreset, setMask, setWork, state, transformKey } from '../state.js';
import { goBack, navigate } from '../router.js';
import { renderWork } from '../geometry.js';
import { confidenceToMask, grayFromRGBA, guidedFilter, personRatio } from '../mask.js';
import { downloadBytes, formatMB, isPrepared, MlDownloadError, prepareMl } from '../ml-cache.js';
import { closeSegmenter, segmentPerson, SegmenterInitError } from '../segmenter.js';
import { workImageData } from '../compositor.js';
import { debugSet } from '../debug.js';
import { confirmDialog, hideBusy, nextFrame, showBusy, toast } from './feedback.js';
import { createPositionStep } from './step-position.js';
import { createBackgroundStep } from './step-background.js';
import { createColorStep } from './step-color.js';

let teardown = null;

const STEP_LABELS = { position: '① 位置', background: '② 背景', color: '③ 色' };
const GUIDED_RADIUS = 8;
const GUIDED_EPS = 0.001;
const MIN_PERSON_RATIO = 0.01;

function failureMessage(e) {
  if (e instanceof MlDownloadError) return '背景処理用のデータを取得できませんでした。通信できる場所で再度お試しください。';
  const text = `${e?.name ?? ''} ${e?.message ?? ''}`;
  if (e instanceof RangeError || /memory|allocation|OOM/i.test(text)) {
    return 'メモリが不足したため、背景を処理できませんでした。ほかのアプリやタブを閉じてから再度お試しください。';
  }
  if (e instanceof SegmenterInitError) return '背景処理を開始できませんでした。この端末やブラウザでは使えない可能性があります。';
  return '背景を処理できませんでした。もう一度お試しください。';
}

function mount(root) {
  const preset = currentPreset();
  const { w: W, h: H } = workSize(preset);
  const src = state.source;

  const stage = h('div', { class: 'edit-stage' });
  const panel = h('div', { class: 'panel' });
  const tabs = {};
  for (const [name, label] of Object.entries(STEP_LABELS)) {
    tabs[name] = h('button', { class: 'step', type: 'button', onClick: () => go(name) }, [label]);
  }

  root.append(h('main', { class: 'view edit' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack('/') }, ['‹']),
      h('nav', { class: 'steps', 'aria-label': '調整のステップ' }, Object.values(tabs)),
      h('span'),
    ]),
    stage,
    panel,
  ]));

  /**
   * ① の変換から作業画像を作る（変換が変わっていなければ作り直さない）。
   * マスクを作った後に変換を変えていた場合は確認し、キャンセルなら変換を元に戻す。
   */
  async function ensureWork() {
    const key = transformKey(state.transform);
    if (state.work && state.workKey === key) return true;
    if (state.work && state.mask) {
      const ok = await confirmDialog('背景の修正がリセットされます。続けますか？', { ok: '続ける' });
      if (!ok) {
        state.transform = { ...state.workTransform };
        return true;
      }
    }
    showBusy('切り抜いています…');
    await nextFrame();
    try {
      const t0 = performance.now();
      // マスクと修正の履歴は破棄し、背景色の選択は残す（setWork → clearWork）
      setWork(renderWork(src.bitmap, state.transform, W, H), state.transform);
      debugSet('work', `${W}×${H} ${Math.round(performance.now() - t0)}ms`);
      return true;
    } catch (e) {
      console.error(e);
      toast('画像の作成に失敗しました。もう一度お試しください。');
      return false;
    } finally {
      hideBusy();
    }
  }

  let maskJob = null;

  /** 背景の色が選ばれていてマスクがなければ作る。失敗したら背景を「なし」に戻す。 */
  function ensureMask() {
    if (state.bg === 'none' || state.mask || !state.work) return Promise.resolve(true);
    if (!maskJob) maskJob = generateMask().finally(() => { maskJob = null; });
    return maskJob;
  }

  async function generateMask() {
    try {
      if (!(await isPrepared())) {
        const ok = await confirmDialog(`背景処理用のデータ（約${formatMB(downloadBytes())}）をダウンロードします。取得後はオフラインでも使えます。よろしいですか？`, { ok: 'ダウンロード' });
        if (!ok) {
          state.bg = 'none';
          return false;
        }
        showBusy('背景処理用のデータをダウンロードしています…');
        await prepareMl((done, total) => showBusy(`背景処理用のデータをダウンロードしています… ${Math.floor((done / total) * 100)}%`));
      }
      showBusy('人物を切り抜いています…');
      await nextFrame();
      const t0 = performance.now();
      const seg = await segmentPerson(state.work);
      const t1 = performance.now();
      const mask = confidenceToMask(seg.data, seg.width, seg.height, W, H);
      const guide = grayFromRGBA(workImageData().data);
      guidedFilter(guide, mask, W, H, GUIDED_RADIUS, GUIDED_EPS);
      const t2 = performance.now();
      const ratio = personRatio(mask);
      debugSet('mask', `推論 ${Math.round(t1 - t0)}ms／補間＋ガイデッド ${Math.round(t2 - t1)}ms／人物 ${(ratio * 100).toFixed(1)}%`);
      if (ratio < MIN_PERSON_RATIO) {
        setMask(new Uint8Array(W * H), { auto: true });
        toast('人物を検出できませんでした。手動で塗ってください。', { duration: 6000 });
      } else {
        setMask(mask, { auto: true });
      }
      return true;
    } catch (e) {
      console.error(e);
      state.bg = 'none';
      toast(failureMessage(e), { duration: 6000 });
      return false;
    } finally {
      hideBusy();
      if (state.editStep !== 'background') closeSegmenter();
      steps.background.refresh();
    }
  }

  const ctx = {
    preset, W, H, src, stage, ensureMask,
    /** そのステップの「次へ」 */
    async next(from) {
      if (from === 'position') {
        await go('background');
      } else if ((await ensureWork()) && (await ensureMask())) {
        navigate('/export');
      }
    },
  };

  const steps = {
    position: createPositionStep(ctx),
    background: createBackgroundStep(ctx),
    color: createColorStep(ctx),
  };
  let active = null;
  let activeName = null;

  function updateTabs() {
    for (const [name, btn] of Object.entries(tabs)) {
      btn.disabled = !(name === 'position' || state.work !== null);
      if (name === activeName) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    }
  }

  async function go(name) {
    if (!steps[name] || name === activeName) return;
    if (name !== 'position' && !(await ensureWork())) return;
    active?.deactivate();
    active = steps[name];
    activeName = name;
    state.editStep = name;
    panel.replaceChildren(active.panel);
    active.activate();
    updateTabs();
    if (name === 'color' && state.bg !== 'none' && !state.mask) {
      await ensureMask();
      active?.refresh?.();
    }
  }

  go(state.editStep === 'position' || state.work ? state.editStep : 'position');
  debugSet('source', `${src.width}×${src.height} (${src.origin})`);

  teardown = () => {
    active?.deactivate();
    closeSegmenter();
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const editView = { mount, unmount };
