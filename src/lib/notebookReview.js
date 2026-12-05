/**
 * notebookReview — notebook pages in the spaced repetition (J1 / J7 / J30).
 * --------------------------------------------------------------------------
 * A page marked "to review" carries `review: { firstStudy, reviews: [] }`,
 * the same shape and the same rules as a chapter's srData entry
 * (data/repetition), but stored on the page itself, on this device: nothing
 * changes in the account's data.
 */

import { isDue, isMastered, daysUntilDue, SR_INTERVALS } from '../data/repetition';

/** A page's review, started now. */
export const startReview = (now = Date.now()) => ({ firstStudy: now, reviews: [] });

/** A page's review once it has been reviewed now. */
export const reviewedNow = (review, now = Date.now()) => ({ ...review, reviews: [...(review.reviews || []), now] });

/**
 * Where a page's review stands: null when the page is not marked, else
 * { due, mastered, days (until the next review; ≤ 0: due), step, steps }.
 */
export function reviewStatus(review, now = Date.now()) {
  if (!review) return null;
  return {
    due: isDue(review, now),
    mastered: isMastered(review),
    days: daysUntilDue(review, now),
    step: review.reviews?.length || 0,
    steps: SR_INTERVALS.length,
  };
}

/** The pages of `notebooks` whose review is due now: [{ nb, page, index }] (trashed notebooks apart). */
export function duePages(notebooks, now = Date.now()) {
  const due = [];
  for (const nb of notebooks) {
    if (nb.trashedAt) continue;
    nb.pages.forEach((page, index) => { if (page.review && isDue(page.review, now)) due.push({ nb, page, index }); });
  }
  return due;
}
