/**
 * bamboo — ONE bamboo per student, the same in every study mode.
 * --------------------------------------------------------------------------
 * WHAT WAS WRONG: a student had one bamboo in the Réserve (fed by every
 * session) and ANOTHER one in each group grove and each private conversation,
 * with its own drops, its own bloom and its own leaf game. An hour split
 * between two groups gave no drop at all, drops won in one grove were missing
 * in the next, and open sessions gave none.
 *
 * NOW a student has one bamboo, shown the same everywhere:
 *   - its HEIGHT is the Réserve bamboo (users/{uid}/data/reserve.bamboo.pool,
 *     lib/bambooGarden), which every focus session feeds — solo, group, duo
 *     or open. It is mirrored here so others can see it;
 *   - its DROPS are personal: one per hour of SHARED focus in the week (any
 *     group, duo or open session: the `room` sessions of main.sessions), plus
 *     what the leaf game wins (lib/groveGame leafDrops). They can be given to
 *     ANY student, not only a group's members;
 *   - it BLOOMS once it received BLOOM_DROPS drops in the week, from anyone,
 *     and its owner collects BLOOM_COINS once a week (lib/groupGrove
 *     claimBambooBonus).
 * The group groves still count the group's minutes for their jar, goal,
 * presents and mission; they draw each member's personal bamboo.
 *
 * STORAGE (Realtime Database, new paths — nothing existing changes):
 *   bamboos/{uid}                 written by its owner only, read by anyone signed in
 *     { week, at, pool, shared, pseudo?,
 *       water?: { [toUid]: n },    the drops I gave this week, and to whom
 *       leaf?:  { day, best, drops } the leaf game: today's best, drops won this week }
 *   bambooWater/{toUid}/{fromUid}  written by the giver only
 *     { week, n }                  how many drops `fromUid` gave `toUid` this week
 *                                  (an absolute copy of the giver's `water`)
 * A new week empties `shared`, `water` and `leaf`; the height (`pool`) stays.
 * Every write is a transaction on the writer's own node, so two devices add
 * up instead of overwriting each other. Every caller treats a failure as
 * harmless (rules not published yet, offline): sessions and coins never
 * depend on it.
 */

import { useEffect, useState } from 'react';
import { ref as dbRef, onValue, set, runTransaction } from '../firebase/database';
import { rtdb } from '../firebase/config';
import { dayKey, weekKey } from './dayKeys';
import { MINUTES_PER_BAMBOO } from './bambooGarden';
import { BLOOM_DROPS, DROP_EVERY } from './groveGame';

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(num(v))));

const nodeRef = uid => dbRef(rtdb, `bamboos/${uid}`);
const receivedRef = uid => dbRef(rtdb, `bambooWater/${uid}`);
const waterRef = (toUid, fromUid) => dbRef(rtdb, `bambooWater/${toUid}/${fromUid}`);

/** My node as it stands in `week`: a past week's drops and games are emptied, the height kept. */
function weekNode(current, week) {
  if (current?.week === week) return current;
  return {
    week, at: Date.now(), pool: clamp(current?.pool, 0, 100000), shared: 0,
    ...(current?.pseudo ? { pseudo: current.pseudo } : null),
  };
}

/** Changes my own node in one transaction; `change` returns the new node or undefined. */
async function changeMine(uid, change, now = new Date()) {
  const week = weekKey(now);
  const result = await runTransaction(nodeRef(uid), current => change(weekNode(current, week)));
  return result?.committed !== false;
}

/** Minutes of shared focus (group, duo, open) in the week of `now`, from main.sessions. */
export function sharedMinutes(sessions = [], now = new Date()) {
  const week = weekKey(now);
  let total = 0;
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!s?.room || !s.at) continue;
    const at = new Date(s.at);
    if (!Number.isNaN(at.getTime()) && weekKey(at) === week) total += Math.max(0, num(s.mins));
  }
  return total;
}

/** What was last published from this device, so an unchanged value is not sent again. */
const published = new Map();

/**
 * Publishes what others see of my bamboo: its height (`pool`, minutes of the
 * Réserve bamboo), my shared minutes of the week, my name. Pass only what is
 * known; the rest is kept. Never throws.
 */
export async function syncMyBamboo(uid, { pool, shared, pseudo } = {}) {
  if (!uid) return;
  const key = `${uid}|${weekKey()}|${pool ?? '-'}|${shared ?? '-'}|${pseudo ?? '-'}`;
  if (published.get(uid) === key) return;
  published.set(uid, key);
  try {
    await changeMine(uid, node => {
      const next = { ...node };
      if (pool != null) next.pool = clamp(pool, 0, 100000);
      if (shared != null) next.shared = clamp(shared, 0, 10080);
      if (pseudo) next.pseudo = String(pseudo).trim().slice(0, 40);
      if (next.pool === node.pool && next.shared === node.shared && next.pseudo === node.pseudo && node.at) return undefined;
      next.at = Date.now();
      return next;
    });
  } catch {
    published.delete(uid); // try again next time
  }
}

