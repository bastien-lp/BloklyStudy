/**
 * unfiled — what belongs to no subject: the "Sans matière" of the Cours tab.
 * --------------------------------------------------------------------------
 * A document (lib/docs) or a notebook (lib/notebookStore) is unfiled when it
 * names no subject, or names a subject that has been deleted since.
 * "Sans matière" is only a way of looking at them: it is never written into
 * `users/{uid}/data/main.subjects`, and filing an item only sets its own
 * existing fields (`subjectId`, `chapterIdx`).
 */

const knownIds = subjects => new Set((subjects || []).map(s => String(s.id)));

/** Whether an item's `subjectId` points to no existing subject. */
const isUnfiled = (ids, item) => item.subjectId == null || !ids.has(String(item.subjectId));

/** The documents filed under no (existing) subject. */
export function unfiledDocs(docs, subjects) {
  const ids = knownIds(subjects);
  return (docs || []).filter(d => isUnfiled(ids, d));
}

/** The notebooks (out of the trash) linked to no (existing) subject. */
export function unfiledNotebooks(notebooks, subjects) {
  const ids = knownIds(subjects);
  return (notebooks || []).filter(nb => !nb.trashedAt && isUnfiled(ids, nb));
}

/** Whether an item still names a subject that no longer exists. */
export const hasLostSubject = (subjects, item) => item.subjectId != null && !knownIds(subjects).has(String(item.subjectId));
