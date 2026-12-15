/**
 * deckImport — copies a shared deck into one of my chapters.
 * --------------------------------------------------------------------------
 * Used by every conversation (group or private). Cards are stored under
 * `flashcards["{subjectId}_{chapterIndex}"]` as { q, a, ok } in
 * `users/{uid}/data/main`. The document is read again first, so the merge is
 * made against its current contents and not the copy the picker opened with.
 */

import { doc, getDoc, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { cardKey } from './flashcardDeck';

/**
 * Appends `cards` to a chapter, skipping those already there.
 * @returns {Promise<{ added: number, skipped: number, flashcards: object|null }>}
 *          `flashcards`: the whole map after the import, null when nothing was added
 */
export async function importDeck(uid, cards, subjId, chapIdx) {
  const ref = doc(db, 'users', uid, 'data', 'main');
  const snap = await getDoc(ref);
  const all = { ...((snap.exists() && snap.data().flashcards) || {}) };
  const bucketKey = `${subjId}_${chapIdx}`;
  const bucket = all[bucketKey] || [];
  const seen = new Set(bucket.map(cardKey));

  const fresh = [];
  for (const c of cards) {
    const key = cardKey(c);
    if (seen.has(key)) continue;
    seen.add(key); // also guards against duplicates inside the deck itself
    fresh.push({ q: c.q, a: c.a, ok: null });
  }

  if (fresh.length) {
    all[bucketKey] = [...bucket, ...fresh];
    await updateDoc(ref, { flashcards: all });
  }
  return { added: fresh.length, skipped: cards.length - fresh.length, flashcards: fresh.length ? all : null };
}
