/**
 * Banking a finished focus session — the single place XP is credited.
 * --------------------------------------------------------------------------
 * Extracted from PageStudy so the solo timer and live group sessions credit
 * time through exactly the same path: same XP rule, same streak handling, same
 * daily rollover, same leaderboard publication. Duplicating this logic would
 * be the fastest way to let the two drift apart.
 *
 * Firestore writes (unchanged from the solo timer):
 *   users/{uid}/data/main    : xp, level, todayMins, todaySess, statsDay,
 *                              streak, lastStudyDay, totalFocusHours, leaves,
 *                              sessions (the log: see appendToSessionLog),
 *                              idleMins (minutes nobody was there for, since
 *                              the beginning: the hour badges leave them out)
 *   groupGroves/{groupId}/{uid}  : the group grove, in the Realtime Database,
 *                              for a live group session only
 *   users/{uid}/data/reserve : bamboo (the garden), studyTime[subjId],
 *                              energy, lastStudyDay, and coins when the
 *                              auto-harvester cut the bamboo (its cuts are
 *                              also recorded in bamboo.autoCut, for the
 *                              garden to animate) or when an old grove was
 *                              converted with its refund (gardenNote) — in a
 *                              transaction, so two sessions banked at once
 *                              can never credit the same coins twice
 *
 * Once everything is saved, the app is told a session was banked
 * (lib/referral signalFocusBanked): an invited friend's first minutes are what
 * validate their referral. Nothing more is written here for it.
 *
 * XP rule: 10 XP per FULL minute focused (a 59-second session earns nothing).
 * The minutes nobody was there for (lib/focusPresence) are credited like the
 * others; the log keeps their number (`idle`) so the day and week rankings,
 * which pay coins, can leave them out.
 */

import { doc, getDoc, updateDoc, increment, runTransaction } from '../firebase/firestore';
import { signalFocusBanked } from './referral';
import { db } from '../firebase/config';
import { levelFromXp } from '../data/levels';
import { dayKey, daysBetween } from './dayKeys';
import { syncLeaderboard } from './leaderboard';
import { reportSaveError, notify } from './notify';
import {
  readGarden, writeGarden, addMinutes, addMinutesWithHarvest, gardenRules, hasHarvester,
  settleGardenMigration,
} from './bambooGarden';
import { addGroveMinutes } from './groupGrove';
import { unconfirmedSecs } from './focusPresence';

/* ── The focus log (`main.sessions`) ─────────────────────────────────────────
   It used to keep the last 30 sessions only. A student who banks about ten
   sessions a day (every Pomodoro period and every pause is one) filled it in
   three days, and the Stats week chart lost the days before. It now keeps
   every session of the last SESSION_LOG_DAYS days, and never fewer than the
   last SESSION_LOG_MIN, whatever their age (what it kept before, so nothing a
   student saw disappears), up to SESSION_LOG_MAX entries (about 30 kB). */
export const SESSION_LOG_DAYS = 35;
export const SESSION_LOG_MIN = 30;
export const SESSION_LOG_MAX = 300;

/**
 * The log to store once `entry` is added: the last SESSION_LOG_MIN entries,
 * plus any entry of the last SESSION_LOG_DAYS days, at most SESSION_LOG_MAX.
 * An entry whose date cannot be read is kept, as before, until pushed out.
 */
export function appendToSessionLog(log, entry, now = Date.now()) {
  const all = [...(Array.isArray(log) ? log : []), entry];
  const since = now - SESSION_LOG_DAYS * 86_400_000;
  const recent = s => {
    const at = Date.parse(s?.at);
    return Number.isNaN(at) || at >= since;
  };
  return all
    .filter((s, i) => i >= all.length - SESSION_LOG_MIN || recent(s))
    .slice(-SESSION_LOG_MAX);
}

/** XP earned for a number of focused seconds (10 XP per full minute). */
export function computeXP(secs) {
  const mins = Math.floor(secs / 60);
  if (mins < 1) return 0;
  return mins * 10;
}

/**
 * Credit a completed focus session to the user's account.
 *
 * @param {string} uid    the signed-in user's id
 * @param {number} secs   seconds actually focused
 * @param {number} xp     XP to award (see computeXP)
 * @param {object} opts   { subjId, mode, groupId, endedAt, context } — `endedAt`
 *                        (ms) is when the focus stopped, if not just now: a
 *                        timer that ran out while the app was closed is only
 *                        saved at the next visit. `groupId` is set
 *                        only by a live group session, and is what waters that
 *                        group's grove; `context` labels error reports, so
 *                        failures are traceable per caller.
 */
