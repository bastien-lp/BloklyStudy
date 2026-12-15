/**
 * workStats — how the student works, for the Progression page.
 * --------------------------------------------------------------------------
 * Pure: reads the `users/{uid}/data/main` document, takes its clock as an
 * argument, writes nothing.
 *
 *   - focusWeeks   the focus minutes of the last weeks, day by day, through
 *                  lib/focusDay (the same count as every other screen), plus
 *                  the active days, the average of an active day and the
 *                  weekday that carries the most work;
 *   - focusRhythm  the session log split by time of day and by subject;
 *   - todoFigures  the open and the overdue to-do tasks;
 *   - daysToDate   whole days to an exam date, counted in local days (an
 *                  exam on Thursday is J-1 all of Wednesday, whatever the
 *                  time zone).
 *
 * The session log keeps the last 35 days (lib/focusBank): five calendar
 * weeks is what it can tell, so that is the span used here (HABIT_WEEKS).
 */

import { startOfWeek } from './weeklyRecap';
import { focusPerDayOfWeek } from './focusDay';
import { dayKey } from './dayKeys';

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Weeks the habits look back on: the reach of the session log. */
export const HABIT_WEEKS = 5;

/** The parts of a day, by local hour of the session's middle ([from, to)). */
export const DAY_PARTS = [
  { id: 'morning', from: 5, to: 12 },
  { id: 'afternoon', from: 12, to: 18 },
  { id: 'evening', from: 18, to: 23 },
  { id: 'night', from: 23, to: 5 }, // wraps around midnight
];

const asArray = v => (Array.isArray(v) ? v : []);

function partOf(hour) {
  const part = DAY_PARTS.find(p => (p.from < p.to ? hour >= p.from && hour < p.to : hour >= p.from || hour < p.to));
  return part ? part.id : 'night';
}

/**
 * The last `weeks` calendar weeks (Monday first, the current one last), with
 * the focus minutes of each day.
 * @returns {{
 *   rows: { start: Date, days: { key, date: Date, mins: number, future: boolean, today: boolean }[] }[],
 *   days: number, activeDays: number, totalMins: number, avgActive: number,
 *   bestWeekday: number   index 0 = Monday, -1 when nothing was done
 * }}
 */
export function focusWeeks(main, now = new Date(), weeks = HABIT_WEEKS) {
  const thisWeek = startOfWeek(now);
  const todayKey = dayKey(now);
  const rows = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = new Date(thisWeek.getFullYear(), thisWeek.getMonth(), thisWeek.getDate() - 7 * w);
    const { mins, keys } = focusPerDayOfWeek(main, start);
    rows.push({
      start,
      days: keys.map((key, i) => ({
        key,
        date: new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
        mins: mins[i],
        future: key > todayKey,
        today: key === todayKey,
      })),
    });
  }

  const past = rows.flatMap(r => r.days).filter(d => !d.future);
  const active = past.filter(d => d.mins > 0);
  const totalMins = active.reduce((a, d) => a + d.mins, 0);
  const byWeekday = Array(7).fill(0);
  for (const r of rows) r.days.forEach((d, i) => { byWeekday[i] += d.mins; });

  return {
    rows,
    days: past.length,
    activeDays: active.length,
    totalMins,
    avgActive: active.length ? totalMins / active.length : 0,
    bestWeekday: totalMins > 0 ? byWeekday.indexOf(Math.max(...byWeekday)) : -1,
  };
}

/**
 * Where the focus of the last `days` days went: by part of the day and by
 * subject. A log entry is stamped when the session is banked (its end), so
 * the session is placed at its middle.
 * @returns {{ parts: { id, mins }[], subjects: { id, name, color, mins }[], totalMins: number }}
 */
export function focusRhythm(main, now = new Date(), days = HABIT_WEEKS * 7) {
  const end = now.getTime();
  const since = end - days * DAY_MS;
  const parts = Object.fromEntries(DAY_PARTS.map(p => [p.id, 0]));
  const bySubject = new Map();
  let totalMins = 0;

  for (const s of asArray(main?.sessions)) {
    const at = new Date(s?.at).getTime();
    const mins = Number(s?.mins) || 0;
    if (!mins || Number.isNaN(at) || at < since || at > end) continue;
    totalMins += mins;
    parts[partOf(new Date(at - mins * 30_000).getHours())] += mins;
    if (s.subjId !== undefined && s.subjId !== null && s.subjId !== '') {
      const id = String(s.subjId);
      bySubject.set(id, (bySubject.get(id) || 0) + mins);
    }
  }

  const subjects = asArray(main?.subjects);
  const top = [...bySubject]
    .map(([id, mins]) => {
      const subject = subjects.find(x => String(x.id) === id);
      return subject ? { id, name: subject.name, color: subject.color, mins } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.mins - a.mins);

  return { parts: DAY_PARTS.map(p => ({ id: p.id, mins: parts[p.id] })), subjects: top, totalMins };
}

/** Open to-do tasks, and how many are past their due date (PageTodo's rule). */
export function todoFigures(main, now = new Date()) {
  const today = dayKey(now);
  const open = asArray(main?.todos).filter(x => x && !x.done);
  const overdue = open.filter(x => typeof x.due === 'string' && DATE_RE.test(x.due) && x.due < today);
  return { open: open.length, overdue: overdue.length };
}

/**
 * Whole days from today to a 'YYYY-MM-DD' date, in local days: 0 on the day
 * itself, negative once it is past, null when the date cannot be read.
 *
 * @param {string}      date
 * @param {Date|number} now
 */
export function daysToDate(date, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ''));
  if (!m) return null;
  const clock = new Date(now);
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(clock.getFullYear(), clock.getMonth(), clock.getDate());
  return Math.round((target - today) / DAY_MS);
}
