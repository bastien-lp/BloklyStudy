/**
 * The bamboo garden — ONE bamboo fed by every focus session.
 * --------------------------------------------------------------------------
 * Pure: no Firestore, no clock, no React. The page and the focus bank both go
 * through these functions so the garden can never drift between the screen
 * that shows it and the code that feeds it. Full reference:
 * docs/house-system.md (§3.2 and §6.1).
 *
 * THE RULES (what a student sees):
 *   - every minute of the timer feeds the SAME bamboo, whatever the subject;
 *   - the bamboo holds MINUTES_PER_BAMBOO (240) minutes and grows one of its
 *     SEGMENTS (8) every 30 minutes;
 *   - cutting is possible at any time and pays COINS_PER_MINUTE coins per
 *     minute banked (a full bamboo pays 480); there is no bonus;
 *   - without the auto-harvester, minutes over capacity are lost, so cutting
 *     regularly is the point (addMinutes);
 *   - the auto-harvester (bought once, HARVESTER_PRICE coins) cuts a full
 *     bamboo by itself during a session and pays its minutes, then keeps the
 *     rest growing (addMinutesWithHarvest, run by focusBank). Each of its cuts
 *     is recorded in `autoCut` so the garden can play the cut the next time it
 *     is shown. Cutting by hand still works for everyone.
 *
 * PER-ACCOUNT RULES (gardenRules): every account plays by STANDARD_RULES,
 * except the test accounts (the administrators and one tester), whose bamboo
 * fills in 8 minutes (one segment a minute) and whose harvester costs 50 000
 * coins. Nothing of this is stored.
 *
 * STORAGE (`users/{uid}/data/reserve`, additive — nothing was renamed):
 *   bamboo: { v: 3, pool, slots: 1, by: { subjId: minutes }, autoCut: { n, coins } | null }
 *   gardenNote: { v: 3, refund, seen }   the one-off note about the new garden
 *   purchasedCounts.autoHarvester: 1 once the harvester is bought
 * `slots` stays at 1 for old cached clients. Which species is planted is NOT
 * here: it is a preference (prefs.plantId).
 *
 * MIGRATIONS (readGarden, written back once by the caller, in a transaction):
 *   - v2, the three-plot grove: one bamboo, the pool capped at 240 minutes,
 *     the plots bought refunded (SLOT_REFUNDS) — see settleGardenMigration;
 *   - no `bamboo` at all, the old per-subject pots (`studyTime`, `harvested`):
 *     their standing minutes are planted, uncapped, as that migration always
 *     promised. The old fields are LEFT UNTOUCHED as history.
 */

import { ADMIN_UIDS } from './admin';

/** Minutes of focus a full bamboo holds. */
export const MINUTES_PER_BAMBOO = 240;
/** Coins paid per minute banked when the bamboo is cut. */
export const COINS_PER_MINUTE = 2;
/** How many bamboos a garden holds: one. */
export const MAX_SLOTS = 1;
/** Segments of a full stalk (one every MINUTES_PER_BAMBOO / SEGMENTS minutes). */
export const SEGMENTS = 8;
/** The auto-harvester: its key in `purchasedCounts`, and its price. */
export const HARVESTER_ID = 'autoHarvester';
export const HARVESTER_PRICE = 300;
/**
 * What the second and third plots of the old grove cost, refunded once when
 * that grove becomes the single bamboo (index = plots owned).
 */
export const SLOT_REFUNDS = [0, 0, 200, 700];

/** The current storage version of `bamboo`. */
const VERSION = 3;

/** The rules every account plays by. */
export const STANDARD_RULES = Object.freeze({
  minutesPerBamboo: MINUTES_PER_BAMBOO, harvesterPrice: HARVESTER_PRICE,
});

/** The test accounts' rules: an 8-minute bamboo, an expensive harvester. */
const TEST_RULES = Object.freeze({ minutesPerBamboo: 8, harvesterPrice: 50000 });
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
const minutes = v => Math.max(0, Math.round(num(v)));

/** Minutes the bamboo holds before it is full. */
export function gardenCapacity(rules = STANDARD_RULES) {
  return rules.minutesPerBamboo;
}

/**
 * Minutes still standing in the OLDEST per-subject garden: everything studied
 * minus everything already harvested. Used once, to plant the first pool.
 */
export function legacyPool(reserve = {}) {
  const studied = Object.values(reserve.studyTime || {}).reduce((n, v) => n + Math.max(0, num(v)), 0);
  const harvested = Object.values(reserve.harvested || {}).reduce((n, v) => n + Math.max(0, num(v)), 0);
  return Math.max(0, Math.round(studied - harvested));
}

/** A clean auto-cut record, or null when there is nothing to show. */
function cleanAutoCut(value) {
  const n = minutes(value?.n);
  return n > 0 ? { n, coins: minutes(value?.coins) } : null;
}

/**
 * The garden held by a reserve document, migrating the old shapes on the fly.
 * @returns {{ pool, by, autoCut, migrated, fromVersion, refund }}
 *          `migrated` is true when the value comes from an older shape and
 *          must be written back once, together with settleGardenMigration().
 */
