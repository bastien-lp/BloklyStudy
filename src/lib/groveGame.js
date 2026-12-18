/**
 * groveGame — the rules of the bamboo grove's game. Pure: no reading, no writing.
 * --------------------------------------------------------------------------
 * lib/groupGrove keeps the minutes, the weekly goal and its reward. This file
 * adds what makes the grove a place to play in together:
 *
 *   - DROPS: every hour of shared focus (DROP_EVERY) gives a drop of water, and
 *     the day's leaf game gives one or two more. A drop is for SOMEONE ELSE's bamboo:
 *     BLOOM_DROPS of them and it blooms, which pays its owner.
 *   - CHESTS: five presents on the way to the weekly goal, one each fifth of it,
 *     worth more and more, for each member who took part.
 *   - A MISSION that changes every week, won by the group together.
 *   - THE GARDEN: every week the goal is reached plants one painted piece for
 *     good, and the grove climbs its levels. Weeks reset; the garden never does.
 *
 * Each member still writes their own node only (see lib/groupGrove for its
 * shape), so every figure here is a sum over the members' nodes.
 *
 * ONE BAMBOO PER STUDENT (lib/bamboo): the drops, the bloom, the leaf game and
 * the height of each member's bamboo are their PERSONAL ones, the same in
 * every grove; groveGame() takes them as `personal` (uid → bambooState). The
 * group's own nodes still count its minutes, days and won weeks. Without a
 * member's personal bamboo (not loaded, rules not published) their old
 * per-group figures are used, so the grove never goes blank.
 */

import { GOAL_PER_MEMBER, MIN_SHARE } from './groupGrove';

/** Minutes of shared focus for one drop. */
export const DROP_EVERY = 60;
/** Drops a bamboo needs to bloom, and what its owner then collects. */
export const BLOOM_DROPS = 3;
export const BLOOM_COINS = 40;

/** The presents on the way to the goal, one each fifth of it; the last one is the goal. */
export const CHESTS = [
  { id: 'g1', pct: 20, coins: 10 },
  { id: 'g2', pct: 40, coins: 40 },
  { id: 'g3', pct: 60, coins: 100 },
  { id: 'g4', pct: 80, coins: 200 },
  { id: 'goal', pct: 100, coins: 300 },
];

export const MISSION_COINS = 80;
/**
 * The missions, one a week in turn. Each returns { done, total } from the
 * week's rows; `size` is the number of members.
 */
const MISSIONS = [
  // Everyone brings their share.
  { id: 'everyone', progress: (rows, size) => ({ done: rows.filter(r => r.mins >= MIN_SHARE).length, total: size }) },
  // Focus together on several different days.
  { id: 'days', progress: rows => ({ done: new Set(rows.flatMap(r => r.days)).size, total: 4 }) },
  // Look after each other's bamboo.
  { id: 'water', progress: (rows, size) => ({ done: rows.reduce((n, r) => n + r.given, 0), total: Math.min(12, size * 2) }) },
  // Make several bamboos bloom.
  { id: 'bloom', progress: (rows, size) => ({ done: rows.filter(r => r.bloomed).length, total: Math.max(2, Math.ceil(size / 2)) }) },
];

/** The leaf game: how long a round lasts, and the points of the day's first and second drop. */
export const LEAF_SECONDS = 30;
export const LEAF_GOALS = [40, 60];
/** The drops a score is worth. */
export const leafDrops = score => LEAF_GOALS.filter(goal => score >= goal).length;

/**
 * The garden's pieces, in the order the won weeks plant them. `x` (middle) and
 * `w` (width) in % of the scene, `depth` 0 (far) to 1 (near).
 */
export const GARDEN_PIECES = [
  { id: 'lantern', x: 7, w: 3.4, depth: .35 },
  { id: 'bench', x: 88, w: 10, depth: .5 },
  { id: 'cherry', x: 24, w: 15, depth: 0 },
  { id: 'pond', x: 71, w: 13, depth: .75 },
  { id: 'birdhouse', x: 95, w: 5, depth: .15 },
  { id: 'firePit', x: 30, w: 9, depth: .9 },
  { id: 'arch', x: 52, w: 10, depth: .05 },
  { id: 'fountain', x: 12, w: 10, depth: .8 },
  { id: 'swing', x: 82, w: 12, depth: .1 },
  { id: 'maple', x: 4, w: 14, depth: 0 },
];

