import { h } from '../dom.js';
import { PRESETS, sizeLabel } from '../presets.js';
import { setPreset, state } from '../state.js';
import { navigate } from '../router.js';
import { requestCamera } from '../camera.js';
import { pickPhoto } from './pick-photo.js';

function presetOption(p) {
  return h('label', { class: 'preset' }, [
    h('input', {
      type: 'radio',
      name: 'preset',
      value: p.id,
      checked: p.id === state.presetId,
      onChange: () => setPreset(p.id),
    }),
    h('span', {
      class: 'preset-shape',
      'aria-hidden': 'true',
      style: { height: `${Math.round((30 * p.heightMm) / p.widthMm)}px` },
    }),
    h('span', { class: 'preset-name' }, [p.label]),
    h('span', { class: 'preset-size' }, [sizeLabel(p)]),
  ]);
}

function mount(root) {
  root.append(h('main', { class: 'view home' }, [
    h('header', { class: 'hero' }, [
      h('h1', { text: '履歴書フォト' }),
      h('p', { text: '証明写真を撮影して、規定サイズのデータと印刷用シートを作ります。' }),
    ]),
    h('fieldset', { class: 'presets' }, [
      h('legend', { text: '写真のサイズ' }),
      PRESETS.map(presetOption),
    ]),
    h('div', { class: 'actions' }, [
      h('button', {
        class: 'btn primary large block',
        type: 'button',
        onClick: () => {
          // カメラの開始はタップのイベントの中で行う
          requestCamera('user');
          navigate('/camera');
        },
      }, ['撮影する']),
      h('button', { class: 'btn large block', type: 'button', onClick: pickPhoto }, ['写真を選ぶ']),
    ]),
    h('details', { class: 'tips' }, [
      h('summary', { text: '撮影のコツ' }),
      h('ul', null, [
        h('li', { text: '明るい場所で、窓の方を向いて撮る' }),
        h('li', { text: '白い無地の壁から50cmほど離れる（影ができにくくなります）' }),
        h('li', { text: 'カメラは目の高さに置く' }),
        h('li', { text: '正面を向き、帽子をとって撮る' }),
        h('li', { text: '顔がガイドの楕円いっぱいに入るように近づく（画質が上がります）' }),
      ]),
    ]),
    h('p', { class: 'note', text: '画像は外部に送信されず、端末内にも保存されません（再読み込みすると消えます）。' }),
    h('nav', { class: 'home-links' }, [
      h('button', { class: 'btn', type: 'button', onClick: () => navigate('/help') }, ['ヘルプ']),
      h('button', { class: 'btn', type: 'button', onClick: () => navigate('/settings') }, ['設定']),
    ]),
  ]));
}

export const homeView = { mount };
