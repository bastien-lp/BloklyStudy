/**
 * The modular house — data model, migration and edit operations.
 * --------------------------------------------------------------------------
 * Pure: no React, no Firestore, no clock. The Réserve, the shop and the visit
 * screen all read a house through `readHouse`, and every edit goes through
 * one of the operations below, which return a NEW house (or null when the
 * edit is not allowed). The page writes the result with `writeHouse`.
 *
 * Stored in `users/{uid}/data/reserve.house` (additive). Full reference,
 * shapes and rules: docs/house-system.md (§2, §3.1, §6.3).
 *
 * THE SHAPE, in short:
 *   house = { v, modules[], exterior, garden, unlocks[], migratedFrom? }
 *   module = { id, floor, order, width S|M|L|XL, kind, terrace, style, placedItems[] }
 *   garden item = { uid, kind, x, y, on?, rot?, scale?, z?, behind? }: on the
 *     ground, x / y in % of the garden's object band (past 0..100 when it
 *     stands beside the garden or on the front strip); `on` (added later,
 *     absent = the ground) is the terrace it stands on, x / y then in % of
 *     that terrace, or since 2026-12-11 a flat roof, `roof:<floor>`
 *     (gardenPlace.js). Since 2026-12-12 the arrows set `z`, the student's
 *     stacking (higher in front; absent = by depth), and `behind`, an
 *     object on the ground drawn behind the house (seen through its windows).
 *     `kind` is a garden object or tree (materials.js GARDEN_ITEMS) or,
 *     since 2026-12-11, any shop item (houseCatalog.js): everything sold can
 *     stand outdoors.
 *   garden.stock = { [garden kind]: copies in the shed }: the garden objects
 *     and trees owned but not placed. They are bought in the shop now, and
 *     still kept there (the same field as before: nothing to migrate). A
 *     shop item placed outdoors is not in the shed: like a piece of
 *     furniture, it is owned in `purchasedCounts` and placed (placedCounts
 *     counts the garden too), so putting it away returns it to the student's
 *     things.
 * Floors are numbered from the ground (0) up to MAX_FLOORS - 1. Inside a floor
 * the rooms stand left to right by `order`; every floor starts at the house's
 * left wall, an upper floor is never wider than the floor below, and terraces
 * (upper floors only) always come after the closed rooms of their floor.
 *
 * MIGRATION (readHouse): an account without `house` gets one built from the
 * old fixed rooms (`rooms`, `unlockedRooms`): every room it unlocked or
 * furnished becomes a module with the same id and its furniture as it was.
 * The old fields are never written again and stay in the document as history,
 * so a room taken down later (removeModule) never comes back from them.
 *
 * RESET (2026-12-12, the owner's request): every house starts again from the
 * smallest one (resetHouse): a single S room, the default facade and roof, a
 * lawn, the valley, no path. Everything that was placed goes back to the
 * student's things (garden objects to the shed); the options bought
 * (`unlocks`) are kept. readHouse applies it to any document whose
 * `relaunch.reset` is not true, so the scene, the shop and the visit screen
 * never show the old house; the Réserve writes it once (PageReserve).
 */

import { ROOMS, itemById } from '../houseCatalog';
import { OPTION_GROUPS, cleanOption, KINDS, GARDEN_ITEMS } from './materials';
import { optionPrice, REFUNDED_LOOKS } from './housePrices';

export const HOUSE_VERSION = 1;
/** Ground floor + two upper floors. */
export const MAX_FLOORS = 3;
/** Room widths, smallest first, and how many width units each takes. */
export const WIDTHS = ['S', 'M', 'L', 'XL'];
export const WIDTH_UNITS = { S: 3, M: 4, L: 5, XL: 6 };
/** World pixels per width unit (an M room is 320 × 240: the old 4:3 room). */
export const UNIT_PX = 80;
/** Wall thicknesses in world pixels, shared with the layout. */
export const INNER_WALL = 8;
export const OUTER_WALL = 14;
/** Width units a floor may hold. */
export const FLOOR_MAX_UNITS = 16;
/** The kind every terrace carries. */
export const TERRACE_KIND = 'terrace';
/** Most things a garden can show at once (a long list would slow the scene and fill the document). */
export const GARDEN_MAX_ITEMS = 80;
/** `on` of a garden item standing on a flat roof: this prefix and the floor the roof covers. */
export const ROOF_PREFIX = 'roof:';
/** The `on` value of the flat roof over that floor. */
export const roofTarget = floor => `${ROOF_PREFIX}${floor}`;
/** The floor of a roof target, or null when `on` is not one. */
export function roofFloor(on) {
  const m = typeof on === 'string' && /^roof:(\d)$/.exec(on);
  return m ? Number(m[1]) : null;
}

