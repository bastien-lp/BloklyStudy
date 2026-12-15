/**
 * srRhythm — the pace a chapter's spaced reviews follow, and a new review entry.
 * --------------------------------------------------------------------------
 * A chapter in the J+1 / J+7 / J+30 cycle may run "more often", "normal" or
 * "more spaced": a factor on every interval, stored as the optional `ease` of
 * its `main.srData` entry (data/repetition reads it). The rhythm given to the
 * chapters scheduled next is a choice kept on this device only
 * (`blokly-sr-rhythm:<uid>`), made on the Rév. J page.
 *
 * Shared by the Rév. J page and the chapter notebook of the Cours tab, so a
 * chapter is scheduled the same way from both.
 */

/** The rhythms a chapter can follow: a factor on every interval (the entry's `ease`). */
export const RHYTHMS = [
  { id: 'often', ease: 0.7 },
  { id: 'normal', ease: 1 },
  { id: 'spaced', ease: 1.35 },
];

/** The rhythm closest to an ease (Hard / Easy move it between the three). */
export const nearestRhythm = ease => RHYTHMS.reduce((best, r) => (Math.abs(r.ease - (ease ?? 1)) < Math.abs(best.ease - (ease ?? 1)) ? r : best), RHYTHMS[1]);

/** This device's key for the rhythm of newly scheduled chapters (a rhythm id). */
export const rhythmKey = uid => `blokly-sr-rhythm:${uid}`;

/** The ease newly scheduled chapters get on this device (1 when nothing was chosen). */
export function newChapterEase(uid) {
  let id = 'normal';
  try { id = localStorage.getItem(rhythmKey(uid)) || 'normal'; } catch { /* private mode */ }
  return RHYTHMS.find(r => r.id === id)?.ease ?? 1;
}

/**
 * The `srData` entry of a chapter scheduled now: studied now, no review yet.
 * `ease` only when the rhythm is not the normal one, so the entry stays as it
 * always was otherwise.
 */
export function newReviewEntry(ease = 1, now = Date.now()) {
  return { firstStudy: now, reviews: [], ...(ease !== 1 ? { ease } : {}) };
}
