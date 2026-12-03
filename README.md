# 履歴書フォト

iPhone で履歴書・証明写真を撮影し、規定サイズに切り抜き、必要に応じて背景を置き換えて、
Web応募用のデータ（JPEG）とコンビニ印刷用の面付けシート（L判・2L判）を作る PWA です。

公開URL: https://trendgoing-stack.github.io/id-photo/

- 写真のサイズ：履歴書（40×30mm）、パスポート・マイナンバーカード（45×35mm）、運転免許・各種資格（30×24mm）
- 撮影（セルフタイマー・連写）または写真の読み込み → 位置・背景・色の調整 → データ保存／印刷用シート
- ビルド不要の静的サイト（バニラ JavaScript の ES Modules ＋ HTML ＋ CSS）。外部 CDN・Web フォントは使いません
- 初回の読み込み後はオフラインで動きます（背景処理は、背景処理用データの取得後）

## プライバシー

- 撮影・加工・背景処理・出力はすべて端末内で行い、画像を外部に送信しません
- 画像は localStorage・IndexedDB・Cache Storage に保存しません。メモリ上だけで扱い、再読み込みすると消えます
- 保存するのは設定だけです（localStorage のキーは `idphoto:` で始まります）
- アクセス解析は入れていません
- Service Worker がキャッシュするのは、アプリ本体のファイルと背景処理用データ（MediaPipe・モデル）だけです

## 公開手順（GitHub Pages）

1. このリポジトリを GitHub に push する
2. リポジトリの Settings → Pages で、Source を「Deploy from a branch」、ブランチを `main`、フォルダを `/ (root)` にする
3. 数分後に `https://<ユーザー名>.github.io/<リポジトリ名>/` で公開される

すべてのパス（manifest の `start_url`・`scope`、Service Worker の登録）は相対パスなので、どのパスで公開しても動きます。
カメラと共有（Web Share API）には HTTPS が必要です（GitHub Pages は HTTPS）。

## ホーム画面への追加（iPhone）

1. Safari で公開URLを開く
2. 共有ボタン → 「ホーム画面に追加」
3. ホーム画面のアイコンから起動する（起動のたびにカメラの許可を求められる場合があります）

## 更新するとき

1. ファイルを変更する。ファイルを追加・削除した場合は、`sw.js` の `APP_SHELL` の一覧も直す
2. バージョンを上げる：`js/version.js` の `APP_VERSION` と、`sw.js` の `VERSION` を同じ値にする
3. `npm test` で確認する（バージョンの一致と `APP_SHELL` の漏れもテストしています）
4. push する

利用者の端末では、新しい Service Worker が入ると、ホーム・設定・ヘルプの画面に「更新があります（タップで再読み込み）」と表示されます。
撮影・調整・出力の画面では、作業中の画像が消えないように表示しません。

## vendor/mediapipe/ の取得・更新

背景処理だけ MediaPipe Tasks Vision（ImageSegmenter）を使い、必要なファイルを `vendor/mediapipe/<バージョン>/` に同梱しています。
取得元・integrity・バージョンを固定している理由は [vendor/mediapipe/README.md](vendor/mediapipe/README.md) にあります。

更新の手順：

1. npm から `@mediapipe/tasks-vision` の tgz を取得し、integrity（sha512）を確かめる
2. tgz から `vision_bundle.mjs`、`package.json`、`wasm/vision_wasm_internal.{js,wasm}`、`wasm/vision_wasm_nosimd_internal.{js,wasm}` を取り出し、`vendor/mediapipe/<新しいバージョン>/` に置く
3. モデル `selfie_segmenter.tflite`（float16）を `models/` に置く
4. `SHA256SUMS` を作り直す（`sha256sum` で各ファイルのハッシュを書き出す）
5. 送信処理（テレメトリー）が含まれていないことを確かめる（例：`googleapis.com` などの外部の URL を検索する）
6. `js/ml-cache.js` の `ML_VERSION` と各ファイルのサイズ、`sw.js` の `ML_VERSION` を新しいバージョンに合わせる
7. `THIRD_PARTY_LICENSES.md` と `vendor/mediapipe/README.md` を更新し、古いバージョンのフォルダを削除する

ML のバージョンを変えると、端末の古い ML 用キャッシュ（`idphoto-ml-<旧バージョン>`）は Service Worker の更新時に削除され、次に背景処理を使うときに取り直します。

## ローカルでの確認

```
python -m http.server 8765 --bind 127.0.0.1
```

http://localhost:8765/ を開きます。

- `?debug=1`：診断情報（カメラの解像度、背景処理の CPU／GPU と処理時間など）を表示する
- `?sw=1`：localhost でも Service Worker を登録する（通常、localhost では登録しません）
- `?ml=gpu`：背景処理を GPU で先に試す（通常は CPU。iPhone の実測で CPU のほうが速かったため）

## テスト

```
npm test
```

Node.js の組み込みテストランナーを使います（依存パッケージはありません）。実機での確認項目は [TESTING.md](TESTING.md) にあります。

## アイコン

`icons/icon.svg` から PNG（180／192／512px）を作っています。作り直すときは、ブラウザで SVG を各サイズで表示してスクリーンショットを撮るなどの方法で書き出してください（例：Chrome／Edge の `--headless --screenshot --window-size=512,512`）。

## ライセンス

同梱しているサードパーティのソフトウェアとモデルのライセンスは [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) にあります（アプリのヘルプからも見られます）。
