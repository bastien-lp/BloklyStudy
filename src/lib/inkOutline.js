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
