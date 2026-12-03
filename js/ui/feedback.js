// トースト・処理中の表示・確認ダイアログ
import { h } from '../dom.js';

let toastEl = null;
let toastTimer = 0;

export function toast(message, { duration = 4000 } = {}) {
  if (!toastEl) {
    toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  }
  toastEl.textContent = message;
  if (!toastEl.isConnected) document.body.append(toastEl);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.remove(), duration);
}

let busyEl = null;

export function showBusy(text) {
  if (!busyEl) {
    busyEl = h('div', { class: 'busy', role: 'alert', 'aria-live': 'assertive' }, [
      h('div', { class: 'spinner', 'aria-hidden': 'true' }),
      h('p', { class: 'busy-text' }),
    ]);
  }
  busyEl.querySelector('.busy-text').textContent = text;
  if (!busyEl.isConnected) document.body.append(busyEl);
}

export function hideBusy() {
  busyEl?.remove();
}

/** 次のフレームまで待つ（処理中の表示を先に描画させるため）。 */
export function nextFrame() {
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/** @returns {Promise<boolean>} */
export function confirmDialog(message, { ok = 'OK', cancel = 'キャンセル' } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'confirm' }, [
      h('p', { text: message }),
      h('div', { class: 'dialog-actions' }, [
        h('button', { class: 'btn', type: 'button', value: 'cancel', onClick: () => dlg.close('cancel') }, [cancel]),
        h('button', { class: 'btn primary', type: 'button', value: 'ok', onClick: () => dlg.close('ok') }, [ok]),
      ]),
    ]);
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'ok');
      dlg.remove();
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}
