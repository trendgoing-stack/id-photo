// ?debug=1 のときだけ、画面右上に診断情報を表示する。
import { h } from './dom.js';

export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

const values = new Map();
let panel = null;

export function debugSet(key, value) {
  if (!DEBUG) return;
  values.set(key, String(value));
  if (!panel) {
    panel = h('div', { class: 'debug-panel', 'aria-hidden': 'true' });
    document.body.append(panel);
  }
  panel.textContent = [...values].map(([k, v]) => `${k}: ${v}`).join('\n');
  console.info('[debug]', key, value);
}
