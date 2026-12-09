/**
 * The bamboo garden — one grove fed by every focus session.
 * --------------------------------------------------------------------------
 * Pure: no Firestore, no clock, no React. The page and the focus bank both go
 * through these functions so the garden can never drift between the screen
 * that shows it and the code that feeds it.
 *
 * THE RULES (what a student sees):
 *   - every minute of the timer feeds the SAME grove, whatever the subject;
 *   - a bamboo is ripe after MINUTES_PER_BAMBOO (120) minutes;
 *   - cutting pays COINS_PER_MINUTE coins per minute banked, plus a bonus of
 *     25 / 50 / 100 coins when 1 / 2 / 3 or more bamboos are cut ripe at once;
 *   - coins buy a 2nd and a 3rd bamboo, and more bamboos means more time can
 *     be banked before the grove is full;
 *   - without the auto-harvester, minutes over capacity are lost, so cutting
 *     regularly is the point (addMinutes);
 *   - the auto-harvester (bought once, HARVESTER_PRICE coins) cuts a full
 *     grove by itself during a session, at its full value, bonus included,
 *     and keeps the rest growing (addMinutesWithHarvest, run by focusBank).
 *     Cutting by hand still works for everyone.
 *
 * PER-ACCOUNT RULES (gardenRules): every account plays by STANDARD_RULES,
 * except the test accounts (the administrators and one tester), whose grove
 * shows 30 one-minute bamboos, with nothing to buy, and whose harvester costs
 * 50 000 coins. Nothing of this is stored: their `slots` stays 1..3 in the
 * document, so taking an account off the list gives it back its own grove.
 * Every function below takes the rules last, the standard ones by default.
 *
 * STORAGE (`users/{uid}/data/reserve`, additive — nothing was renamed):
 *   bamboo: { v: 2, pool: minutes banked, slots: 1..3, by: { subjId: minutes } }
 *   purchasedCounts.autoHarvester: 1 once the harvester is bought (the map
 *     the shop already uses; the house ignores ids it does not sell)
 * Which species is planted is NOT here: it is a preference (prefs.plantId).
 * The old per-subject fields (`studyTime`, `harvested`, `potLevels`,
 * `potProgress`, `diversity`) are LEFT UNTOUCHED: `readGarden` converts them
 * into the first pool once, and they stay in the document as history.
 */

import { ADMIN_UIDS } from './admin';

/** Minutes of focus for one ripe bamboo. */
export const MINUTES_PER_BAMBOO = 120;
/** Coins paid per minute banked when the grove is cut. */
export const COINS_PER_MINUTE = 2;
/** How many bamboos a garden can hold at most. */
export const MAX_SLOTS = 3;
/** Bonus for cutting 1, 2 or 3 ripe bamboos in the same cut. */
export const FULL_BONUS = [0, 25, 50, 100];
/** Price of the 2nd and the 3rd bamboo (index = the slot being bought). */
export const SLOT_PRICES = [0, 0, 200, 500];
/** The auto-harvester: its key in `purchasedCounts`, and its price. */
export const HARVESTER_ID = 'autoHarvester';
export const HARVESTER_PRICE = 300;

/** The rules every account plays by. `fixedSlots`: bamboos shown whatever is owned (null: the owned ones). */
export const STANDARD_RULES = Object.freeze({
  minutesPerBamboo: MINUTES_PER_BAMBOO, fixedSlots: null, harvesterPrice: HARVESTER_PRICE,
});

/** The test accounts' rules: 30 one-minute bamboos, an expensive harvester. */
const TEST_RULES = Object.freeze({ minutesPerBamboo: 1, fixedSlots: 30, harvesterPrice: 50000 });
const TEST_UIDS = [...ADMIN_UIDS, '7QwaL3T4XdbmslYxomZLp7Skels1'];

/** The garden rules of an account (see PER-ACCOUNT RULES above). */
export function gardenRules(uid) {
  return TEST_UIDS.includes(uid) ? TEST_RULES : STANDARD_RULES;
}

/** True when the shop counts show the auto-harvester bought. */
export function hasHarvester(purchasedCounts) {
  return num(purchasedCounts?.[HARVESTER_ID]) >= 1;
}

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/** Price of the next bamboo, or null when there is none to buy. */
export function nextSlotPrice(slots, rules = STANDARD_RULES) {
  if (rules.fixedSlots) return null;
  const next = clampSlots(slots) + 1;
  return next <= MAX_SLOTS ? SLOT_PRICES[next] : null;
}

function clampSlots(slots) {
  return Math.min(MAX_SLOTS, Math.max(1, Math.round(num(slots, 1))));
}

/** How many bamboos the grove shows: the owned ones, or the rules' fixed count. */
function plotCount(slots, rules) {
  return rules.fixedSlots || clampSlots(slots);
}

/** Minutes the grove holds before it is full. */
export function gardenCapacity(slots, rules = STANDARD_RULES) {
  return plotCount(slots, rules) * rules.minutesPerBamboo;
}

/**
 * Minutes still standing in the OLD per-subject garden: everything studied
 * minus everything already harvested. Used once, to plant the first pool.
 */
export function legacyPool(reserve = {}) {
  const studied = Object.values(reserve.studyTime || {}).reduce((n, v) => n + Math.max(0, num(v)), 0);
  const harvested = Object.values(reserve.harvested || {}).reduce((n, v) => n + Math.max(0, num(v)), 0);
  return Math.max(0, Math.round(studied - harvested));
}

