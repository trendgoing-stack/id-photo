// Pointer Events でドラッグ（1本指）とピンチ（2本指）を扱う。
// pointerType が mouse / touch / pen のどれでも同じように動く。

/**
 * @param {HTMLElement} el
 * @param {{
 *   onPan?: (dx: number, dy: number, p: {x:number,y:number}) => void,
 *   onPinch?: (g: {scale:number, x:number, y:number, prevX:number, prevY:number}) => void,
 *   onEnd?: () => void,
 * }} handlers
 * @returns {() => void} 解除する関数
 */
export function trackPointers(el, handlers) {
  const pts = new Map();
  let last = null;

  const local = (e) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const snapshot = () => {
    const arr = [...pts.values()];
    if (arr.length === 1) return { n: 1, x: arr[0].x, y: arr[0].y };
    if (arr.length >= 2) {
      const [a, b] = arr;
      return { n: 2, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    }
    return null;
  };

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pts.size >= 2) return;
    pts.set(e.pointerId, local(e));
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // 取れなくても動作は続ける
    }
    last = snapshot();
    e.preventDefault();
  };

  const move = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, local(e));
    const cur = snapshot();
    if (last && cur && last.n === cur.n) {
      if (cur.n === 1) handlers.onPan?.(cur.x - last.x, cur.y - last.y, cur);
      else handlers.onPinch?.({ scale: cur.dist / last.dist, x: cur.x, y: cur.y, prevX: last.x, prevY: last.y });
    }
    last = cur;
  };

  const up = (e) => {
    if (!pts.delete(e.pointerId)) return;
    last = snapshot();
    if (pts.size === 0) handlers.onEnd?.();
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    el.removeEventListener('lostpointercapture', up);
  };
}