/** A garden object or tree: owned in the garden's shed, not in purchasedCounts. */
export const isShedKind = kind => GARDEN_ITEMS.includes(kind);
/** Whether a kind may stand outdoors: a garden object, or anything the shop sells. */
export const isGardenKind = kind => isShedKind(kind) || !!itemById(kind);

/** The old fixed rooms and the kind each one becomes. */
const legacyKind = id => ROOMS.find(r => r.id === id)?.kind || 'living';
/** Which old rooms go on the ground floor first. */
const GROUND_FIRST = ['piece', 'cuisine'];
/** A fresh paint per kind, so a new room does not look like the last one. */
const KIND_PAINT = {
  living: 'cream', bedroom: 'blush', study: 'sage', kitchen: 'white', bathroom: 'mist',
  dining: 'linen', library: 'forest', workshop: 'sand', music: 'ink', studio: 'white',
  playroom: 'ochre', hall: 'linen', terrace: 'cream',
};

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const asObject = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/* ── Defaults ─────────────────────────────────────────────────────────── */

/** The look of a brand-new room of that kind (free options only). */
export function defaultStyle(kind) {
  return {
    paint: KIND_PAINT[kind] || 'cream',
    wallpaper: 'none',
    flooring: kind === TERRACE_KIND ? 'darkWood' : 'oak',
    skirting: 'white',
  };
}

const DEFAULT_EXTERIOR = { facade: 'render', roof: 'mono', roofColor: 'slate' };
// Since 2026-12-12 a new garden has the valley (the bamboo forest before) and no path (stones before).
const DEFAULT_GARDEN = { ground: 'lawn', fence: 'picket', path: 'none', horizon: 'valley' };

/** A module as the operations create it. */
function newModule({ id, floor, order, kind, terrace = false, width = 'S', placedItems = [] }) {
  const k = terrace ? TERRACE_KIND : kind;
  return { id, floor, order, width, kind: k, terrace, style: defaultStyle(k), placedItems };
}

/* ── Sanitising ───────────────────────────────────────────────────────── */

const STYLE_GROUPS = ['paint', 'wallpaper', 'flooring', 'skirting'];

function cleanStyle(raw, kind) {
  const base = defaultStyle(kind);
  const src = asObject(raw);
  return Object.fromEntries(STYLE_GROUPS.map(g => [g, cleanOption(g, src[g] ?? base[g])]));
}

/**
 * Placed furniture, kept as it was: unknown catalogue ids are kept too (the
 * renderer skips them), only broken entries are dropped and positions are
 * clamped. Undefined values are removed: Firestore refuses them.
 */
function cleanPlaced(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(p => p && typeof p === 'object' && typeof p.itemId === 'string')
    .map((p, i) => {
      const out = {
        ...p,
        uid: String(p.uid ?? `p${i}`),
        x: clamp(num(p.x, 50), 0, 100),
        y: clamp(num(p.y, 75), 0, 100),
      };
      for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
      return out;
    });
}

function cleanModule(raw, index) {
  const m = asObject(raw);
  const terrace = !!m.terrace && num(m.floor) >= 1;
  const kind = terrace ? TERRACE_KIND : (KINDS.includes(m.kind) ? m.kind : 'living');
  return {
    id: typeof m.id === 'string' && m.id ? m.id.slice(0, 40) : `m_${index}`,
    floor: clamp(Math.round(num(m.floor)), 0, MAX_FLOORS - 1),
    order: num(m.order, index),
    width: WIDTHS.includes(m.width) ? m.width : 'M',
    kind,
    terrace,
    style: cleanStyle(m.style, kind),
    placedItems: cleanPlaced(m.placedItems),
  };
}

