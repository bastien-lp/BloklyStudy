/**
 * shapes — the geometric shapes of the notebooks, as polylines.
 * --------------------------------------------------------------------------
 * A shape is stored as an ordinary stroke ({ tool: 'shape', shape, points }),
 * drawn with crisp corners at a constant width (ink.js). Being a stroke, it is
 * erased, recoloured, selected and moved like any line — nothing special to
 * maintain. `a` and `b` are the two corners dragged out by the user. A shape
 * can be redrawn as another type in the same place (reshape).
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
