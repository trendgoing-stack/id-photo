// PWA 関連の整合性：バージョン、APP_SHELL の一覧、manifest
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const read = (p) => readFileSync(join(root, p), 'utf8');
const sw = read('sw.js');

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const p = `${dir}/${name}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}

const shell = JSON.parse(`[${sw.match(/const APP_SHELL = \[([\s\S]*?)\];/)[1].replace(/'/g, '"').replace(/,\s*$/, '')}]`);

test('sw.js の VERSION と APP_VERSION が同じ', () => {
  const v = sw.match(/const VERSION = '([^']+)'/)[1];
  const app = read('js/version.js').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(v, app);
});

test('sw.js の ML_VERSION と ml-cache.js が同じ', () => {
  const a = sw.match(/const ML_VERSION = '([^']+)'/)[1];
  const b = read('js/ml-cache.js').match(/ML_VERSION = '([^']+)'/)[1];
  assert.equal(a, b);
  assert.ok(existsSync(join(root, 'vendor/mediapipe', b)));
});

test('APP_SHELL にすべての JS・CSS・アイコンがあり、存在しないファイルがない', () => {
  const needed = [...walk('js'), ...walk('css'), ...walk('icons'), 'index.html', 'manifest.json', 'THIRD_PARTY_LICENSES.md'];
  for (const f of needed) assert.ok(shell.includes(f), `APP_SHELL に ${f} がない`);
  for (const f of shell) if (f !== './') assert.ok(existsSync(join(root, f)), `${f} が存在しない`);
  assert.ok(!shell.some((f) => f.startsWith('vendor/')), 'vendor は APP_SHELL に含めない');
});

test('manifest は相対パスで、アイコンが存在する', () => {
  const m = JSON.parse(read('manifest.json'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.name, '履歴書フォト');
  assert.equal(m.short_name, '履歴書フォト');
  assert.equal(m.orientation, 'portrait');
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)));
  assert.ok(read('index.html').includes('apple-touch-icon.png'));
});

test('innerHTML・ctx.filter を使っていない', () => {
  for (const f of walk('js')) {
    const src = read(f);
    assert.ok(!/\.(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(src), f);
    assert.ok(!/\.filter\s*=/.test(src), f);
  }
});
