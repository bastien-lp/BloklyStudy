/**
 * seasons — the shop's limited-time collections: which one is on sale, until when.
 * --------------------------------------------------------------------------
 * Pure. A catalogue item with a `season` (lib/houseCatalog.js) is sold only
 * while its collection is open. Outside those dates it leaves the shelves and
 * cannot be bought, but it stays in the catalogue: the copies students own are
 * still drawn, moved and put away like any other object.
 *
 * Dates are the student's own days (their device's clock), both included: a
 * collection opens at midnight on `from` and closes at midnight after `until`.
 * To bring a collection back another year, change its dates here.
 */

export const SEASONS = [
  { id: 'christmas', from: '2026-12-21', until: '2026-12-27' },
  { id: 'newYear',   from: '2026-12-28', until: '2027-01-04' },
];

/** "YYYY-MM-DD" → local midnight of that day, `plus` days later. */
function dayOf(date, plus = 0) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + plus);
}

/** The collection on sale at `now`, or null. */
export function openSeason(now = new Date()) {
  return SEASONS.find(s => now >= dayOf(s.from) && now < dayOf(s.until, 1)) || null;
}

/** Whether an item can be bought at `now`: always, unless its collection is closed. */
export function isOnSale(item, now = new Date()) {
  return !item.season || openSeason(now)?.id === item.season;
}

/** The last day of a collection, as a Date. */
export const lastDay = season => dayOf(season.until);

/** Whole days left after today: 0 on the last day. */
export function daysLeft(season, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((lastDay(season) - today) / 86_400_000));
}
