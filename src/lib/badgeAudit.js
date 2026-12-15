/**
 * badgeAudit — grants the badges an account has earned.
 * --------------------------------------------------------------------------
 * WHY IT WAS REWRITTEN (2026-12-15). Half of the badges used to wait for a
 * Cloud Function that no longer existed, so they could not be won at all; most
 * of the others were only checked when the app opened; and the XP written on a
 * badge was never paid. Everything now happens here, from what the account
 * stores: nothing to call when something is done, so nothing to forget.
 *
 * components/BadgeWatcher listens to the documents, asks lib/badgeRules what
 * is new, and calls grantBadges. The last facts are kept here for the shelf
 * (components/BadgesShelf), which shows how far each badge is.
 *
 * WRITES, in one transaction on users/{uid}/data/main (no new field):
 *   earnedBadges  the new ids added; never one removed
 *   xp, level     the XP of the badges really added
 * Two tabs, or two devices, can run it at once: the transaction reads the
 * list again, so a badge is paid once.
 */

import { useSyncExternalStore } from 'react';
import { doc, runTransaction } from '../firebase/firestore';
import { db } from '../firebase/config';
import { badgeById } from '../data/badges';
import { levelFromXp } from '../data/levels';
import { syncLeaderboard } from './leaderboard';

/**
 * Adds `ids` to the account and pays their XP.
 * @returns {Promise<string[]>} the badges really added (none if already held)
 */
export async function grantBadges(uid, ids) {
  const { added, main, xp } = await runTransaction(db, async tx => {
    const ref = doc(db, 'users', uid, 'data', 'main');
    const snap = await tx.get(ref);
    const data = snap.exists() ? snap.data() : null;
    const held = Array.isArray(data?.earnedBadges) ? data.earnedBadges : [];
    const fresh = data ? ids.filter(id => badgeById(id) && !held.includes(id)) : [];
    if (!fresh.length) return { added: [] };
    const bonus = fresh.reduce((n, id) => n + badgeById(id).xp, 0);
    const total = (Number(data.xp) || 0) + bonus;
    tx.update(ref, {
      earnedBadges: [...held, ...fresh],
      ...(bonus > 0 ? { xp: total, level: levelFromXp(total).level } : null),
    });
    return { added: fresh, main: data, xp: bonus > 0 ? total : null };
  });
  // The all-time ranking follows; the day and week ones only count focus.
  if (xp !== undefined && xp !== null && main.sessions?.length) {
    syncLeaderboard(uid, xp, main.sessions, main.photoURL || '', main.profile?.pseudo || '');
  }
  return added;
}

/* ── The last facts, for the shelf ───────────────────────────────────────── */

let latest = null;
const listeners = new Set();

/** Called by BadgeWatcher each time the facts are worked out again (null: none). */
export function publishBadgeFacts(facts) {
  latest = facts;
  listeners.forEach(call => call());
}

const subscribe = call => { listeners.add(call); return () => listeners.delete(call); };

/** The account's facts (lib/badgeFacts), or null until they are known. */
export const useBadgeFacts = () => useSyncExternalStore(subscribe, () => latest);
