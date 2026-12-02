/**
 * notebookPaper — what a notebook page looks like before any ink.
 * --------------------------------------------------------------------------
 * A warm paper colour and the ruling (blank, lined, grid or dots), drawn with
 * CSS gradients so a page costs no bitmap. Spacings are in page units (pages
 * are 1000 units wide), so the ruling scales with the page and stays aligned
 * with the ink at every zoom. Also the cover pages: their colours and layout.
 * The canvas versions (drawPaper, drawCover) are used by the exports.
 */

export const PAPERS = ['blank', 'lined', 'grid', 'dots'];
export const PAPER_COLOR = '#FFFDF7';
const LINE = 'rgba(70, 110, 160, .22)';
const DOT = 'rgba(70, 110, 160, .45)';
const LINE_STEP = 34;   // lined: distance between lines
const LINE_TOP = 90;    // lined: top margin before the first line
const GRID_STEP = 25;   // grid and dots: square side

/** CSS background for a paper, `k` being the px size of one page unit. */
export function paperPattern(paper, k) {
  if (paper === 'lined') {
    const step = LINE_STEP * k;
    return {
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${step - 1}px, ${LINE} ${step - 1}px, ${LINE} ${step}px)`,
      backgroundPosition: `0 ${LINE_TOP * k}px`,
    };
  }
  if (paper === 'grid') {
    const step = GRID_STEP * k;
    return {
      backgroundImage: `linear-gradient(to bottom, ${LINE} 1px, transparent 1px), linear-gradient(to right, ${LINE} 1px, transparent 1px)`,
      backgroundSize: `${step}px ${step}px`,
    };
  }
  if (paper === 'dots') {
    const step = GRID_STEP * k;
    const r = Math.max(0.8, 1.6 * k);
    return {
      backgroundImage: `radial-gradient(circle, ${DOT} ${r}px, transparent ${r + 0.6}px)`,
      backgroundSize: `${step}px ${step}px`,
      backgroundPosition: `${step / 2}px ${step / 2}px`,
    };
  }
  return {};
}

/** Draws a paper on a canvas whose context is scaled to page units (`px` = canvas px per unit). */
export function drawPaper(ctx, paper, w, h, px) {
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, w, h);
  const hair = 1 / px; // one canvas pixel
  if (paper === 'lined') {
    ctx.fillStyle = LINE;
    for (let y = LINE_TOP + LINE_STEP; y < h; y += LINE_STEP) ctx.fillRect(0, y - hair, w, Math.max(hair, 0.8));
  } else if (paper === 'grid') {
    ctx.fillStyle = LINE;
    for (let y = 0; y < h; y += GRID_STEP) ctx.fillRect(0, y, w, Math.max(hair, 0.8));
    for (let x = 0; x < w; x += GRID_STEP) ctx.fillRect(x, 0, Math.max(hair, 0.8), h);
  } else if (paper === 'dots') {
    ctx.fillStyle = DOT;
    for (let y = GRID_STEP; y < h; y += GRID_STEP) {
      for (let x = GRID_STEP; x < w; x += GRID_STEP) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
    }
  }
}

// ── Cover pages ─────────────────────────────────────────────────────────────

/** Cover colours for notebooks (cover page and library card). */
export const COVER_COLORS = ['#B5532C', '#2F6B4F', '#2C4F7C', '#6B3F8C', '#8C6B2C', '#3E4A55', '#A23E5A', '#1F7A7A'];
export const COVER_TITLE_FONT = "'Cormorant Garamond', Georgia, serif";
const COVER_TITLE_MAX = 26; // characters shown on the label

/** Where a cover's frame, label and title go on a page of w × h units. */
export function coverLayout(w, h, title = '') {
  const label = { x: w * 0.14, y: h * 0.34, width: w * 0.72, height: Math.min(180, h * 0.13) };
  return {
    frame: { x: 60, y: 60, width: w - 120, height: h - 120 },
    label,
    titleText: title.length > COVER_TITLE_MAX ? `${title.slice(0, COVER_TITLE_MAX - 1)}…` : title,
    fontSize: 52,
  };
}

const roundRect = (ctx, { x, y, width, height }, r) => {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, r);
};

/** Draws a cover page on a canvas scaled to page units (same look as NotebookCover). */
export function drawCover(ctx, color, title, w, h) {
  const { frame, label, titleText, fontSize } = coverLayout(w, h, title);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = 3;
  roundRect(ctx, frame, 18);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  roundRect(ctx, label, 14);
  ctx.fill();
  ctx.fillStyle = '#1F2328';
  ctx.font = `700 ${fontSize}px ${COVER_TITLE_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleText, w / 2, label.y + label.height / 2);
}
