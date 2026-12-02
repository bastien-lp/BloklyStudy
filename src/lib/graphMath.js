/**
 * graphMath — what the grapher shows, computed from its lines.
 * --------------------------------------------------------------------------
 * Each line becomes an item (buildItems), by what it says:
 *   y = f(x), f(x) = …, an expression in x  → 'function'   (y as a function of x)
 *   x = g(y)                                 → 'xfunction'  (x as a function of y)
 *   a = 2                                    → 'slider'     (a number the other lines use)
 *   b = 2a, 3 + 4                            → 'value'      (a number, shown)
 *   A = (1, 2), (1, 2)                       → 'point'      (draggable when its coordinates are numbers)
 *   (f(t), g(t))                             → 'parametric' (t from tMin to tMax)
 *   r = f(θ)                                 → 'polar'      (θ from tMin to tMax)
 *   F(x, y) = G(x, y)                        → 'implicit'   (a curve: marching squares)
 *   inequalities in x and y                  → 'region'     (shaded, its border drawn)
 * Lines may use the others' names in any order (a = 2 below y = a x is fine).
 * Then: curves sampled for the screen, and the remarkable points of the
 * functions — zeros, extrema, the y-intercept, where two functions cross.
 *
 * World coordinates are the mathematical ones; the view is
 * { cx, cy, scale } (the point at the centre, pixels per unit).
 */

import { parse, compile, readStatement, variablesOf, MathError, isComplex } from './mathEval';

const RESERVED = ['x', 'y', 'r', 't', 'θ', 'theta'];
const LOCALS = ['x', 'y', 't', 'θ', 'theta'];
const TWO_PI = 2 * Math.PI;

const realOf = v => (isComplex(v) ? NaN : typeof v === 'number' ? v : NaN);
const isLiteral = n => n.type === 'num' || (n.type === 'neg' && n.arg.type === 'num');
const literalValue = n => (n.type === 'num' ? n.value : -n.arg.value);

/** A function of one variable, reusing one scope object (it is called thousands of times). */
function unary(fn, globals, name) {
  const scope = Object.create(globals);
  return v => {
    scope[name] = v;
    try { return realOf(fn(scope)); } catch { return NaN; }
  };
}
function binary(fn, globals) {
  const scope = Object.create(globals);
  return (x, y) => {
    scope.x = x;
    scope.y = y;
    try { return realOf(fn(scope)); } catch { return NaN; }
  };
}

/**
 * The items of the grapher's lines. `rows`: [{ id, src, tMin?, tMax? }].
 * Returns [{ id, kind, error?, value?, … }] in the same order (kinds above;
 * 'empty' for a blank line, 'error' with a MathError code).
 */
export function buildItems(rows) {
  const globals = Object.create(null);
  const functions = new Map();
  const statements = rows.map(row => {
    try { return row.src.trim() ? readStatement(row.src, RESERVED) : null; } catch { return null; }
  });

  // The user's functions first (their bodies may call each other), then the
  // named numbers, in as many rounds as their dependencies need.
  statements.forEach(st => { if (st?.kind === 'define') functions.set(st.name, { params: st.params, body: null }); });
  const names = () => ({ variables: [...Object.keys(globals), ...LOCALS], functions: [...functions.keys()] });
  const pendingValues = statements.map((st, i) => (st?.kind === 'assign' ? i : -1)).filter(i => i >= 0);
  const valueTrees = new Map();
  for (let round = 0; round <= pendingValues.length; round++) {
    let progress = false;
    for (const i of pendingValues) {
      if (valueTrees.has(i)) continue;
      const st = statements[i];
      try {
        const tree = parse(st.src, { ...names(), variables: [...names().variables, ...pendingValues.map(j => statements[j].name)] });
        const vars = variablesOf(tree);
        if (tree.type === 'tuple' || vars.has('x') || vars.has('y')) { valueTrees.set(i, { tree }); progress = true; continue; }
        const v = realOf(compile(tree, { functions, globals })(Object.create(globals)));
        globals[st.name] = v;
        valueTrees.set(i, { tree, value: v });
        progress = true;
      } catch (e) {
        if (round === pendingValues.length) valueTrees.set(i, { error: e });
      }
    }
    if (!progress) break;
  }
  for (const [name, f] of functions) {
    const st = statements.find(s => s?.kind === 'define' && s.name === name);
    try {
      f.body = compile(parse(st.src, { ...names(), variables: [...names().variables, ...f.params] }), { functions, globals });
    } catch { f.body = () => NaN; }
  }
  const ctx = { functions, globals };

  return rows.map((row, i) => {
    const st = statements[i];
    const base = { id: row.id };
    if (!st) return { ...base, kind: 'empty' };
    try {
      if (st.kind === 'define') {
        const f = functions.get(st.name);
        if (st.params.length !== 1) return { ...base, kind: 'definition', name: st.name };
        return { ...base, kind: 'function', name: st.name, f: unary(s => f.body(s), globals, f.params[0]) };
      }
      if (st.kind === 'assign') {
        const entry = valueTrees.get(i) || {};
        if (entry.error) throw entry.error;
        const { tree } = entry;
        if (!tree) throw new MathError('unknown', st.name);
        if (tree.type === 'tuple') return pointItem(base, tree, ctx, st.name);
        const vars = variablesOf(tree);
        if (vars.has('x') && !vars.has('y')) return { ...base, kind: 'function', name: st.name, f: unary(compile(tree, ctx), globals, 'x') };
        return { ...base, kind: isLiteral(tree) ? 'slider' : 'value', name: st.name, value: entry.value };
      }
      const tree = parse(st.src, { ...names(), compare: true });
      return expressionItem(base, tree, ctx);
    } catch (e) {
      return { ...base, kind: 'error', error: e instanceof MathError ? e.code : 'syntax', detail: e.detail };
    }
  });
}

