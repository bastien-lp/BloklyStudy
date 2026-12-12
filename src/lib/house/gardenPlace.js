/**
 * gardenPlace — where a garden object stands in the home scene.
 * --------------------------------------------------------------------------
 * Pure: from a garden object as stored (lib/house/houseModel.js, GardenItem)
 * and the scene's layout (houseLayout.js), the rectangle it is drawn in, in
 * world units; and, for a drag, the stored spot of a point of the scene.
 *
 * An object stands:
 *   - ON THE GROUND (no `on`): anywhere along the scene, from the back of
 *     the garden's band (behind the ground line) to the front strip (towards
 *     the viewer). Its x / y are % of the garden's object band, as they
 *     always were, and may go past 0..100: below 0 is left of the garden
 *     (beside or in front of the house), above 100 on the y axis is the
 *     front strip. Where the house stands, an object is in front of it,
 *     never standing in a room — unless it was sent behind the house
 *     (`behind`, the arrows): it then stands where it was put, drawn behind
 *     the house and seen through its windows. An object hung on the fence
 *     (`mount: 'fence'`) hangs there while it is within the fence and behind
 *     the ground line; anywhere else it stands like the others.
 *   - ON A TERRACE (`on`: the terrace's module id): on its floor, x / y in %
 *     of the terrace's box like its furniture, drawn at most TERRACE_MAX_H
 *     tall so a tree stays a potted one.
 *   - ON A FLAT ROOF (`on`: `roof:<floor>`, since 2026-12-11): the open
 *     roof of a lower floor (or the top one, when the roof is flat) is a
 *     terrace too, before any room is built there. Objects stand on its
 *     board between the parapets, x in % of that width (y is not used:
 *     a roof has no depth), as tall as on a terrace at most. A roof that
 *     is gone (a floor built over it, another roof shape) leaves its
 *     objects on the ground until they are moved.
 * Sizes come from outdoor.js: a garden object at its garden size, any other
 * shop item at the house's scale, times the student's `scale` (the resize
 * handle); its `rot` is drawn by GardenObjects. The stored spot is never
 * rewritten to fit; a drag saves the spot the object is drawn at.
 *
 * STACKING (since 2026-12-12): objects are drawn in three layers — on the
 * terraces; on the ground behind the house (`behind`); on the ground and
 * the flat roofs in front of it. Within a layer, the student's `z` (the
 * arrows) comes first, higher in front, then the depth (further back drawn
 * first). Without a `z`, a pet stands in front of the other objects and
 * the rest at 0 (gardenStep). gardenRestack is what the arrows do.
 */

import { FENCE_IMAGES, FENCE_GAP } from './materials';
import { FLOOR_BACK, PLINTH, ROOF_THICK } from './houseLayout';
import { roofFloor, roofTarget } from './houseModel';
import { outdoorSpec } from './outdoor';

/** Tallest an object is drawn on a terrace, world units (a room is 200 high). */
export const TERRACE_MAX_H = 168;
/** How far below a terrace's floor a dropped base still lands on it, world units. */
const TERRACE_REACH = 44;
/** Margin kept between an object and the scene's left and right edges. */
const EDGE = 6;
/** The flat roof's parapets (HouseStructure draws them 12 wide). */
const PARAPET_W = 12;
/** How far above and below a roof's board a dropped base still lands on it, world units. */
const ROOF_REACH_UP = 70;
const ROOF_REACH_DOWN = 34;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pct = (v, size) => Math.round((v / size) * 10000) / 100;

/** The terrace an object stands on, from the layout, or null (on the ground or a roof). */
export function terraceOf(item, layout) {
  if (!item.on) return null;
  return layout.modules.find(m => m.id === item.on && m.module.terrace) || null;
}

/**
 * The flat roofs objects can stand on: where their board is (y, world
 * units) and the width between the parapets.
 * @returns {{id: string, x: number, w: number, y: number}[]}
 */
export function roofSurfaces(layout) {
  return layout.roofs.filter(r => r.style === 'flat').map(r => {
    const x = r.x0 + (r.leanLeft ? 0 : PARAPET_W);
    return { id: roofTarget(r.floor), x, w: Math.max(0, r.x1 - PARAPET_W - x), y: r.baseY - ROOF_THICK };
  });
}

/** The flat roof an object stands on, or null. */
function roofOf(item, layout) {
  const floor = roofFloor(item.on);
  if (floor == null) return null;
  return roofSurfaces(layout).find(r => r.id === item.on) || null;
}