export async function bankFocusSession(uid, secs, xp, { subjId = '', mode = 'free', groupId = '', endedAt = Date.now(), context = 'Focus' } = {}) {
  if (!uid) return;
  const mins = Math.floor(secs / 60);
  const today = dayKey();
  // Asked now, before anything is awaited: it looks back from the session's end.
  const idle = Math.min(mins, Math.floor(unconfirmedSecs(secs, endedAt) / 60));
  const mainRef = doc(db, 'users', uid, 'data', 'main');
  // Read from the main document and used further down, for the group groves.
  let myPseudo = '';

  try {
    // Read first: the daily counters and the streak both depend on which day
    // the previous session fell on, so they can't be blind increments.
    const snap = await getDoc(mainRef);
    const d = snap.exists() ? snap.data() : {};
    myPseudo = d.profile?.pseudo || '';

    // Daily tiles roll over whenever the stored day is not today.
    const sameDay = d.statsDay === today;
    const todaySess = (sameDay ? (d.todaySess || 0) : 0) + 1;
    const todayMins = (sameDay ? (d.todayMins || 0) : 0) + mins;

    // Streak lives in `main` next to its readers (mirrored into `reserve` below).
    const lastDay = d.lastStudyDay || '';
    const gap = lastDay ? daysBetween(lastDay, today) : null;
    let streak = d.streak || 0;
    if (lastDay !== today) streak = gap === 1 ? streak + 1 : 1;

    const entry = {
      at: new Date().toISOString(), mins, xp, subjId: subjId || '', mode, ...(idle > 0 ? { idle } : null),
    };
    const sessions = appendToSessionLog(d.sessions, entry);
    const newXp = (d.xp || 0) + xp;

    await updateDoc(mainRef, {
      // Lifetime counters stay as increments: concurrency-safe, no rollover.
      xp: increment(xp),
      totalFocusHours: increment(secs / 3600),
      ...(idle > 0 ? { idleMins: increment(idle) } : null),
      leaves: increment(Math.floor(xp / 100)),
      // Windowed counters are absolute, because they have to be able to drop.
      todaySess, todayMins, statsDay: today,
      streak, lastStudyDay: today,
      level: levelFromXp(newXp).level,
      sessions,
    });

    // Publish the new standing so the daily/weekly rankings actually move.
    await syncLeaderboard(uid, newXp, sessions, d.photoURL || '', myPseudo);
  } catch (e) { reportSaveError(e, `${context} — main session save`); }

  // Reserve doc: the bamboo, plus energy and the per-subject totals.
  //
  // The bamboo is fed by EVERY session, subject or not — one bamboo for the
  // whole account, capped at its capacity (lib/bambooGarden).
  // With the auto-harvester, a bamboo that fills up is cut on the spot and its
  // coins are added to the balance in the same write; without it, the
  // minutes over capacity are lost, as they always were.
  // `studyTime`, the history the old per-subject garden was built on, keeps
  // being written next to it: the badges measure the work on a subject with it
  // (lib/badgeFacts), so only the confirmed minutes are added.
  //
  // A transaction (read, compute, write as one): the balance it credits must
  // be the one it read. The function may run again if the document changed
  // meanwhile, so it only computes; the toast waits for the commit.
  if (mins > 0) {
    try {
      const ref = doc(db, 'users', uid, 'data', 'reserve');
      const rules = gardenRules(uid);
      const harvested = await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const d = snap.exists() ? snap.data() : {};
        const energy = Math.min(100, (d.energy ?? 50) + Math.ceil(mins / 3));
        const patch = { energy, lastStudyDay: today };
        // An old grove is converted here too, with its one-off refund, when a
        // session lands before the Réserve was ever opened (lib/bambooGarden).
        const garden = readGarden(d, rules);
        const settled = settleGardenMigration(d, garden);
        const coins = settled.coins ?? (Number(d.coins) || 0);
        Object.assign(patch, settled);
        let gain = 0;
        if (hasHarvester(d.purchasedCounts)) {
          const run = addMinutesWithHarvest(garden, mins, subjId, rules);
          patch.bamboo = writeGarden(run.garden);
          gain = run.coins;
          if (gain > 0) patch.coins = coins + gain;
        } else {
          patch.bamboo = writeGarden(addMinutes(garden, mins, subjId, rules));
        }
        if (subjId) patch.studyTime = { ...(d.studyTime || {}), [subjId]: (d.studyTime?.[subjId] || 0) + mins - idle };
        tx.set(ref, patch, { merge: true });
        return gain;
      });
      if (harvested > 0) notify('garden.autoHarvested', 'success', { params: { coins: harvested } });
    } catch (e) { reportSaveError(e, `${context} — reserve save`); }
  }

  // Finally, the grove of the group this session belongs to — a live shared
  // session, never a solo one (lib/groupGrove.js). Last on purpose and
  // deliberately SILENT: the session is already saved, so a grove that cannot
  // be written (rules not published, offline) costs nothing and warns nobody.
  if (mins > 0 && groupId) {
    try { await addGroveMinutes(groupId, uid, mins, myPseudo); } catch { /* optional feature */ }
  }

  // Everything is saved: tell the app (referral validation, invite reminder).
  signalFocusBanked(mins);
}
