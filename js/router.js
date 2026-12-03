// ハッシュ方式のルーター。history.state に深さ（idx）を持たせ、
// アプリ内の「戻る」ボタンがアプリの外へ出ないようにする。
const routes = new Map();
let container = null;
let current = null;

export function defineRoute(path, view, guard = null) {
  routes.set(path, { view, guard });
}

function pathFromHash() {
  const raw = location.hash.replace(/^#/, '');
  return raw === '' ? '/' : raw;
}

function depth() {
  return history.state?.idx ?? 0;
}

export function navigate(path, { replace = false } = {}) {
  const url = `#${path}`;
  if (replace) history.replaceState({ idx: depth() }, '', url);
  else history.pushState({ idx: depth() + 1 }, '', url);
  render();
}

/** ブラウザの戻ると同じ動き。アプリ内の履歴がなければ fallback へ。 */
export function goBack(fallback = '/') {
  if (depth() > 0) history.back();
  else navigate(fallback, { replace: true });
}

export function currentPath() {
  return current?.path ?? null;
}

function render() {
  const path = pathFromHash();
  if (current && current.path === path) return;
  const route = routes.get(path);
  if (!route || (route.guard && !route.guard())) {
    if (path !== '/') {
      navigate('/', { replace: true });
      return;
    }
  }
  if (current) {
    try {
      current.view.unmount?.();
    } catch (e) {
      console.error(e);
    }
  }
  container.replaceChildren();
  current = { path, view: route.view };
  document.body.dataset.route = path.slice(1) || 'home';
  window.scrollTo(0, 0);
  route.view.mount(container);
}

export function startRouter(el) {
  container = el;
  if (history.state === null) history.replaceState({ idx: 0 }, '', location.hash || '#/');
  window.addEventListener('popstate', render);
  window.addEventListener('hashchange', render);
  render();
}