/**
 * The garden held by a reserve document, migrating the old shape on the fly.
 * @returns {{ pool: number, slots: number, by: object, migrated: boolean }}
 *          `migrated` is true when the value comes from the old fields and
 *          should therefore be written back once.
 */
export function readGarden(reserve = {}) {
  const b = reserve.bamboo;
  if (b && num(b.v) >= 2) {
    return {
      pool: Math.max(0, Math.round(num(b.pool))),
      slots: clampSlots(b.slots),
      by: { ...(b.by || {}) },
      migrated: false,
    };
  }
  return { pool: legacyPool(reserve), slots: 1, by: {}, migrated: true };
}

/** The value to store back, always complete and always valid. */
export function writeGarden({ pool, slots, by }) {
  return { v: 2, pool: Math.max(0, Math.round(num(pool))), slots: clampSlots(slots), by: by || {} };
}

/**
 * What the garden looks like right now.
 * @returns {{ capacity, plants: {index, mins, pct, ripe}[], ripeCount, full, overflow }}
 *          `overflow` is the time banked beyond capacity — only ever there
 *          after the migration of a long-unharvested old garden.
 */
export function gardenState(pool, slots, rules = STANDARD_RULES) {
  const s = plotCount(slots, rules);
  const per = rules.minutesPerBamboo;
  const banked = Math.max(0, Math.round(num(pool)));
  const capacity = s * per;
  const plants = Array.from({ length: s }, (_, i) => {
    const mins = Math.min(per, Math.max(0, banked - i * per));
    return { index: i, mins, pct: mins / per, ripe: mins >= per };
  });
  return {
    capacity,
    plants,
    ripeCount: plants.filter(p => p.ripe).length,
    full: banked >= capacity,
    overflow: Math.max(0, banked - capacity),
  };
}

/**
 * What cutting the whole grove pays.
 * @returns {{ base, bonus, coins, ripeCount }}
 */
export function cutValue(pool, slots, rules = STANDARD_RULES) {
  const banked = Math.max(0, Math.round(num(pool)));
  const { ripeCount } = gardenState(banked, slots, rules);
  const base = banked * COINS_PER_MINUTE;
  const bonus = FULL_BONUS[Math.min(ripeCount, MAX_SLOTS)] || 0;
  return { base, bonus, coins: base + bonus, ripeCount };
}

/**
 * Adds focused minutes to the grove, per subject, never past capacity.
 * @returns the new garden value (same shape as `readGarden`, minus `migrated`)
 */
export function addMinutes(garden, mins, subjId = '', rules = STANDARD_RULES) {
  const slots = clampSlots(garden?.slots);
  const capacity = gardenCapacity(slots, rules);
  const pool = Math.max(0, Math.round(num(garden?.pool)));
  const added = Math.max(0, Math.min(Math.round(num(mins)), Math.max(0, capacity - pool)));
  const by = { ...(garden?.by || {}) };
  if (added > 0 && subjId) by[subjId] = Math.max(0, num(by[subjId])) + added;
  return { ...garden, pool: pool + added, slots, by, added };
}

/**
 * Adds focused minutes like addMinutes, but with the auto-harvester: when the
 * time would go past capacity, the grove is filled, cut at its full value
 * (cutValue of a full grove: the minutes plus the ripe bonus), and the rest
 * keeps growing in the empty grove — again and again for a very long session.
 * After a cut the subjects' breakdown starts over, the rest credited to
 * `subjId`. A grove that is exactly full is not cut: the next minute will.
 * @returns {{ garden, coins, cuts }} the new garden (shape of readGarden,
 *          minus `migrated`), the coins earned by the cuts, how many cuts
 */
export function addMinutesWithHarvest(garden, mins, subjId = '', rules = STANDARD_RULES) {
  const slots = clampSlots(garden?.slots);
  const capacity = gardenCapacity(slots, rules);
  let pool = Math.max(0, Math.round(num(garden?.pool)));
  let by = { ...(garden?.by || {}) };
  let left = Math.max(0, Math.round(num(mins)));
  let coins = 0;
  let cuts = 0;
  const credit = n => { if (n > 0 && subjId) by[subjId] = Math.max(0, num(by[subjId])) + n; };

  while (pool + left > capacity) {
    // Fill what is left of the grove (nothing if a migrated grove already
    // holds more than its capacity: it is cut as it stands, like by hand).
    const fill = Math.max(0, capacity - pool);
    coins += cutValue(pool + fill, slots, rules).coins;
    cuts += 1;
    left -= fill;
    pool = 0;
    by = {};
  }
  credit(left);
  return { garden: { ...garden, pool: pool + left, slots, by }, coins, cuts };
}

/** The grove after a cut: empty, same slots. */
export function afterCut(garden) {
  return { ...garden, pool: 0, slots: clampSlots(garden?.slots), by: {} };
}

/**
 * Which subjects fed the current grove, biggest share first.
 * @param {object} by        { subjId: minutes }
 * @param {Array}  subjects  the main document's subjects, for names and colours
 */
export function contributions(by = {}, subjects = []) {
  const total = Object.values(by).reduce((n, v) => n + Math.max(0, num(v)), 0);
  if (!total) return [];
  return Object.entries(by)
    .map(([id, mins]) => {
      const subject = subjects.find(s => String(s.id) === String(id));
      return {
        id,
        mins: Math.max(0, num(mins)),
        name: subject?.name || '',
        color: subject?.color || null,
        share: Math.max(0, num(mins)) / total,
      };
    })
    .filter(c => c.mins > 0)
    .sort((a, b) => b.mins - a.mins);
}
