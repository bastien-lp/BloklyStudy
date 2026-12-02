/**
 * geometryTools — the drawing instruments: ruler, set square, protractor, compass.
 * --------------------------------------------------------------------------
 * An instrument lies on one page: { type, pageId, x, y, angle, radius? }, in
 * page units, `angle` in degrees. Its shape is described in its own frame —
 * origin at (x, y), turned by `angle` — and its edges are what a pen held
 * against it follows (pickEdge / snapTo):
 *   ruler       two long edges                    → straight lines (length in cm)
 *   square      two legs and the hypotenuse       → straight lines
 *   protractor  its arc and baseline; from its centre, rays at whole degrees
 *   compass     a circle of the set radius around the needle → arcs, circles
 *
 * Real scale: a page is A4 (210 mm, 1000 units wide), so graduations measure
 * the page as a real ruler would measure the printed sheet.
 */

export const MM = 1000 / 210;
export const INSTRUMENTS = ['ruler', 'square', 'protractor', 'compass'];

export const RULER = { len: 200 * MM, width: 16 * MM };   // 20 cm × 1.6 cm
export const SQUARE = { leg: 120 * MM };                  // 12 cm legs, right angle at the origin
export const PROTRACTOR = { r: 60 * MM };                 // 6 cm radius, centre at the origin
const COMPASS = { r: 30 * MM, min: 4 * MM, max: 160 * MM };
const ROTATION_SNAP = 15;  // degrees: a turn lets go into the nearest multiple…
const SNAP_WITHIN = 2;     // …when it is this close to it

const rad = deg => (deg * Math.PI) / 180;
const deg = r => (r * 180) / Math.PI;

/** A new instrument of `type`, its middle at (cx, cy). */
export function newInstrument(type, pageId, [cx, cy]) {
  switch (type) {
    case 'ruler': return { type, pageId, x: cx - RULER.len / 2, y: cy - RULER.width / 2, angle: 0 };
    case 'square': return { type, pageId, x: cx - SQUARE.leg / 3, y: cy - SQUARE.leg / 3, angle: 0 };
    case 'protractor': return { type, pageId, x: cx, y: cy + PROTRACTOR.r / 2, angle: 0 };
    default: return { type: 'compass', pageId, x: cx - COMPASS.r / 2, y: cy, angle: 0, radius: COMPASS.r };
  }
}

export function toWorld(inst, [lx, ly]) {
  const c = Math.cos(rad(inst.angle)), s = Math.sin(rad(inst.angle));
  return [inst.x + lx * c - ly * s, inst.y + lx * s + ly * c];
}

export function toLocal(inst, [x, y]) {
  const c = Math.cos(rad(inst.angle)), s = Math.sin(rad(inst.angle));
  const dx = x - inst.x, dy = y - inst.y;
  return [dx * c + dy * s, -dx * s + dy * c];
}

/** The point an instrument turns around, in its own frame. */
export function pivotOf(inst) {
  if (inst.type === 'ruler') return [RULER.len / 2, RULER.width / 2];
  if (inst.type === 'square') return [SQUARE.leg / 3, SQUARE.leg / 3];
  return [0, 0];
}

/**
 * Where the rotation knob is, in the instrument's frame (the compass turns by
 * its pencil). Always well away from the pivot: a knob on the pivot itself
 * would give no direction to turn towards.
 */
export function knobOf(inst) {
  if (inst.type === 'ruler') return [RULER.len - 15 * MM, RULER.width + 9 * MM];   // under its right end
  if (inst.type === 'square') return [SQUARE.leg * 0.56, SQUARE.leg * 0.56];        // past the hypotenuse
  if (inst.type === 'protractor') return [0, -PROTRACTOR.r * 0.45];
  return null;
}

/** Where the knob's stem meets the body (none when the knob sits on it). */
export function knobStemOf(inst) {
  if (inst.type === 'ruler') return [RULER.len - 15 * MM, RULER.width];
  if (inst.type === 'square') return [SQUARE.leg / 2, SQUARE.leg / 2];
  return null;
}

/** The instrument turned so that its knob points from the pivot towards page point `p`. */
export function turnByKnob(inst, p) {
  const [px, py] = pivotOf(inst);
  const [kx, ky] = knobOf(inst);
  const [wx, wy] = toWorld(inst, [px, py]);
  return turnTo(inst, deg(Math.atan2(p[1] - wy, p[0] - wx)) - deg(Math.atan2(ky - py, kx - px)));
}

/** The outline of the instrument's body, in its frame (none for the compass). */
function bodyOf(inst) {
  if (inst.type === 'ruler') return [[0, 0], [RULER.len, 0], [RULER.len, RULER.width], [0, RULER.width]];
  if (inst.type === 'square') return [[0, 0], [SQUARE.leg, 0], [0, SQUARE.leg]];
  if (inst.type === 'protractor') {
    const pts = [];
    for (let i = 0; i <= 36; i++) { const t = (Math.PI * i) / 36; pts.push([PROTRACTOR.r * Math.cos(t), -PROTRACTOR.r * Math.sin(t)]); }
    return pts;
  }
  return null;
}

/** The straight edges a pen can follow, in the instrument's frame. */
function linesOf(inst) {
  if (inst.type === 'ruler') return [[[0, 0], [RULER.len, 0]], [[0, RULER.width], [RULER.len, RULER.width]]];
  if (inst.type === 'square') return [[[0, 0], [SQUARE.leg, 0]], [[0, 0], [0, SQUARE.leg]], [[SQUARE.leg, 0], [0, SQUARE.leg]]];
  if (inst.type === 'protractor') return [[[-PROTRACTOR.r, 0], [PROTRACTOR.r, 0]]];
  return [];
}

