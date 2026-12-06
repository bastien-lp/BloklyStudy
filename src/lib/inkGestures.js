/**
 * inkGestures — what a stroke means beyond its ink.
 * --------------------------------------------------------------------------
 *   - isScribble(): a quick back-and-forth over writing, which erases it;
 *   - recognizeShape(): a stroke held still at its end becomes the perfect
 *     shape it resembles (line, triangle, rectangle, circle, ellipse, polygon);
 *   - curveFill(): points added along a curve where a fast pen left long
 *     straight gaps, so quick round letters keep their round.
 * Pure functions on [x, y, pressure?] points in page units.
 */

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function pathLength(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return [x0, y0, x1, y1];
}

// ── Scribble ────────────────────────────────────────────────────────────────

const SCRIBBLE_PASSES = 4;    // two full round trips: there, back, there, back
const SCRIBBLE_REACH = 0.5;   // each of them across at least half the scribble

/**
 * Whether a stroke is a scribble: much longer than its box is wide, and
 * going back and forth across it — at least two full round trips, each pass
 * covering at least half its width. Handwriting (even joined-up, whose loops
 * go back a little) never does that.
 */
export function isScribble(pts) {
  if (pts.length < 12) return false;
  const [x0, y0, x1, y1] = bounds(pts);
  const w = x1 - x0, h = y1 - y0;
  const diag = Math.hypot(w, h);
  if (diag < 12 || pathLength(pts) < diag * 3) return false;
  // The turning points along the wider side, ignoring jitter under 8 % of the extent.
  const axis = w >= h ? 0 : 1;
  const extent = Math.max(w, h);
  const hysteresis = extent * 0.08;
  const turns = [pts[0][axis]];
  let direction = 0, extreme = pts[0][axis];
  for (const p of pts) {
    const v = p[axis];
    if (direction >= 0 && v < extreme - hysteresis) { if (direction > 0) turns.push(extreme); direction = -1; extreme = v; }
    else if (direction <= 0 && v > extreme + hysteresis) { if (direction < 0) turns.push(extreme); direction = 1; extreme = v; }
    else if ((direction > 0 && v > extreme) || (direction < 0 && v < extreme)) extreme = v;
  }
  turns.push(extreme);
  let passes = 0;
  for (let i = 1; i < turns.length; i++) if (Math.abs(turns[i] - turns[i - 1]) >= extent * SCRIBBLE_REACH) passes++;
  return passes >= SCRIBBLE_PASSES;
}

// ── Shape recognition ───────────────────────────────────────────────────────

function segmentDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Ramer–Douglas–Peucker: the polyline's corners, within `epsilon`. */
function simplify(pts, epsilon) {
  if (pts.length < 3) return pts.slice();
  let index = -1, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segmentDistance(pts[i], pts[0], pts[pts.length - 1]);
    if (d > max) { max = d; index = i; }
  }
  if (max <= epsilon) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, index + 1), epsilon).slice(0, -1), ...simplify(pts.slice(index), epsilon)];
}

const ELLIPSE_STEPS = 96;
function ellipse(cx, cy, rx, ry) {
  const out = [];
  for (let i = 0; i <= ELLIPSE_STEPS; i++) {
    const t = (i / ELLIPSE_STEPS) * Math.PI * 2;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

/** Interior angle (degrees) at b of the corner a-b-c. */
function cornerAngle(a, b, c) {
  const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
  const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** The points at least `step` apart (the first and the last always kept), as [x, y]. */
function spaced(points, step) {
  const out = [[points[0][0], points[0][1]]];
  for (let i = 1; i < points.length - 1; i++) {
    if (dist(points[i], out[out.length - 1]) >= step) out.push([points[i][0], points[i][1]]);
  }
  const last = points[points.length - 1];
  out.push([last[0], last[1]]);
  return out;
}

/**
 * The perfect shape a hand-drawn stroke resembles, as
 * { shape: 'line' | 'triangle' | 'rect' | 'circle' | 'ellipse' | 'polygon', points },
 * or null when it looks like nothing in particular.
 */
export function recognizeShape(raw) {
  if (raw.length < 4) return null;
  const [x0, y0, x1, y1] = bounds(raw);
  const diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 10) return null;
  // Every point a stylus reports adds its jitter to the length of the line:
  // measured on points a little apart, a straight line stays straight.
  const pts = spaced(raw, Math.max(1.5, diag * 0.03));
  const len = pathLength(pts);
  const first = pts[0], last = pts[pts.length - 1];

  // Open: a line, if it is straight enough — barely longer than the distance
  // it covers, or (a shaky stylus line) mostly going one way and never
  // straying from the straight line between its ends.
  const chord = dist(first, last);
  const closed = chord < Math.max(14, len * 0.17);
  if (!closed) {
    const narrow = () => pts.every(p => segmentDistance(p, first, last) <= Math.max(2.5, chord * 0.05));
    const straight = chord / len > 0.86 || (chord / len > 0.7 && narrow());
    return straight ? { shape: 'line', points: [first, last] } : null;
  }

  // Closed and round: a circle, or an ellipse in the stroke's box.
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const radii = pts.map(p => Math.hypot((p[0] - cx) / ((x1 - x0) / 2 || 1), (p[1] - cy) / ((y1 - y0) / 2 || 1)));
  const mean = radii.reduce((s, r) => s + r, 0) / radii.length;
  const spreadR = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length) / mean;
  const corners = simplify(pts, Math.max(4, diag * 0.06));
  if (corners.length > 1 && dist(corners[0], corners[corners.length - 1]) < Math.max(14, len * 0.17)) corners.pop();

  if (spreadR < 0.11 && corners.length >= 5) {
    const w = x1 - x0, h = y1 - y0;
    if (Math.min(w, h) / Math.max(w, h) > 0.82) {
      const r = (w + h) / 4;
      return { shape: 'circle', points: ellipse(cx, cy, r, r) };
    }
    return { shape: 'ellipse', points: ellipse(cx, cy, w / 2, h / 2) };
  }
  const close = c => [...c, c[0]];
  if (corners.length === 3) return { shape: 'triangle', points: close(corners) };
  if (corners.length === 4) {
    const square = corners.every((c, i) => Math.abs(cornerAngle(corners[(i + 3) % 4], c, corners[(i + 1) % 4]) - 90) < 18);
    const level = Math.abs(((Math.atan2(corners[1][1] - corners[0][1], corners[1][0] - corners[0][0]) * 180) / Math.PI) % 90);
    if (square && (level < 12 || level > 78)) return { shape: 'rect', points: close([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) };
    return { shape: 'polygon', points: close(corners) };
  }
  if (corners.length >= 5 && corners.length <= 8) return { shape: 'polygon', points: close(corners) };
  return null;
}

// ── Fast strokes ────────────────────────────────────────────────────────────

/**
 * Fills long gaps between points with a Catmull-Rom curve through their
 * neighbours (pressure interpolated), so a stroke drawn faster than the
 * device reports points stays curved instead of turning into straight chords.
 */
export function curveFill(points, maxGap = 6) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const p0 = points[Math.max(0, i - 2)], p1 = points[i - 1], p2 = points[i], p3 = points[Math.min(points.length - 1, i + 1)];
    const n = Math.floor(dist(p1, p2) / maxGap);
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1), t2 = t * t, t3 = t2 * t;
      const c = (a, b, c2, d) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
      const pt = [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])];
      if (p1.length > 2) pt.push((p1[2] ?? 0.5) + ((p2[2] ?? 0.5) - (p1[2] ?? 0.5)) * t);
      out.push(pt);
    }
    out.push(p2);
  }
  return out;
}
