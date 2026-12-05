/**
 * inkOutline — the shape of a handwritten line.
 * --------------------------------------------------------------------------
 * Two ways to draw a line:
 *   - outlinePolygon(): the outline of a filled shape whose width follows the
 *     pressure — or, without a stylus, the speed (a quick flick is thinner,
 *     like real ink) — with optional tapered ends. For pens and brushes.
 *     Computed by perfect-freehand (MIT, no dependencies), the reference for
 *     pressure-sensitive digital ink.
 *   - centerline(): the smoothed path of a constant-width line, drawn as an
 *     SVG stroke. For highlighters, felt-tips and shapes: no outline to
 *     recompute, so a wide line cannot wobble while it is being drawn.
 * Both return data for an SVG path (svgPathFromOutline / svgPathFromPolyline).
 *
 * The ONE place that decides what a line looks like: changing the algorithm
 * changes nothing else.
 *
 * Points are [x, y, pressure] in page units.
 */

import { getStroke } from 'perfect-freehand';

const MIN_STEP = 0.35; // page units: closer points add nothing but noise
const SMOOTHING = 0.5; // how soft the outline's edges are (perfect-freehand)

/**
 * The smoothed centre line of a constant-width stroke, as [[x, y], …]: each
 * point trails the pointer by `streamline` (0 = raw), and the line still ends
 * exactly where the pen is (or lifted).
 */
export function centerline(points, streamline = 0.35) {
  const out = [];
  const follow = 1 - streamline;
  for (const [x, y] of points) {
    if (!out.length) { out.push([x, y]); continue; }
    const [lx, ly] = out[out.length - 1];
    const nx = lx + (x - lx) * follow;
    const ny = ly + (y - ly) * follow;
    if (Math.hypot(nx - lx, ny - ly) >= MIN_STEP) out.push([nx, ny]);
  }
  const [ex, ey] = points[points.length - 1] || [];
  const tail = out[out.length - 1];
  if (tail && points.length > 1 && Math.hypot(ex - tail[0], ey - tail[1]) >= MIN_STEP) out.push([ex, ey]);
  return out;
}

/**
 * @param {number[][]} points   [x, y, pressure]
 * @param {object} o
 *   size              line width (diameter) at medium pressure, in page units
 *   thinning          how much pressure changes the width (0 = constant)
 *   simulatePressure  derive the width from the speed (mouse, finger)
 *   streamline        how much the line trails the pointer, 0..1 (smooths the jitter)
 *   taperStart/End    length (page units) over which each end thins to a point
 *   last              the stroke is finished (while it is drawn, its end stays open)
 */
export function outlinePolygon(points, { size, thinning = 0.6, simulatePressure = false, streamline = 0.35,
  taperStart = 0, taperEnd = 0, last = true }) {
  if (!points?.length) return [];
  return getStroke(points, {
    size, thinning, streamline, simulatePressure, smoothing: SMOOTHING, last,
    start: { taper: taperStart, cap: true },
    end: { taper: taperEnd, cap: true },
  });
}

/**
 * The outline of a line drawn with a flat, slanted nib (calligraphy): the nib
 * is a segment `size` long held at `angle` degrees, swept along the line. So
 * the width follows the direction — broad across the nib, a hairline along
 * it — and, with a stylus, the pressure. Square ends, like a cut nib.
 *
 * The outline may cross itself where the line turns through the nib's
 * direction: filled with the nonzero rule (SVG's and the canvas' default),
 * it is still the swept shape, and the inside of a loop stays empty.
 * A hairline where the outline is flat comes from drawing its edge too
 * (strokeGeometry's `edge`).
 *
 * @param {number[][]} points [x, y, pressure]
 * @param {object} o  size, angle (degrees), pen (real pressure), streamline
 */
export function nibOutline(points, { size, angle = -40, pen = false, streamline = 0.35 }) {
  if (!points?.length) return [];
  // The smoothed line, pressure carried along.
  const follow = 1 - streamline;
  const pts = [];
  for (const [x, y, p = 0.5] of points) {
    const last = pts[pts.length - 1];
    if (!last) { pts.push([x, y, p]); continue; }
    const nx = last[0] + (x - last[0]) * follow;
    const ny = last[1] + (y - last[1]) * follow;
    if (Math.hypot(nx - last[0], ny - last[1]) >= MIN_STEP) pts.push([nx, ny, last[2] + (p - last[2]) * follow]);
  }
  const [ex, ey, ep = 0.5] = points[points.length - 1];
  const tail = pts[pts.length - 1];
  if (points.length > 1 && Math.hypot(ex - tail[0], ey - tail[1]) >= MIN_STEP) pts.push([ex, ey, ep]);
  if (pts.length === 1) pts.push([pts[0][0] + 0.01, pts[0][1], pts[0][2]]); // a dot: the nib's own mark

  const a = (angle * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a);
  const left = [], right = [];
  for (const [x, y, p] of pts) {
    const half = (size / 2) * (pen ? 0.55 + 0.9 * p : 1);
    left.push([x + ux * half, y + uy * half]);
    right.push([x - ux * half, y - uy * half]);
  }
  return [...left, ...right.reverse()];
}

const f = v => v.toFixed(2);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** A closed polygon as a smooth SVG path (quadratic curves through the midpoints). */
export function svgPathFromOutline(poly) {
  const n = poly.length;
  if (n < 3) return '';
  const start = mid(poly[n - 1], poly[0]);
  let d = `M${f(start[0])},${f(start[1])}`;
  for (let i = 0; i < n; i++) {
    const m = mid(poly[i], poly[(i + 1) % n]);
    d += ` Q${f(poly[i][0])},${f(poly[i][1])} ${f(m[0])},${f(m[1])}`;
  }
  return `${d} Z`;
}

/**
 * An open polyline as a smooth SVG path. `sharp` keeps the corners (shapes):
 * straight segments instead of curves through the midpoints.
 */
export function svgPathFromPolyline(pts, sharp = false) {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${f(pts[0][0])},${f(pts[0][1])} l0.01,0`; // a dot: a zero-length line still gets its round caps
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  if (sharp || n === 2) {
    for (let i = 1; i < n; i++) d += ` L${f(pts[i][0])},${f(pts[i][1])}`;
    return d;
  }
  for (let i = 1; i < n - 1; i++) {
    const m = mid(pts[i], pts[i + 1]);
    d += ` Q${f(pts[i][0])},${f(pts[i][1])} ${f(m[0])},${f(m[1])}`;
  }
  return `${d} L${f(pts[n - 1][0])},${f(pts[n - 1][1])}`;
}