function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function insidePoly([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/**
 * What part of the instrument is at page point `p`:
 * 'rotate' (the knob), 'needle' / 'pencil' (compass), 'body', or null.
 * `tol` is the reach in page units. With `finger`, the whole body grabs (a
 * finger never draws along an edge).
 */
export function hitInstrument(inst, p, tol, finger = false) {
  const l = toLocal(inst, p);
  const near = q => Math.hypot(l[0] - q[0], l[1] - q[1]) <= tol;
  if (inst.type === 'compass') {
    if (near([0, 0])) return 'needle';
    if (near([inst.radius, 0])) return 'pencil';
    return null;
  }
  const knob = knobOf(inst);
  if (knob && near(knob)) return 'rotate';
  if (!insidePoly(l, bodyOf(inst))) return null;
  if (finger) return 'body';
  // Close to an edge, a pen draws along it instead of moving the instrument.
  const toEdge = Math.min(...linesOf(inst).map(([a, b]) => segDist(l, a, b)),
    inst.type === 'protractor' ? Math.abs(Math.hypot(l[0], l[1]) - PROTRACTOR.r) : Infinity);
  return toEdge > tol ? 'body' : null;
}

/**
 * The edge a pen starting at page point `p` follows, if one is within `tol`:
 * { kind: 'line', a, b } | { kind: 'circle', r } | { kind: 'ray' } — in the
 * instrument's frame, with the instrument attached — or null.
 */
export function pickEdge(inst, p, tol) {
  const l = toLocal(inst, p);
  let best = null;
  const consider = (dist, edge) => { if (dist <= tol && (!best || dist < best.dist)) best = { dist, edge }; };
  if (inst.type === 'compass') {
    consider(Math.abs(Math.hypot(l[0], l[1]) - inst.radius), { kind: 'circle', r: inst.radius });
  } else {
    if (inst.type === 'protractor') {
      consider(Math.hypot(l[0], l[1]) * 0.5, { kind: 'ray' }); // the centre wins against the baseline
      if (l[1] <= tol) consider(Math.abs(Math.hypot(l[0], l[1]) - PROTRACTOR.r), { kind: 'circle', r: PROTRACTOR.r });
    }
    for (const [a, b] of linesOf(inst)) consider(segDist(l, a, b), { kind: 'line', a, b });
  }
  return best && { ...best.edge, inst };
}

/** Angle (degrees, counter-clockwise from the instrument's x axis) of a page point around its origin. */
export function angleAround(inst, p) {
  const [lx, ly] = toLocal(inst, p);
  return deg(Math.atan2(-ly, lx));
}

/** Page point `p` brought onto `edge`. Rays snap to whole degrees. */
export function snapTo(edge, p) {
  const { inst } = edge;
  const [lx, ly] = toLocal(inst, p);
  if (edge.kind === 'line') {
    const [[ax, ay], [bx, by]] = [edge.a, edge.b];
    const dx = bx - ax, dy = by - ay;
    const t = ((lx - ax) * dx + (ly - ay) * dy) / (dx * dx + dy * dy);
    return toWorld(inst, [ax + t * dx, ay + t * dy]);
  }
  if (edge.kind === 'circle') {
    const a = Math.atan2(ly, lx);
    return toWorld(inst, [edge.r * Math.cos(a), edge.r * Math.sin(a)]);
  }
  const a = rad(Math.round(deg(Math.atan2(-ly, lx))));
  const d = Math.hypot(lx, ly);
  return toWorld(inst, [d * Math.cos(a), -d * Math.sin(a)]);
}

/** Points along `edge`'s circle from angle a0 to a1 (radians, in the instrument's frame). */
export function arcPoints(edge, a0, a1) {
  const steps = Math.max(1, Math.ceil(Math.abs(a1 - a0) / rad(2)));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    pts.push(toWorld(edge.inst, [edge.r * Math.cos(a), edge.r * Math.sin(a)]));
  }
  return pts;
}

/** The circle angle (radians, instrument frame) of a page point, for arcs. */
export const circleAngle = (inst, p) => { const [lx, ly] = toLocal(inst, p); return Math.atan2(ly, lx); };

/** The instrument turned to `angle` (degrees) around its pivot, snapping to multiples of 15°. */
export function turnTo(inst, angle) {
  const nearest = Math.round(angle / ROTATION_SNAP) * ROTATION_SNAP;
  const a = Math.abs(angle - nearest) <= SNAP_WITHIN ? nearest : angle;
  const pivot = toWorld(inst, pivotOf(inst));
  const turned = { ...inst, angle: ((a % 360) + 360) % 360 };
  const moved = toWorld(turned, pivotOf(inst));
  return { ...turned, x: turned.x + pivot[0] - moved[0], y: turned.y + pivot[1] - moved[1] };
}

/** The compass opened to reach page point `p` (radius and direction of its pencil). */
export function openCompass(inst, p) {
  const dx = p[0] - inst.x, dy = p[1] - inst.y;
  return { ...inst, radius: Math.min(COMPASS.max, Math.max(COMPASS.min, Math.hypot(dx, dy))), angle: deg(Math.atan2(dy, dx)) };
}

/** "5,3 cm" / "5.3 cm" for a length in page units. */
export const formatCm = (units, lang) => `${(units / MM / 10).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} cm`;
