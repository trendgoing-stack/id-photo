// 写真サイズのプリセット。追加するときはこの配列に1行足すだけでよい。
// heightMm×widthMm は「縦×横」。topMm／chinMm は写真の上端からの距離。
export const PRESETS = Object.freeze([
  { id: 'rirekisho', label: '履歴書', heightMm: 40, widthMm: 30, topMm: 4, chinMm: 32 },
  { id: 'passport', label: 'パスポート・マイナンバーカード', heightMm: 45, widthMm: 35, topMm: 4, chinMm: 38 },
  { id: 'license', label: '運転免許・各種資格', heightMm: 30, widthMm: 24, topMm: 3, chinMm: 24 },
].map(Object.freeze));

export const DEFAULT_PRESET_ID = 'rirekisho';

/** 作業画像の幅（px）。②③と出力はすべてこの解像度から作る。 */
export const WORK_WIDTH = 900;

export function getPreset(id) {
  return PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === DEFAULT_PRESET_ID);
}

export function isPresetId(id) {
  return PRESETS.some((p) => p.id === id);
}

/** 幅を指定して、縦横比から高さを決める。 */
export function sizeForWidth(preset, width) {
  return { w: width, h: Math.round((width * preset.heightMm) / preset.widthMm) };
}

export function workSize(preset) {
  return sizeForWidth(preset, WORK_WIDTH);
}

export function sizeLabel(preset) {
  return `${preset.heightMm}×${preset.widthMm}mm`;
}