/**
 * Puts the floors back in order: no gap between floors, closed rooms before
 * terraces, `order` renumbered 0..n inside each floor, unique ids.
 */
function normaliseModules(modules) {
  const seen = new Set();
  const unique = modules.map(m => {
    let id = m.id;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    return id === m.id ? m : { ...m, id };
  });
  const usedFloors = [...new Set(unique.map(m => m.floor))].sort((a, b) => a - b);
  const out = [];
  usedFloors.forEach((stored, floor) => {
    unique
      .filter(m => m.floor === stored)
      .sort((a, b) => Number(a.terrace) - Number(b.terrace) || a.order - b.order)
      .forEach((m, order) => {
        // A terrace can only stand on an upper floor.
        const terrace = m.terrace && floor >= 1;
        out.push({
          ...m, floor, order, terrace,
          kind: terrace ? TERRACE_KIND : (m.kind === TERRACE_KIND ? 'living' : m.kind),
        });
      });
  });
  return out;
}

/** How far an object outdoors can be resized (the same range as the rooms' handles, RoomSelection). */
export const GARDEN_SCALE_MIN = 0.4;
export const GARDEN_SCALE_MAX = 2.5;
/** The student's stacking of an object outdoors stays within ± this (GardenItem `z`). */
export const GARDEN_Z_MAX = 999;

/**
 * One garden object. On the ground its x / y may go past the band (beside
 * the garden, on the front strip: gardenPlace.js keeps it in the scene); on
 * a terrace (`on`) they stay within it. `rot` (whole degrees) and `scale`
 * (since 2026-12-11, turned and resized with the handles like furniture) are
 * only written when they differ from 0 and 1, and `on` only when set:
 * Firestore refuses undefined, and an object never turned stays as it was.
 * `z` (the arrows, since 2026-12-12) is kept whenever it was set, 0
 * included, and `behind` only on the ground (`true`, else absent).
 */
function cleanGardenItem(it, i) {
  const on = typeof it.on === 'string' && it.on ? it.on.slice(0, 40) : null;
  const rot = ((Math.round(num(it.rot)) % 360) + 360) % 360;
  const scale = Math.round(clamp(num(it.scale, 1), GARDEN_SCALE_MIN, GARDEN_SCALE_MAX) * 100) / 100;
  const z = it.z == null || !Number.isFinite(Number(it.z)) ? null : Math.round(clamp(Number(it.z), -GARDEN_Z_MAX, GARDEN_Z_MAX));
  return {
    uid: String(it.uid ?? `g${i}`), kind: it.kind,
    x: on ? clamp(num(it.x, 50), 0, 100) : clamp(num(it.x, 50), -2000, 300),
    y: on ? clamp(num(it.y, 50), 0, 100) : clamp(num(it.y, 50), -50, 400),
    ...(on ? { on } : {}),
    ...(rot ? { rot } : {}),
    ...(scale !== 1 ? { scale } : {}),
    ...(z != null ? { z } : {}),
    ...(!on && it.behind === true ? { behind: true } : {}),
  };
}

function cleanGarden(raw) {
  const g = asObject(raw);
  const stock = asObject(g.stock);
  return {
    ground: cleanOption('ground', g.ground ?? DEFAULT_GARDEN.ground),
    fence: cleanOption('fence', g.fence ?? DEFAULT_GARDEN.fence),
    path: cleanOption('path', g.path ?? DEFAULT_GARDEN.path),
    horizon: cleanOption('horizon', g.horizon ?? DEFAULT_GARDEN.horizon),
    items: (Array.isArray(g.items) ? g.items : [])
      .filter(it => it && isGardenKind(it.kind))
      .slice(0, GARDEN_MAX_ITEMS)
      .map((it, i) => cleanGardenItem(it, i)),
    stock: Object.fromEntries(GARDEN_ITEMS.map(k => [k, Math.max(0, Math.round(num(stock[k])))])),
  };
}

/**
 * The options bought, without those paid back (REFUNDED_LOOKS: retired, or
 * made free): they are refunded from the stored document (PageReserve), and
 * a house written afterwards can never bring one back to be paid twice.
 */