function pointItem(base, tree, ctx, name) {
  if (tree.items.length !== 2) throw new MathError('syntax');
  const vars = variablesOf(tree);
  if (vars.has('t')) {
    const [fx, fy] = tree.items.map(n => unary(compile(n, ctx), ctx.globals, 't'));
    return { ...base, kind: 'parametric', name, fx, fy };
  }
  const [x, y] = tree.items.map(n => realOf(compile(n, ctx)(Object.create(ctx.globals))));
  return { ...base, kind: 'point', name, x, y, draggable: tree.items.every(isLiteral), coords: tree.items.map(n => (isLiteral(n) ? literalValue(n) : null)) };
}

function expressionItem(base, tree, ctx) {
  const g = ctx.globals;
  if (tree.type === 'tuple') return pointItem(base, tree, ctx, null);
  if (tree.type === 'cmp') {
    const lv = variablesOf(tree.left), rv = variablesOf(tree.right);
    const isVar = (n, name) => n.type === 'var' && n.name === name;
    if (tree.op === '=') {
      if (isVar(tree.left, 'y') && !rv.has('y')) return { ...base, kind: 'function', f: unary(compile(tree.right, ctx), g, 'x') };
      if (isVar(tree.right, 'y') && !lv.has('y')) return { ...base, kind: 'function', f: unary(compile(tree.left, ctx), g, 'x') };
      if (isVar(tree.left, 'x') && !rv.has('x')) return { ...base, kind: 'xfunction', f: unary(compile(tree.right, ctx), g, 'y') };
      if (isVar(tree.left, 'r') && !rv.has('x') && !rv.has('y')) {
        const theta = rv.has('theta') ? 'theta' : 'θ';
        return { ...base, kind: 'polar', r: unary(compile(tree.right, ctx), g, theta) };
      }
      const all = new Set([...lv, ...rv]);
      if (!all.has('x') && !all.has('y')) throw new MathError('syntax');
      return { ...base, kind: 'implicit', F: binary(compile(tree, ctx), g) };
    }
    return { ...base, kind: 'region', F: binary(compile(tree, ctx), g), op: tree.op };
  }
  const vars = variablesOf(tree);
  if (vars.has('y')) {
    // An expression in y alone: x = g(y)? Too ambiguous — ask for an equation.
    throw new MathError('syntax');
  }
  if (vars.has('x')) return { ...base, kind: 'function', f: unary(compile(tree, ctx), g, 'x') };
  if (vars.has('t')) throw new MathError('syntax');
  return { ...base, kind: 'value', value: realOf(compile(tree, ctx)(Object.create(g))) };
}

// ── The view ────────────────────────────────────────────────────────────────

/** The world rectangle a view shows in a w × h px canvas: [x0, x1, y0, y1]. */
export function viewBounds({ cx, cy, scale }, w, h) {
  return [cx - w / 2 / scale, cx + w / 2 / scale, cy - h / 2 / scale, cy + h / 2 / scale];
}

