// 印刷用シートの面付け計算。DOM に依存しない純粋関数。

export const PRINT_DPI = 350;
export const MARGIN_MM = 3;
export const GAP_MM = 2;
export const CUT_LINE_MM = 0.2;

export const PAPERS = Object.freeze({
  L: { id: 'L', label: 'L判', w: 89, h: 127 },
  '2L': { id: '2L', label: '2L判', w: 127, h: 178 },
});

export const mmToPx = (mm) => (mm * PRINT_DPI) / 25.4;

function fit(paperW, paperH, pw, ph) {
  const eps = 1e-9;
  const cols = Math.max(0, Math.floor((paperW - 2 * MARGIN_MM + GAP_MM) / (pw + GAP_MM) + eps));
  const rows = Math.max(0, Math.floor((paperH - 2 * MARGIN_MM + GAP_MM) / (ph + GAP_MM) + eps));
  return { cols, rows, count: cols * rows };
}

/**
 * @param {{w:number,h:number}} paper 用紙（縦置きの寸法、mm）
 * @param {{widthMm:number,heightMm:number}} preset
 * @returns {{orientation:'portrait'|'landscape', paperW:number, paperH:number, cols:number, rows:number, count:number,
 *            widthPx:number, heightPx:number, slots:{x:number,y:number,w:number,h:number}[]}}
 *          slots は mm 単位（用紙の左上が原点）
 */
export function computeLayout(paper, preset) {
  const pw = preset.widthMm;
  const ph = preset.heightMm;
  const portrait = fit(paper.w, paper.h, pw, ph);
  const landscape = fit(paper.h, paper.w, pw, ph);
  const useLandscape = landscape.count > portrait.count; // 同数なら縦置き
  const g = useLandscape ? landscape : portrait;
  const paperW = useLandscape ? paper.h : paper.w;
  const paperH = useLandscape ? paper.w : paper.h;
  const totalW = g.cols * pw + Math.max(0, g.cols - 1) * GAP_MM;
  const totalH = g.rows * ph + Math.max(0, g.rows - 1) * GAP_MM;
  const ox = (paperW - totalW) / 2;
  const oy = (paperH - totalH) / 2;
  const slots = [];
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      slots.push({ x: ox + c * (pw + GAP_MM), y: oy + r * (ph + GAP_MM), w: pw, h: ph });
    }
  }
  return {
    orientation: useLandscape ? 'landscape' : 'portrait',
    paperW,
    paperH,
    cols: g.cols,
    rows: g.rows,
    count: g.count,
    widthPx: Math.round(mmToPx(paperW)),
    heightPx: Math.round(mmToPx(paperH)),
    slots,
  };
}

/** mm の矩形を px に変換する。端を個別に丸めて、寸法の誤差が積み重ならないようにする。 */
export function slotToPx(s) {
  const x0 = Math.round(mmToPx(s.x));
  const y0 = Math.round(mmToPx(s.y));
  const x1 = Math.round(mmToPx(s.x + s.w));
  const y1 = Math.round(mmToPx(s.y + s.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
