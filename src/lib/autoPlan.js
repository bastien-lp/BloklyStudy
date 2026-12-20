/**
 * Automatic revision plan — fills the planner from what Blokly already knows.
 * --------------------------------------------------------------------------
 * Pure: takes the subjects, the existing blocks, the imported calendar events
 * and the revision counters, returns the blocks to add (the caller saves
 * them). Nothing is random, so the same inputs always give the same plan.
 * Every time is counted in MINUTES here (5-minute steps); blocks are given
 * back in the planner's decimal hours.
 *
 * Rules, in plain words:
 *   1. HOW MANY PASSES per chapter (`passMode`):
 *        'fixed'  every chapter `passes` times;
 *        'goals'  what is left of the student's own target (main.revCounts:
 *                 goal / goals, minus the passes already counted);
 *        'fill'   once each, then again and again while there is time.
 *      A chapter rated weak in Confidence (1–2★) gets one pass more
 *      (`weakExtra`, not in 'fill'). Chapters marked done are left out unless
 *      `includeDone` asks for them, and they then come last.
 *      Two passes of a chapter are at least `spacingDays` apart.
 *   2. Each chapter must fit before its subject's exam (the day before at the
 *      latest); subjects without an exam only need to fit in the period.
 *      Earliest deadline first; within it, every chapter once before any is
 *      seen again; weak chapters first among equals.
 *   3. A general review is placed before each exam, on the last day available
 *      before it (the eve when it can).
 *   4. Sessions go into free time only: inside the day's time windows, never
 *      over an unavailability, an existing block (`avoidBlocks`) or a timed
 *      event of the imported calendars that were kept (`avoidEvents`,
 *      `calendarIds`), with a break between sessions, at most the day's
 *      study time, at most `maxPerSubjectPerDay` sessions of one subject, and
 *      subjects alternated whenever there is a choice. An exam day can be
 *      kept free (`freeExamDays`), so can a day with an all-day event
 *      (`skipAllDayEvents`).
 *   5. Nothing before `startDate` (never before today), nothing after
 *      `endDate`. What cannot fit is reported (`unscheduled`), never silently
 *      dropped — except the extra passes of 'fill', which are a bonus.
 *
 * The result also carries `explain` (what was counted, what was worked
 * around, time needed against time available) and `days` (each day of the
 * period: why it is closed, or how much it can take and got), so the plan is
 * never a black box.
 *
 * Block format (identical to a block added by hand in PagePlanning):
 *   { type: 'rev', subj, label: '', color, day(0=Mon), hour, dur, task, notes: '',
 *     status: 'todo', chapters: [index], weekOffset, dateStr, auto: true }
 * `weekOffset` and `dateStr` follow the planner's own conventions: the week
 * offset relative to the current week, and toISOString() of the local midnight
 * of the day. `auto: true` (an extra optional field) lets the plan be removed
 * in one go; nothing else reads it.
 */

import { chapterCountFor, chapterGoalFor } from '../data/revTracker';

const DAY_MS = 86_400_000;
const STEP = 5;                 // minutes: the finest start time of a session
const MAX_DAYS = 366;           // the longest period planned at once
const FILL_MAX_PASSES = 12;     // 'fill': never more passes of one chapter than this

const asArray = v => (Array.isArray(v) ? v : []);
const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const clampInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