/** A round grid step (1, 2 or 5 × 10ⁿ) about `target` units. */
export function niceStep(target) {
  const p = 10 ** Math.floor(Math.log10(target));
  const m = target / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

// ── Sampling ────────────────────────────────────────────────────────────────

/**
 * A function's graph across [a, b] as polylines (in world coordinates),
 * broken where it is undefined or jumps (an asymptote: tan x, 1/x).
 */
export function sampleFunction(f, a, b, n, jump) {
  const lines = [];
  let line = [];
  let prev = null;
  for (let k = 0; k <= n; k++) {
    const x = a + ((b - a) * k) / n;
    const y = f(x);
    if (!Number.isFinite(y)) { if (line.length > 1) lines.push(line); line = []; prev = null; continue; }
    if (prev !== null && Math.abs(y - prev) > jump) {
      // A steep stretch or a break? A break when the middle is not in between.
      const mid = f(x - (b - a) / n / 2);
      if (!Number.isFinite(mid) || mid > Math.max(y, prev) + jump / 4 || mid < Math.min(y, prev) - jump / 4) {
        if (line.length > 1) lines.push(line);
        line = [];
      }
    }
    line.push([x, y]);
    prev = y;
  }
  if (line.length > 1) lines.push(line);
  return lines;
}

/** A parametric curve (t from t0 to t1) as polylines. */
export function sampleCurve(fx, fy, t0, t1, n, jump) {
  const lines = [];
  let line = [];
  let prev = null;
  for (let k = 0; k <= n; k++) {
    const t = t0 + ((t1 - t0) * k) / n;
    const x = fx(t), y = fy(t);
    if (!Number.isFinite(x) || !Number.isFinite(y) || (prev && Math.hypot(x - prev[0], y - prev[1]) > jump)) {
      if (line.length > 1) lines.push(line);
      line = [];
    }
    if (Number.isFinite(x) && Number.isFinite(y)) { line.push([x, y]); prev = [x, y]; } else prev = null;
  }
  if (line.length > 1) lines.push(line);
  return lines;
}

/**
 * Where F(x, y) = 0 inside [x0, x1] × [y0, y1], as segments [[xa, ya], [xb, yb]]
 * (marching squares on a cols × rows grid).
 */
export function contour(F, [x0, x1, y0, y1], cols, rows) {
  const dx = (x1 - x0) / cols, dy = (y1 - y0) / rows;
  const v = new Float64Array((cols + 1) * (rows + 1));
  // A value of exactly 0 on a grid node (x² + y² = 4 through (0, 2)) counts as
  // just positive, so the curve does not split into pieces of no length there.
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) v[j * (cols + 1) + i] = F(x0 + i * dx, y0 + j * dy) || 1e-300;
  const at = (i, j) => v[j * (cols + 1) + i];
  const segs = [];
  // The crossing on an edge — unless F does not go through 0 there but jumps
  // across it (tan-like): then F is far from 0 at the interpolated point.
  const lerp = (xa, ya, fa, xb, yb, fb) => {
    const t = fa / (fa - fb);
    const p = [xa + (xb - xa) * t, ya + (yb - ya) * t];
    return Math.abs(F(p[0], p[1])) > 0.2 * Math.abs(fa - fb) ? null : p;
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      if (![a, b, c, d].every(Number.isFinite)) continue;
      const xa = x0 + i * dx, ya = y0 + j * dy, xb = xa + dx, yb = ya + dy;
      // The crossings on the four edges.
      const pts = [];
      if ((a > 0) !== (b > 0)) pts.push(lerp(xa, ya, a, xb, ya, b));
      if ((b > 0) !== (c > 0)) pts.push(lerp(xb, ya, b, xb, yb, c));
      if ((c > 0) !== (d > 0)) pts.push(lerp(xb, yb, c, xa, yb, d));
      if ((d > 0) !== (a > 0)) pts.push(lerp(xa, yb, d, xa, ya, a));
      if (pts.some(q => q === null)) continue;
      if (pts.length === 2 && Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) > dx * 1e-9) segs.push(pts);
      else if (pts.length === 4) {
        // A saddle: the centre decides which corners connect.
        const centre = F(xa + dx / 2, ya + dy / 2);
        if ((centre > 0) === (a > 0)) segs.push([pts[0], pts[1]], [pts[2], pts[3]]);
        else segs.push([pts[0], pts[3]], [pts[1], pts[2]]);
      }
    }
  }
  return segs;
}

/**
 * Joins marching-squares segments into polylines (so a dashed line keeps its
 * rhythm, and corners join smoothly). `eps`: how close two ends must be.
 */
