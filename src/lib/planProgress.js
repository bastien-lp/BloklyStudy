/**
 * planProgress — where the student stands with their planner, in plain counts.
 * --------------------------------------------------------------------------
 * Pure: reads the planner's `blocks`, writes nothing.
 *
 * Every number comes from the blocks really in the planner, and each block of
 * the week is in exactly one state, so the three counts add up to the total:
 *   - done    ticked in the planner;
 *   - missed  over, but never ticked;
 *   - todo    still to come (or running now).
 * The panel used to add up the subjects' `totalBlocks`, a fixed number written
 * when a subject is created: its percentage matched nothing on screen.
 *
 * Counts the same blocks as lib/weeklyRecap (every dated block of the week),
 * so the figures at the top of the page and these cannot disagree.
 */

import { startOfWeek, weekDateStrings } from './weeklyRecap';

const asArray = v => (Array.isArray(v) ? v : []);
const hoursOf = b => Number(b.dur) || 0;
const byTime = (a, b) => a.dateStr.localeCompare(b.dateStr) || (Number(a.hour) || 0) - (Number(b.hour) || 0);

/**
 * The local day of a planner `dateStr`. The planner writes toISOString() of
 * the day's LOCAL midnight, which east of UTC is the calendar date before:
 * this undoes exactly that.
 */
export function plannerDay(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
  if (!m) return null;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (day.toISOString().slice(0, 10) !== dateStr) day.setDate(day.getDate() + 1);
  return day;
}

/** The moment `hours` (decimal) after a day's midnight. */
function at(day, hours) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.round(hours * 60));
}

function stateOf(block, day, now) {
  if (block.status === 'done') return 'done';
  return at(day, (Number(block.hour) || 0) + hoursOf(block)) <= now ? 'missed' : 'todo';
}

/**
 * @param {object[]} blocks  the planner's blocks
 * @param {Date} [now]
 * @returns {{
 *   days: { date: Date, today: boolean, blocks: { block: object, state: 'done'|'missed'|'todo' }[] }[],
 *   total: number, done: number, missed: number, todo: number,
 *   hoursPlanned: number, hoursDone: number,
 *   next: { block: object, start: Date } | null,
 *   later: { count: number, hours: number, until: Date } | null,
 * }}  the week of `now`, the next block not started, and what is planned after this week
 */
export function planProgress(blocks, now = new Date()) {
  const monday = startOfWeek(now);
  const dated = asArray(blocks).filter(b => b?.dateStr).sort(byTime);
  const week = { total: 0, done: 0, missed: 0, todo: 0, hoursPlanned: 0, hoursDone: 0 };

  const strings = weekDateStrings(monday);
  const days = strings.map((dateStr, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const list = dated.filter(b => b.dateStr === dateStr).map(block => ({ block, state: stateOf(block, date, now) }));
    for (const { block, state } of list) {
      week.total += 1;
      week[state] += 1;
      week.hoursPlanned += hoursOf(block);
      if (state === 'done') week.hoursDone += hoursOf(block);
    }
    return { date, today: date.toDateString() === now.toDateString(), blocks: list };
  });

  const open = dated.filter(b => b.status !== 'done');
  const starts = open.map(block => ({ block, start: at(plannerDay(block.dateStr), Number(block.hour) || 0) }));
  const after = open.filter(b => b.dateStr > strings[6]);
  return {
    days,
    ...week,
    next: starts.find(x => x.start > now) || null,
    later: after.length
      ? { count: after.length, hours: after.reduce((a, b) => a + hoursOf(b), 0), until: plannerDay(after.at(-1).dateStr) }
      : null,
  };
}
