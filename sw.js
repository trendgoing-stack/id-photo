// Service Worker：アプリ本体（APP_SHELL）をキャッシュファーストで返す。
// 画像はキャッシュしない（アプリは画像をネットワークに出さず、blob はここを通らない）。
// 背景処理用データ（vendor/mediapipe/）は APP_SHELL に含めず、アプリが取得した時点で
// 専用のキャッシュ（idphoto-ml-<MLバージョン>）に入る。ここではそのキャッシュから返すだけ。

// 更新するときは js/version.js の APP_VERSION と同じ値にする
const VERSION = '0.4.0';
// js/ml-cache.js の ML_VERSION と同じ値にする
const ML_VERSION = '0.10.35';

const SHELL_CACHE = `idphoto-shell-${VERSION}`;
const ML_CACHE = `idphoto-ml-${ML_VERSION}`;

const APP_SHELL = [
  './',
  'index.html',
  'manifest.json',
  'THIRD_PARTY_LICENSES.md',
  'css/app.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'js/adjust.js',
  'js/camera.js',
  'js/canvas.js',
  'js/compose.js',
  'js/compositor.js',
  'js/debug.js',
  'js/dom.js',
  'js/exporter.js',
  'js/geometry.js',
  'js/gestures.js',
  'js/importer.js',
  'js/jfif.js',
  'js/layout.js',
  'js/main.js',
  'js/mask-brush.js',
  'js/mask.js',
  'js/ml-cache.js',
  'js/presets.js',
  'js/pwa.js',
  'js/router.js',
  'js/segmenter.js',
  'js/state.js',
  'js/storage.js',
  'js/timer.js',
  'js/version.js',
  'js/ui/camera-view.js',
  'js/ui/components.js',
  'js/ui/edit.js',
  'js/ui/export-view.js',
  'js/ui/feedback.js',
  'js/ui/help.js',
  'js/ui/home.js',
  'js/ui/pick-photo.js',
  'js/ui/pick.js',
  'js/ui/settings.js',
  'js/ui/step-background.js',
  'js/ui/step-color.js',
  'js/ui/step-position.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // HTTP のキャッシュ（GitHub Pages は10分）を通さず、必ず最新のファイルを取る
    await cache.addAll(APP_SHELL.map((path) => new Request(path, { cache: 'reload' })));
  })());
  // skipWaiting はしない。作業中のページが古い版のまま動き続けられるように、
  // 更新はページの「更新があります」をタップしたときに行う。
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('idphoto-shell-') && key !== SHELL_CACHE) await caches.delete(key);
      // ML のキャッシュは ML のバージョンが変わったときだけ削除する
      if (key.startsWith('idphoto-ml-') && key !== ML_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

const scopeUrl = new URL(self.registration.scope);
const mlPrefix = new URL('vendor/mediapipe/', scopeUrl).href;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== scopeUrl.origin) return;

  if (req.url.startsWith(mlPrefix)) {
    event.respondWith(fromMlCache(req));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(fromShell(new Request(new URL('index.html', scopeUrl).href), req));
    return;
  }
  event.respondWith(fromShell(req, req));
});

/** アプリ本体：キャッシュにあればそれを返す（?debug=1 などのクエリは無視）。なければネットワーク。 */
async function fromShell(key, req) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(key, { ignoreSearch: true });
  return hit ?? fetch(req);
}

/** 背景処理用データ：ML のキャッシュにあればそれを返す。なければネットワーク（保存はアプリ側で行う）。 */
async function fromMlCache(req) {
  const cache = await caches.open(ML_CACHE);
  const hit = await cache.match(req.url);
  return hit ?? fetch(req);
}
