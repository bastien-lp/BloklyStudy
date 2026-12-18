/**
 * The group grove — one shared plant per study group, per week.
 * --------------------------------------------------------------------------
 * A LIVE SESSION is what waters it: minutes worked together, never minutes
 * worked alone. They do two things (rules set by the owner on 2026-12-15):
 *
 *   - THE JAR. Every minute anyone brings drops one coin in the group's jar.
 *     When the week is over, each member who did JAR_SHARE minutes collects
 *     the WHOLE jar, not only their own coins. It stays there to collect for
 *     the following week (jarState, claimJar; lib/weekJars tells the app).
 *   - THE GOAL: GOAL_PER_MEMBER minutes a member, with five presents on the
 *     way (lib/groveGame CHESTS), for whoever brought MIN_SHARE minutes.
 *
 * The same minute also grows the personal garden (one coin a minute there,
 * like everywhere), so it is the one place where showing up together pays more.
 *
 * OPEN SESSIONS (lib/groupSession isOpenRoom) have no group: they all fill one
 * jar, kept under the room id OPEN_JAR, without a goal. Anyone can add to it,
 * so it stops filling at OPEN_JAR_CAP coins.
 *
 * WHY IT IS BUILT THIS WAY (this feature must never break anything else):
 *
 *   - NO SHARED MUTABLE STATE. Each member owns exactly one node,
 *     `groupGroves/{groupId}/{uid}`, and writes only that one. The group total
 *     is the SUM of those nodes, computed when reading. Two members finishing
 *     a session at the same second can therefore never overwrite each other,
 *     and no lock or fan-out write is needed.
 *
 *   - THE REWARDS ARE PERSONAL. Claiming writes only to the claimer's own
 *     `users/{uid}/data/reserve` document, inside a Firestore transaction, so
 *     a double click or two open tabs cannot pay twice. Nothing about the
 *     group document is ever touched by this feature.
 *
 *   - IT IS ALWAYS OPTIONAL. Every read and every write is wrapped by its
 *     caller: if the Realtime Database rules for `groupGroves` are not
 *     published, reads return nothing and writes fail silently. Banking a
 *     focus session, the chat and the group itself keep working exactly as
 *     before.
 *
 *   - THE GOAL SCALES WITH THE GROUP (GOAL_PER_MEMBER × members), so a big
 *     group is not an easy way to farm coins, and a member must have put in
 *     minutes themselves to collect anything.
 *
 * Stored shape — `groupGroves/{groupId}/{uid}` (a private conversation's grove:
 * `privateRooms/{convId}/grove/{uid}`, lib/duoRoom):
 *   { week: "YYYY-Www", mins: number, pseudo: string, at: ms }
 * and, all optional:
 *   prev  { week, mins }    my last week with the group, kept for its jar
 *   days  { d1…d7: true }   the weekdays I focused on with the group
 *   water { [uid]: n }      the drops I gave, and to whom
 *   leaf  { day, best, drops }  the leaf game: my best today, drops won this week
 *   won   { "YYYY-Www": true }  the weeks I saw the goal reached
 * A member writing in a new week replaces their own node, so nothing piles
 * up: only `won`, the grove's lasting garden, and `prev` are carried over.
 */

import { ref as dbRef, onValue, runTransaction as rtdbTransaction } from '../firebase/database';
import { doc, runTransaction } from '../firebase/firestore';
import { db, rtdb } from '../firebase/config';
import { dayKey, weekKey } from './dayKeys';
import { duoPath, isDuoRoom } from './duoRoom';

/** Minutes of focus each member is expected to bring in a week (10 hours). */
export const GOAL_PER_MEMBER = 600;
/** Minutes a member must have brought to open the goal's presents. */
export const MIN_SHARE = 30;
/** Minutes a member must have brought in the week to collect its jar (3 hours). */
export const JAR_SHARE = 180;
/** The room every open session fills the jar of. */
export const OPEN_JAR = 'open-sessions';
/** The most coins that jar can hold: as much as the week's first prize (lib/podium). */
export const OPEN_JAR_CAP = 1500;
/** Sanity cap on one write, so a bad value can never dominate a total. */
const MAX_MINS = 7 * 24 * 60;

/** Where a room's grove is kept in the Realtime Database. */
export const grovePath = groupId => (isDuoRoom(groupId) ? duoPath(groupId, 'grove') : `groupGroves/${groupId}`);
const groveRef = groupId => dbRef(rtdb, grovePath(groupId));
const myGroveRef = (groupId, uid) => dbRef(rtdb, `${grovePath(groupId)}/${uid}`);

/** The week a grove belongs to — the same ISO week the rest of the app uses. */
export const groveWeek = (now = new Date()) => weekKey(now);

/** The key one reward is remembered under, in the member's own document. */
export const claimKey = (groupId, week) => `${groupId}:${week}`;
/** The same, for the week's other prizes (a present, the mission, a bloom, the jar). */
export const bonusKey = (groupId, prize, week) => `${groupId}:${prize}:${week}`;

/**
 * Live view of a group's grove.
 * @returns an unsubscribe function; `cb` receives the raw entries, or null
 *          when the node cannot be read (rules not published, offline…).
 */
