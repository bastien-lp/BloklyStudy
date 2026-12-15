/**
 * appReviews — the reviews asked for inside the app, and when to ask.
 * --------------------------------------------------------------------------
 * A review goes in the same `reviews` collection as the About page's form,
 * with the same fields, so the landing page shows them together:
 *   { name, school, comment, rating, consent: true, uid, createdAt }
 * `school` is never asked here and stays ''. An ANONYMOUS review carries no
 * uid either: the collection is public, the account would be readable in it.
 *
 * WHEN: at the opening of the app, then at most once every ASK_EVERY_DAYS,
 * answered or not. The last time is kept with the account, so it holds on
 * every device (`users/{uid}/data/main.reviewAsk = { at: ms }`, a field of its
 * own), and in this browser should that write fail. An account in its first
 * day has nothing to say yet.
 */

import { addDoc, collection, doc, serverTimestamp, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';

export const ASK_EVERY_DAYS = 14;
export const REVIEW_MAX = 400;
/** The name an anonymous review has always been given. */
export const ANONYMOUS = 'Anonyme';

const DAY_MS = 86_400_000;
const localKey = uid => `blokly-review-asked:${uid}`;

function askedHere(uid) {
  try { return Number(localStorage.getItem(localKey(uid))) || 0; } catch { return 0; }
}

/**
 * Whether this account should be asked now.
 * @param main  its main document, once loaded
 */
export function isReviewDue(user, main, now = Date.now()) {
  if (!user || user.isGuest || !main) return false;
  const created = Date.parse(user.metadata?.creationTime ?? '');
  if (now - created < DAY_MS) return false;
  const last = Math.max(Number(main.reviewAsk?.at) || 0, askedHere(user.uid));
  return now - last >= ASK_EVERY_DAYS * DAY_MS;
}

/** Remembers that the account was asked. */
export function markReviewAsked(uid, now = Date.now()) {
  try { localStorage.setItem(localKey(uid), String(now)); } catch { /* the account remembers */ }
  return setDoc(doc(db, 'users', uid, 'data', 'main'), { reviewAsk: { at: now } }, { merge: true });
}

/** Publishes a review. `name` '' or `anonymous`: signed ANONYMOUS, without the account. */
export function sendReview({ uid, name, anonymous, rating, comment }) {
  const signed = !anonymous && !!name;
  return addDoc(collection(db, 'reviews'), {
    name: signed ? name : ANONYMOUS,
    school: '',
    comment: comment.trim().slice(0, REVIEW_MAX),
    rating,
    consent: true, // the window says where it is shown, right above its button
    uid: signed ? uid : null,
    createdAt: serverTimestamp(),
  });
}
