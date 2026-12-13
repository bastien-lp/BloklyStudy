/**
 * notebookLinks — notebooks and the rest of Blokly.
 * --------------------------------------------------------------------------
 * Notebooks are local (lib/notebookStore); the account's subjects live in
 * Firestore (`users/{uid}/data/main.subjects`). This module is the bridge,
 * without touching either shape:
 *   - who may use notebooks (in development: administrators, like the tab);
 *   - the chapters of a subject and their names;
 *   - a chapter's confidence rating, written exactly as the Syntheses page
 *     writes it (`subjects[i].conf[chapter]`, 1–5, lib/confidence);
 *   - "open my notes for this chapter" (setNotebooksIntent) or "open this
 *     page" (setNotebookPageIntent) from another page: the request is left
 *     here and picked up by the notebooks page (takeNotebooksIntent) once the
 *     app has switched to it.
 */

import { doc, getDoc, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { isAdmin } from './admin';
import { withRating } from './confidence';

/**
 * Whether this user sees notebooks. Mirrors `adminOnly` on the notebooks tab
 * in AppPage: drop both together when the notebooks are released.
 */
export const canUseNotebooks = user => isAdmin(user);

/** How many chapters a subject has (named chapters, else the plain count). */
export const chapterCount = subject => (Array.isArray(subject?.chapters) && subject.chapters.length
  ? subject.chapters.length : Number(subject?.chaps) || 0);

/** A chapter's name, or "Chapter n" (`fallback(n)`) when it has none. */
export const chapterName = (subject, idx, fallback) => subject?.chapters?.[idx]?.name || fallback(idx + 1);

/** The subject a notebook is linked to, if it still exists. */
export const subjectOf = (subjects, nb) => (nb?.subjectId == null ? null
  : subjects.find(s => String(s.id) === String(nb.subjectId)) || null);

/** The confidence rating (0: not rated, 1–5) of a chapter. */
export const chapterConfidence = (subject, idx) => Number(subject?.conf?.[idx]) || 0;

/**
 * Rates a chapter (1–5) as the Syntheses page does: the subject's `conf`
 * array gets the value at the chapter's index. Reads the subjects fresh so a
 * change made elsewhere meanwhile is kept.
 */
export async function setChapterConfidence(uid, subjectId, chapterIdx, value) {
  const ref = doc(db, 'users', uid, 'data', 'main');
  const subjects = (await getDoc(ref)).data()?.subjects || [];
  if (!subjects.some(s => String(s.id) === String(subjectId))) throw new Error('missing-subject');
  const updated = subjects.map(s => {
    if (String(s.id) !== String(subjectId)) return s;
    return { ...s, conf: withRating(s.conf, chapterCount(s), chapterIdx, value) };
  });
  await updateDoc(ref, { subjects: updated });
}

let intent = null;

/** Asks the notebooks page to show the notes of a subject (and chapter) next time it opens. */
export function setNotebooksIntent(subjectId, chapterIdx = null) {
  intent = { subjectId: String(subjectId), chapterIdx: chapterIdx == null ? null : Number(chapterIdx) };
}

/** Asks the notebooks page to open a notebook at one of its pages next time it opens. */
export function setNotebookPageIntent(notebookId, pageId) {
  intent = { notebookId, pageId };
}

/** The pending request, once: { subjectId, chapterIdx }, { notebookId, pageId } or null. */
export function takeNotebooksIntent() {
  const i = intent;
  intent = null;
  return i;
}
