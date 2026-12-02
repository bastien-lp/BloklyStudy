/**
 * inkOutline — the shape of a handwritten line.
 * --------------------------------------------------------------------------
 * Turns the points a pen went through into the outline of a filled shape
 * whose width follows the pressure — or, without a stylus, the speed (a quick
 * flick is thinner, like real ink). The ONE place that decides what a line
 * looks like: swapping the algorithm (e.g. for the perfect-freehand library)
 * changes nothing else in the notebooks.
 *
 * Points are [x, y, pressure] in page units; the result is a closed polygon
 * [[x, y], …] meant for svgPathFromOutline().
 */

const STREAMLINE = 0.42; // how far each point trails the pointer (0 = raw, 1 = frozen): smooths the jitter
const MIN_STEP = 0.35;   // page units: closer points add nothing but noise
const CAP_STEPS = 8;     // points in each round end cap

/** The stroke's points, smoothed, with a pressure for each. */
function smoothPoints(points, size, simulatePressure) {
  const out = [];
  const follow = 1 - STREAMLINE;
  let pressure = 0.5;
  for (const [x, y, raw = 0.5] of points) {
    if (!out.length) {
      out.push({ x, y, p: simulatePressure ? 0.5 : raw });
      continue;
    }
    const last = out[out.length - 1];
    const nx = last.x + (x - last.x) * follow;
    const ny = last.y + (y - last.y) * follow;
    const step = Math.hypot(nx - last.x, ny - last.y);
    if (step < MIN_STEP) continue;
    if (simulatePressure) {
      // Fast = thin: the step length against the line's size sets the target.
      const target = 1 - Math.min(1, step / (size * 1.6));
      pressure += (target - pressure) * 0.25;
    } else {
      pressure = raw;
    }
    out.push({ x: nx, y: ny, p: pressure });
  }
  // End exactly where the pen lifted, not where the smoothing lagged behind.
  const [lx, ly, lp = pressure] = points[points.length - 1] || [];
  const tail = out[out.length - 1];
  if (tail && points.length > 1 && Math.hypot(lx - tail.x, ly - tail.y) >= MIN_STEP) {
    out.push({ x: lx, y: ly, p: simulatePressure ? pressure : lp });
  }
  return out;
}

/** Points of a half circle around (cx, cy), from angle `from`, turning by -π. */
function halfCircle(cx, cy, r, from) {
  const pts = [];
  for (let k = 1; k < CAP_STEPS; k++) {
    const a = from - (Math.PI * k) / CAP_STEPS;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/**
 * @param {number[][]} points   [x, y, pressure]
 * @param {object} opts
 *   size              line width at medium pressure, in page units
 *   thinning          how much pressure changes the width (0 = constant)
 *   simulatePressure  derive the width from the speed (mouse, finger)
 */
export function outlinePolygon(points, { size, thinning = 0.6, simulatePressure = false }) {
  if (!points?.length) return [];
  const pts = smoothPoints(points, size, simulatePressure);
  const radius = p => Math.max(0.3, size * (0.5 - thinning * (0.5 - Math.min(1, Math.max(0, p)))));

  if (pts.length === 1) {
    const { x, y, p } = pts[0];
    const r = radius(p);
    return [...halfCircle(x, y, r, Math.PI / 2), [x, y - r], ...halfCircle(x, y, r, -Math.PI / 2), [x, y + r]];
  }

  const left = [];
  const right = [];
  let dir = [1, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 0) dir = [(b.x - a.x) / len, (b.y - a.y) / len];
    const r = radius(pts[i].p);
    left.push([pts[i].x - dir[1] * r, pts[i].y + dir[0] * r]);
    right.push([pts[i].x + dir[1] * r, pts[i].y - dir[0] * r]);
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  const startDir = Math.atan2(pts[1].y - first.y, pts[1].x - first.x);
  const endDir = Math.atan2(last.y - pts[pts.length - 2].y, last.x - pts[pts.length - 2].x);
  const endCap = halfCircle(last.x, last.y, radius(last.p), endDir + Math.PI / 2);
  const startCap = halfCircle(first.x, first.y, radius(first.p), startDir - Math.PI / 2);

  return [...left, ...endCap, ...right.reverse(), ...startCap];
}

/** A closed polygon as a smooth SVG path (quadratic curves through the midpoints). */
export function svgPathFromOutline(poly) {
  const n = poly.length;
  if (n < 3) return '';
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const f = v => v.toFixed(2);
  const start = mid(poly[n - 1], poly[0]);
  let d = `M${f(start[0])},${f(start[1])}`;
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const m = mid(p, poly[(i + 1) % n]);
    d += ` Q${f(p[0])},${f(p[1])} ${f(m[0])},${f(m[1])}`;
  }
  return `${d} Z`;
}
