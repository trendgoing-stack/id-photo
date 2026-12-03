// 設定画面（#/settings）
import { h } from '../dom.js';
import { goBack, navigate } from '../router.js';
import { getSetting, isBool, setSetting } from '../storage.js';
import { downloadBytes, formatMB, isPrepared, MlDownloadError, prepareMl, removeMl } from '../ml-cache.js';
import { APP_VERSION } from '../version.js';
import { segmented } from './components.js';
import { confirmDialog, toast } from './feedback.js';

let alive = false;

/** オン／オフの切り替え（設定に保存する） */
function toggle(label, key, def, description) {
  return h('div', { class: 'setting' }, [
    segmented({
      label,
      options: [{ value: true, label: 'オン' }, { value: false, label: 'オフ' }],
      value: getSetting(key, def, isBool),
      onChange: (v) => setSetting(key, v),
    }),
    description ? h('p', { class: 'note', text: description }) : null,
  ]);
}

function mlSection() {
  const status = h('p', { class: 'ml-status', text: '確認中…' });
  const progress = h('progress', { class: 'ml-progress', max: 1, value: 0, hidden: true });
  const prepareBtn = h('button', { class: 'btn primary block', type: 'button', onClick: prepare }, ['今すぐ準備する（オフラインで使えるようにする）']);
  const removeBtn = h('button', { class: 'btn block', type: 'button', onClick: remove }, ['削除する']);
  let busy = false;

  async function refresh() {
    const ready = await isPrepared();
    if (!alive) return;
    status.textContent = ready
      ? `取得済み（${formatMB(downloadBytes())}）`
      : `未取得（取得すると約${formatMB(downloadBytes())}を使います）`;
    prepareBtn.hidden = ready;
    removeBtn.hidden = !ready;
    prepareBtn.disabled = busy;
    removeBtn.disabled = busy;
  }

  async function prepare() {
    if (busy) return;
    busy = true;
    prepareBtn.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    try {
      await prepareMl((done, total) => {
        progress.value = done / total;
        status.textContent = `ダウンロード中… ${Math.round((100 * done) / total)}%`;
      });
      toast('背景処理用のデータを準備しました。オフラインでも背景処理が使えます。');
    } catch (e) {
      console.error(e);
      toast(e instanceof MlDownloadError
        ? 'ダウンロードに失敗しました。通信できる場所で再度お試しください。'
        : '準備できませんでした。端末の空き容量を確認してください。');
    } finally {
      busy = false;
      progress.hidden = true;
      refresh();
    }
  }

  async function remove() {
    if (busy) return;
    const ok = await confirmDialog('背景処理用のデータを削除しますか？　次に背景処理を使うときに、もう一度ダウンロードします。', { ok: '削除する' });
    if (!ok) return;
    busy = true;
    try {
      await removeMl();
      toast('削除しました。');
    } finally {
      busy = false;
      refresh();
    }
  }

  refresh();
  return h('section', { class: 'card stack' }, [
    h('h2', { text: '背景処理用データ' }),
    status,
    progress,
    prepareBtn,
    removeBtn,
    h('p', { class: 'note', text: '背景を置き換えるときに使うデータ（MediaPipe とモデル）です。画像は含まれません。' }),
  ]);
}

function mount(root) {
  alive = true;
  root.append(h('main', { class: 'view settings' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack('/') }, ['‹']),
      h('h1', { text: '設定' }),
      h('span'),
    ]),
    h('section', { class: 'card stack' }, [
      h('h2', { text: '撮影' }),
      toggle('左右反転して保存', 'mirrorSave', false, 'インカメラで撮影したとき、画面の見た目（鏡像）のまま保存します。通常はオフにしてください。'),
      toggle('連写', 'burst', true, 'タイマーが1秒以上のとき、0.7秒間隔で3枚撮影して1枚を選べます（まばたき対策）。'),
      toggle('カウントダウンの音', 'beep', true, 'iPhone の消音モードでは鳴らない場合があります。'),
    ]),
    mlSection(),
    h('section', { class: 'card stack' }, [
      h('h2', { text: 'このアプリについて' }),
      h('p', { text: `バージョン ${APP_VERSION}` }),
      h('button', { class: 'btn block', type: 'button', onClick: () => navigate('/help') }, ['ヘルプ']),
      h('button', { class: 'btn block', type: 'button', onClick: () => navigate('/licenses') }, ['ライセンス表記']),
    ]),
  ]));
}

function unmount() {
  alive = false;
}

export const settingsView = { mount, unmount };
