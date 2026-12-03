// 設定だけを localStorage に保存する。画像はここに入れない。
const PREFIX = 'idphoto:';

/**
 * @template T
 * @param {string} key
 * @param {T} fallback
 * @param {(v: unknown) => boolean} [isValid]
 * @returns {T}
 */
export function getSetting(key, fallback, isValid = () => true) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    return isValid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function setSetting(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // プライベートブラウズなどで保存できなくても動作は続ける
  }
}

export const isBool = (v) => typeof v === 'boolean';
export const oneOf = (...values) => (v) => values.includes(v);
