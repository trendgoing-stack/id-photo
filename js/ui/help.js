// ヘルプ（#/help）とライセンス表記（#/licenses）
import { h } from '../dom.js';
import { goBack, navigate } from '../router.js';
import { downloadBytes, formatMB } from '../ml-cache.js';

function page(title, children, fallback = '/') {
  return h('main', { class: 'view doc' }, [
    h('header', { class: 'topbar' }, [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '戻る', onClick: () => goBack(fallback) }, ['‹']),
      h('h1', { text: title }),
      h('span'),
    ]),
    children,
  ]);
}

function section(title, items) {
  return h('section', { class: 'card stack' }, [
    h('h2', { text: title }),
    h('ul', null, items.map((t) => h('li', { text: t }))),
  ]);
}

const HELP = [
  ['画像の扱い（プライバシー）', [
    '撮影・加工・背景処理・出力はすべて端末の中で行います。画像を外部に送信することはありません。',
    '画像は端末にも保存しません（メモリ上だけで扱います）。ページを再読み込みしたり、アプリを閉じたりすると消えます。',
    '保存するのは設定（写真のサイズ、タイマーの秒数、JPEG の品質、背景色など）だけです。',
    'アクセス解析は入れていません。',
  ]],
  ['使い方', [
    'ホームで写真のサイズを選び、「撮影する」または「写真を選ぶ」で写真を用意します。',
    '調整画面で「① 位置 → ② 背景 → ③ 色」の順に合わせます。① で位置を決めた後は、どのステップからも「次へ」で出力に進めます。',
    '出力画面で「データ保存」（Web応募用）または「印刷用シート」（コンビニ印刷用）を作り、保存します。',
  ]],
  ['撮影', [
    'カメラを使うには許可が必要です。許可しなかった場合は、Safari のアドレスバーの「ぁあ」メニュー → Webサイトの設定 → カメラ で許可してください。',
    'ホーム画面から起動した場合は、起動のたびにカメラの許可を求められることがあります。',
    'カウントダウンの音は、iPhone の消音モードでは鳴らない場合があります。',
    'インカメラは映像から写真を切り出すため、解像度が限られます。顔をガイドの楕円いっぱいに入れると画質が上がります。',
  ]],
  ['背景の置き換え', [
    `初めて使うときに、背景処理用のデータ（約${formatMB(downloadBytes())}）をダウンロードします。ダウンロード後はオフラインでも使えます。設定の「今すぐ準備する」で先に取得することもできます。`,
    '自動の切り抜きは、髪の毛などの境界が不正確な場合があります。マスク表示で確認し、ブラシで修正してください。',
    '提出先によっては、背景の加工が認められない場合があります。',
  ]],
  ['証明写真の一般的な条件', [
    '3か月以内に撮影したもの、正面・無帽・無地の背景、過度な加工をしないこと。',
    '提出先の規定がある場合は、そちらを優先してください。',
  ]],
  ['印刷', [
    'コンビニのネットプリントで、用紙サイズ「L判（または2L判）」を選んで印刷します。',
    'フチなし・トリミングが選べる場合は、写真が切り取られない設定にしてください。',
    '印刷後は定規で写真の寸法を確かめてください。',
  ]],
  ['ホーム画面に追加する', [
    'Safari の共有ボタン → 「ホーム画面に追加」で、アプリのように起動できます。',
    '一度開いた後は、オフラインでも撮影・調整・出力ができます。',
    '新しいバージョンがあるときは、ホームなどの画面に「更新があります」と表示されます。タップすると再読み込みします。',
  ]],
];

function mountHelp(root) {
  root.append(page('ヘルプ', [
    HELP.map(([title, items]) => section(title, items)),
    h('div', { class: 'actions' }, [
      h('button', { class: 'btn block', type: 'button', onClick: () => navigate('/licenses') }, ['ライセンス表記']),
    ]),
  ]));
}

let alive = false;

function mountLicenses(root) {
  alive = true;
  const pre = h('pre', { class: 'license-text', text: '読み込み中…' });
  root.append(page('ライセンス表記', [
    h('section', { class: 'card stack' }, [
      h('p', { text: '背景処理のために、MediaPipe Tasks Vision とモデル Selfie Segmenter（どちらも Apache License 2.0）を同梱しています。' }),
      pre,
    ]),
  ], '/help'));
  fetch('THIRD_PARTY_LICENSES.md')
    .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((text) => { if (alive) pre.textContent = text; })
    .catch(() => { if (alive) pre.textContent = 'ライセンス表記を読み込めませんでした。THIRD_PARTY_LICENSES.md をご覧ください。'; });
}

export const helpView = { mount: mountHelp };
export const licensesView = { mount: mountLicenses, unmount: () => { alive = false; } };