/**
 * Everything about one student's bamboo this week. Pure.
 * @param node      bamboos/{uid}, or null
 * @param received  bambooWater/{uid} ({ fromUid: { week, n } }), or null
 */
export function bambooState(node, received, now = new Date()) {
  const week = weekKey(now);
  const today = dayKey(now);
  const mine = node?.week === week ? node : null;
  const pool = clamp(node?.pool, 0, 100000);
  const shared = clamp(mine?.shared, 0, 10080);
  const given = Object.values(mine?.water || {}).reduce((n, v) => n + Math.max(0, num(v)), 0);
  const leafDrops = Math.max(0, num(mine?.leaf?.drops));
  const earned = Math.floor(shared / DROP_EVERY) + leafDrops;
  let got = 0;
  const gifts = [];
  for (const [from, entry] of Object.entries(received || {})) {
    if (entry?.week !== week || !(num(entry.n) > 0)) continue;
    got += num(entry.n);
    gifts.push({ uid: from, n: Math.round(num(entry.n)) });
  }
  gifts.sort((a, b) => b.n - a.n || a.uid.localeCompare(b.uid));
  return {
    week,
    pool,
    growth: Math.min(1, pool / MINUTES_PER_BAMBOO),
    shared,
    given,
    earned,
    drops: Math.max(0, earned - given),
    nextDropIn: DROP_EVERY - (shared % DROP_EVERY),
    leafDrops,
    leaves: mine?.leaf?.day === today ? Math.max(0, num(mine.leaf.best)) : 0,
    received: got,
    givers: gifts.map(g => g.uid),
    gifts, // who watered it this week, most drops first: [{ uid, n }]
    bloomed: got >= BLOOM_DROPS,
    known: !!node,
  };
}

/**
 * Live bamboos of a few students: uid → bambooState (absent until known,
 * null when unreadable). Two small listeners per student.
 */
export function useBamboos(uids) {
  const key = [...new Set((uids || []).filter(Boolean))].sort().join(',');
  const [raw, setRaw] = useState({});
  useEffect(() => {
    if (!key) return undefined;
    const offs = [];
    for (const uid of key.split(',')) {
      const put = (field, value) => setRaw(r => ({ ...r, [uid]: { ...r[uid], [field]: value } }));
      offs.push(onValue(nodeRef(uid), snap => put('node', snap.val() || null), () => put('error', true)));
      offs.push(onValue(receivedRef(uid), snap => put('received', snap.val() || null), () => put('received', null)));
    }
    return () => offs.forEach(off => off());
  }, [key]);
  const out = {};
  for (const uid of key ? key.split(',') : []) {
    const r = raw[uid];
    if (!r) continue;
    out[uid] = r.error ? null : r.node === undefined ? undefined : bambooState(r.node, r.received);
  }
  return out;
}

/** My own bamboo, live. */
export function useMyBamboo(uid) {
  return useBamboos(uid ? [uid] : [])[uid];
}

/**
 * Gives one of my drops to `toUid`'s bamboo — anyone's, not only a group
 * member's. Checked against my drops inside the transaction.
 * @returns {Promise<boolean>} whether a drop was given
 */
export async function giveDrop(fromUid, toUid) {
  if (!fromUid || !toUid || fromUid === toUid) return false;
  const week = weekKey();
  let count = 0;
  const done = await changeMine(fromUid, node => {
    if (bambooState(node, null).drops < 1) return undefined;
    count = Math.max(0, num(node.water?.[toUid])) + 1;
    return { ...node, at: Date.now(), water: { ...node.water, [toUid]: count } };
  });
  if (!done || !count) return false;
  // The receiver's copy: absolute, so a retry or a lost write heals itself.
  await set(waterRef(toUid, fromUid), { week, n: count });
  return true;
}

/**
 * Saves a round of the leaf game: my best of the day, and the drops it wins
 * over the ones the day already gave (a better round only adds the
 * difference: 1 drop at LEAF_GOALS[0], 2 at LEAF_GOALS[1]).
 * @param dropsFor (score) => the drops that score is worth (lib/groveGame leafDrops)
 * @returns {Promise<number>} the drops won by this round
 */
export async function saveLeafRound(uid, score, dropsFor) {
  if (!uid) return 0;
  const today = dayKey();
  let wins = 0;
  await changeMine(uid, node => {
    const best = node.leaf?.day === today ? Math.max(0, num(node.leaf.best)) : 0;
    wins = 0;
    if (!(score > best)) return undefined;
    wins = Math.max(0, dropsFor(score) - dropsFor(best));
    return {
      ...node, at: Date.now(),
      leaf: { day: today, best: Math.round(score), drops: Math.max(0, num(node.leaf?.drops)) + wins },
    };
  });
  return wins;
}
