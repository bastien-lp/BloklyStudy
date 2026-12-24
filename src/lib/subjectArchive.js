/**
 * subjectArchive — subjects put away once they are done.
 * --------------------------------------------------------------------------
 * A validated subject leaves what plans and drives revision, but keeps all it
 * holds, and comes back exactly as it was when it is restored.
 *
 * STORAGE (additive), on a subject of `users/{uid}/data/main.subjects`:
 *   archivedAt     ms   when it was archived; absent: an active subject
 *   archivedBlocks [ ]  its planned sessions still ahead when it was archived
 *                       (revision blocks, not done, dated today or later),
 *                       taken out of `main.blocks` and put back on restore
 * Nothing else changes: chapters, flashcards, reviews (srData), documents,
 * notebooks, grades and statistics stay where they are, under the same id.
 *
 * WHERE AN ARCHIVED SUBJECT IS
 *   left out  the planning (subject list, exams strip, new blocks), the study
 *             mode, the session's subject picker, the automatic plan, the
 *             exams timeline, the spaced reviews (all-subjects list, counts,
 *             reminders, daily quests), confidence, adding content to a
 *             subject (deck import, PDF flashcards, group quiz)
 *   kept      Cours → Matières → Archives (it opens like any subject, with its
 *             tools, and is restored from there), the documents and notebooks
 *             filed under it, statistics and history, grades, badges
 *
 * RULE FOR READERS: a page keeps the FULL `subjects` it read (some write it
 * back whole: filtering it would delete the archived ones) and filters only
 * what it shows, with `activeSubjects`. Lookups by id use the full list, so a
 * past block or a document of an archived subject still finds its name.
 */

import { doc, runTransaction } from '../firebase/firestore';
import { db } from '../firebase/config';
import { plannerDateStr } from './autoPlan';

/** Whether a subject is archived. */
export const isArchived = s => Boolean(s && s.archivedAt);

/** The subjects in use, in their order. Accepts anything (an absent list is empty). */
export const activeSubjects = list => (Array.isArray(list) ? list.filter(s => s && !isArchived(s)) : []);

/** The archived subjects, the most recently archived first. */
export const archivedSubjects = list => (Array.isArray(list) ? list.filter(isArchived) : [])
  .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));

/** The sessions of subject `id` that archiving sets aside: ahead, not done, dated. */
export function blocksAhead(blocks, id, now = new Date()) {
  const today = plannerDateStr(now);
  return (Array.isArray(blocks) ? blocks : []).filter(b => b && b.type !== 'custom' && b.subj === id
    && b.status !== 'done' && typeof b.dateStr === 'string' && b.dateStr >= today);
}

/**
 * Archives subject `id` (on = true) or restores it (on = false), read and
 * written as one: the subject's sessions ahead leave the planning with it and
 * come back with it.
 * @returns {Promise<number>} the sessions set aside (archive) or put back (restore)
 */
export function setSubjectArchived(uid, id, on, now = new Date()) {
  const ref = doc(db, 'users', uid, 'data', 'main');
  return runTransaction(db, async tx => {
    const d = (await tx.get(ref)).data() || {};
    const subjects = Array.isArray(d.subjects) ? d.subjects : [];
    const blocks = Array.isArray(d.blocks) ? d.blocks : [];
    const subject = subjects.find(s => s && s.id === id);
    if (!subject || isArchived(subject) === on) return 0;

    if (on) {
      const ahead = blocksAhead(blocks, id, now);
      const aside = new Set(ahead.map(b => b.id));
      const next = { ...subject, archivedAt: now.getTime(), archivedBlocks: [...(subject.archivedBlocks || []), ...ahead] };
      tx.update(ref, {
        subjects: subjects.map(s => (s === subject ? next : s)),
        ...(ahead.length ? { blocks: blocks.filter(b => !aside.has(b?.id)) } : null),
      });
      return ahead.length;
    }

    const { archivedAt: _at, archivedBlocks = [], ...restored } = subject; // eslint-disable-line no-unused-vars
    const present = new Set(blocks.map(b => b?.id));
    const back = archivedBlocks.filter(b => b && !present.has(b.id));
    tx.update(ref, {
      subjects: subjects.map(s => (s === subject ? restored : s)),
      ...(back.length ? { blocks: [...blocks, ...back] } : null),
    });
    return back.length;
  });
}
