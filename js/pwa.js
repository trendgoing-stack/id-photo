// Service Worker の登録と、更新があるときの案内。
// 案内は撮影・調整・出力の画面では出さない（再読み込みで作業中の画像が消えるため。表示の可否は CSS で決める）。
import { h } from './dom.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** localhost では登録しない（?sw=1 で有効にする） */
function shouldRegister() {
  if (!('serviceWorker' in navigator)) return false;
  if (LOCAL_HOSTS.has(location.hostname)) return new URLSearchParams(location.search).get('sw') === '1';
  return true;
}

let banner = null;

function showUpdate(worker) {
  if (banner) return;
  banner = h('button', { class: 'update-banner', type: 'button' }, ['更新があります（タップで再読み込み）']);
  banner.addEventListener('click', () => {
    banner.disabled = true;
    banner.textContent = '更新しています…';
    worker.postMessage('skipWaiting');
  });
  document.body.append(banner);
}

export function setupServiceWorker() {
  if (!shouldRegister()) return;
  let reloading = false;
  // 初回のインストール（clients.claim）では再読み込みしない。更新の案内をタップしたときだけ
  const hadController = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register('./sw.js', { scope: './' }).then((reg) => {
    const watch = (worker) => {
      worker.addEventListener('statechange', () => {
        // すでに古い版が動いている場合だけ案内する（初回のインストールでは出さない）
        if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate(worker);
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    if (reg.installing) watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    // アプリに戻ってきたときにも更新を確かめる
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((e) => console.warn('Service Worker を登録できませんでした', e));
}
