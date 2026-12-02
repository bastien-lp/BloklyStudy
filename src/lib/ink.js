/**
 * ink — the strokes of the handwritten notebooks, and how they are drawn.
 * --------------------------------------------------------------------------
 * A stroke is plain data, so it can be stored as is:
 *   { id, tool: 'pen' | 'highlighter', color, size, pen, points: [[x, y, pressure], …] }
 * in page units (pages are 1000 units wide, see notebookStore). `pen` records
 * whether a real stylus pressure was available; without it the width comes
 * from the speed of the line (inkOutline).
 *
 * Highlighter strokes are drawn first and translucent, so pen ink always sits
 * on top of them, as on paper.
 */

import { outlinePolygon, svgPathFromOutline } from './inkOutline';

export const PEN_COLORS = ['#1F2328', '#1F4FA3', '#C0392B', '#1E7A4C', '#7B3FA0'];
export const HIGHLIGHT_COLORS = ['#FFD84D', '#7CF29C', '#7CC8FF', '#FF9ED2'];
export const PEN_SIZES = [2, 3.5, 6];
export const HIGHLIGHT_SIZES = [16, 24, 34];
export const ERASER_RADIUS = 14;
const HIGHLIGHT_ALPHA = 0.38;

const optionsFor = stroke => (stroke.tool === 'highlighter'
  ? { size: stroke.size, thinning: 0, simulatePressure: false }
  : { size: stroke.size, thinning: 0.6, simulatePressure: !stroke.pen });

/** The fillable shape of a stroke. */
export const strokePath = stroke => new Path2D(svgPathFromOutline(outlinePolygon(stroke.points, optionsFor(stroke))));

// Finished strokes never change, so their shape and bounds are computed once.
const pathCache = new WeakMap();
const boundsCache = new WeakMap();

function cachedPath(stroke) {
  let p = pathCache.get(stroke);
  if (!p) { p = strokePath(stroke); pathCache.set(stroke, p); }
  return p;
}

function strokeBounds(stroke) {
  let b = boundsCache.get(stroke);
  if (!b) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of stroke.points) {
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const pad = stroke.size;
    b = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    boundsCache.set(stroke, b);
  }
  return b;
}

function paint(ctx, stroke, path) {
  ctx.globalAlpha = stroke.tool === 'highlighter' ? HIGHLIGHT_ALPHA : 1;
  ctx.fillStyle = stroke.color;
  ctx.fill(path);
}

/** Draws finished strokes; `unitsToPx` maps page units to canvas pixels. */
export function drawStrokes(ctx, strokes, unitsToPx) {
  ctx.save();
  ctx.setTransform(unitsToPx, 0, 0, unitsToPx, 0, 0);
  for (const s of strokes) if (s.tool === 'highlighter') paint(ctx, s, cachedPath(s));
  for (const s of strokes) if (s.tool !== 'highlighter') paint(ctx, s, cachedPath(s));
  ctx.restore();
}

/** Draws the stroke being written (its points still change: nothing cached). */
export function drawLiveStroke(ctx, stroke, unitsToPx) {
  ctx.save();
  ctx.setTransform(unitsToPx, 0, 0, unitsToPx, 0, 0);
  paint(ctx, stroke, strokePath(stroke));
  ctx.restore();
}

/** Distance from (px, py) to the segment a–b. */
function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether an eraser of radius `r` at (x, y) touches the stroke. */
export function hitsStroke(stroke, x, y, r) {
  const [x0, y0, x1, y1] = strokeBounds(stroke);
  if (x < x0 - r || x > x1 + r || y < y0 - r || y > y1 + r) return false;
  const reach = r + stroke.size / 2;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach;
  for (let i = 1; i < pts.length; i++) if (segmentDistance(x, y, pts[i - 1], pts[i]) <= reach) return true;
  return false;
}
