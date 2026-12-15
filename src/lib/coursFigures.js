/**
 * coursFigures — the small readings the Cours tab shows about a subject.
 * --------------------------------------------------------------------------
 * Pure: reads `subjects` and `flashcards` from `users/{uid}/data/main`, writes
 * nothing. Shared by the subjects overview and the subject page
 * (components/cours/), so both always count the same way.
 */

/** A subject's chapter statuses ('todo' | 'wip' | 'done'), from `chapters` or, for older data, from its counts. */
export function chapterStatuses(subject) {
  if (Array.isArray(subject?.chapters)) return subject.chapters.map(c => c?.status || 'todo');
  const total = Number(subject?.chaps) || 0;
  const done = Number(subject?.chapsDone) || 0;
  return Array.from({ length: total }, (_, i) => (i < done ? 'done' : 'todo'));
}

/** Flashcards per subject id, from `main.flashcards` ({ "<subjectId>_<chapterIndex>": card[] }). */
export function cardsBySubject(flashcards) {
  const out = {};
  for (const [key, cards] of Object.entries(flashcards || {})) {
    const cut = key.lastIndexOf('_');
    if (cut <= 0 || !Array.isArray(cards)) continue;
    const sid = key.slice(0, cut);
    out[sid] = (out[sid] || 0) + cards.length;
  }
  return out;
}

/** How pressing an exam is, from the whole days left (null: no date): drives the countdown's colour. */
export const examUrgency = days => (days == null || days < 0 ? 'none' : days <= 7 ? 'high' : days <= 14 ? 'mid' : 'low');