export function chainSegments(segs, eps) {
  // Ends sorted into eps-wide buckets; a match is looked for in the 9 around.
  const bucketOf = ([x, y]) => [Math.floor(x / eps), Math.floor(y / eps)];
  const buckets = new Map();
  segs.forEach((seg, i) => seg.forEach((pt, end) => {
    const k = bucketOf(pt).join();
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push([i, end]);
  }));
  const used = new Uint8Array(segs.length);
  const find = pt => {
    const [bi, bj] = bucketOf(pt);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (const [i, end] of buckets.get(`${bi + di},${bj + dj}`) || []) {
        const q = segs[i][end];
        if (!used[i] && Math.abs(q[0] - pt[0]) <= eps && Math.abs(q[1] - pt[1]) <= eps) return [i, end];
      }
    }
    return null;
  };
  const lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    for (const forward of [true, false]) {
      for (let hit = find(forward ? line[line.length - 1] : line[0]); hit; hit = find(forward ? line[line.length - 1] : line[0])) {
        const [j, end] = hit;
        used[j] = 1;
        const other = segs[j][1 - end];
        if (forward) line.push(other); else line.unshift(other);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Where an inequality holds, as cells [x, y, w, h] of a cols × rows grid (rows merged). */
export function regionCells(F, op, [x0, x1, y0, y1], cols, rows) {
  const holds = f => (op === '<' ? f < 0 : op === '<=' ? f <= 0 : op === '>' ? f > 0 : f >= 0);
  const dx = (x1 - x0) / cols, dy = (y1 - y0) / rows;
  const cells = [];
  for (let j = 0; j < rows; j++) {
    let start = -1;
    for (let i = 0; i <= cols; i++) {
      const inside = i < cols && holds(F(x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy));
      if (inside && start < 0) start = i;
      if (!inside && start >= 0) { cells.push([x0 + start * dx, y0 + j * dy, (i - start) * dx, dy]); start = -1; }
    }
  }
  return cells;
}

// ── Remarkable points ───────────────────────────────────────────────────────

function bisect(f, a, b) {
  let fa = f(a);
  for (let k = 0; k < 80; k++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
}

function goldenExtremum(f, a, b, max) {
  const g = max ? x => -f(x) : f;
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a), d = a + r * (b - a);
  for (let k = 0; k < 60; k++) {
    if (g(c) < g(d)) b = d; else a = c;
    c = b - r * (b - a);
    d = a + r * (b - a);
  }
  return (a + b) / 2;
}

const MAX_POINTS = 30;

/**
 * The zeros and extrema of a function across [a, b] (n samples), and its
 * y-intercept: [{ x, y, type: 'zero' | 'max' | 'min' | 'intercept' }].
 */
export function functionPoints(f, a, b, n, jump) {
  const xs = [], ys = [];
  for (let k = 0; k <= n; k++) { const x = a + ((b - a) * k) / n; xs.push(x); ys.push(f(x)); }
  const out = [];
  for (let k = 1; k <= n && out.length < MAX_POINTS; k++) {
    const y0 = ys[k - 1], y1 = ys[k];
    if (!Number.isFinite(y0) || !Number.isFinite(y1) || Math.abs(y1 - y0) > jump) continue;
    if (y0 === 0) out.push({ x: xs[k - 1], y: 0, type: 'zero' });
    else if (Math.sign(y0) !== Math.sign(y1) && y1 !== 0) {
      const x = bisect(f, xs[k - 1], xs[k]);
      if (Math.abs(f(x)) < jump / 100) out.push({ x, y: 0, type: 'zero' });
    }
    if (k < n) {
      const y2 = ys[k + 1];
      if (Number.isFinite(y2) && Math.abs(y2 - y1) <= jump) {
        const up = y1 - y0, down = y2 - y1;
        if (up > 0 && down < 0) { const x = goldenExtremum(f, xs[k - 1], xs[k + 1], true); out.push({ x, y: f(x), type: 'max' }); }
        else if (up < 0 && down > 0) { const x = goldenExtremum(f, xs[k - 1], xs[k + 1], false); out.push({ x, y: f(x), type: 'min' }); }
      }
    }
  }
  if (a <= 0 && b >= 0) {
    const y = f(0);
    // Unless a zero or an extremum is already there (then it says more).
    if (Number.isFinite(y) && !out.some(p => Math.abs(p.x) < (b - a) * 1e-6)) out.push({ x: 0, y, type: 'intercept' });
  }
  return out;
}

/** Where two functions meet across [a, b]. */
export function crossings(f, g, a, b, n, jump) {
  const h = x => f(x) - g(x);
  return functionPoints(h, a, b, n, jump).filter(p => p.type === 'zero').map(p => ({ x: p.x, y: f(p.x), type: 'cross' }));
}

export const PARAM_RANGE = [0, TWO_PI];
