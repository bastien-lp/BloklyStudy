/**
 * Furniture in a room of the modular house — size, position and stacking.
 * --------------------------------------------------------------------------
 * A placed object keeps its stored shape ({ uid, itemId, x, y, rot, scale,
 * z, locked }, x / y in % of the room). How it is DRAWN is decided here, and
 * every layer uses it (the room's furniture, the selection handles, the night
 * glows, the shop's preview), so they always agree:
 *
 *   - Size: one scale for the whole house, from the catalogue's real height
 *     (`h`, cm) — a mug, a worktop and a fridge keep their proportions, and an
 *     object is as big at the back as at the front (no perspective). Its
 *     visible part is drawn `h` tall at PX_PER_M (small things a little
 *     larger, so they stay readable: drawnHeight), times the student's
 *     `scale`, whatever the room's width.
 *   - Inside the room: what is drawn of the picture (its visible outline,
 *     turned by `rot`) is kept whole inside the room's box — never cut by a
 *     wall, the ceiling or the front of the floor, yet able to stand right
 *     against them — and an object too big for the room is shrunk to fit. The stored x / y are not rewritten: an old position
 *     outside the limits is only drawn at the nearest spot inside, and the
 *     next drag saves that spot.
 *
 * The one piece of state is a cache of what each picture looks like — its
 * proportions and the bounds of its visible (non-transparent) part — learnt
 * once when it loads (FurnitureLayer, learnPicture). Before that a picture
 * counts as a square filled to its edges.
 * See docs/house-system.md §4.3.
 */

import { ROOM_H, FLOOR_BACK } from './houseLayout';

/**
 * World units per metre: the ceiling is 2.5 m above the middle of the floor
 * strip, where objects stand (ROOM_H 200 → about 70 units a metre). A
 * worktop is then 63 units high, a fridge 127, a door frame's 134 about 1.9 m.
 */
export const PX_PER_M = (ROOM_H * (1 + FLOOR_BACK)) / 2 / 2.5;

/** Height assumed for an item without one (cm). */
const DEFAULT_H = 80;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Drawn height of an object, world units, from its real height in cm. True
 * to scale from 50 cm up; below, a little larger than life (×2 at 10 cm), or
 * a mug or a thermostat would be a few pixels.
 */
export function drawnHeight(cm) {
  const m = Math.max(0.02, (Number(cm) || DEFAULT_H) / 100);
  const boost = clamp(1 + (0.5 - m) / 0.4, 1, 2);
  return m * PX_PER_M * boost;
}

/* ── What the pictures look like ──────────────────────────────────────── */

/** The whole picture, as fractions of its width and height. */
const FULL = { l: 0, t: 0, r: 1, b: 1 };
/** Longest side of the copy the outline is measured on (cheap, precise enough). */
const PROBE_PX = 96;
/** Alpha above which a pixel counts as drawn. */
const ALPHA_MIN = 24;

/** src → { aspect: width / height, bounds: {l, t, r, b} (fractions of the picture) } */
const pictures = new Map();

/** What is known of a picture, or null before it has loaded. */
export const pictureInfo = src => pictures.get(src) ?? null;

/**
 * Learns a loaded picture once: its proportions and the box around its
 * visible pixels (read on a small copy). A picture that cannot be read
 * counts as filled to its edges.
 * @param {string} src
 * @param {HTMLImageElement} img  the loaded image
 */
