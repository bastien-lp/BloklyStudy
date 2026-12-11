/**
 * Prices of the house and the garden — ONE object to tune the economy.
 * --------------------------------------------------------------------------
 * Scaled on the existing economy: a piece of furniture costs 40–140 coins and
 * a full bamboo pays 480 (4 hours of focus). A price of 0 means free: nothing
 * to buy, the option is always available.
 *
 * Options (everything except rooms, floors, terraces, enlargements and garden
 * objects) are bought ONCE and then available everywhere: their keys are
 * stored in `house.unlocks` as `<group>:<id>` (see lib/house/houseModel.js).
 * Garden objects are bought per copy.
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
  ground:     { lawn: 0, gravel: 60, meadow: 80 },
  fence: {
    picket: 0, none: 0, woven: 60, hedge: 80, iron: 100,
    rail: 40, rope: 40, chain: 50, panel: 70, lattice: 70, bamboo: 70, arched: 80,
    slats: 90, modern: 110, gabion: 110, leaf: 120, stone: 130,
  },
  path:       { stones: 0, none: 0, gravel: 40, boards: 70 },
  horizon:    { forest: 0, hills: 100, city: 120, sea: 140, valley: 100 },

  /** Garden objects and trees, per copy. */
  gardenItem: {
    lantern: 40, bench: 80, pond: 140,
    benchStone: 90, arch: 120, swing: 160, fountain: 180, birdbath: 70, wallFountain: 110,
    candleLantern: 30, wallLantern: 45, solarLight: 20, firePit: 100, sundial: 80, birdhouse: 60,
    oak: 220, birch: 180, pine: 200, willow: 240, maple: 200, olive: 200, cypress: 160, palm: 220,
    ginkgo: 200, cherry: 240, baobab: 260, chestnut: 220, cedar: 220, eucalyptus: 200, poplar: 160,
  },
});

/** The price of one option of a group (0 when free or unknown). */
export function optionPrice(group, id) {
  return HOUSE_PRICES[group]?.[id] ?? 0;
}

/** The price to enlarge a room to the given size (null when there is no such step). */
export function enlargePrice(toWidth) {
  return HOUSE_PRICES.enlarge[toWidth] ?? null;
}
