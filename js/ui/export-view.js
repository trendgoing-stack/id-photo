// 出力画面（#/export）：データ保存（Web応募用）と印刷用シート
import { h } from '../dom.js';
import { sizeForWidth, sizeLabel } from '../presets.js';
import { currentPreset, state } from '../state.js';
import { goBack } from '../router.js';
import { getSetting, oneOf, setSetting } from '../storage.js';
import { releaseCanvas, resizeImage } from '../canvas.js';
import {
  encodeJpeg, formatKB, photoFileName, printFileName, PRINT_QUALITY, QUALITY_OPTIONS, renderSheet, SIZE_OPTIONS,
} from '../exporter.js';
import { computeLayout, PAPERS } from '../layout.js';
import { renderFinal } from '../compositor.js';
import { debugSet } from '../debug.js';
import { segmented } from './components.js';
import { toast } from './feedback.js';
import { isLowResolution } from './step-position.js';

let teardown = null;

/** 「写真に保存／共有」と「ダウンロード」。画像は事前に作っておき、タップ後に await で生成しない。 */
function saveControls() {
  let file = null;
  let url = null;
  const share = h('button', { class: 'btn primary block large', type: 'button', hidden: true, onClick: onShare }, ['写真に保存／共有']);
  const download = h('a', {
    class: 'btn block large', href: '#', 'aria-disabled': 'true',
    onClick: (e) => { if (download.getAttribute('aria-disabled') === 'true') e.preventDefault(); },
  }, ['ダウンロード']);

  function onShare() {
    if (!file) return;
    // タップのイベントの中で直接呼ぶ
    navigator.share({ files: [file] }).catch((e) => {
      if (e?.name === 'AbortError') return; // 共有の取り消しはエラーにしない
      console.warn(e);
      toast('共有できませんでした。「ダウンロード」から保存してください。');
    });
  }

  return {
    elements: [share, download],
    pending() {
      file = null;
      share.disabled = true;
      download.setAttribute('aria-disabled', 'true');
    },
    /** @returns {string} 画像の object URL */
    set(blob, name) {
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      file = new File([blob], name, { type: 'image/jpeg' });
      let canShare = false;
      try {
        canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      } catch {
        canShare = false;
      }
      share.hidden = !canShare;
      share.disabled = false;
      download.classList.toggle('primary', !canShare);
      download.href = url;
      download.download = name;
      download.setAttribute('aria-disabled', 'false');
      return url;
    },
    dispose() {
      if (url) URL.revokeObjectURL(url);
      url = null;
    },
  };
}

