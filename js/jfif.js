// JPEG の JFIF（APP0）の解像度を書き換える。DOM に依存しない純粋関数。

/**
 * @param {Uint8Array} bytes JPEG のバイト列
 * @param {number} dpi
 * @returns {Uint8Array} 書き換えた新しいバイト列
 */
export function setJfifDensity(bytes, dpi) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG');
  const hi = (dpi >> 8) & 0xff;
  const lo = dpi & 0xff;
  let off = 2;
  while (off + 4 <= bytes.length && bytes[off] === 0xff) {
    const marker = bytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break; // 画像データの開始／終了
    const len = (bytes[off + 2] << 8) | bytes[off + 3];
    if (len < 2) break;
    if (
      marker === 0xe0 && len >= 16 &&
      bytes[off + 4] === 0x4a && bytes[off + 5] === 0x46 && bytes[off + 6] === 0x49 &&
      bytes[off + 7] === 0x46 && bytes[off + 8] === 0x00
    ) {
      const out = bytes.slice();
      out[off + 11] = 1; // 単位：dpi
      out[off + 12] = hi; out[off + 13] = lo;
      out[off + 14] = hi; out[off + 15] = lo;
      return out;
    }
    off += 2 + len;
  }
  // JFIF がなければ SOI の直後に挿入する
  const app0 = Uint8Array.of(
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
    0x01, hi, lo, hi, lo, 0x00, 0x00,
  );
  const out = new Uint8Array(bytes.length + app0.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(bytes.subarray(2), 2 + app0.length);
  return out;
}

/** テスト・確認用：JFIF の単位と解像度を読む。なければ null。 */
export function readJfifDensity(bytes) {
  let off = 2;
  while (off + 4 <= bytes.length && bytes[off] === 0xff) {
    const marker = bytes[off + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const len = (bytes[off + 2] << 8) | bytes[off + 3];
    if (marker === 0xe0 && bytes[off + 4] === 0x4a && bytes[off + 7] === 0x46) {
      return { units: bytes[off + 11], x: (bytes[off + 12] << 8) | bytes[off + 13], y: (bytes[off + 14] << 8) | bytes[off + 15] };
    }
    off += 2 + len;
  }
  return null;
}