function cleanUnlocks(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter(k => typeof k === 'string' && /^[a-zA-Z]+:[a-zA-Z0-9]+$/.test(k) && !REFUNDED_LOOKS[k]))];
}

/**
 * The starter house, the smallest there is: one S room on the ground floor
 * (since 2026-12-12; a living room M and a study S before).
 */
function starterModules() {
  return [newModule({ id: 'piece', floor: 0, order: 0, kind: 'living', width: 'S' })];
}

/**
 * The value to store: complete and valid, whatever it was given. Every map
 * key is always present, so a merge write leaves nothing stale behind.
 */
export function writeHouse(raw) {
  const h = asObject(raw);
  const cleaned = (Array.isArray(h.modules) ? h.modules : []).map(cleanModule);
  const modules = normaliseModules(cleaned.length ? cleaned : starterModules());
  const ext = asObject(h.exterior);
  const out = {
    v: HOUSE_VERSION,
    modules,
    exterior: {
      facade: cleanOption('facade', ext.facade ?? DEFAULT_EXTERIOR.facade),
      roof: cleanOption('roof', ext.roof ?? DEFAULT_EXTERIOR.roof),
      roofColor: cleanOption('roofColor', ext.roofColor ?? DEFAULT_EXTERIOR.roofColor),
    },
    garden: cleanGarden(h.garden),
    unlocks: cleanUnlocks(h.unlocks),
  };
  if (typeof h.migratedFrom === 'string') out.migratedFrom = h.migratedFrom;
  return out;
}

/* ── Migration ────────────────────────────────────────────────────────── */

/**
 * A house built from the old fixed rooms (see MIGRATION in the header).
 * Exported for the visit screen, which reads an owner's house without ever
 * writing it.
 */
export function houseFromRooms(reserve = {}) {
  const rooms = asObject(reserve.rooms);
  const unlocked = Array.isArray(reserve.unlockedRooms) && reserve.unlockedRooms.length
    ? reserve.unlockedRooms : ['piece'];
  const furnished = id => Array.isArray(rooms[id]?.placedItems) && rooms[id].placedItems.length > 0;

  const known = ROOMS.map(r => r.id).filter(id => id === 'piece' || unlocked.includes(id) || furnished(id));
  // A room id the catalogue no longer knows but that holds furniture: kept too.
  const unknown = Object.keys(rooms).filter(id => !ROOMS.some(r => r.id === id) && furnished(id));
  const ids = [
    ...GROUND_FIRST.filter(id => known.includes(id)),
    ...known.filter(id => !GROUND_FIRST.includes(id)),
    ...unknown,
  ];

  const modules = ids.map(id => newModule({
    id, floor: 0, order: 0, kind: legacyKind(id), width: 'M',
    placedItems: rooms[id]?.placedItems || [],
  }));
  // Nobody starts with less than a new student: one room only → the study too.
  if (modules.length < 2) modules.push(newModule({ id: 'bureau', floor: 0, order: 0, kind: 'study', width: 'S' }));

  // Two rooms per floor from the ground up; anything past the top floor goes
  // back to the ground floor, which is the widest.
  modules.forEach((m, i) => {
    const floor = Math.floor(i / 2);
    m.floor = floor < MAX_FLOORS ? floor : 0;
    m.order = i;
  });

  return writeHouse({
    modules,
    exterior: DEFAULT_EXTERIOR,
    garden: DEFAULT_GARDEN,
    unlocks: [],
    migratedFrom: 'rooms',
  });
}

/** Whether a reserve document has been through the reset of 2026-12-12 (see RESET in the header). */
export const houseResetDone = (reserve = {}) => reserve?.relaunch?.reset === true;

/**
 * The smallest house, for a house that had grown (see RESET in the header):
 * one S room, the default exterior, a lawn, the valley and no path. What was
 * placed outdoors is put away like storeGardenItem does (garden objects back
 * to the shed); the furniture of the rooms needs nothing, as what is owned
 * and placed nowhere is the student's things. The options bought stay.
 */
export function resetHouse(house) {
  const stock = { ...house.garden.stock };
  for (const it of house.garden.items) if (isShedKind(it.kind)) stock[it.kind] = (stock[it.kind] || 0) + 1;
  return writeHouse({
    modules: starterModules(),
    exterior: DEFAULT_EXTERIOR,
    garden: { ...DEFAULT_GARDEN, items: [], stock },
    unlocks: house.unlocks,
    ...(house.migratedFrom ? { migratedFrom: house.migratedFrom } : {}),
  });
}