/**
 * Where an object is drawn, world units.
 * @param {{kind: string, x: number, y: number, on?: string}} item
 * @param {object} layout   layoutHouse(house)
 * @param {string} [fenceId] the garden's fence
 * @returns {{x: number, y: number, w: number, h: number, lift: number, hung: boolean, on: string|null}}
 *   x, y: the middle of its base; w, h: its drawn size; lift: how far its
 *   base is drawn above y (a hung object); on: its terrace, or null.
 */
export function gardenItemPlace(item, layout, fenceId = 'none') {
  const spec = outdoorSpec(item.kind);
  // the student's size (the resize handle), on top of the object's own
  const k = Number.isFinite(item.scale) ? item.scale : 1;
  const size = spec ? { w: spec.w * k, h: spec.h * k } : { w: 0, h: 0 };

  const roof = roofOf(item, layout);
  if (roof) {
    const s = Math.min(1, TERRACE_MAX_H / Math.max(1, size.h));
    const w = size.w * s;
    const h = size.h * s;
    const half = Math.min(w / 2, roof.w / 2);
    const x = clamp(roof.x + (item.x / 100) * roof.w, roof.x + half, roof.x + roof.w - half);
    return { x, y: roof.y, w, h, lift: 0, hung: false, on: roof.id };
  }

  const terrace = terraceOf(item, layout);
  if (terrace) {
    const s = Math.min(1, TERRACE_MAX_H / Math.max(1, size.h));
    const w = size.w * s;
    const h = size.h * s;
    const floorTop = terrace.y + terrace.h * FLOOR_BACK;
    const x = clamp(terrace.x + (item.x / 100) * terrace.w, terrace.x + Math.min(w / 2, terrace.w / 2), terrace.x + terrace.w - Math.min(w / 2, terrace.w / 2));
    const y = clamp(terrace.y + (item.y / 100) * terrace.h, floorTop + 6, terrace.y + terrace.h - 3);
    return { x, y, w, h, lift: 0, hung: false, on: terrace.id };
  }

  const { world, garden, groundY } = layout;
  const band = garden.band;
  const { w, h } = size;
  const x = clamp(band.x + (item.x / 100) * band.w, EDGE + w / 2, world.w - EDGE - w / 2);
  const y = band.y + (item.y / 100) * band.h;

  const fence = spec?.mount === 'fence' && FENCE_IMAGES[fenceId];
  const onFence = fence && y <= groundY
    && x - w / 2 >= garden.x + 10 && x + w / 2 <= garden.x + garden.w - 10;
  if (onFence) {
    // the band starts FENCE_GAP below the fence's foot (HomeGarden draws the fence there)
    return { x, y: band.y, w, h, lift: FENCE_GAP + fence.height / 2 - h / 2, hung: true, on: null };
  }

  let base = clamp(y, band.y, world.h - 4);
  // where the house stands, an object is in front of it (unless sent behind it)
  const house = layout.floors[0];
  if (!item.behind && house && x + w / 2 > house.x0 && x - w / 2 < house.x1) base = Math.max(base, groundY + PLINTH + 8);
  return { x, y: base, w, h, lift: 0, hung: false, on: null };
}

/**
 * The stored spot of an object dropped with its base at (wx, wy), world
 * units: on the terrace or the flat roof under that point if there is one,
 * else on the ground; moved, like the drawing, to where the object can stand.
 * @param {{kind: string, scale?: number, behind?: boolean}} thing  the object
 *   (its kind and size; one behind the house stays behind it on the ground)
 * @returns {{x: number, y: number, on: string|null}}
 */
export function gardenSpotAt(thing, wx, wy, layout, fenceId = 'none') {
  const { kind, scale, behind } = thing;
  const roof = roofSurfaces(layout).find(r => r.w > 0
    && wx >= r.x && wx <= r.x + r.w && wy >= r.y - ROOF_REACH_UP && wy <= r.y + ROOF_REACH_DOWN);
  if (roof) {
    const at = gardenItemPlace({ kind, scale, on: roof.id, x: pct(wx - roof.x, roof.w), y: 100 }, layout, fenceId);
    return { on: roof.id, x: pct(at.x - roof.x, roof.w), y: 100 };
  }
  // generous below the floor: a finger holds an object above its base
  const terrace = layout.modules.find(m => m.module.terrace
    && wx >= m.x && wx <= m.x + m.w && wy >= m.y + m.h * 0.35 && wy <= m.y + m.h + TERRACE_REACH);
  const band = layout.garden.band;
  const raw = terrace
    ? { kind, scale, on: terrace.id, x: pct(wx - terrace.x, terrace.w), y: pct(wy - terrace.y, terrace.h) }
    : { kind, scale, behind, x: pct(wx - band.x, band.w), y: pct(wy - band.y, band.h) };
  const at = gardenItemPlace(raw, layout, fenceId);
  if (at.on) return { on: at.on, x: pct(at.x - terrace.x, terrace.w), y: pct(at.y - terrace.y, terrace.h) };
  // a hung object keeps the depth it was dropped at, so it can be taken off the fence again
  return { on: null, x: pct(at.x - band.x, band.w), y: at.hung ? raw.y : pct(at.y - band.y, band.h) };
}

