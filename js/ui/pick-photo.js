// 「写真を選ぶ」：ファイル選択 → 読み込み → 調整画面へ
import { h } from '../dom.js';
import { importImage, IMPORT_ERROR_MESSAGE } from '../importer.js';
import { clearBurst, setSource } from '../state.js';
import { navigate } from '../router.js';
import { debugSet } from '../debug.js';
import { hideBusy, showBusy, toast } from './feedback.js';

let input = null;

function getInput() {
  if (!input) {
    // capture 属性は付けない（標準カメラ・写真ライブラリ・ファイルから選べるように）
    input = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) await openFile(file);
    });
    document.body.append(input);
  }
  return input;
}

/** タップのイベントの中で呼ぶこと。 */
export function pickPhoto() {
  getInput().click();
}

async function openFile(file) {
  showBusy('写真を読み込んでいます…');
  try {
    const { bitmap, info } = await importImage(file);
    debugSet('import', `${info.path} ${info.natural}→${info.result}${info.mismatch ? ` (CIB ${info.mismatch} を不採用)` : ''}${info.cibError ? ` (CIB ${info.cibError})` : ''}`);
    clearBurst();
    await setSource(bitmap, { origin: 'file' });
    navigate('/edit');
  } catch (e) {
    console.error(e);
    toast(e?.message || IMPORT_ERROR_MESSAGE);
  } finally {
    hideBusy();
  }
}