/** Local Monday 00:00 of the week containing `d` (same as the planner's getWeekStart). */
function mondayOf(d) {
  const m = midnight(d);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/** The planner's `dateStr` for a local day. */
export const plannerDateStr = day => midnight(day).toISOString().slice(0, 10);

/** Local "YYYY-MM-DD" of a day: what a date input reads and writes. */
export function localDayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "YYYY-MM-DD" → local midnight (null if absent / malformed). */
export function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** Weekday index, Monday = 0. */
const weekday = d => (d.getDay() + 6) % 7;

/** Intervals [[from, to]] (minutes) sorted and merged. */
function merge(list) {
  const sorted = list.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Minutes of `windows` not covered by `busy` (both merged lists). */
function freeMinutes(windows, busy) {
  let total = 0;
  for (const [a, b] of windows) {
    let free = b - a;
    for (const [x, y] of busy) free -= Math.max(0, Math.min(b, y) - Math.max(a, x));
    total += Math.max(0, free);
  }
  return total;
}

/** Earliest start (minutes, on the STEP grid) in [from, to) where `dur` fits clear of `busy`. */
function firstFreeStart(busy, from, to, dur) {
  for (let m = Math.ceil(from / STEP) * STEP; m + dur <= to; m += STEP) {
    if (!busy.some(([a, b]) => m < b && m + dur > a)) return m;
  }
  return null;
}

/**
 * Normalised settings. Everything has a default, so the modal can hand over
 * a partial object (and an old saved one still works).
 */
export function planDefaults(now = new Date()) {
  const today = midnight(now);
  return {
    startDate: localDayKey(today),
    endDate: localDayKey(addDays(today, 13)),
    days: [true, true, true, true, true, false, false],
    dailyMinutes: 120,
    dayMinutes: [null, null, null, null, null, null, null],
    windows: [{ from: 9 * 60, to: 12 * 60 }, { from: 14 * 60, to: 19 * 60 }],
    dayWindows: [null, null, null, null, null, null, null],
    sessionMinutes: 90,
    breakMinutes: 15,
    maxPerSubjectPerDay: 0,      // 0 = no limit
    passMode: 'fixed',           // 'fixed' | 'goals' | 'fill'
    passes: 1,
    spacingDays: 2,
    weakExtra: true,
    includeDone: false,
    finalReview: true,
    freeExamDays: true,
    avoidBlocks: true,
    avoidEvents: true,
    calendarIds: null,           // null = every imported calendar
    skipAllDayEvents: false,
    exclusions: [],              // [{ from: 'YYYY-MM-DD', to?: 'YYYY-MM-DD', start?: min, end?: min }]
    subjectIds: null,            // null = every subject
    chapters: {},                // subjectId → chapter indices kept (absent / null = all)
  };
}

/** Time windows as merged [[from, to]] minutes, from [{ from, to }]. */
function windowList(list) {
  return merge(asArray(list).map(w => [clampInt(w?.from, 0, 1440, 0), clampInt(w?.to, 0, 1440, 0)]));
}

/** The chapters of a subject as the plan needs them (tolerant of the legacy `chaps` count). */
export function chapterList(subject) {
  const list = asArray(subject?.chapters).length
    ? asArray(subject.chapters)
    : Array.from({ length: Number(subject?.chaps) || 0 }, (_, i) => ({ name: '', status: i < (Number(subject?.chapsDone) || 0) ? 'done' : 'todo' }));
  return list.map((c, i) => ({
    index: i,
    name: c?.name || '',
    done: c?.status === 'done',
    conf: Number(asArray(subject?.conf)[i]) || 0,
  }));
}

/**
 * Passes a chapter should get in this plan (before `weakExtra`).
 * 'goals': the target set in the revision tracker, minus the passes counted.
 */
export function basePasses(o, revCounts, subjectId, index) {
  if (o.passMode === 'goals') {
    const left = chapterGoalFor(revCounts, subjectId, index) - chapterCountFor(revCounts, subjectId, index);
    return Math.max(0, left);
  }
  if (o.passMode === 'fill') return 1;
  return clampInt(o.passes, 1, 10, 1);
}

/** Whether a subject has its own pass target in the revision tracker. */
export function hasPassGoals(revCounts, subjectId) {
  const e = revCounts?.[String(subjectId)];
  return !!(e && (Number(e.goal) > 1 || (e.goals && Object.keys(e.goals).length)));
}

/**
 * @param {object}   input
 * @param {object[]} input.subjects    main.subjects
 * @param {object[]} input.blocks      main.blocks (existing)
 * @param {object[]} [input.events]    imported calendar events { calId, start: Date, end: Date, allDay }
 * @param {object}   [input.revCounts] main.revCounts (pass targets and counts)
 * @param {object}   input.options     see planDefaults()
 * @param {object}   input.labels      { finalReview, refresher, chapter: 'Ch. {n}', pass: 'Passage {n}',
 *                                       passOf: 'Passage {n}/{total}' } display texts (i18n)
 * @param {Date}     [input.now]
 */
export function generateRevisionPlan({ subjects, blocks = [], events = [], revCounts = {}, options, labels, now = new Date() }) {
  const o = { ...planDefaults(now), ...options };
  const session = clampInt(o.sessionMinutes, 10, 600, 90);
  const pause = clampInt(o.breakMinutes, 0, 120, 15);
  const spacing = clampInt(o.spacingDays, 0, 30, 2);
  const perSubjectCap = clampInt(o.maxPerSubjectPerDay, 0, 20, 0);
  const days = asArray(o.days).length === 7 ? o.days.map(Boolean) : planDefaults(now).days;
  const baseWindows = windowList(o.windows);
  const windowsOf = wd => (Array.isArray(o.dayWindows?.[wd]) ? windowList(o.dayWindows[wd]) : baseWindows);
  const budgetOf = wd => clampInt(o.dayMinutes?.[wd] ?? o.dailyMinutes, 0, 1440, 120);

  // ── The period ──
  const today = midnight(now);
  const picked = parseDay(o.startDate);
  const startDay = picked && picked > today ? picked : today;
  let endDay = parseDay(o.endDate) || addDays(startDay, 13);
  if (endDay < startDay) endDay = startDay;
  if ((endDay - startDay) / DAY_MS > MAX_DAYS) endDay = addDays(startDay, MAX_DAYS);
  const afterEnd = addDays(endDay, 1);
  const thisMonday = mondayOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const wanted = o.subjectIds ? new Set(o.subjectIds.map(String)) : null;
  const chosen = asArray(subjects).filter(s => !wanted || wanted.has(String(s.id)));
  const calendarsKept = o.calendarIds ? new Set(o.calendarIds.map(String)) : null;
  const keptEvents = asArray(events).filter(e => e?.start instanceof Date && e?.end instanceof Date
    && (!calendarsKept || calendarsKept.has(String(e.calId))));

  // Unavailabilities, as { from: Date, to: Date, range: [start, end] | null }.
  const exclusions = asArray(o.exclusions).map(x => {
    const from = parseDay(x?.from);
    if (!from) return null;
    const to = parseDay(x?.to);
    const hasRange = Number.isFinite(Number(x?.start)) && Number.isFinite(Number(x?.end)) && Number(x.end) > Number(x.start);
    return { from, to: to && to > from ? to : from, range: hasRange ? [clampInt(x.start, 0, 1440, 0), clampInt(x.end, 0, 1440, 0)] : null };
  }).filter(Boolean);
  const exclusionsOn = day => exclusions.filter(x => day >= x.from && day <= x.to);

  // Exam days of the chosen subjects (local midnight time → subjects).
  const examDays = new Map();
  for (const s of chosen) {
    const exam = parseDay(s.date);
    if (exam) examDays.set(exam.getTime(), [...(examDays.get(exam.getTime()) || []), s]);
  }

  /** Busy minutes of a day: planner blocks (when kept), timed events of kept calendars. */
  function busyOf(day, list, withEvents) {
    const ds = plannerDateStr(day);
    const wd = weekday(day);
    const weekOff = Math.round((mondayOf(day) - thisMonday) / (7 * DAY_MS));
    const out = [];
    for (const b of list) {
      const onDay = b.dateStr ? b.dateStr === ds : (b.weekOffset || 0) === weekOff && b.day === wd;
      if (!onDay) continue;
      const from = Math.round((Number(b.hour) || 0) * 60);
      out.push([from, from + Math.round((Number(b.dur) || 0) * 60)]);
    }
    if (withEvents) {
      const dayStart = day.getTime();
      const dayEnd = addDays(day, 1).getTime();
      for (const e of keptEvents) {
        if (e.allDay) continue; // all-day entries (holidays, deadlines) do not block hours
        const s = e.start.getTime();
        const en = e.end.getTime();
        if (en <= dayStart || s >= dayEnd) continue;
        out.push([Math.max(0, Math.round((s - dayStart) / 60000)), Math.min(1440, Math.round((en - dayStart) / 60000))]);
      }
    }
    return out;
  }
  const hasAllDayEvent = day => keptEvents.some(e => e.allDay && e.start < addDays(day, 1) && e.end > day);

  /** Why a day takes nothing, or null when it is open. */
  function closedBecause(day) {
    if (!days[weekday(day)]) return 'off';
    if (exclusionsOn(day).some(x => !x.range)) return 'excluded';
    if (o.freeExamDays && examDays.has(day.getTime())) return 'exam';
    if (o.skipAllDayEvents && o.avoidEvents && hasAllDayEvent(day)) return 'allDay';
    if (budgetOf(weekday(day)) <= 0 || !windowsOf(weekday(day)).length) return 'off';
    return null;
  }

  // ── 1. Work items ──
  const items = [];
  const finals = [];
  const perSubject = [];
  for (const s of chosen) {
    const exam = parseDay(s.date);
    const examInPeriod = exam && exam >= startDay && exam <= endDay;
    // Chapters must be done by the day before the exam (or by the end of the period).
    const deadline = examInPeriod ? addDays(exam, -1) : endDay;
    const keep = o.chapters?.[String(s.id)] ?? null;
    for (const c of chapterList(s)) {
      if (Array.isArray(keep) && !keep.includes(c.index)) continue;
      if (c.done && !o.includeDone) continue;
      const weak = c.conf > 0 && c.conf <= 2 && !c.done;
      const base = basePasses(o, revCounts, s.id, c.index);
      const total = base + (weak && o.weakExtra && o.passMode !== 'fill' && base > 0 ? 1 : 0);
      // 'goals': passes are numbered after the ones already counted (3rd of 4…).
      const offset = o.passMode === 'goals' ? chapterCountFor(revCounts, s.id, c.index) : 0;
      const head = { subject: s, chapter: c.index, name: c.name, deadline, weak, conf: c.conf, done: c.done, offset };
      for (let p = 1; p <= total; p++) items.push({ ...head, pass: p, total, optional: false });
      if (o.passMode === 'fill') {
        for (let p = 2; p <= FILL_MAX_PASSES; p++) items.push({ ...head, pass: p, total: 0, optional: true });
      }
    }
    if (o.finalReview && examInPeriod) finals.push({ subject: s, exam });
    perSubject.push({ id: s.id, name: s.name, color: s.color || null, exam: examInPeriod ? exam : null, deadline });
  }
  // Required passes first: earliest deadline, then round by round (every
  // chapter once before any is seen again), still to learn before refreshers,
  // weak first, then chapter order. In 'fill', the bonus passes come after,
  // round by round too.
  items.sort((a, b) => (a.optional - b.optional)
    || (a.optional ? a.pass - b.pass || a.deadline - b.deadline || a.chapter - b.chapter : 0)
    || a.deadline - b.deadline || a.pass - b.pass || (a.done - b.done) || (b.weak - a.weak)
    || (a.conf - b.conf) || a.chapter - b.chapter);

  /** What the block says it is about: the chapter, and which pass it is. */
  const chapterTask = it => {
    const head = (labels.chapter || 'Ch. {n}').replace('{n}', it.chapter + 1);
    const parts = [it.name ? `${head} · ${it.name}` : head];
    const n = it.pass + it.offset;
    const total = it.total + it.offset;
    if (it.done && n === 1) parts.push(labels.refresher);
    else if (total > 1) parts.push((labels.passOf || '{n}/{total}').replace('{n}', n).replace('{total}', total));
    else if (n > 1) parts.push((labels.pass || '{n}').replace('{n}', n));
    return parts.filter(Boolean).join(' · ');
  };

  // ── 2. Day by day ──
  const dayList = [];
  for (let d = startDay; d < afterEnd; d = addDays(d, 1)) dayList.push(d);
  // Where each general review goes: the eve of the exam when that day is open,
  // otherwise the closest open day before it.
  const finalsByDay = new Map();
  for (const f of finals) {
    let d = addDays(f.exam, -1);
    while (d >= startDay && closedBecause(d)) d = addDays(d, -1);
    if (d < startDay) continue;                    // no day left: reported below
    finalsByDay.set(d.getTime(), [...(finalsByDay.get(d.getTime()) || []), f]);
  }

  const planned = [];
  const dayReport = [];
  let busyBlocks = 0;
  let busyEvents = 0;
  let capacity = 0;
  const lastPassDay = new Map(); // "subj_chapter" → { pass, n } of the last pass placed

  const makeBlock = (day, start, subject, chapterIdx, task) => ({
    type: 'rev', subj: subject.id, label: '', color: subject.color || '#4A90D9',
    day: weekday(day), hour: start / 60, dur: session / 60, task, notes: '', status: 'todo',
    chapters: chapterIdx == null ? [] : [chapterIdx],
    weekOffset: Math.round((mondayOf(day) - thisMonday) / (7 * DAY_MS)),
    dateStr: plannerDateStr(day), auto: true,
  });

  dayList.forEach((day, n) => {
    const wd = weekday(day);
    const report = {
      key: localDayKey(day), date: day, closed: closedBecause(day),
      exams: (examDays.get(day.getTime()) || []).map(s => s.id),
      capacity: 0, planned: 0, sessions: [],
    };
    dayReport.push(report);
    if (report.closed) return;

    const ranges = exclusionsOn(day).map(x => x.range).filter(Boolean);
    const blocksHere = o.avoidBlocks ? busyOf(day, blocks, false) : [];
    const eventsHere = o.avoidEvents ? busyOf(day, [], true) : [];
    busyBlocks += blocksHere.length;
    busyEvents += eventsHere.length;
    const windows = windowsOf(wd);
    // Today, nothing starts in the next half hour.
    const opensAt = day.getTime() === today.getTime() ? Math.ceil((nowMin + 30) / STEP) * STEP : 0;
    const dayBusy = merge([...blocksHere, ...eventsHere, ...ranges, ...(opensAt ? [[0, opensAt]] : [])]);
    const budget = budgetOf(wd);
    // What the day can really take: whole sessions only, within the day's
    // time and the free time of its windows (a break between two sessions).
    const fits = Math.min(Math.floor(budget / session), Math.floor((freeMinutes(windows, dayBusy) + pause) / (session + pause)));
    report.capacity = Math.max(0, fits) * session;
    capacity += report.capacity;

    const busy = dayBusy.map(r => [...r]);
    const place = cursor => {
      for (const [a, b] of windows) {
        const from = Math.max(a, cursor);
        if (from + session > b) continue;
        const start = firstFreeStart(busy, from, b, session);
        if (start != null) return start;
      }
      return null;
    };

    let used = 0;
    let cursor = 0;
    let lastSubject = null;
    const countBySubject = new Map();
    const finalsToday = finalsByDay.get(day.getTime()) || [];
    const reserved = Math.min(budget, finalsToday.length * session);

    const put = (subject, chapter, task) => {
      const start = place(cursor);
      if (start == null) return false;
      const block = makeBlock(day, start, subject, chapter, task);
      planned.push(block);
      report.sessions.push(block);
      busy.push([start, start + session]);
      used += session;
      cursor = start + session + pause;
      return true;
    };

    while (used + session <= budget - reserved) {
      const eligible = items.filter(it => {
        if (it.placed || it.deadline < day) return false;
        const id = String(it.subject.id);
        if (perSubjectCap && (countBySubject.get(id) || 0) >= perSubjectCap) return false;
        if (it.pass === 1) return true;
        const last = lastPassDay.get(`${id}_${it.chapter}`);
        return !!last && last.pass === it.pass - 1 && n - last.n >= Math.max(1, spacing);
      });
      if (!eligible.length) break;
      // Alternate subjects when possible (the list is already in priority order).
      const pick = eligible.find(it => String(it.subject.id) !== lastSubject) || eligible[0];
      if (!put(pick.subject, pick.chapter, chapterTask(pick))) break;
      const id = String(pick.subject.id);
      lastSubject = id;
      countBySubject.set(id, (countBySubject.get(id) || 0) + 1);
      pick.placed = true;
      lastPassDay.set(`${id}_${pick.chapter}`, { pass: pick.pass, n });
    }

    for (const f of finalsToday) {
      if (used + session > budget) break;
      if (put(f.subject, null, labels.finalReview)) f.placed = true;
    }
    report.planned = used;
  });

  // ── 3. What did not fit ──
  const missing = new Map();
  const addMissing = subject => {
    const key = String(subject.id);
    const m = missing.get(key) || { subjectId: subject.id, name: subject.name, count: 0 };
    m.count++;
    missing.set(key, m);
  };
  const required = items.filter(it => !it.optional);
  for (const it of required) if (!it.placed) addMissing(it.subject);
  for (const f of finals) if (!f.placed) addMissing(f.subject);
  for (const row of perSubject) {
    const id = String(row.id);
    const mine = required.filter(it => String(it.subject.id) === id);
    row.chapters = new Set(mine.map(it => it.chapter)).size;
    row.sessions = mine.length + finals.filter(f => String(f.subject.id) === id).length;
    row.placed = planned.filter(b => String(b.subj) === id).length;
  }

  const sessionsNeeded = required.length + finals.length;
  // 'fill' needs what it fills: the required passes, then the bonus ones.
  const neededMinutes = Math.max(sessionsNeeded, o.passMode === 'fill' ? planned.length : 0) * session;

  return {
    blocks: planned,
    unscheduled: [...missing.values()],
    minutes: planned.length * session,
    days: dayReport,
    explain: {
      chapters: new Set(required.filter(it => !it.done).map(it => `${it.subject.id}_${it.chapter}`)).size,
      weakChapters: new Set(required.filter(it => it.weak).map(it => `${it.subject.id}_${it.chapter}`)).size,
      revisited: new Set(required.filter(it => it.done).map(it => `${it.subject.id}_${it.chapter}`)).size,
      startDay,
      endDay,
      sessionsNeeded,
      sessionsPlaced: planned.length,
      bonusPlaced: items.filter(it => it.optional && it.placed).length,
      finalReviews: finals.length,
      finalReviewsPlaced: finals.filter(f => f.placed).length,
      exams: finals.map(f => ({ id: f.subject.id, name: f.subject.name, date: f.exam })),
      busyBlocks,
      busyEvents,
      daysOpen: dayReport.filter(d => !d.closed).length,
      capacityMinutes: capacity,
      neededMinutes,
      enoughTime: neededMinutes <= capacity,
      perSubject,
    },
  };
}

/** Future, not-yet-done blocks created by the automatic plan (what "remove the plan" deletes). */
export function pendingAutoBlocks(blocks, now = new Date()) {
  const todayStr = plannerDateStr(now);
  return asArray(blocks).filter(b => b?.auto && b.status !== 'done' && (!b.dateStr || b.dateStr >= todayStr));
}
