/**
 * Geometry of the home scene — a house and its garden, in world units.
 * --------------------------------------------------------------------------
 * Pure: turns a house (lib/house/houseModel.js) into rectangles. Every layer
 * of the scene draws from this one layout, so the rooms, the walls, the
 * furniture, the light and the camera always agree.
 *
 * World units are pixels at zoom 1. A room is ROOM_H (200) high and its
 * width comes from its size (S 240, M 320, L 400, XL 480). The height also
 * sets the furniture's scale: a 2.5 m ceiling (furniture.js, PX_PER_M).
 * Furniture positions are % of the room, so they survive any change of these
 * numbers.
 *
 * The scene, left to right: a margin, the house (floors stacked from the
 * ground, all starting at its left wall), the garden plot, a margin. Top to
 * bottom: open sky, the roofs, the floors, the ground line, the front lawn.
 * Reference: docs/house-system.md §4.1.
 */

import {
  floorsOf, floorSpan, WIDTH_UNITS, UNIT_PX, INNER_WALL, OUTER_WALL, canAddModule, canAddFloor,
} from './houseModel';

export const ROOM_H = 200;
/** Thickness of the slab between two floors. */
export const SLAB = 16;
/** The house's foundation under the ground floor. */
export const PLINTH = 20;
/** Where a room's floor strip starts, as a share of its height (above: the back wall). */
export const FLOOR_BACK = 0.76;
/** Height of a doorway. */
export const DOOR_H = 134;
/** Open sky above the highest roof. */
export const SKY_TOP = 200;
/** Depth of the front lawn under the ground line (the ground coming towards the viewer). */
export const SOIL_DEPTH = 140;
/**
 * The garden plot: its width, and the depth of its ground band above the
 * ground line. Enlarged on 2026-12-11 (from 560 × 96) for more room to
 * arrange: objects keep their stored % of the band, so they spread with it.
 */
export const GARDEN_W = 880;
export const GARDEN_DEPTH = 150;
/** How tall the garden view is above the ground line: the tallest tree and the bamboo with room to spare. */
const GARDEN_VIEW_H = 520;
/** The bamboo's distance from the garden's right end, and its base above the ground line. */
const BAMBOO_FROM_END = 250;
const BAMBOO_BACK = 50;
/** Margins on both sides of the scene. */
export const MARGIN_X = 110;
/** Roof heights by shape (the roof board's thickness comes on top). */
export const ROOF_H = { mono: 86, gable: 124, flat: 30 };
export const ROOF_THICK = 14;
export const ROOF_OVERHANG = 22;
/** Width under which a pitched roof would look cramped: it becomes flat. */
const PITCH_MIN_W = 150;

/** Width of a room in world units. */
export const moduleWidthPx = width => WIDTH_UNITS[width] * UNIT_PX;

/**
 * The whole scene's geometry.
 * @returns {{
 *   world: {w, h}, groundY: number,
 *   modules: {id, module, floor, x, y, w, h}[],
 *   floors: {index, top, x0, x1}[],
 *   walls: {x, y, w, h, kind: 'outer'|'inner'|'porch', door: boolean, gardenDoor: boolean}[],
 *   slabs: {x, y, w, h, kind: 'ceiling'|'base'}[],
 *   roofs: {style, x0, x1, baseY, h, main, leanLeft}[],
 *   garden: {x, w, bandTop, groundY, bamboo: {x, y}, band},
 *   boxes: {home, house, garden, bamboo},
 *   slots: {type: 'module'|'floor', floor?, cx, cy}[],
 * }}
 */
