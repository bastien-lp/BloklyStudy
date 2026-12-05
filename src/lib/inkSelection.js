/**
 * inkSelection — choosing page content with the lasso, and changing it.
 * --------------------------------------------------------------------------
 * Works on a page's content { strokes, items } (strokes: ink.js; items: text
 * and images, notebookItems.js). A stroke is selected when most of its points
 * lie inside the lasso loop (a free loop, or a rectangle: rectLoop); an item
 * when its centre does. A tap selects the one thing under it (hitTest).
 *
 * Locking: any stroke or item can carry `locked: true`. Locked content stays
 * out of lasso loops and is never erased (ink.js); a tap still finds it, so
 * it can be unlocked, but the editor does not move, reshape or delete it.
 *
 * While a selection is dragged, scaled or rotated, the editor only changes an
 * SVG / CSS transform (an affine matrix, see affine.js); when the gesture
 * ends, bake() writes it into the content.
 */

import { strokeBounds, segmentDistance } from './ink';
import { itemBounds, itemCenter, bakeItems } from './notebookItems';
import { apply, scaleOf } from './affine';
import { newId } from './notebookStore';

/** Ray-casting point-in-polygon test. */
function inside([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Ids of the strokes mostly inside the lasso loop `poly`, and of the items centred in it (locked ones stay out). */
export function lassoSelect({ strokes, items }, poly) {
  if (poly.length < 3) return [];
  const ids = strokes.filter(s => {
    if (s.locked) return false;
    const n = s.points.length;
    const step = Math.max(1, Math.floor(n / 40)); // a sample is enough for long strokes
    let tested = 0, inCount = 0;
    for (let i = 0; i < n; i += step) { tested++; if (inside(s.points[i], poly)) inCount++; }
    return inCount / tested > 0.5;
  }).map(s => s.id);
  for (const it of items) if (!it.locked && inside(itemCenter(it), poly)) ids.push(it.id);
  return ids;
}

/** The rectangle from corner a to corner b, as a lasso loop. */
export const rectLoop = ([ax, ay], [bx, by]) => [[ax, ay], [bx, ay], [bx, by], [ax, by]];

/**
 * The id of the topmost content under (x, y) — a line within `reach` page
 * units, a filled shape, a text box or an image — or null. Checked in the
 * reverse of the drawing order: notes, links and masks (notebookObjects),
 * text, ink, highlights, images. `accept(x)`
 * narrows the search to some strokes and items (a finger's tap: shapes and
 * images only). Locked content is found too: a tap is how it gets unlocked.
 */
export function hitTest(content, [x, y], reach, accept = () => true) {
  const items = content.items.filter(accept);
  const strokes = content.strokes.filter(accept);
  const inBox = ([x0, y0, x1, y1], pad = 0) => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad;
  const onStroke = s => {
    if (!inBox(strokeBounds(s), reach)) return false;
    const r = reach + s.size / 2;
    const p = s.points;
    if (p.length === 1) return Math.hypot(x - p[0][0], y - p[0][1]) <= r;
    for (let i = 1; i < p.length; i++) if (segmentDistance(x, y, p[i - 1], p[i]) <= r) return true;
    return Boolean(s.fill) && inside([x, y], p);
  };
  for (const type of ['note', 'link', 'mask']) {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].type === type && inBox(itemBounds(items[i]), reach / 2)) return items[i].id;
    }
  }
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].type === 'text' && inBox(itemBounds(items[i]), reach / 2)) return items[i].id;
  }
  for (const highlighter of [false, true]) {
    for (let i = strokes.length - 1; i >= 0; i--) {
      const s = strokes[i];
      if ((s.tool === 'highlighter') === highlighter && onStroke(s)) return s.id;
    }
  }
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].type === 'image' && inBox(itemBounds(items[i]))) return items[i].id;
  }
  return null;
}

/** Box [x0, y0, x1, y1] around the selected content (ink width included), or null. */
export function selectionBounds({ strokes, items }, ids) {
  const set = new Set(ids);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = ([a, b, c, d]) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
  for (const s of strokes) if (set.has(s.id)) grow(strokeBounds(s));
  for (const it of items) if (set.has(it.id)) grow(itemBounds(it));
  return x0 === Infinity ? null : [x0, y0, x1, y1];
}

/** Handle sizes on screen (px), whatever the zoom. */
export const HANDLE_PX = 9;
const ROTATE_PX = 34;
/** How far out the scale handle moves when a shape's own points have handles (one may be on the corner). */
export const SCALE_OUTSET_PX = 20;

/**
 * Where the handles of a selection box are, in page units — the rotation one
 * above the box, the scale one on its bottom-right corner (`outsetPx` further
 * out). `unitsPerPx` converts screen pixels at the current zoom.
 */
export function handlePositions([x0, y0, x1, y1], unitsPerPx, outsetPx = 0) {
  const out = outsetPx * unitsPerPx;
  return { rotate: [(x0 + x1) / 2, y0 - ROTATE_PX * unitsPerPx], scale: [x1 + out, y1 + out] };
}

/** A point moved to (x, y), keeping its pressure when it has one (shapes have none). */
const moved = (pt, [x, y]) => (pt.length > 2 ? [x, y, pt[2]] : [x, y]);

/** The content with the selection transformed by `m` (stroke widths and text sizes scaled along). */
export function bake(content, ids, m) {
  const set = new Set(ids);
  const k = scaleOf(m);
  return {
    ...content,
    strokes: content.strokes.map(s => (set.has(s.id)
      ? { ...s, size: s.size * k, points: s.points.map(pt => moved(pt, apply(m, pt))) }
      : s)),
    items: bakeItems(content.items, ids, m),
  };
}

/** The content with copies of the selection, shifted by `offset`; returns { content, ids }. */
export function duplicate(content, ids, offset) {
  const set = new Set(ids);
  const strokes = content.strokes.filter(s => set.has(s.id))
    .map(s => ({ ...s, id: newId(), points: s.points.map(pt => moved(pt, [pt[0] + offset, pt[1] + offset])) }));
  const items = content.items.filter(it => set.has(it.id))
    .map(it => ({ ...it, id: newId(), x: it.x + offset, y: it.y + offset }));
  return {
    content: { ...content, strokes: [...content.strokes, ...strokes], items: [...content.items, ...items] },
    ids: [...strokes, ...items].map(x => x.id),
  };
}

/** The content without the selection. */
export function remove(content, ids) {
  const set = new Set(ids);
  return { ...content, strokes: content.strokes.filter(s => !set.has(s.id)), items: content.items.filter(it => !set.has(it.id)) };
}

/**
 * The content with `stroke(s)` applied to each selected stroke and `item(it)`
 * to each selected item (each returns the changed copy).
 */
export function mapSelected(content, ids, { stroke = s => s, item = it => it }) {
  const set = new Set(ids);
  return {
    ...content,
    strokes: content.strokes.map(s => (set.has(s.id) ? stroke(s) : s)),
    items: content.items.map(it => (set.has(it.id) ? item(it) : it)),
  };
}

/** The content with the selected strokes and texts recoloured (images keep theirs). */
export function recolor(content, ids, color) {
  const set = new Set(ids);
  return {
    ...content,
    strokes: content.strokes.map(s => (set.has(s.id) ? { ...s, color } : s)),
    items: content.items.map(it => (set.has(it.id) && it.type === 'text' ? { ...it, color } : it)),
  };
}
