/**
 * ink — the strokes of the handwritten notebooks: styles, shape, erasing.
 * --------------------------------------------------------------------------
 * A stroke is plain data, so it can be stored as is:
 *   { id, tool: 'pen' | 'highlighter' | 'shape', style?, color, size, pen,
 *     streamline?, dash?, points: [[x, y, pressure], …] }
 * plus, for shapes: { shape, fill? }
 * `dash` makes a pen or a shape dashed: [dash, gap] as they look, in
 * multiples of the thickness (`true` on strokes from before the spacing could
 * be chosen); a dashed pen is drawn at a constant width.
 * in page units (pages are 1000 units wide, see notebookStore). `pen` records
 * whether a real stylus pressure was available; without it the width comes
 * from the speed of the line. `style` picks a pen (PEN_STYLES); strokes saved
 * before styles existed are fountain pens, which is how they were drawn.
 * `streamline` is the stabilisation a stroke was written with while it could
 * be set by hand (since removed); strokes without it use their pen's own, so
 * old strokes keep the exact shape they were written with. A stylus stroke
 * (`pen`) is steadied before it is drawn (inkOutline.steadyStylus): its raw
 * points carry the hand's tremor, which a finger or a mouse never shows.
 *
 * Strokes are drawn as SVG paths (NotebookPage), so they stay sharp at any
 * zoom. Highlighter strokes sit under the ink, translucent. Erasing: with the
 * eraser (eraseAlong) or by scribbling over strokes (scribbledOver); a stroke
 * marked `locked: true` (locked by the user, see inkSelection) is never erased.
 */

import { outlinePolygon, nibOutline, centerline, steadyStylus, svgPathFromOutline, svgPathFromPolyline } from './inkOutline';
import { curveFill } from './inkGestures';
import { newId } from './notebookStore';

/**
 * How each pen draws, each with a look of its own:
 *   fountain     the writing pen: width follows the pressure (or the speed)
 *   ballpoint    a fine, almost even line
 *   brush        swells and thins a lot, long pointed ends
 *   marker       felt-tip: an even, slightly see-through line
 *   pencil       graphite: lighter, with the grain of the paper (`grain`:
 *                drawn through the PENCIL_GRAIN mask)
 *   calligraphy  a flat nib held slanted: broad or hairline by direction
 * `outline` pens are filled shapes whose width follows the pressure; `line`
 * pens are constant-width SVG strokes; `nib` pens are swept flat nibs
 * (nibOutline), whose `edge` (× size) keeps a hairline where they are flat.
 * The fountain pen's numbers never change: strokes saved before styles
 * existed are drawn with it.
 */
export const PEN_STYLES = {
  fountain:    { mode: 'outline', thinning: 0.6, streamline: 0.35 },
  ballpoint:   { mode: 'outline', thinning: 0.06, streamline: 0.25 },
  brush:       { mode: 'outline', thinning: 0.95, streamline: 0.45, taperStart: 60, taperEnd: 110 },
  marker:      { mode: 'line', streamline: 0.3, opacity: 0.86 },
  pencil:      { mode: 'outline', thinning: 0.22, streamline: 0.3, opacity: 0.92, grain: true },
  calligraphy: { mode: 'nib', angle: -40, streamline: 0.4, edge: 0.12 },
};
export const PEN_STYLE_IDS = Object.keys(PEN_STYLES);
const HIGHLIGHTER = { mode: 'line', streamline: 0.45, opacity: 0.4 };
const SHAPE = { mode: 'line', streamline: 0, sharp: true };

export const SIZE_RANGE = {
  pen: [0.6, 24],
  highlighter: [6, 60],
  eraser: [4, 80],
  text: [10, 120],   // font size of text boxes
};

export function styleOf(stroke) {
  if (stroke.tool === 'highlighter') return HIGHLIGHTER;
  if (stroke.tool === 'shape') return SHAPE;
  return PEN_STYLES[stroke.style] || PEN_STYLES.fountain;
}

/**
 * The pencil's grain: a tile (page units) of specks, the same for every
 * screen and export. Each speck is [x, y, size, alpha]: how much graphite is
 * missing there (the paper showing through). Seeded, so it never changes.
 * `id`: the SVG mask made of it (NotebookInk defines it in the document).
 */
export const PENCIL_GRAIN = (() => {
  const tile = 9;
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const specks = Array.from({ length: 70 }, () => [rand() * tile, rand() * tile, 0.5 + rand() * 1.1, 0.25 + rand() * 0.6]);
  return { id: 'nb-pencil-grain', tile, base: 0.86, specks };
})();

/**
 * What to draw for a stroke: { d, line, opacity, edge?, grain? } — `line`
 * strokes are SVG strokes of width `stroke.size`, the others are filled
 * (`edge`: also stroked, that wide, to keep a hairline; `grain`: through the
 * pencil's grain). `live` leaves the end of a stroke still being written
 * untapered.
 */
export function strokeGeometry(stroke, live = false) {
  const st = styleOf(stroke);
  // The stabilisation the stroke was written with (stored on it), else its style's.
  const streamline = stroke.streamline ?? st.streamline;
  // A stylus line is steadied first (see steadyStylus); a finger's or a mouse's is drawn as it came.
  const points = stroke.pen && !st.sharp ? steadyStylus(stroke.points, stylusStep(stroke)) : stroke.points;
  if (st.mode === 'line' || stroke.dash) {
    const pts = st.sharp ? points : curveFill(points);
    return { d: svgPathFromPolyline(centerline(pts, st.sharp ? 0 : streamline), st.sharp), line: true, opacity: st.opacity ?? 1 };
  }
  if (st.mode === 'nib') {
    const poly = nibOutline(curveFill(points), { size: stroke.size, angle: st.angle, pen: stroke.pen, streamline });
    return { d: svgPathFromOutline(poly), line: false, opacity: st.opacity ?? 1, edge: stroke.size * st.edge };
  }
  const poly = outlinePolygon(curveFill(points), {
    size: stroke.size, thinning: st.thinning, simulatePressure: !stroke.pen, streamline,
    taperStart: st.taperStart, taperEnd: st.taperEnd, last: !live,
  });
  return { d: svgPathFromOutline(poly), line: false, opacity: st.opacity ?? 1, grain: Boolean(st.grain) };
}

