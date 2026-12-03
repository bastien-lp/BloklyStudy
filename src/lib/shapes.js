/**
 * shapes — the geometric shapes of the notebooks, as polylines.
 * --------------------------------------------------------------------------
 * A shape is stored as an ordinary stroke ({ tool: 'shape', shape, points }),
 * drawn with crisp corners at a constant width (ink.js). Being a stroke, it is
 * erased, recoloured, selected and moved like any line — nothing special to
 * maintain. `a` and `b` are the two corners dragged out by the user. A shape
 * can be redrawn as another type in the same place (reshape), or reshaped by
 * dragging its points (shapeHandles, moveShapeHandle); a selected circle or
 * ellipse also shows its centre (shapeCenter).
 */

export const SHAPE_TYPES = ['line', 'arrow', 'rect', 'circle', 'ellipse', 'triangle', 'rightTriangle'];

const ELLIPSE_STEPS = 96;
const close = pts => [...pts, pts[0]];

function ellipse(cx, cy, rx, ry) {
  const pts = [];
  for (let i = 0; i < ELLIPSE_STEPS; i++) {
    const t = (i / ELLIPSE_STEPS) * Math.PI * 2;
    pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return close(pts);
}

/** The points of a shape dragged from `a` to `b` ([x, y] in page units). */
export function shapePoints(type, [ax, ay], [bx, by], size = 3) {
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx);
  const y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  switch (type) {
    case 'line':
      return [[ax, ay], [bx, by]];
    case 'arrow': {
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const head = Math.min(len * 0.35, 18 + size * 3);
      const ang = Math.atan2(by - ay, bx - ax);
      const wing = s => [bx - head * Math.cos(ang + s * 0.45), by - head * Math.sin(ang + s * 0.45)];
      return [[ax, ay], [bx, by], wing(1), [bx, by], wing(-1)];
    }
    case 'rect':
      return close([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    case 'circle': {
      const r = Math.max(x1 - x0, y1 - y0) / 2;
      return ellipse(ax + Math.sign(bx - ax || 1) * r, ay + Math.sign(by - ay || 1) * r, r, r);
    }
    case 'ellipse':
      return ellipse((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2);
    case 'triangle':
      return close([[(x0 + x1) / 2, y0], [x1, y1], [x0, y1]]);
    case 'rightTriangle':
      return close([[x0, y0], [x0, y1], [x1, y1]]);
    default:
      return [[ax, ay], [bx, by]];
  }
}

// ── Handles: reshaping a shape by its points ────────────────────────────────

const ELLIPSE_POINTS = ELLIPSE_STEPS + 1;  // closed: the last point repeats the first
const QUARTER = ELLIPSE_STEPS / 4;          // points between two ends of the axes
const POLYGONS = ['rect', 'triangle', 'rightTriangle', 'polygon'];
const MAX_VERTICES = 12;
const isClosed = p => p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 0.5;
const xy = p => [p[0], p[1]];

/**
 * The points a shape can be reshaped by, in page units: the ends of a line
 * or an arrow, the corners of a polygon, the ends of an ellipse's axes. Null
 * when it has none (not a shape, or a piece of one left by the eraser).
 */
export function shapeHandles(stroke) {
  if (stroke?.tool !== 'shape') return null;
  const p = stroke.points;
  if ((stroke.shape === 'line' && p.length === 2) || (stroke.shape === 'arrow' && p.length === 5)) return [xy(p[0]), xy(p[1])];
  if ((stroke.shape === 'circle' || stroke.shape === 'ellipse') && p.length === ELLIPSE_POINTS && isClosed(p)) {
    return [0, 1, 2, 3].map(k => xy(p[k * QUARTER]));
  }
  if (POLYGONS.includes(stroke.shape) && isClosed(p) && p.length - 1 <= MAX_VERTICES) return p.slice(0, -1).map(xy);
  return null;
}

/**
 * The centre of a circle or an ellipse that can still be reshaped (see
 * shapeHandles), in page units; null for any other stroke.
 */
export function shapeCenter(stroke) {
  if (stroke?.tool !== 'shape' || (stroke.shape !== 'circle' && stroke.shape !== 'ellipse')) return null;
  const p = stroke.points;
  if (p.length !== ELLIPSE_POINTS || !isClosed(p)) return null;
  return [(p[0][0] + p[2 * QUARTER][0]) / 2, (p[0][1] + p[2 * QUARTER][1]) / 2];
}

/**
 * The shape once its handle `i` (see shapeHandles) is dragged to `q`. A
 * polygon's corner moves freely (a rectangle becomes any quadrilateral); an
 * ellipse's axis follows the handle and the other axis stays square to it; a
 * circle stays round.
 */
export function moveShapeHandle(stroke, i, q) {
  const p = stroke.points;
  const to = xy(q);
  if (stroke.shape === 'line') return { ...stroke, points: i === 0 ? [to, xy(p[1])] : [xy(p[0]), to] };
  if (stroke.shape === 'arrow') {
    const [a, b] = i === 0 ? [to, xy(p[1])] : [xy(p[0]), to];
    return { ...stroke, points: shapePoints('arrow', a, b, stroke.size) };
  }
  if (stroke.shape === 'circle' || stroke.shape === 'ellipse') {
    const c = [(p[0][0] + p[2 * QUARTER][0]) / 2, (p[0][1] + p[2 * QUARTER][1]) / 2];
    let u = [p[0][0] - c[0], p[0][1] - c[1]];               // half the first axis (handle 0)
    let v = [p[QUARTER][0] - c[0], p[QUARTER][1] - c[1]];   // half the second axis (handle 1)
    const turn = Math.sign(u[0] * v[1] - u[1] * v[0]) || 1; // which way the points go round
    const sign = i < 2 ? 1 : -1;                            // handles 2 and 3 are the far ends
    const r = [(to[0] - c[0]) * sign, (to[1] - c[1]) * sign];
    const len = Math.hypot(r[0], r[1]) || 1;
    const lu = Math.hypot(u[0], u[1]) || 1, lv = Math.hypot(v[0], v[1]) || 1;
    if (stroke.shape === 'circle') {
      u = [(u[0] / lu) * len, (u[1] / lu) * len];
      v = [(v[0] / lv) * len, (v[1] / lv) * len];
    } else if (i % 2 === 0) {
      u = r;
      v = [(-r[1] / len) * lv * turn, (r[0] / len) * lv * turn];
    } else {
      v = r;
      u = [(r[1] / len) * lu * turn, (-r[0] / len) * lu * turn];
    }
    const points = [];
    for (let k = 0; k <= ELLIPSE_STEPS; k++) {
      const t = (k / ELLIPSE_STEPS) * Math.PI * 2;
      points.push([c[0] + u[0] * Math.cos(t) + v[0] * Math.sin(t), c[1] + u[1] * Math.cos(t) + v[1] * Math.sin(t)]);
    }
    return { ...stroke, points };
  }
  const corners = p.slice(0, -1).map(xy);
  corners[i] = to;
  const shape = stroke.shape === 'rect' ? 'polygon' : stroke.shape === 'rightTriangle' ? 'triangle' : stroke.shape;
  return { ...stroke, shape, points: [...corners, corners[0]] };
}

/** A shape stroke redrawn as another type of shape in the same box (lines keep their direction). */
export function reshape(stroke, type) {
  const pts = stroke.points;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const linear = s => s === 'line' || s === 'arrow';
  const [a, b] = linear(stroke.shape) && linear(type)
    ? [pts[0].slice(0, 2), pts[1].slice(0, 2)]
    : [[x0, y0], [x1, y1]];
  return { ...stroke, shape: type, points: shapePoints(type, a, b, stroke.size) };
}
