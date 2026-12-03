// 調整画面（#/edit）。① 位置 → ② 背景 → ③ 色 のステップを切り替える枠組み。
import { h } from '../dom.js';
import { workSize } from '../presets.js';
import { currentPreset, setWork, state, transformKey } from '../state.js';
import { goBack, navigate } from '../router.js';
import { renderWork } from '../geometry.js';
import { debugSet } from '../debug.js';
import { hideBusy, nextFrame, showBusy, toast } from './feedback.js';
import { createPositionStep } from './step-position.js';
import { createColorStep } from './step-color.js';

let teardown = null;

const STEP_LABELS = { position: '① 位置', background: '② 背景', color: '③ 色' };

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

  /** ① の変換から作業画像を作る（変換が変わっていなければ作り直さない）。 */
  async function ensureWork() {
    const key = transformKey(state.transform);
    if (state.work && state.workKey === key) return true;
    showBusy('切り抜いています…');
    await nextFrame();
    try {
      const t0 = performance.now();
      setWork(renderWork(src.bitmap, state.transform, W, H), key);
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

  const ctx = {
    preset, W, H, src, stage,
    /** そのステップの「次へ」 */
    async next(from) {
      if (from === 'position') {
        // ② 背景はフェーズ3で追加するまで、① の次は ③ に進む
        await go('color');
      } else if (await ensureWork()) {
        navigate('/export');
      }
    },
  };

  const steps = {
    position: createPositionStep(ctx),
    color: createColorStep(ctx),
  };
  let active = null;
  let activeName = null;

  function updateTabs() {
    for (const [name, btn] of Object.entries(tabs)) {
      const available = name === 'position' || (steps[name] && state.work !== null);
      btn.disabled = !available;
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
  }

  go(steps[state.editStep] && (state.editStep === 'position' || state.work) ? state.editStep : 'position');
  debugSet('source', `${src.width}×${src.height} (${src.origin})`);

  teardown = () => {
    active?.deactivate();
    for (const s of Object.values(steps)) s.destroy?.();
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const editView = { mount, unmount };