/**
 * The house held by a reserve document, migrating the old rooms and applying
 * the reset (see RESET in the header) on the fly.
 * @returns {{ house: object, migrated: boolean, reset: boolean }} `migrated`
 *          is true when the house should be written once (built from the old
 *          fields, or reset); `reset` when the reset was applied, so the
 *          write records it (`relaunch.reset`).
 */
export function readHouse(reserve = {}) {
  const h = reserve.house;
  const stored = !!h && typeof h === 'object' && num(h.v) >= HOUSE_VERSION;
  const house = stored ? writeHouse(h) : houseFromRooms(reserve);
  if (!houseResetDone(reserve)) return { house: resetHouse(house), migrated: true, reset: true };
  return { house, migrated: !stored, reset: false };
}

/* ── Reading ──────────────────────────────────────────────────────────── */

/** The floors, ground first, each one's modules left to right. */
export function floorsOf(house) {
  const floors = [];
  for (const m of house.modules) (floors[m.floor] ||= []).push(m);
  return floors.map(list => (list || []).sort((a, b) => a.order - b.order));
}

export const moduleById = (house, id) => house.modules.find(m => m.id === id) || null;

/** Width units a list of rooms takes. */
export const floorUnits = mods => mods.reduce((n, m) => n + WIDTH_UNITS[m.width], 0);

/** Outer width of a floor in world pixels, walls included. */
export function floorSpan(mods) {
  if (!mods.length) return 0;
  return 2 * OUTER_WALL + floorUnits(mods) * UNIT_PX + (mods.length - 1) * INNER_WALL;
}

/** The next size of a room, or null when it is already the largest. */
export function nextWidth(width) {
  const i = WIDTHS.indexOf(width);
  return i >= 0 && i < WIDTHS.length - 1 ? WIDTHS[i + 1] : null;
}

/** True when this floor layout respects the limits (see §6.3 of the doc). */
function floorFits(floors, f, mods) {
  if (floorUnits(mods) > FLOOR_MAX_UNITS) return false;
  if (f > 0 && floorSpan(mods) > floorSpan(floors[f - 1] || [])) return false;
  if (floors[f + 1]?.length && floorSpan(floors[f + 1]) > floorSpan(mods)) return false;
  return true;
}

/**
 * Copies of each item placed: every room, and outdoors (the garden, the
 * terraces, the roofs). What a student still has to place is
 * purchasedCounts minus this.
 */
export function placedCounts(house) {
  const counts = {};
  for (const m of house.modules) {
    for (const p of m.placedItems) counts[p.itemId] = (counts[p.itemId] || 0) + 1;
  }
  for (const it of house.garden.items) counts[it.kind] = (counts[it.kind] || 0) + 1;
  return counts;
}

/**
 * Copies of an item a student owns: a garden object or tree counts the shed
 * and the garden; anything else its purchases (purchasedCounts).
 */
export function ownedCopies(house, purchasedCounts, id) {
  if (!isShedKind(id)) return purchasedCounts?.[id] || 0;
  return (house.garden.stock[id] || 0) + house.garden.items.filter(it => it.kind === id).length;
}

/** Whether an option is available: free, or bought once. */
export function ownsOption(house, group, id) {
  return optionPrice(group, id) <= 0 || house.unlocks.includes(`${group}:${id}`);
}

/* ── Edit operations (each returns a new house, or null if not allowed) ── */

function withModules(house, modules) {
  return { ...house, modules: normaliseModules(modules) };
}

/** Rooms of one floor after a change, for the limits check. */
function floorAfter(house, floor, change) {
  const floors = floorsOf(house);
  return { floors, mods: change(floors[floor] ? [...floors[floor]] : []) };
}

/**
 * Whether a new S room (or terrace) fits at the end of that floor.
 * A closed room is placed before the floor's terraces.
 */
