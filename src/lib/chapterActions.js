/**
 * chapterActions — what the chapter notebook of the Cours tab writes.
 * --------------------------------------------------------------------------
 * Every write goes to `users/{uid}/data/main`, in the exact shapes the other
 * pages already write (nothing new is stored):
 *   - `subjects[i].chapters[c]` = { name, status: 'todo'|'wip'|'done', note },
 *     with the legacy counts `chaps` / `chapsDone` kept in step, as
 *     components/ChapterProgress does;
 *   - `srData["<subjectId>_<c>"]` = { firstStudy, reviews: [], ease? }, as the
 *     Rév. J page schedules a chapter (lib/srRhythm);
 *   - `revCounts`, through data/revTracker's bumpChapter (the only way a
 *     counter moves).
 * The confidence rating goes through lib/notebookLinks setChapterConfidence.
 *
 * Each call reads the document fresh before writing, like
 * setChapterConfidence: a change made meanwhile on another page or device is
 * kept, never overwritten by a stale copy.
 */

import { doc, getDoc, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { bumpChapter, setChapterGoal } from '../data/revTracker';
import { newReviewEntry } from './srRhythm';

const mainRef = uid => doc(db, 'users', uid, 'data', 'main');

/** A subject's chapters as objects, from `chapters` or, for older data, from its counts. */
function chaptersOf(subject, fallbackName) {
  if (Array.isArray(subject.chapters)) return subject.chapters;
  const done = Number(subject.chapsDone) || 0;
  return Array.from({ length: Number(subject.chaps) || 0 }, (_, i) => ({
    name: fallbackName(i), status: i < done ? 'done' : 'todo', note: '',
  }));
}

/** Rewrites one subject of the fresh `subjects` array with `change(subject)`. */
async function editSubject(uid, subjectId, change) {
  const ref = mainRef(uid);
  const subjects = (await getDoc(ref)).data()?.subjects || [];
  if (!subjects.some(s => String(s.id) === String(subjectId))) throw new Error('missing-subject');
  const updated = subjects.map(s => (String(s.id) === String(subjectId) ? change(s) : s));
  await updateDoc(ref, { subjects: updated });
}

/**
 * Changes a chapter's name, status or note.
 * @param {(index:number) => string} fallbackName  name of a chapter that has none (older data)
 */
export function updateChapter(uid, subjectId, index, changes, fallbackName) {
  return editSubject(uid, subjectId, s => {
    const chapters = chaptersOf(s, fallbackName).map((c, i) => (i === index ? { ...c, ...changes } : c));
    return { ...s, chapters, chaps: chapters.length, chapsDone: chapters.filter(c => c.status === 'done').length };
  });
}

/** Adds a chapter at the end of a subject. */
export function addChapter(uid, subjectId, name, fallbackName) {
  return editSubject(uid, subjectId, s => {
    const chapters = [...chaptersOf(s, fallbackName), { name, status: 'todo', note: '' }];
    return { ...s, chapters, chaps: chapters.length };
  });
}

/** Puts a chapter in the J+1 / J+7 / J+30 cycle, unless it already is. */
export async function scheduleChapterReview(uid, subjectId, index, ease = 1) {
  const ref = mainRef(uid);
  const srData = (await getDoc(ref)).data()?.srData || {};
  const key = `${subjectId}_${index}`;
  if (srData[key]?.firstStudy) return;
  await updateDoc(ref, { srData: { ...srData, [key]: newReviewEntry(ease) } });
}

/** Adds (or takes back) one revision to a chapter's manual counter. */
export async function bumpChapterCount(uid, subjectId, index, delta) {
  const ref = mainRef(uid);
  const counts = bumpChapter((await getDoc(ref)).data()?.revCounts || {}, subjectId, index, delta);
  if (counts) await updateDoc(ref, { revCounts: counts });
}

/** Sets one chapter's optional target pass count (minimum 1). */
export async function setChapterGoalCount(uid, subjectId, index, target) {
  const ref = mainRef(uid);
  const counts = setChapterGoal((await getDoc(ref)).data()?.revCounts || {}, subjectId, index, target);
  if (counts) await updateDoc(ref, { revCounts: counts });
}

/** Updates `ok` on a chapter's flashcards after a quiz session. */
export async function saveChapterFlashcardResults(uid, subjectId, index, results) {
  const ref = mainRef(uid);
  const flashcards = (await getDoc(ref)).data()?.flashcards || {};
  const key = `${subjectId}_${index}`;
  const cards = [...(flashcards[key] || [])];
  results.forEach(r => {
    const orig = cards.find(c => c.q === r.q);
    if (orig) orig.ok = r.ok;
  });
  await updateDoc(ref, { flashcards: { ...flashcards, [key]: cards } });
}