export function subscribeGrove(groupId, cb) {
  if (!groupId) return () => {};
  return onValue(groveRef(groupId), snap => cb(snap.val() || {}), () => cb(null));
}

/**
 * Adds focused minutes to my node of one group's grove.
 * A transaction on my own node makes two devices finishing at the same moment
 * add up instead of overwriting each other, and a node from a past week is
 * replaced rather than added to.
 */
export async function addGroveMinutes(groupId, uid, mins, pseudo = '', now = new Date()) {
  const added = Math.max(0, Math.min(MAX_MINS, Math.round(Number(mins) || 0)));
  if (!groupId || !uid || added === 0) return;
  const addTo = node => ({
    ...node,
    mins: Math.min(MAX_MINS, Math.max(0, Number(node.mins) || 0) + added),
    pseudo: String(pseudo || node.pseudo || '').slice(0, 40),
    at: Date.now(),
  });
  const day = `d${((now.getDay() + 6) % 7) + 1}`; // d1: Monday … d7: Sunday
  try {
    await updateMyNode(groupId, uid, node => addTo({ ...node, days: { ...node.days, [day]: true } }), now);
  } catch {
    // Rules written before the days were counted may refuse the new day: the
    // minutes alone, then — everything else in the node is KEPT (this fallback
    // used to rewrite it with four fields, wiping the drops given and won).
    await rtdbTransaction(myGroveRef(groupId, uid), current => addTo(nodeOfWeek(current, groveWeek(now))));
  }
}

/** My node as it stands in `week`: a past week's is emptied, its garden and its minutes (for the jar) kept. */
function nodeOfWeek(current, week) {
  if (current?.week === week) return current;
  return {
    week, mins: 0, pseudo: current?.pseudo || '', at: Date.now(),
    ...(current?.mins > 0 ? { prev: { week: current.week, mins: current.mins } } : null),
    ...(current?.won ? { won: current.won } : null),
  };
}

/**
 * Changes my own node, as one transaction. `change(node)` returns the new
 * node, or undefined to leave everything as it is.
 * @returns {Promise<boolean>} whether it was written
 */
async function updateMyNode(groupId, uid, change, now = new Date()) {
  const result = await rtdbTransaction(myGroveRef(groupId, uid), current => change(nodeOfWeek(current, groveWeek(now))));
  return result?.committed !== false;
}

/** Gives one of my drops to another member's bamboo. `left`: the drops I still have. */
export function waterBamboo(groupId, uid, toUid, left, pseudo = '') {
  if (!groupId || !uid || !toUid || toUid === uid || !(left > 0)) return Promise.resolve(false);
  return updateMyNode(groupId, uid, node => ({
    ...node, pseudo: node.pseudo || String(pseudo).slice(0, 40), at: Date.now(),
    water: { ...node.water, [toUid]: (Number(node.water?.[toUid]) || 0) + 1 },
  }));
}

/**
 * Saves a round of the leaf game: my best of the day, and the drops it wins
 * over the ones the day already gave.
 * @param dropsFor  (score) => the drops that score is worth (lib/groveGame)
 */
export function saveLeafRound(groupId, uid, score, dropsFor, pseudo = '') {
  const today = dayKey();
  return updateMyNode(groupId, uid, node => {
    const best = node.leaf?.day === today ? Number(node.leaf.best) || 0 : 0;
    if (score <= best) return undefined;
    const wins = dropsFor(score) - dropsFor(best);
    return {
      ...node, pseudo: node.pseudo || String(pseudo).slice(0, 40), at: Date.now(),
      leaf: { day: today, best: score, drops: (Number(node.leaf?.drops) || 0) + wins },
    };
  });
}

/** Records that the goal was reached this week, for the lasting garden. */
export function keepWonWeek(groupId, uid, week) {
  return updateMyNode(groupId, uid, node => (node.won?.[week] ? undefined : { ...node, won: { ...node.won, [week]: true } }));
}

/**
 * What the grove looks like for one group this week. Pure.
 *
 * @param entries    the raw node ({ uid: { week, mins, pseudo } }), or null
 * @param memberIds  the group's CURRENT members: someone who left no longer
 *                   counts, for the goal or for the total
 * @param uid        the reader, to know their own share
 * @param now
 */
export function groveState(entries, memberIds = [], uid = '', now = new Date()) {
  const week = groveWeek(now);
  const members = Array.isArray(memberIds) && memberIds.length ? memberIds : (uid ? [uid] : []);
  const rows = Object.entries(entries || {})
    .filter(([id, e]) => e && e.week === week && members.includes(id))
    .map(([id, e]) => ({
      uid: id,
      mins: Math.max(0, Math.min(MAX_MINS, Number(e.mins) || 0)),
      pseudo: typeof e.pseudo === 'string' ? e.pseudo : '',
    }))
    .filter(r => r.mins > 0)
    .sort((a, b) => b.mins - a.mins);

  const total = rows.reduce((n, r) => n + r.mins, 0);
  const goal = Math.max(GOAL_PER_MEMBER, members.length * GOAL_PER_MEMBER);
  const myMins = rows.find(r => r.uid === uid)?.mins || 0;

  return {
    week,
    total,
    goal,
    pct: goal ? Math.min(100, Math.round((total / goal) * 100)) : 0,
    reached: total >= goal,
    contributors: rows,
    myMins,
    memberCount: members.length,
    /** How far this member still is from their own share. */
    missingForMe: Math.max(0, MIN_SHARE - myMins),
  };
}