export function canAddModule(house, floor, terrace = false) {
  const floors = floorsOf(house);
  if (!floors[floor]) return false;
  if (terrace && floor < 1) return false;
  const probe = { width: 'S', terrace };
  const { mods } = floorAfter(house, floor, list => [...list, probe]);
  return floorFits(floors, floor, mods);
}

/** Adds an S room (or terrace) to a floor. `id` comes from the caller. */
export function addModule(house, { id, floor, kind = 'living', terrace = false }) {
  if (!canAddModule(house, floor, terrace)) return null;
  const mods = floorsOf(house)[floor];
  const order = terrace ? mods.length : mods.filter(m => !m.terrace).length - 0.5;
  return withModules(house, [...house.modules, newModule({ id, floor, order, kind, terrace })]);
}

/** Whether a new floor can go on top. */
export function canAddFloor(house) {
  return floorsOf(house).length < MAX_FLOORS;
}

/** Adds a floor on top, built with one S room. */
export function addFloor(house, { id, kind = 'bedroom' }) {
  if (!canAddFloor(house)) return null;
  const floor = floorsOf(house).length;
  return withModules(house, [...house.modules, newModule({ id, floor, order: 0, kind })]);
}

/** The floors a terrace could be added to. */
export function terraceFloors(house) {
  return floorsOf(house).map((_, f) => f).filter(f => canAddModule(house, f, true));
}

/** Whether that room can grow one size. */
export function canEnlarge(house, id) {
  const m = moduleById(house, id);
  const to = m && nextWidth(m.width);
  if (!to) return false;
  const { floors, mods } = floorAfter(house, m.floor, list => list.map(x => (x.id === id ? { ...x, width: to } : x)));
  return floorFits(floors, m.floor, mods);
}

/** Grows a room one size (S → M → L → XL). */
export function enlargeModule(house, id) {
  if (!canEnlarge(house, id)) return null;
  return withModules(house, house.modules.map(m => (m.id === id ? { ...m, width: nextWidth(m.width) } : m)));
}

/**
 * Why that room cannot be taken down, or null when it can:
 *   'lastRoom'   the ground floor keeps at least one room;
 *   'terraceAlone' a terrace needs a closed room on its floor;
 *   'holdsFloor' the floor above stands on it (it would be wider than the
 *                floor left below it, or a middle floor would be emptied).
 * The top floor's only room can go: the floor goes with it.
 */
export function removeBlock(house, id) {
  const m = moduleById(house, id);
  if (!m) return 'lastRoom';
  if (m.terrace) return null;
  const floors = floorsOf(house);
  const rest = floors[m.floor].filter(x => x.id !== id);
  if (!rest.length) {
    if (m.floor === 0) return 'lastRoom';
    return m.floor === floors.length - 1 ? null : 'holdsFloor';
  }
  if (!rest.some(x => !x.terrace)) return m.floor === 0 ? 'lastRoom' : 'terraceAlone';
  return floorFits(floors, m.floor, rest) ? null : 'holdsFloor';
}

/**
 * Takes a room down. Its furniture goes back to the student's things (what is
 * owned but placed nowhere: purchasedCounts minus placedCounts); what stood
 * on a terrace goes back too, the garden objects to the shed. Nothing is
 * refunded. Returns null when removeBlock forbids it.
 */
export function removeModule(house, id) {
  if (removeBlock(house, id)) return null;
  const next = withModules(house, house.modules.filter(m => m.id !== id));
  const onIt = house.garden.items.filter(it => it.on === id);
  if (!onIt.length) return next;
  const stock = { ...house.garden.stock };
  onIt.forEach(it => { if (isShedKind(it.kind)) stock[it.kind] = (stock[it.kind] || 0) + 1; });
  return { ...next, garden: { ...next.garden, stock, items: house.garden.items.filter(it => it.on !== id) } };
}

/** Relabels a room (terraces keep their kind). */
export function setModuleKind(house, id, kind) {
  if (!KINDS.includes(kind)) return null;
  return withModules(house, house.modules.map(m => (m.id === id && !m.terrace ? { ...m, kind } : m)));
}

/** Changes one or more style options of a room. */
export function setModuleStyle(house, id, patch) {
  return withModules(house, house.modules.map(m => {
    if (m.id !== id) return m;
    const style = { ...m.style };
    for (const [group, value] of Object.entries(patch)) {
      if (OPTION_GROUPS[group]) style[group] = cleanOption(group, value);
    }
    return { ...m, style };
  }));
}