export function learnPicture(src, img) {
  if (pictures.has(src)) return pictures.get(src);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!(w > 0 && h > 0)) return null;
  let bounds = FULL;
  try {
    const k = Math.min(1, PROBE_PX / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k));
    const ch = Math.max(1, Math.round(h * k));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const data = ctx.getImageData(0, 0, cw, ch).data;
    let l = cw;
    let t = ch;
    let r = -1;
    let b = -1;
    for (let y = 0; y < ch; y += 1) {
      for (let x = 0; x < cw; x += 1) {
        if (data[(y * cw + x) * 4 + 3] > ALPHA_MIN) {
          if (x < l) l = x;
          if (x > r) r = x;
          if (y < t) t = y;
          if (y > b) b = y;
        }
      }
    }
    if (r >= l && b >= t) bounds = { l: l / cw, t: t / ch, r: (r + 1) / cw, b: (b + 1) / ch };
  } catch {
    // unreadable (another origin): the whole picture counts
  }
  const info = { aspect: w / h, bounds };
  pictures.set(src, info);
  return info;
}

/* ── Geometry ─────────────────────────────────────────────────────────── */

/**
 * Where and how big an object is drawn in its room.
 * @param {object} placed  the placed object (x, y, rot, scale)
 * @param {object} item    its catalogue entry (h, image)
 * @param {number} roomW   the room's inside width, world units
 * @param {number} [roomH] the room's inside height, world units
 * @returns {{ x: number, y: number, side: number, sidePct: number }}
 *   x / y: the centre, in % of the room (inside the limits);
 *   side: the square picture box, world units; sidePct: the same in % of
 *   the room's width (for `cqw` sizes).
 */
export function furnitureRect(placed, item, roomW, roomH = ROOM_H) {
  const info = pictureInfo(item.image);
  const aspect = info?.aspect ?? 1;
  const bounds = info?.bounds ?? FULL;
  // The picture fills its square box by its longest side; its visible part,
  // in units of the box's side, from the box's centre…
  const pw = Math.min(1, aspect);
  const ph = Math.min(1, 1 / aspect);
  const x0 = -pw / 2 + bounds.l * pw;
  const x1 = -pw / 2 + bounds.r * pw;
  const y0 = -ph / 2 + bounds.t * ph;
  const y1 = -ph / 2 + bounds.b * ph;
  // …then turned like the object (CSS rotate, y pointing down).
  const turn = ((placed.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const xs = [];
  const ys = [];
  [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].forEach(([x, y]) => {
    xs.push(x * cos - y * sin);
    ys.push(x * sin + y * cos);
  });
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  // The box whose visible part, upright, is the object's drawn height.
  const visibleH = Math.max(0.05, y1 - y0);
  const wanted = (drawnHeight(item.h) / visibleH) * (placed.scale ?? 1);
  const side = Math.min(wanted, roomW / (maxX - minX), roomH / (maxY - minY));
  const cx = clamp(((placed.x ?? 50) / 100) * roomW, -minX * side, roomW - maxX * side);
  const cy = clamp(((placed.y ?? 50) / 100) * roomH, -minY * side, roomH - maxY * side);
  return { x: (cx / roomW) * 100, y: (cy / roomH) * 100, side, sidePct: (side / roomW) * 100 };
}

/** The steps between two of a room's layers: more than any order within one. */
const LAYER_SPAN = 100000;

/**
 * Stacking order in a room. Three layers (since 2026-12-12): the windows at
 * the back, against the wall; the pets in front, walking past everything;
 * the rest between. Within a layer, the manual order when set (the arrows),
 * else deeper (lower y) behind.
 * @param {object} placed  the placed object
 * @param {object} [item]  its catalogue item (houseCatalog.js), for its layer
 */
export function furnitureZ(placed, item) {
  const layer = item?.pet ? 2 : item?.cat === 'windows' ? 0 : 1;
  return layer * LAYER_SPAN + (placed.z != null ? 200 + placed.z : Math.round(placed.y));
}

/** The fog that fills a room (ObjectFx): in front of every object, behind the pets. */
export const FOG_Z = 2 * LAYER_SPAN - 1;

/** A new object, on top of everything already in the room. `uid` comes from the caller. */
export function newPlaced(uid, itemId, placed, x, y) {
  const maxZ = Math.max(0, ...placed.map(p => p.z || 0));
  return { uid, itemId, x, y, rot: 0, scale: 1, z: maxZ + 1 };
}