/** Won weeks needed for each level of the grove (names: grove.level0…). */
export const LEVELS = [0, 1, 3, 6, 10];

/** The grove's level for a number of won weeks: { level, next } (next: weeks left, 0 at the top). */
export function groveLevel(wonCount) {
  const level = LEVELS.findLastIndex(n => wonCount >= n);
  return { level, next: level + 1 < LEVELS.length ? LEVELS[level + 1] - wonCount : 0 };
}

/** Which mission this week has: the same for the whole group, another one next week. */
function missionOf(week, roomId) {
  const number = Number(week.slice(-2)) || 0;
  const shift = [...String(roomId)].reduce((n, c) => n + c.charCodeAt(0), 0);
  return MISSIONS[(number + shift) % MISSIONS.length];
}

/**
 * Everything the panel draws, from the raw nodes.
 *
 * @param entries   the raw node (lib/groupGrove)
 * @param members   [{ uid, pseudo }] the current members, in a fixed order
 * @param uid       the reader
 * @param base      groveState() for the same entries: week, pct, reached…
 * @param today     today's key "YYYY-MM-DD"
 * @param roomId
 * @param personal  { uid: bambooState (lib/bamboo) }, the members' own bamboos
 */
export function groveGame(entries, members, uid, base, today, roomId = '', personal = {}) {
  const nodes = entries || {};
  const thisWeek = id => (nodes[id]?.week === base.week ? nodes[id] : null);

  const rows = members.map(m => {
    const node = thisWeek(m.uid);
    const water = node?.water || {};
    return {
      uid: m.uid,
      pseudo: node?.pseudo || m.pseudo || '',
      mins: Math.max(0, Number(node?.mins) || 0),
      days: Object.keys(node?.days || {}),
      given: Object.values(water).reduce((n, v) => n + (Number(v) || 0), 0),
      leaves: node?.leaf?.day === today ? Number(node.leaf.best) || 0 : 0,
      leafDrops: Number(node?.leaf?.drops) || 0,
      received: 0,
    };
  });
  const byUid = Object.fromEntries(rows.map(r => [r.uid, r]));
  for (const giver of rows) {
    for (const [to, n] of Object.entries(thisWeek(giver.uid)?.water || {})) {
      if (byUid[to] && to !== giver.uid) byUid[to].received += Number(n) || 0;
    }
  }
  for (const r of rows) {
    r.bloomed = r.received >= BLOOM_DROPS;
    r.growth = Math.min(1, r.mins / GOAL_PER_MEMBER);
    // The member's own bamboo, the same everywhere, when it is known.
    const own = personal?.[r.uid];
    if (own) {
      Object.assign(r, {
        given: own.given, leaves: own.leaves, leafDrops: own.leafDrops, received: own.received,
        bloomed: own.bloomed, growth: own.growth, earned: own.earned, nextDropIn: own.nextDropIn,
      });
    }
  }

  const me = byUid[uid] || { mins: 0, given: 0, leafDrops: 0, leaves: 0, received: 0, bloomed: false };
  const earned = me.earned ?? Math.floor(me.mins / DROP_EVERY) + me.leafDrops;
  const mission = missionOf(base.week, roomId);
  const { done, total } = mission.progress(rows, rows.length);

  // A week won by anyone, former members included, stays in the garden.
  const won = new Set(Object.values(nodes).flatMap(n => Object.keys(n?.won || {})));
  if (base.reached) won.add(base.week);

  return {
    rows,
    me,
    drops: Math.max(0, earned - me.given),
    nextDropIn: me.nextDropIn ?? DROP_EVERY - (me.mins % DROP_EVERY),
    canCollect: me.mins >= MIN_SHARE,
    mission: { id: mission.id, done: Math.min(done, total), total, complete: done >= total },
    wonCount: won.size,
    ...groveLevel(won.size),
    record: rows.reduce((best, r) => (r.leaves > (best?.leaves || 0) ? r : best), null),
  };
}
