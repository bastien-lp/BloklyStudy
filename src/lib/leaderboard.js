/**
 * Keeping `leaderboard/{uid}` in step with the player's real progress.
 * --------------------------------------------------------------------------
 * THE BUG THIS FIXES: the ranking screen orders by `xpToday` / `xpThisWeek`,
 * but nothing in the app ever wrote those fields. Firestore's `orderBy` skips
 * documents missing the field, so the daily and weekly tabs were ordering over
 * an empty (or long-stale) set — they never refreshed.
 *
 * Design note — every value written here is ABSOLUTE, recomputed from the
 * session history the app already keeps in `users/{uid}/data/main.sessions`.
 * Nothing is incremented. That makes the write idempotent and self-healing:
 * replaying it can't double-count, and a stale `xpToday` left over from
 * yesterday is corrected on the next session rather than accumulating.
 *
 * `todayKey` / `weekKey` are stored alongside the totals so the reader can
 * tell a genuine "0 today" from "this figure is from last Tuesday".
 *
 * WHAT THE DAY AND WEEK COUNT: the XP of focus minutes with someone there
 * (a session's `idle` minutes are left out, see lib/focusPresence), at most
 * DAY_CAP_MIN minutes a day. The all-time ranking is the account's XP, as is.
 *
 * `board` (added with the podium prizes, lib/podium) keeps the same totals
 * under the day or week they belong to — today, yesterday, this week and last
 * week — because `xpToday` is overwritten by the next day's first session.
 *
 * Field names match what the ranking already reads, plus one addition:
 * `photoURL`, so the ranking can show a face for EVERYONE and not just for
 * the reader. Only a LINK is stored there (a Google account picture, say),
 * never an uploaded photo: those are data URLs of around 10 kB, and the
 * ranking reads the whole collection — a hundred of them would be a megabyte
 * downloaded to draw twenty avatars. Uploaded photos keep showing everywhere
 * they are read one account at a time (profile card, who is online, groups).
 */

import { doc, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { dayKey, weekKey } from './dayKeys';
import { reportSaveError } from './notify';

/** Minutes of one day the day and week rankings count at most. */
export const DAY_CAP_MIN = 600;
/** XP of one focused minute (lib/focusBank computeXP). */
const XP_PER_MIN = 10;

/**
 * The names a day and a week are kept under in `board`: letters and digits
 * only, so they can be used in a Firestore field path.
 */
export function boardKeys(now = new Date()) {
  const dayBefore = new Date(now); dayBefore.setDate(now.getDate() - 1);
  const weekBefore = new Date(now); weekBefore.setDate(now.getDate() - 7);
  const d = date => `d${dayKey(date).replace(/-/g, '')}`;
  const w = date => `w${weekKey(date).replace(/-/g, '')}`;
  return { today: d(now), yesterday: d(dayBefore), thisWeek: w(now), lastWeek: w(weekBefore) };
}

/** How long a photo link may be before it is left out of the public standing. */
const MAX_PHOTO_LINK = 400;

/**
 * The photo that may go in the public standing: a plain link only.
 * A `data:` URL is an uploaded photo — far too heavy for a document the whole
 * ranking downloads — so it is dropped rather than shrunk.
 */
export function publicPhoto(url) {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return '';
  return value.length <= MAX_PHOTO_LINK ? value : '';
}

/**
 * The XP that counts for the rankings in the current day and ISO week, and
 * in the ones before (`board`).
 * @param {Array<{at: string, xp: number, idle?: number}>} sessions
 */
export function windowedXp(sessions = []) {
  const today = dayKey();
  const week = weekKey();
  const byDay = {}; // day key → { xp, names } (its names in `board`)

  for (const s of sessions) {
    if (!s?.at) continue;
    const at = new Date(s.at);
    if (Number.isNaN(at.getTime())) continue;
    const gained = Math.max(0, (Number(s.xp) || 0) - (Number(s.idle) || 0) * XP_PER_MIN);
    const day = byDay[dayKey(at)] ||= { xp: 0, names: boardKeys(at) };
    day.xp += gained;
  }

  const keys = boardKeys();
  const board = Object.fromEntries(Object.values(keys).map(key => [key, 0]));
  for (const { xp, names } of Object.values(byDay)) {
    const counted = Math.min(xp, DAY_CAP_MIN * XP_PER_MIN);
    if (names.today in board) board[names.today] += counted;
    if (names.thisWeek in board) board[names.thisWeek] += counted;
  }
  // A day or a week without focus is left out: it has no place in a ranking.
  for (const key of Object.keys(board)) if (!board[key]) delete board[key];

  return {
    xpToday: board[keys.today] || 0, xpThisWeek: board[keys.thisWeek] || 0,
    todayKey: today, weekKey: week, board,
  };
}

/**
 * Push the player's current standing to their public leaderboard document.
 *
 * @param {string} uid
 * @param {number} totalXp   all-time XP, from `main.xp`
 * @param {Array}  sessions  `main.sessions` (the log of the last 35 days, lib/focusBank)
 * @param {string} [photoURL] the account picture, if it is a link
 * @param {string} [pseudo]   the account's published name (main.profile.pseudo),
 *                            carried along so the ranking always has one
 *                            (lib/publicName); left out when empty
 */
export async function syncLeaderboard(uid, totalXp, sessions, photoURL = '', pseudo = '') {
  if (!uid) return;
  const { xpToday, xpThisWeek, todayKey, weekKey: wk, board } = windowedXp(sessions);
  try {
    const standing = {
      xp: Number(totalXp) || 0,
      xpToday,
      xpThisWeek,
      todayKey,
      weekKey: wk,
      board,
      updatedAt: new Date().toISOString(),
      ...(publicPhoto(photoURL) ? { photoURL: publicPhoto(photoURL) } : {}),
      ...(String(pseudo || '').trim() ? { pseudo: String(pseudo).trim().slice(0, 40) } : {}),
    };
    // Only these fields: the document also carries `hidden`, owned by the
    // profile page. Each is replaced whole, so `board` drops its old days.
    await setDoc(doc(db, 'leaderboard', uid), standing, { mergeFields: Object.keys(standing) });
  } catch (e) {
    reportSaveError(e, 'leaderboard sync');
  }
}
