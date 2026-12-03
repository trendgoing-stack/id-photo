# vendor/mediapipe

背景処理で使う MediaPipe Tasks Vision（ImageSegmenter）の同梱ファイルです。実行時に外部から読み込みません。

| 項目 | 内容 |
|---|---|
| パッケージ | `@mediapipe/tasks-vision` 0.10.35（npm、Apache-2.0） |
| 取得元 | https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.35.tgz |
| integrity | `sha512-HOvadwVRE6JC+45nyYhmnywnr5h/J8KZvOeUNVOG9q/0875pZgItznFB9bRTvLc264YSJqiZ1NsIpCStJw/egg==` |
| モデル | `selfie_segmenter.tflite`（float16 / 1、Apache-2.0） |
| モデルの取得元 | https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite |

各ファイルの SHA-256 は `0.10.35/SHA256SUMS` にあります。

## 1.x を使わない理由

`@mediapipe/tasks-vision` 1.x（1.2.3 で確認）には、利用状況のメトリクスを `odml.pa.googleapis.com` に送信する処理が組み込まれています。
このアプリはアクセス解析を入れない方針のため、送信処理を含まない 0.10 系の最終版（0.10.35）に固定しています。