/** Farthest a pet wanders from its spot on the ground, world units. */
const ROAM_GROUND = 190;

/**
 * Where a pet standing outdoors may wander, world units from its spot
 * (`at`, from gardenItemPlace): along its terrace or its roof, or a little
 * way along the ground, never off the scene.
 * @returns {[number, number]} [lo <= 0, hi >= 0]
 */
export function gardenRoam(item, at, layout) {
  const half = at.w / 2;
  let x0;
  let x1;
  const terrace = terraceOf(item, layout);
  const roof = roofOf(item, layout);
  if (terrace) { x0 = terrace.x; x1 = terrace.x + terrace.w; }
  else if (roof) { x0 = roof.x; x1 = roof.x + roof.w; }
  else { x0 = Math.max(EDGE, at.x - ROAM_GROUND - half); x1 = Math.min(layout.world.w - EDGE, at.x + ROAM_GROUND + half); }
  return [Math.min(0, x0 + half - at.x), Math.max(0, x1 - half - at.x)];
}

/* ── Stacking (see the header) ──────────────────────────────────────────── */

/** World units between two steps of the student's stacking: more than any depth. */
const STACK_SPAN = 10000;

/** An object's stacking step: its `z` when set, else 1 for a pet (in front) and 0. */
export function gardenStep(item) {
  if (Number.isFinite(item.z)) return item.z;
  return outdoorSpec(item.kind)?.pet ? 1 : 0;
}

/**
 * Its place in its layer's drawing order (a z-index): its step, then its
 * depth; one hung on the fence is the furthest back of its step.
 * @param {object} at  gardenItemPlace(item, …)
 */
export function gardenStackZ(item, at) {
  return gardenStep(item) * STACK_SPAN + (at.hung ? 5 : Math.round(at.y) + 10);
}

/** The layer an object is drawn in: 'terrace', 'behind' (the house) or 'front'. */
export function gardenLayer(item, layout) {
  if (terraceOf(item, layout)) return 'terrace';
  return item.behind && !item.on ? 'behind' : 'front';
}

/**
 * What an arrow does to an object (`dir`: 'front' or 'back'): it goes to the
 * front, or the back, of the objects drawn in its layer. Already at the back
 * of those in front of the house, an object on the ground goes behind the
 * house (at the front of what stands there); already at the front of those
 * behind the house, it comes back in front of it (at their back).
 * @param {object[]} items  the garden's objects (house.garden.items)
 * @returns {{z: number, behind: boolean}} the changes to store (setGardenItem)
 */
export function gardenRestack(items, uid, dir, layout, fenceId = 'none') {
  const item = items.find(it => it.uid === uid);
  if (!item) return null;
  const layer = gardenLayer(item, layout);
  const order = it => gardenStackZ(it, gardenItemPlace(it, layout, fenceId));
  const stepsIn = name => items.filter(it => it.uid !== uid && gardenLayer(it, layout) === name).map(gardenStep);
  const others = items.filter(it => it.uid !== uid && gardenLayer(it, layout) === layer);
  const mine = order(item);
  const behind = layer === 'behind';
  if (dir === 'front') {
    if (behind && others.every(it => order(it) < mine)) {
      return { behind: false, z: Math.min(0, ...stepsIn('front')) - 1 };
    }
    return { behind, z: Math.max(0, ...stepsIn(layer)) + 1 };
  }
  if (layer === 'front' && !item.on && others.every(it => order(it) > mine)) {
    return { behind: true, z: Math.max(0, ...stepsIn('behind')) + 1 };
  }
  return { behind, z: Math.min(0, ...stepsIn(layer)) - 1 };
}
