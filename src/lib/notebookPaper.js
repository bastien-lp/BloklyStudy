/**
 * notebookPaper — what a notebook page looks like before any ink.
 * --------------------------------------------------------------------------
 * A warm paper colour and the ruling (blank, lined, grid or dots). Spacings
 * are in page units (pages are 1000 units wide).
 *   - On a page being written on, the ruling is an SVG path in page units
 *     (rulingPath), drawn in the same coordinates as the ink, so the two stay
 *     aligned at every zoom. (CSS background tiles were rounded to whole device
 *     pixels by tablets, and that error added up across the page: the grid
 *     slid away from the writing when zooming.)
 *   - Small previews (page thumbnails, paper picker) keep CSS gradients
 *     (paperPattern): no SVG for a tile a few pixels wide.
 * Also the cover pages: their colours and layout.
 * The canvas versions (drawPaper, drawCover) are used by the exports; a
 * cover's motif comes from lib/notebookCovers.
 */

import { motifShapes, motifInk, MOTIF_LINE } from './notebookCovers';

export const PAPERS = ['blank', 'lined', 'grid', 'dots'];
export const PAPER_COLOR = '#FFFDF7';
export const LINE = 'rgba(70, 110, 160, .22)';
export const DOT = 'rgba(70, 110, 160, .45)';
export const DOT_R = 1.6;   // dots: radius, in page units
const LINE_STEP = 34;   // lined: distance between lines
const LINE_TOP = 90;    // lined: top margin before the first line
const GRID_STEP = 25;   // grid and dots: square side

/**
 * The ruling of a page of w × h units as one SVG path, in page units (null
 * for blank paper). Lines are meant for a hairline stroke; dots are
 * zero-length segments, for a round cap of diameter 2 × DOT_R. Same places as
 * drawPaper, so the page and its export match.
 * @returns {{ d: string, dots: boolean } | null}
 */
export function rulingPath(paper, w, h) {
  const parts = [];
  if (paper === 'lined') {
    for (let y = LINE_TOP + LINE_STEP; y < h; y += LINE_STEP) parts.push(`M0 ${y}H${w}`);
  } else if (paper === 'grid') {
    for (let y = 0; y < h; y += GRID_STEP) parts.push(`M0 ${y}H${w}`);
    for (let x = 0; x < w; x += GRID_STEP) parts.push(`M${x} 0V${h}`);
  } else if (paper === 'dots') {
    for (let y = GRID_STEP; y < h; y += GRID_STEP) {
      for (let x = GRID_STEP; x < w; x += GRID_STEP) parts.push(`M${x} ${y}h0`);
    }
  } else {
    return null;
  }
  return { d: parts.join(''), dots: paper === 'dots' };
}

/** CSS background for a paper (small previews), `k` being the px size of one page unit. */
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
      for (let x = GRID_STEP; x < w; x += GRID_STEP) { ctx.beginPath(); ctx.arc(x, y, DOT_R, 0, Math.PI * 2); ctx.fill(); }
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

/** Draws a cover page (with its `motif`, if any) on a canvas scaled to page units (same look as NotebookCover). */
export function drawCover(ctx, color, title, w, h, motif) {
  const { frame, label, titleText, fontSize } = coverLayout(w, h, title);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  for (const s of motifShapes(motif, w, h)) {
    const path = new Path2D(s.d);
    if (s.fill) {
      ctx.fillStyle = motifInk(s.alpha);
      ctx.fill(path);
    } else {
      ctx.strokeStyle = motifInk(s.alpha);
      ctx.lineWidth = MOTIF_LINE;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(path);
    }
  }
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
