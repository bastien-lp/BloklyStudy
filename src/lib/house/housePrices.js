/**
 * Prices of the house and the garden — ONE object to tune the economy.
 * --------------------------------------------------------------------------
 * Scaled on the existing economy: a full bamboo pays 480 coins (4 hours of
 * focus); the shop's items cost what their real price says (houseCatalog.js
 * coinsFor: a mug 20, a sofa 350–480). A price of 0 means free: nothing to
 * buy, the option is always available.
 *
 * Options (everything except rooms, floors, terraces and enlargements) are
 * bought ONCE and then available everywhere: their keys are stored in
 * `house.unlocks` as `<group>:<id>` (see lib/house/houseModel.js). The
 * garden's objects and trees are shop items since 2026-12-11 (aisle
 * 'garden'): their prices are in the catalogue.
 *
 * Reference and the table of prices: docs/house-system.md §6.2.
 */

export const HOUSE_PRICES = Object.freeze({
  /** A new room, size S, appended to a floor. */
  module: 240,
  /** Enlarging a room, by the size reached. */
  enlarge: { M: 120, L: 160, XL: 200 },
  /** A new upper floor, built with its first S room. */
  floor: 480,
  /** An open-air S terrace at the end of an upper floor. */
  terrace: 160,

  // Options, bought once each.
  roof:       { mono: 0, flat: 120, gable: 140 },
  roofColor:  { slate: 0, charcoal: 0, terracotta: 0, moss: 0, sand: 0, patina: 0 },
  facade:     { render: 0, wood: 120, stone: 140, brick: 120 },
  paint:      {},   // every paint is free
  wallpaper:  { none: 0, stripes: 40, dots: 40, grid: 50, herringbone: 60, botanical: 80 },
  flooring:   { oak: 0, carpet: 40, concrete: 50, darkWood: 60, tiles: 60, herringbone: 80 },
  skirting:   {},   // free
  ground:     { lawn: 0, sand: 80, street: 90, forest: 100, leaves: 100, snow: 120 },
  fence: {
    picket: 0, none: 0, woven: 60, hedge: 80, iron: 100,
    rail: 40, rope: 40, chain: 50, panel: 70, lattice: 70, bamboo: 70, arched: 80,
    slats: 90, modern: 110, gabion: 110, leaf: 120, stone: 130,
  },
  path:       { stones: 0, none: 0, gravel: 40, boards: 70 },
  horizon:    { valley: 0, forest: 0, hills: 100, city: 120, sea: 140, snow: 140 },
});

/**
 * Options bought that were later taken out of the toolbars or made free, as
 * stored in `house.unlocks`, and what they cost: gravel and meadow, the two
 * grounds drawn in code, retired on 2026-12-12, and the valley horizon, made
 * the free default the same day. An account that bought one is paid it back
 * once, and the key leaves its unlocks in the same write (refundedLookCoins,
 * PageReserve; houseModel's writeHouse never writes these keys again), so it
 * is never paid twice. Never sell one of these keys again.
 */
export const REFUNDED_LOOKS = Object.freeze({ 'ground:gravel': 60, 'ground:meadow': 80, 'horizon:valley': 100 });

/** What the refunded options among these unlocks cost (0 when there is none). */
export function refundedLookCoins(unlocks = []) {
  return [...new Set(unlocks)].reduce((sum, key) => sum + (REFUNDED_LOOKS[key] || 0), 0);
}

/** The price of one option of a group (0 when free or unknown). */
export function optionPrice(group, id) {
  return HOUSE_PRICES[group]?.[id] ?? 0;
}

/** The price to enlarge a room to the given size (null when there is no such step). */
export function enlargePrice(toWidth) {
  return HOUSE_PRICES.enlarge[toWidth] ?? null;
}

/**
 * The developer's gift for the new house (2026-12-12, when every house was
 * reset, houseModel.js RESET): offered once per account at the top of the
 * shop, and recorded in `relaunch.gift` (PageReserve) so it is paid once.
 */
export const RELAUNCH_GIFT = 1000;