/** The week before `now`'s, whose jar can be collected. */
export const lastGroveWeek = (now = new Date()) => {
  const day = new Date(now);
  day.setDate(day.getDate() - 7);
  return groveWeek(day);
};

/** The key a collected jar is remembered under. */
export const jarKey = (roomId, week) => bonusKey(roomId, 'jar', week);

/**
 * The jar of a room: one coin a minute, whoever brought it. Pure.
 *
 * @param entries    the raw node, or null
 * @param memberIds  the group's current members; null for the open sessions,
 *                   where everyone who came counts and the jar has a cap
 * @returns {{ week, total, mine, cap, last: { week, total, mine, earned } }}
 *          this week's jar, filling up, and last week's (`earned`: mine to
 *          collect); `cap`: the most coins it holds, 0 without a limit
 */
export function jarState(entries, memberIds, uid, now = new Date()) {
  const week = groveWeek(now);
  const lastWeek = lastGroveWeek(now);
  const minsIn = (node, key) => {
    const mins = node?.week === key ? node.mins : node?.prev?.week === key ? node.prev.mins : 0;
    return Math.max(0, Math.min(MAX_MINS, Number(mins) || 0));
  };
  const cap = memberIds ? 0 : OPEN_JAR_CAP;
  const jar = { week, cap, total: 0, mine: minsIn(entries?.[uid], week), last: { week: lastWeek, total: 0, mine: minsIn(entries?.[uid], lastWeek) } };
  for (const [id, node] of Object.entries(entries || {})) {
    if (memberIds && !memberIds.includes(id)) continue;
    jar.total += minsIn(node, week);
    jar.last.total += minsIn(node, lastWeek);
  }
  if (cap) {
    jar.total = Math.min(cap, jar.total);
    jar.last.total = Math.min(cap, jar.last.total);
  }
  jar.last.earned = jar.last.mine >= JAR_SHARE && jar.last.total > 0;
  return jar;
}

/** Claims older than the previous week are dropped: the map cannot grow forever. */
function pruneClaims(claims = {}, week, previousWeek) {
  const kept = {};
  for (const [key, value] of Object.entries(claims)) {
    if (key.endsWith(`:${week}`) || key.endsWith(`:${previousWeek}`)) kept[key] = value;
  }
  return kept;
}

/*
 * PAYMENTS go into the member's own reserve document. The transaction re-reads
 * it, so a prize is paid AT MOST ONCE per group and per week, whatever happens
 * on the screen. Whether it was earned is checked on the screen, not here:
 * coins are a cosmetic currency of the garden, exactly like the XP the app
 * already trusts the client for. Each returns the coins really paid.
 */

/** The goal's last present: remembered as the goal itself (the badges read it). */
export async function claimGoalPrize(uid, groupId, coins, now = new Date()) {
  if (!uid || !groupId || !(coins > 0)) return 0;
  return payOnce(uid, claimKey(groupId, groveWeek(now)), coins, now);
}

/** The whole jar of last week. */
export async function claimJar(uid, roomId, coins, now = new Date()) {
  if (!uid || !roomId || !(coins > 0)) return 0;
  return payOnce(uid, jarKey(roomId, lastGroveWeek(now)), Math.round(coins), now);
}

/** One of the week's other prizes (lib/groveGame). */
export async function claimGroveBonus(uid, groupId, prize, coins, now = new Date()) {
  if (!uid || !groupId || !(coins > 0)) return 0;
  return payOnce(uid, bonusKey(groupId, prize, groveWeek(now)), coins, now);
}

/** The key a prize of my own bamboo (lib/bamboo) is remembered under: once a week, wherever it was won. */
export const bambooKey = (prize, week) => `bamboo:${prize}:${week}`;

/** A prize of my own bamboo (its bloom), paid once a week whatever grove it is collected in. */
export async function claimBambooBonus(uid, prize, coins, now = new Date()) {
  if (!uid || !prize || !(coins > 0)) return 0;
  return payOnce(uid, bambooKey(prize, groveWeek(now)), coins, now);
}

/** Credits `coins` under `key` in my reserve, unless that key was already paid. */
async function payOnce(uid, key, coins, now) {
  const week = groveWeek(now);
  const previous = lastGroveWeek(now);
  const ref = doc(db, 'users', uid, 'data', 'reserve');
  let paid = 0;

  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const data = snap.exists() ? snap.data() : {};
    const claims = data.groveClaims || {};
    if (claims[key]) { paid = 0; return; }
    paid = coins;
    tx.set(ref, {
      coins: (Number(data.coins) || 0) + paid,
      groveClaims: { ...pruneClaims(claims, week, previous), [key]: true },
    }, { merge: true });
  });

  return paid;
}
