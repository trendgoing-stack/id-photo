# 履歴書フォト

iPhone で履歴書・証明写真を撮影し、規定サイズに切り抜いて、Web応募用の JPEG を作る PWA です（開発中：フェーズ3（修正ブラシまで））。

公開URL: https://trendgoing-stack.github.io/id-photo/

- ビルド不要の静的サイト（バニラ JavaScript の ES Modules）
- 撮影・加工・出力はすべて端末内で行い、画像を外部に送信しません。画像は端末にも保存しません（再読み込みで消えます）

## ローカルでの確認

```
python -m http.server 8765 --bind 127.0.0.1
```

http://localhost:8765/ を開きます。`?debug=1` を付けると診断情報（カメラの解像度・読み込み方法など）を表示します。

## テスト

```
npm test
```

（Node.js の組み込みテストランナーを使います。依存パッケージはありません）
