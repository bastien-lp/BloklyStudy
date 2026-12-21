/**
 * pageIntent — what a tab should show when another one sends the student there.
 * --------------------------------------------------------------------------
 * Some links cross tabs and land on a part of a page, not on its top:
 *   - "progress"  → { section: 'stats' | 'chapters' }   (Progression's sub-tabs;
 *     the old `?tab=confidence` lands on the chapters);
 *   - "groups"    → { section: 'messages' | 'shares', shares?: 'library' | 'decks' }
 *     (Social's messages or shares, e.g. from the flashcards page);
 *   - "reserve"   → { section: 'shop' }   (the shop, from a collection's alert);
 *   - "syntheses" → { docsFor: { subjectId, chapterIdx }, files?: FileList }
 *     (a chapter's documents, with files dropped on that chapter elsewhere
 *     still to upload).
 *
 * The sender calls setPageIntent(tab, intent) then switches tab. The page
 * reads it when it mounts with peekPageIntent(tab) (a state initializer may
 * run twice in development, so reading does not consume it) and clears it
 * from an effect with clearPageIntent(tab) — the same two steps as
 * lib/todoPanel. It lives in memory only: a reload forgets it, which is what a
 * one-shot hand-over wants (and files cannot be stored anyway). Nothing is
 * written to the account.
 */

let pending = null; // { tab, intent } | null

/** Leave `intent` for the next mount of `tab` (replaces any older one). */
export function setPageIntent(tab, intent) {
  pending = { tab, intent };
}

/** The intent waiting for `tab`, or null. Reading leaves it in place. */
export function peekPageIntent(tab) {
  return pending && pending.tab === tab ? pending.intent : null;
}

/** Forget the intent waiting for `tab`, once it has been served. */
export function clearPageIntent(tab) {
  if (pending && pending.tab === tab) pending = null;
}
