/**
 * The name other students see — and publishing it.
 * --------------------------------------------------------------------------
 * WHAT WAS BROKEN: what others read of an account's name lives in two
 * existing fields:
 *   - `leaderboard/{uid}.pseudo`: the ranking, the profile card, the
 *     administrators' contact, the muted accounts;
 *   - `users/{uid}/data/main.profile.pseudo`: who is online, and the pages
 *     that sign what is shared.
 * Nothing wrote the second one, and the first only on a profile save — with
 * an update that silently failed when the account had no ranking document
 * yet. Only the early accounts, whose name the old site had published, were
 * named; an account created since (with an e-mail address, typically) showed
 * up as "Anonyme" to everyone else.
 *
 * NOW: the account's name is published into both fields when it is missing:
 * right after an e-mail sign-up (publishPublicName), at every sign-in
 * (adoptPublicName, called by AppPage), with each ranking update (lib/
 * leaderboard) and on a profile save (PageProfile). Same fields, same types.
 *
 * Which name: the pseudo already stored in the profile wins (it may be one
 * chosen on the old site); otherwise the account's Auth name — the pseudo
 * typed at sign-up, the Google name, or the one saved in the profile. A name
 * already published is never replaced here, and the e-mail address is never
 * published: an account with no name at all stays anonymous.
 */

import { doc, getDoc, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';

const MAX_NAME = 40;

/** Accounts whose ranking name was already checked in this tab. */
const checkedRanking = new Set();

/** A name as stored: trimmed and bounded. */
const clean = name => String(name || '').trim().slice(0, MAX_NAME);

/** The account's own name in Auth ('' when it has none). */
export function accountName(user) {
  return clean(user?.displayName);
}

/**
 * Publishes `name` into both fields (merge: the rest of the profile and of the
 * ranking document stay as they are). Best effort: never throws.
 * @param {object} [opts] { hidden } — the ranking opt-out, when it is known
 */
export async function publishPublicName(uid, name, { hidden } = {}) {
  const pseudo = clean(name);
  if (!uid || !pseudo) return;
  await Promise.allSettled([
    setDoc(doc(db, 'users', uid, 'data', 'main'), { profile: { pseudo } }, { merge: true }),
    setDoc(doc(db, 'leaderboard', uid), { pseudo, ...(hidden !== undefined ? { hidden } : {}) }, { merge: true }),
  ]);
}

/**
 * At sign-in, with the main document just read: fills whichever of the two
 * fields is empty. The profile is checked on every read of the document (one
 * write at most, after which it is filled); the ranking document is read once
 * per tab. Waits for a name: right after an e-mail sign-up, the account's
 * name arrives a moment after the account, and the next read picks it up.
 */
export async function adoptPublicName(user, mainData) {
  const uid = user?.uid;
  const stored = clean(mainData?.profile?.pseudo);
  const name = stored || accountName(user);
  if (!uid || !name) return;

  if (!stored) {
    await setDoc(doc(db, 'users', uid, 'data', 'main'), { profile: { pseudo: name } }, { merge: true }).catch(() => {});
  }

  if (checkedRanking.has(uid)) return;
  checkedRanking.add(uid);
  try {
    const snap = await getDoc(doc(db, 'leaderboard', uid));
    if (!clean(snap.data()?.pseudo)) {
      const hidden = mainData?.profile?.privacy?.leaderboard === false;
      await setDoc(doc(db, 'leaderboard', uid), { pseudo: name, hidden }, { merge: true });
    }
  } catch {
    // Offline or refused: the next ranking update (lib/leaderboard) carries it.
  }
}