function mount(root) {
  const preset = currentPreset();
  const final = renderFinal();
  let alive = true;
  let mode = getSetting('export.mode', 'data', oneOf('data', 'print'));
  let sizeKey = getSetting('export.size', 'standard', oneOf(...Object.keys(SIZE_OPTIONS)));
  let qualityKey = getSetting('export.quality', 'high', oneOf(...Object.keys(QUALITY_OPTIONS)));
  let paperKey = getSetting('print.paper', 'L', oneOf(...Object.keys(PAPERS)));
  const generated = { data: false, print: false };

  // ---- データ保存 ----
  const dataImg = h('img', { class: 'export-preview', alt: 'データ保存の仕上がり' });
  const dataInfo = h('p', { class: 'export-info', 'aria-live': 'polite' });
  const dataWarn = h('p', { class: 'warn', hidden: true }, ['拡大しすぎのため、画質が粗くなる可能性があります。「標準」を選ぶか、① 位置で縮小してください。']);
  const dataSave = saveControls();
  let dataToken = 0;

  const dataSection = h('section', { class: 'section' }, [
    h('div', { class: 'export-preview-wrap' }, [dataImg]),
    h('div', { class: 'card section' }, [
      segmented({
        label: 'サイズ',
        options: Object.entries(SIZE_OPTIONS).map(([value, o]) => {
          const { w, h: hh } = sizeForWidth(preset, o.width);
          return { value, label: `${o.label}（${w}×${hh}）` };
        }),
        value: sizeKey,
        onChange: (v) => { sizeKey = v; setSetting('export.size', v); generateData(); },
      }),
      segmented({
        label: 'JPEG の品質',
        options: Object.entries(QUALITY_OPTIONS).map(([value, o]) => ({ value, label: o.label })),
        value: qualityKey,
        onChange: (v) => { qualityKey = v; setSetting('export.quality', v); generateData(); },
      }),
      dataInfo,
      dataWarn,
      ...dataSave.elements,
      h('p', { class: 'note', text: '応募サイトによって、ファイル形式・容量・ピクセル数の制限が違います。提出先の規定を確認してください。' }),
    ]),
  ]);

  async function generateData() {
    const my = ++dataToken;
    dataInfo.textContent = '作成中…';
    dataSave.pending();
    const width = SIZE_OPTIONS[sizeKey].width;
    dataWarn.hidden = !isLowResolution(state.transform, final.width, width);
    const { w, h: hh } = sizeForWidth(preset, width);
    const canvas = resizeImage(final, final.width, final.height, w, hh);
    try {
      const t0 = performance.now();
      const blob = await encodeJpeg(canvas, QUALITY_OPTIONS[qualityKey].q);
      if (my !== dataToken || !alive) return;
      dataImg.src = dataSave.set(blob, photoFileName(preset));
      dataInfo.textContent = `${w}×${hh} px・${formatKB(blob.size)}`;
      debugSet('export', `${w}×${hh} q=${QUALITY_OPTIONS[qualityKey].q} ${blob.size}B ${Math.round(performance.now() - t0)}ms`);
    } catch (e) {
      console.error(e);
      if (my === dataToken) dataInfo.textContent = '画像の作成に失敗しました。';
    } finally {
      releaseCanvas(canvas);
    }
  }

  // ---- 印刷用シート ----
  const printImg = h('img', { class: 'export-preview sheet', alt: '印刷用シートのプレビュー' });
  const printInfo = h('p', { class: 'export-info', 'aria-live': 'polite' });
  const printSave = saveControls();
  let printToken = 0;

  const printSection = h('section', { class: 'section' }, [
    h('div', { class: 'export-preview-wrap' }, [printImg]),
    h('div', { class: 'card section' }, [
      segmented({
        label: '用紙',
        options: Object.values(PAPERS).map((p) => ({ value: p.id, label: `${p.label}（${p.w}×${p.h}mm）` })),
        value: paperKey,
        onChange: (v) => { paperKey = v; setSetting('print.paper', v); generatePrint(); },
      }),
      printInfo,
      ...printSave.elements,
      h('p', { class: 'note', text: 'コンビニのネットプリントで用紙サイズ「L判（または2L判）」を選んでください。フチなし・トリミングが選べる場合は、切り取られない設定にします。印刷後は定規で写真の寸法を確かめてください。' }),
    ]),
  ]);

  async function generatePrint() {
    const my = ++printToken;
    printInfo.textContent = '作成中…';
    printSave.pending();
    const layout = computeLayout(PAPERS[paperKey], preset);
    let canvas = null;
    try {
      const t0 = performance.now();
      canvas = renderSheet(final, layout);
      const blob = await encodeJpeg(canvas, PRINT_QUALITY);
      if (my !== printToken || !alive) return;
      printImg.src = printSave.set(blob, printFileName(paperKey, preset));
      const orient = layout.orientation === 'landscape' ? '横置き' : '縦置き';
      printInfo.textContent = `${layout.count}枚・${orient}・${layout.widthPx}×${layout.heightPx} px・${formatKB(blob.size)}`;
      debugSet('print', `${paperKey} ${layout.count}枚 ${orient} ${Math.round(performance.now() - t0)}ms`);
    } catch (e) {
      console.error(e);
      if (my === printToken) printInfo.textContent = '画像の作成に失敗しました。';
    } finally {
      releaseCanvas(canvas);
    }
  }

  // ---- 画面 ----
  function showMode(m) {
    mode = m;
    setSetting('export.mode', m);
    dataSection.hidden = m !== 'data';
    printSection.hidden = m !== 'print';
    if (!generated[m]) {
      generated[m] = true;
      if (m === 'data') generateData();
      else generatePrint();
    }
  }

  root.append(h('main', { class: 'view export' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack('/edit') }, ['‹']),
      h('h1', { text: `出力（${sizeLabel(preset)}）` }),
      h('span'),
    ]),
    segmented({
      label: '出力の種類',
      hideLabel: true,
      options: [{ value: 'data', label: 'データ保存' }, { value: 'print', label: '印刷用シート' }],
      value: mode,
      onChange: showMode,
    }),
    dataSection,
    printSection,
    h('section', { class: 'card notes' }, [
      h('h2', { text: '提出の前に' }),
      h('ul', null, [
        h('li', { text: '証明写真の一般的な条件：3か月以内に撮影、正面、無帽、無地の背景、過度な加工をしないこと。提出先の規定を優先してください。' }),
        h('li', { text: '提出先によっては、背景の加工が認められない場合があります。' }),
      ]),
    ]),
  ]));

  showMode(mode);

  teardown = () => {
    alive = false;
    dataSave.dispose();
    printSave.dispose();
    releaseCanvas(final);
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const exportView = { mount, unmount };
