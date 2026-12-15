/**
 * reviewDays — the chapters in their spaced-review cycle, and the day each is due.
 * --------------------------------------------------------------------------
 * Pure: reads `subjects` and `srData` from `users/{uid}/data/main`, writes
 * nothing, takes its clock as an argument. One reading for two screens, so
 * they can never disagree about when a review is due:
 *   - PageRepetition draws each chapter as a J+1 / J+7 / J+30 journey;
 *   - PagePlanning puts one discreet marker on each day that has reviews.
 *
 * The rule itself (intervals, rhythm `ease`, mastery) stays in
 * data/repetition.js; this file only lists and dates.
 */

import { nextDueMs, isMastered } from '../data/repetition';
import { dayKey, localDayStart } from './dayKeys';

const DAY_MS = 86_400_000;

/**
 * Every chapter still in its review cycle, soonest first.
 *
 * @param {Array}  subjects      `main.subjects`
 * @param {object} srData        `main.srData` ({ "<subjectId>_<chapterIndex>": { firstStudy, reviews, ease? } })
 * @param {(index:number) => string} chapterLabel  name of a chapter that has none
 * @param {number} now           ms
 * @returns {{ items: Array<{ key, s, ci, chapName, ni, ease, dueMs, dayDiff, due }>, scheduled: number, mastered: number }}
 *   - ni      : reviews already done (0, 1 or 2) — the index of the next station
 *   - dueMs   : when the next review is due
 *   - dayDiff : calendar days from today to that day (negative = overdue)
 *   - due     : the review can be done now (its moment has passed)
 */
export function pendingReviews(subjects, srData, chapterLabel, now) {
  const today = localDayStart(now);
  const items = [];
  let scheduled = 0;
  let mastered = 0;

  for (const s of Array.isArray(subjects) ? subjects : []) {
    const chaps = Array.isArray(s.chapters)
      ? s.chapters
      : Array.from({ length: Number(s.chaps) || 0 }, () => ({}));
    chaps.forEach((c, i) => {
      const key = `${s.id}_${i}`;
      const sr = srData?.[key];
      if (!sr) return;
      scheduled++;
      if (isMastered(sr)) { mastered++; return; }
      const dueMs = nextDueMs(sr);
      if (!Number.isFinite(dueMs)) return;
      items.push({
        key, s, ci: i,
        chapName: c?.name || chapterLabel(i),
        ni: (sr.reviews || []).length,
        ease: sr.ease,
        dueMs,
        dayDiff: Math.round((localDayStart(dueMs) - today) / DAY_MS),
        due: dueMs <= now,
      });
    });
  }

  items.sort((a, b) => a.dueMs - b.dueMs);
  return { items, scheduled, mastered };
}

/**
 * The same reviews grouped by local day ("YYYY-MM-DD"). Overdue reviews are
 * listed on today: that is the day they can still be done.
 *
 * @param {Array}  items  from pendingReviews
 * @param {number} now    ms
 * @returns {Map<string, Array>}
 */
export function reviewsByDay(items, now) {
  const todayKey = dayKey(new Date(now));
  const byDay = new Map();
  for (const item of items) {
    const key = item.dayDiff < 0 ? todayKey : dayKey(new Date(item.dueMs));
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(item);
  }
  return byDay;
}