/** Changes the facade, the roof or its colour. */
export function setExterior(house, patch) {
  const exterior = { ...house.exterior };
  for (const [group, value] of Object.entries(patch)) {
    if (group in exterior) exterior[group] = cleanOption(group, value);
  }
  return { ...house, exterior };
}

/** Changes the garden's ground, fence, path or horizon. */
export function setGardenLook(house, patch) {
  const garden = { ...house.garden };
  for (const [group, value] of Object.entries(patch)) {
    if (['ground', 'fence', 'path', 'horizon'].includes(group)) garden[group] = cleanOption(group, value);
  }
  return { ...house, garden };
}

/** Records an option as bought. */
export function withUnlock(house, group, id) {
  const key = `${group}:${id}`;
  return house.unlocks.includes(key) ? house : { ...house, unlocks: [...house.unlocks, key] };
}

/** Replaces the furniture of one room. */
export function setPlaced(house, moduleId, list) {
  return { ...house, modules: house.modules.map(m => (m.id === moduleId ? { ...m, placedItems: list } : m)) };
}

/* ── Outdoors: the garden, the terraces, the roofs ────────────────────── */

/** A garden object or tree bought in the shop: one more copy in the shed. */
export function addToShed(house, kind) {
  if (!isShedKind(kind)) return null;
  const stock = { ...house.garden.stock, [kind]: (house.garden.stock[kind] || 0) + 1 };
  return { ...house, garden: { ...house.garden, stock } };
}

/** Whether one more thing can be set down outdoors. */
export const canPlaceOutdoors = house => house.garden.items.length < GARDEN_MAX_ITEMS;

/**
 * Sets something down outdoors: a garden object or tree from the shed, or
 * any other item from the student's things (the caller checks that a copy
 * is left to place: purchasedCounts minus placedCounts).
 */
export function placeGardenItem(house, { uid, kind, x, y }) {
  if (!isGardenKind(kind) || !canPlaceOutdoors(house)) return null;
  const stock = { ...house.garden.stock };
  if (isShedKind(kind)) {
    if (!(stock[kind] > 0)) return null;
    stock[kind] -= 1;
  }
  return { ...house, garden: { ...house.garden, stock, items: [...house.garden.items, { uid, kind, x, y }] } };
}

/**
 * Moves a garden object to a spot (gardenPlace.js gardenSpotAt): on the
 * ground, or on a terrace or a flat roof when `spot.on` names one.
 */
export function moveGardenItem(house, uid, spot) {
  const items = house.garden.items.map((it, i) => {
    if (it.uid !== uid) return it;
    const onTerrace = spot.on && house.modules.some(m => m.id === spot.on && m.terrace);
    const on = onTerrace || roofFloor(spot.on) != null ? spot.on : null;
    return cleanGardenItem({ ...it, x: spot.x, y: spot.y, on }, i);
  });
  return { ...house, garden: { ...house.garden, items } };
}

/**
 * Turns, resizes or restacks something placed outdoors: `changes` holds
 * `rot`, `scale`, `z` and / or `behind` (gardenPlace.js gardenRestack).
 */
export function setGardenItem(house, uid, changes) {
  const items = house.garden.items.map((it, i) => (it.uid === uid
    ? cleanGardenItem({
      ...it,
      rot: changes.rot ?? it.rot,
      scale: changes.scale ?? it.scale,
      z: changes.z ?? it.z,
      behind: changes.behind ?? it.behind,
    }, i)
    : it));
  return { ...house, garden: { ...house.garden, items } };
}

/**
 * Puts something placed outdoors away: a garden object back to the shed,
 * anything else back among the student's things. Nothing bought is lost.
 */
export function storeGardenItem(house, uid) {
  const item = house.garden.items.find(it => it.uid === uid);
  if (!item) return house;
  const stock = { ...house.garden.stock };
  if (isShedKind(item.kind)) stock[item.kind] = (stock[item.kind] || 0) + 1;
  return { ...house, garden: { ...house.garden, stock, items: house.garden.items.filter(it => it.uid !== uid) } };
}