/**
 * How far apart (page units) the steadied points of a stylus line are: a
 * fraction of its width, so a fine pen keeps the detail of small writing and
 * a wide highlighter evens out more.
 */
const stylusStep = stroke => Math.min(4, Math.max(0.6, stroke.size * 0.2));

/** Whether a stroke is drawn as a constant-width line (highlighter, felt-tip, shapes, dashes), not a filled outline. */
export const isLineStroke = stroke => styleOf(stroke).mode === 'line' || Boolean(stroke.dash);

const OLD_DASH = [3, 2.4]; // dashes before their spacing could be chosen (× thickness, as drawn)

/**
 * The SVG / canvas dash pattern of a dashed stroke, in page units, or null.
 * Round line caps lengthen each dash and shorten each gap by one thickness:
 * the pattern makes up for it, so [dash, gap] look the size they say — and a
 * dash of 1 or less is a round dot.
 */
export function dashPattern(stroke) {
  if (!stroke.dash) return null;
  if (!Array.isArray(stroke.dash)) return OLD_DASH.map(v => v * stroke.size);
  const [dash, gap] = stroke.dash;
  return [Math.max(0.01, (dash - 1) * stroke.size), (gap + 1) * stroke.size];
}

export const dashOf = stroke => dashPattern(stroke)?.map(v => v.toFixed(2)).join(' ');

// Finished strokes never change, so their shape and bounds are computed once.
const geometryCache = new WeakMap();
const boundsCache = new WeakMap();

export function cachedGeometry(stroke) {
  let g = geometryCache.get(stroke);
  if (!g) { g = strokeGeometry(stroke); geometryCache.set(stroke, g); }
  return g;
}

export function strokeBounds(stroke) {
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

// ── Erasing ─────────────────────────────────────────────────────────────────

/** Distance from (px, py) to the segment a–b. */
export function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether the stroke's box comes within `r` of the segment a–b (a cheap first test). */
function nearBox(stroke, a, b, r) {
  const [x0, y0, x1, y1] = strokeBounds(stroke);
  return Math.max(a[0], b[0]) >= x0 - r && Math.min(a[0], b[0]) <= x1 + r
    && Math.max(a[1], b[1]) >= y0 - r && Math.min(a[1], b[1]) <= y1 + r;
}

/** Inserts points so that no two neighbours are further apart than `step`. */
function densify(points, step) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, ap = 0.5] = points[i - 1];
    const [bx, by, bp = 0.5] = points[i];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / step);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      out.push([ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t]);
    }
    out.push(points[i]);
  }
  return out;
}

/**
 * The strokes a scribble crosses out: those lying mostly inside its box that
 * it actually runs over. Returns their ids — none means the scribble was meant
 * as ink.
 */
export function scribbledOver(strokes, scribble) {
  const pad = Math.max(6, scribble.size);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of scribble.points) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const sp = scribble.points;
  const ids = [];
  for (const s of strokes) {
    if (s.locked) continue;
    const [a0, b0, a1, b1] = strokeBounds(s);
    if (a1 < x0 || a0 > x1 || b1 < y0 || b0 > y1) continue;
    const pts = s.points.length > 1 ? densify(s.points, 3) : s.points;
    const inBox = pts.filter(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1).length;
    if (inBox / pts.length < 0.6) continue;
    const reach = (s.size + scribble.size) / 2 + 2;
    const crossed = pts.some(([x, y], j) => j % 2 === 0
      && sp.some((q, i) => i > 0 && segmentDistance(x, y, sp[i - 1], q) <= reach));
    if (crossed) ids.push(s.id);
  }
  return ids;
}

/**
 * Erases what an eraser of radius `r` covers while moving from a to b.
 *   precise: cuts strokes where they are erased (the pieces left become
 *            strokes of their own); otherwise whole strokes go.
 * Returns the new list, or the same array when nothing was touched.
 */
export function eraseAlong(strokes, a, b, r, precise) {
  let changed = false;
  const out = [];
  for (const s of strokes) {
    if (s.locked || !nearBox(s, a, b, r)) { out.push(s); continue; }
    const reach = r + s.size / 2;
    const covered = ([x, y]) => segmentDistance(x, y, a, b) <= reach;
    if (!precise) {
      const pts = s.points.length > 1 ? densify(s.points, Math.max(1, r / 2)) : s.points;
      if (pts.some(covered)) changed = true; else out.push(s);
      continue;
    }
    const pts = s.points.length > 1 ? densify(s.points, Math.max(0.8, Math.min(4, r / 3))) : s.points;
    if (!pts.some(covered)) { out.push(s); continue; }
    changed = true;
    // Keep the runs of points the eraser did not reach.
    let run = [];
    const flush = () => {
      if (run.length >= 2) out.push({ ...s, id: newId(), points: run });
      run = [];
    };
    for (const p of pts) { if (covered(p)) flush(); else run.push(p); }
    flush();
  }
  return changed ? out : strokes;
}