export function readGarden(reserve = {}, rules = STANDARD_RULES) {
  const b = reserve.bamboo;
  const version = num(b?.v);
  if (b && version >= VERSION) {
    return {
      pool: minutes(b.pool), by: { ...(b.by || {}) }, autoCut: cleanAutoCut(b.autoCut),
      migrated: false, fromVersion: VERSION, refund: 0,
    };
  }
  if (b && version >= 2) {
    const plots = Math.min(3, Math.max(1, Math.round(num(b.slots, 1))));
    return {
      pool: Math.min(minutes(b.pool), gardenCapacity(rules)), by: { ...(b.by || {}) }, autoCut: null,
      migrated: true, fromVersion: 2, refund: SLOT_REFUNDS[plots] || 0,
    };
  }
  return { pool: legacyPool(reserve), by: {}, autoCut: null, migrated: true, fromVersion: 1, refund: 0 };
}

/**
 * The extra fields to write with a migrated garden, in the same write: the
 * refund of the old plots added to the balance, and the note explaining the
 * new garden (shown once). Nothing for a garden that was not migrated from v2.
 * @param {object} reserve  the document as read
 * @param {object} garden   readGarden(reserve)
 * @param {number} coins    the balance this write starts from (defaults to the document's)
 */
export function settleGardenMigration(reserve, garden, coins = num(reserve?.coins)) {
  if (!garden?.migrated || garden.fromVersion !== 2) return {};
  return {
    coins: coins + garden.refund,
    gardenNote: { v: VERSION, refund: garden.refund, seen: false },
  };
}

/** The value to store back, always complete and always valid. */
export function writeGarden({ pool, by, autoCut }) {
  return { v: VERSION, pool: minutes(pool), slots: 1, by: by || {}, autoCut: cleanAutoCut(autoCut) };
}

/**
 * What the bamboo looks like right now.
 * @returns {{ capacity, pct, segments, ripe, full, overflow }}
 *          `segments` counts the grown segments (0..SEGMENTS, a started one
 *          counts); `overflow` is the time banked beyond capacity — only ever
 *          there after the migration of a long-unharvested oldest garden.
 */
export function gardenState(pool, rules = STANDARD_RULES) {
  const capacity = gardenCapacity(rules);
  const banked = minutes(pool);
  const held = Math.min(banked, capacity);
  return {
    capacity,
    pct: held / capacity,
    segments: Math.min(SEGMENTS, Math.ceil((held / capacity) * SEGMENTS - 1e-9)),
    ripe: banked >= capacity,
    full: banked >= capacity,
    overflow: Math.max(0, banked - capacity),
  };
}

/** What cutting the bamboo pays: every minute banked. */
export function cutValue(pool) {
  return minutes(pool) * COINS_PER_MINUTE;
}

/**
 * Adds focused minutes to the bamboo, per subject, never past capacity.
 * @returns the new garden value (shape of readGarden) plus `added`
 */
export function addMinutes(garden, mins, subjId = '', rules = STANDARD_RULES) {
  const capacity = gardenCapacity(rules);
  const pool = minutes(garden?.pool);
  const added = Math.max(0, Math.min(Math.round(num(mins)), Math.max(0, capacity - pool)));
  const by = { ...(garden?.by || {}) };
  if (added > 0 && subjId) by[subjId] = Math.max(0, num(by[subjId])) + added;
  return { ...garden, pool: pool + added, by, added };
}

/**
 * Adds focused minutes like addMinutes, but with the auto-harvester: when the
 * time would go past capacity, the bamboo is filled, cut (its minutes paid),
 * and the rest keeps growing on the fresh shoot — again and again for a very
 * long session. After a cut the subjects' breakdown starts over, the rest
 * credited to `subjId`. A bamboo that is exactly full is not cut: the next
 * minute will. The cuts are added to `autoCut`, for the garden to animate.
 * @returns {{ garden, coins, cuts }}
 */
export function addMinutesWithHarvest(garden, mins, subjId = '', rules = STANDARD_RULES) {
  const capacity = gardenCapacity(rules);
  let pool = minutes(garden?.pool);
  let by = { ...(garden?.by || {}) };
  let left = minutes(mins);
  let coins = 0;
  let cuts = 0;

  while (pool + left > capacity) {
    // Fill what is left of the stalk (nothing if a migrated pool already
    // holds more than its capacity: it is cut as it stands, like by hand).
    const fill = Math.max(0, capacity - pool);
    coins += cutValue(pool + fill);
    cuts += 1;
    left -= fill;
    pool = 0;
    by = {};
  }
  if (left > 0 && subjId) by[subjId] = Math.max(0, num(by[subjId])) + left;

  const before = cleanAutoCut(garden?.autoCut);
  const autoCut = cuts > 0
    ? { n: (before?.n || 0) + cuts, coins: (before?.coins || 0) + coins }
    : before;
  return { garden: { ...garden, pool: pool + left, by, autoCut }, coins, cuts };
}

/** The garden after a cut: empty, no pending auto-cut to show. */
export function afterCut(garden) {
  return { ...garden, pool: 0, by: {}, autoCut: null };
}

/**
 * Which subjects fed the current bamboo, biggest share first.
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