export function layoutHouse(house) {
  const floors = floorsOf(house);
  const count = floors.length;
  const roofStyle = house.exterior.roof;
  const spans = floors.map(floorSpan);
  const houseX = MARGIN_X;
  const groundY = SKY_TOP + ROOF_H[roofStyle] + ROOF_THICK + SLAB + count * ROOM_H + (count - 1) * SLAB;
  const floorTop = f => groundY - ROOM_H - f * (ROOM_H + SLAB);

  const modules = [];
  const walls = [];
  const slabs = [];
  const roofs = [];
  const floorBoxes = [];

  floors.forEach((mods, f) => {
    const top = floorTop(f);
    let x = houseX + OUTER_WALL;
    floorBoxes.push({ index: f, top, x0: houseX, x1: houseX + spans[f] });
    walls.push({ x: houseX, y: top, w: OUTER_WALL, h: ROOM_H, kind: 'outer', door: false, gardenDoor: false });

    mods.forEach((m, i) => {
      const w = moduleWidthPx(m.width);
      modules.push({ id: m.id, module: m, floor: f, x, y: top, w, h: ROOM_H });
      const next = mods[i + 1];
      if (next) {
        // Between a closed room and a terrace the wall is an outside wall,
        // with a glazed door; between two rooms, a plain doorway.
        const porch = m.terrace !== next.terrace;
        walls.push({ x: x + w, y: top, w: INNER_WALL, h: ROOM_H, kind: porch ? 'porch' : 'inner', door: true, gardenDoor: false });
        x += w + INNER_WALL;
      } else {
        if (!m.terrace) {
          walls.push({ x: x + w, y: top, w: OUTER_WALL, h: ROOM_H, kind: 'outer', door: f === 0, gardenDoor: f === 0 });
        }
        x += w;
      }
    });

    // What covers this floor: its own closed rooms, and the floor above.
    const lastClosed = [...mods].reverse().find(m => !m.terrace);
    const closedEnd = lastClosed
      ? (() => {
        const box = modules.find(b => b.id === lastClosed.id);
        const wall = lastClosed === mods[mods.length - 1] ? OUTER_WALL : INNER_WALL;
        return box.x + box.w + wall;
      })()
      : houseX;
    const coverEnd = f + 1 < count ? houseX + spans[f + 1] : houseX;
    const slabEnd = Math.max(closedEnd, coverEnd);
    if (slabEnd > houseX) slabs.push({ x: houseX, y: top - SLAB, w: slabEnd - houseX, h: SLAB, kind: 'ceiling' });

    // The part of the closed rooms nothing stands on gets a roof.
    const x0 = Math.max(houseX, coverEnd);
    if (closedEnd - x0 > 1) {
      roofs.push({ floor: f, x0, x1: closedEnd, baseY: top - SLAB, leanLeft: coverEnd > houseX });
    }
  });

  slabs.push({ x: houseX, y: groundY, w: spans[0], h: PLINTH, kind: 'base' });

  // The highest roof takes the chosen shape; the lower ones are a lean-to
  // against the wall above them (mono) or flat with a parapet.
  const topFloor = Math.max(-1, ...roofs.map(r => r.floor));
  const shapedRoofs = roofs.map(r => {
    const width = r.x1 - r.x0;
    const main = r.floor === topFloor && !r.leanLeft;
    let style = main ? roofStyle : (roofStyle === 'mono' ? 'mono' : 'flat');
    if (style !== 'flat' && width < PITCH_MIN_W) style = 'flat';
    const h = style === 'flat' ? ROOF_H.flat : Math.min(ROOF_H[style], width * (style === 'gable' ? 0.42 : 0.3));
    return { ...r, style, h, main };
  });

  const gardenX = houseX + spans[0];
  const roofTop = Math.min(
    groundY - PLINTH,
    ...shapedRoofs.map(r => r.baseY - r.h - ROOF_THICK),
    ...slabs.map(s => s.y),
  );
  const world = { w: gardenX + GARDEN_W + MARGIN_X, h: groundY + SOIL_DEPTH };
  const garden = {
    x: gardenX, w: GARDEN_W, bandTop: groundY - GARDEN_DEPTH, groundY,
    bamboo: { x: gardenX + GARDEN_W - BAMBOO_FROM_END, y: groundY - BAMBOO_BACK },
    // Where garden objects stand: x / y in % of this band (GardenObjects).
    band: { x: gardenX + 40, y: groundY - GARDEN_DEPTH + 12, w: GARDEN_W - 80, h: GARDEN_DEPTH - 18 },
  };

  const houseBox = {
    x: houseX - ROOF_OVERHANG, y: roofTop,
    w: spans[0] + 2 * ROOF_OVERHANG, h: groundY + PLINTH - roofTop,
  };
  const gardenBox = { x: gardenX - 30, y: groundY - GARDEN_VIEW_H, w: GARDEN_W + 60, h: GARDEN_VIEW_H + SOIL_DEPTH * 0.55 };
  // The garden's Bamboo tab: the bamboo and the way the harvesting panda comes in, from the right.
  const bambooX = garden.bamboo.x - 240;
  const bambooBox = { x: bambooX, y: groundY - GARDEN_VIEW_H, w: world.w - 20 - bambooX, h: GARDEN_VIEW_H + SOIL_DEPTH * 0.55 };
  const homeLeft = houseBox.x - 24;
  const homeTop = Math.min(houseBox.y, gardenBox.y) - 30;
  const homeBox = {
    x: homeLeft, y: homeTop,
    w: gardenX + GARDEN_W + 24 - homeLeft, h: groundY + SOIL_DEPTH * 0.6 - homeTop,
  };

  // Build mode: where a new room or a new floor can go.
  const slots = [];
  floorBoxes.forEach(fb => {
    if (canAddModule(house, fb.index, false)) {
      slots.push({ type: 'module', floor: fb.index, cx: fb.x1 + 70, cy: fb.top + ROOM_H / 2 });
    }
  });
  if (canAddFloor(house)) {
    slots.push({ type: 'floor', floor: count, cx: houseX + spans[count - 1] / 2, cy: roofTop - 70 });
  }

  return {
    world, groundY, modules, floors: floorBoxes, walls, slabs, roofs: shapedRoofs,
    garden, boxes: { home: homeBox, house: houseBox, garden: gardenBox, bamboo: bambooBox }, slots,
  };
}
