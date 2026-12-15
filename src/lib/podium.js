/**
 * podium — coins for the top three of the day and of the week.
 * --------------------------------------------------------------------------
 * When a day (or an ISO week) is over, its first three players can collect
 * PRIZES. There is no server behind it: each client looks at the standings
 * that were published, and credits its OWN reserve, as the group grove and
 * the referral already do. A transaction records the prize under the day or
 * week it belongs to, so it is paid once whatever the number of devices.
 *
 * WHAT COUNTS (lib/leaderboard windowedXp): the XP of confirmed focus minutes
 * (lib/focusPresence), at most DAY_CAP_MIN minutes a day. An empty ranking is
 * not a way to farm coins either: below MIN_XP nobody is paid.
 *
 * STORAGE (additive):
 *   leaderboard/{uid}.board       { d20261214: xp, w2026W50: xp, … } — today,
 *                                 yesterday, this week, last week
 *   users/{uid}/data/reserve      podiumClaims { d20261214: coins, … }, coins
 */

import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, runTransaction,
} from '../firebase/firestore';
import { db } from '../firebase/config';
import { boardKeys } from './leaderboard';

/** Coins for the 1st, 2nd and 3rd. */
export const PRIZES = { day: [150, 100, 50], week: [600, 400, 200] };
/** Least XP to be paid: 30 confirmed minutes in the day, 2 hours in the week. */
export const MIN_XP = { day: 300, week: 1200 };
/** Read a few more than three: accounts hidden from the ranking are skipped. */
const READ = 12;

/**
 * My finished podiums that are still to collect.
 * @returns {Promise<Array<{ period: 'day'|'week', key: string, rank: 0|1|2, coins: number }>>}
 */
export async function pendingPodiums(user, now = new Date()) {
  if (!user?.uid || user.isGuest) return [];
  const keys = boardKeys(now);
  const finished = [{ period: 'day', key: keys.yesterday }, { period: 'week', key: keys.lastWeek }];

  const mine = await getDoc(doc(db, 'leaderboard', user.uid));
  const me = mine.exists() ? mine.data() : null;
  // Most days stop here, after a single read.
  const inRace = finished.filter(f => !me?.hidden && (me?.board?.[f.key] || 0) >= MIN_XP[f.period]);
  if (!inRace.length) return [];

  const reserve = await getDoc(doc(db, 'users', user.uid, 'data', 'reserve'));
  const claims = (reserve.exists() && reserve.data().podiumClaims) || {};

  const won = [];
  for (const { period, key } of inRace) {
    if (claims[key] !== undefined) continue;
    const snap = await getDocs(query(collection(db, 'leaderboard'), orderBy(`board.${key}`, 'desc'), limit(READ)));
    const top = snap.docs
      .filter(d => !d.data().hidden && (d.data().board?.[key] || 0) >= MIN_XP[period])
      .slice(0, 3);
    const rank = top.findIndex(d => d.id === user.uid);
    if (rank >= 0) won.push({ period, key, rank, coins: PRIZES[period][rank] });
  }
  return won;
}

/**
 * Pays the prizes not collected yet, in one transaction.
 * @returns {Promise<number>} the coins added
 */
export async function claimPodiums(uid, wins, now = new Date()) {
  const ref = doc(db, 'users', uid, 'data', 'reserve');
  const kept = Object.values(boardKeys(now));
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const data = snap.exists() ? snap.data() : {};
    const claims = data.podiumClaims || {};
    const fresh = wins.filter(w => claims[w.key] === undefined);
    const coins = fresh.reduce((sum, w) => sum + w.coins, 0);
    if (!coins) return 0;
    const next = Object.fromEntries(fresh.map(w => [w.key, w.coins]));
    // Claims of past days are kept only as long as they could be asked again.
    const old = Object.fromEntries(Object.entries(claims).filter(([key]) => kept.includes(key)));
    const body = { coins: (Number(data.coins) || 0) + coins, podiumClaims: { ...old, ...next } };
    if (snap.exists()) tx.update(ref, body);
    else tx.set(ref, body);
    return coins;
  });
}
