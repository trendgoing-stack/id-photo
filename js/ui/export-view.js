// 出力画面（#/export）。フェーズ1はデータ保存（ダウンロード）のみ。
import { h } from '../dom.js';
import { sizeForWidth, sizeLabel } from '../presets.js';
import { currentPreset, state } from '../state.js';
import { goBack } from '../router.js';
import { getSetting, oneOf, setSetting } from '../storage.js';
import { releaseCanvas, resizeImage } from '../canvas.js';
import { encodeJpeg, formatKB, photoFileName, QUALITY_OPTIONS, SIZE_OPTIONS } from '../exporter.js';
import { debugSet } from '../debug.js';
import { segmented } from './components.js';

let teardown = null;

function mount(root) {
  const preset = currentPreset();
  const work = state.work;
  let sizeKey = getSetting('export.size', 'standard', oneOf(...Object.keys(SIZE_OPTIONS)));
  let qualityKey = getSetting('export.quality', 'high', oneOf(...Object.keys(QUALITY_OPTIONS)));
  let url = null;
  let token = 0;
  let alive = true;

  const img = h('img', { class: 'export-preview', alt: '仕上がりのプレビュー' });
  const info = h('p', { class: 'export-info', 'aria-live': 'polite', text: '作成中…' });
  const download = h('a', { class: 'btn primary block large', href: '#', 'aria-disabled': 'true', onClick: (e) => {
    if (download.getAttribute('aria-disabled') === 'true') e.preventDefault();
  } }, ['ダウンロード']);

  const sizeSeg = segmented({
    label: 'サイズ',
    options: Object.entries(SIZE_OPTIONS).map(([value, o]) => {
      const { w, h: hh } = sizeForWidth(preset, o.width);
      return { value, label: `${o.label}（${w}×${hh}）` };
    }),
    value: sizeKey,
    onChange: (v) => {
      sizeKey = v;
      setSetting('export.size', v);
      regenerate();
    },
  });

  const qualitySeg = segmented({
    label: 'JPEG の品質',
    options: Object.entries(QUALITY_OPTIONS).map(([value, o]) => ({ value, label: o.label })),
    value: qualityKey,
    onChange: (v) => {
      qualityKey = v;
      setSetting('export.quality', v);
      regenerate();
    },
  });

  root.append(h('main', { class: 'view export' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack('/edit') }, ['‹']),
      h('h1', { text: `出力（${sizeLabel(preset)}）` }),
      h('span'),
    ]),
    h('div', { class: 'export-preview-wrap' }, [img]),
    h('section', { class: 'section card' }, [
      h('h2', { text: 'データ保存（Web応募用）' }),
      sizeSeg,
      qualitySeg,
      info,
      download,
      h('p', { class: 'note', text: '応募サイトによって、ファイル形式・容量・ピクセル数の制限が違います。提出先の規定を確認してください。' }),
    ]),
  ]));

  async function regenerate() {
    const my = ++token;
    info.textContent = '作成中…';
    download.setAttribute('aria-disabled', 'true');
    const { w, h: hh } = sizeForWidth(preset, SIZE_OPTIONS[sizeKey].width);
    const canvas = resizeImage(work, work.width, work.height, w, hh);
    try {
      const t0 = performance.now();
      const blob = await encodeJpeg(canvas, QUALITY_OPTIONS[qualityKey].q);
      if (my !== token || !alive) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      img.src = url;
      download.href = url;
      download.download = photoFileName(preset);
      download.setAttribute('aria-disabled', 'false');
      info.textContent = `${w}×${hh} px・${formatKB(blob.size)}`;
      debugSet('export', `${w}×${hh} q=${QUALITY_OPTIONS[qualityKey].q} ${blob.size}B ${Math.round(performance.now() - t0)}ms`);
    } catch (e) {
      console.error(e);
      if (my === token) info.textContent = '画像の作成に失敗しました。';
    } finally {
      releaseCanvas(canvas);
    }
  }

  regenerate();

  teardown = () => {
    alive = false;
    if (url) URL.revokeObjectURL(url);
  };
}

function unmount() {
  teardown?.();
  teardown = null;
}

export const exportView = { mount, unmount };
