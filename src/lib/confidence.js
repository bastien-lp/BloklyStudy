/**
 * confidence — how sure the student feels about each chapter.
 * --------------------------------------------------------------------------
 * A self-rating per chapter: 0 = not rated, 1–5 stars. Stored in
 * `users/{uid}/data/main` as each subject's `conf` array, indexed like the
 * subject's chapters. Rated on the Syntheses page (each chapter row) and from
 * the notebook editor (lib/notebookLinks); read by the readiness score
 * (data/readiness).
 *
 * Unrated chapters are not zeros: every average here is over the chapters
 * that carry a rating.
 */

/** Below this average over its rated chapters, a subject needs work. */
export const WEAK_AVG = 3;

/** The ratings actually given (1–5). */
export const ratedValues = conf => (Array.isArray(conf) ? conf : []).map(Number).filter(v => v > 0);

/** Average of a numeric array (0 when empty). */
export const average = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);

/** Whether the student has rated at least one chapter of this subject. */
export const isRated = subject => ratedValues(subject?.conf).length > 0;

/** A subject's average confidence over its rated chapters (0 when none is rated). */
export const subjectConfidence = subject => average(ratedValues(subject?.conf));

/** The one definition of "needs work", shared by the counters and the filter. */
export const needsWork = subject => isRated(subject) && subjectConfidence(subject) < WEAK_AVG;

/** A chapter's rating (0 when not rated). */
export const chapterRating = (subject, idx) => Number(subject?.conf?.[idx]) || 0;

/**
 * The `conf` array with `value` at chapter `idx`: dense (no holes, which
 * Firestore would refuse) and at least as long as the subject's chapters.
 */
export function withRating(conf, chapterCount, idx, value) {
  const length = Math.max(chapterCount, Array.isArray(conf) ? conf.length : 0, idx + 1);
  return Array.from({ length }, (_, i) => (i === idx ? value : Number(conf?.[i]) || 0));
}

/** The colour of a rating or an average: red when weak, amber in between, green when sure. */
export const confidenceColor = v => (v <= 0 ? 'var(--text-muted)' : v < 2 ? '#D9534F' : v < 3.5 ? '#D9A227' : '#3E9B5F');
