/**
 * badgeFacts — what an account has really done, measured for the badges.
 * --------------------------------------------------------------------------
 * Pure: documents in, numbers out. Reads, never writes:
 *   main     users/{uid}/data/main
 *   reserve  users/{uid}/data/reserve
 *   mcq      users/{uid}/data/mcq (`sets`)
 *   house    numbers of the house (lib/badgeHouse)
 *   referrals  friends invited and validated (lib/referral loadReferralStats)
 *
 * WHAT COUNTS AS PROOF. Ticking a box proves nothing, so the facts are tied
 * to the focus timer wherever they can be:
 *   - a session counts for its CONFIRMED minutes: those with nobody around
 *     (`idle`, see lib/focusPresence) are left out;
 *   - a block is KEPT when it is done AND its subject got, that same day, at
 *     least half of the block's length on the timer. Several blocks share the
 *     day's minutes, they never count them twice;
 *   - a finished chapter is SOLID when its subject received CHAPTER_MINS of
 *     focus for it (`reserve.studyTime`);
 *   - a review can only be validated once it is due (PageRepetition), counts
 *     when its subject received REVIEW_MINS of focus for it, and at most
 *     REVIEWS_A_DAY a day are counted;
 *   - a known flashcard counts once its chapter was reviewed on a later day.
 *
 * The focus log keeps about 35 days (lib/focusBank), so what needs it is
 * asked "in 30 days", "in a week", "in a day". Once won, a badge stays.
 */

import { dayKey } from './dayKeys';
import { levelFromXp } from '../data/levels';
import { SR_INTERVALS, isMastered, nextDueMs } from '../data/repetition';

const DAY_MS = 86_400_000;
/** Focus a subject needs for each of its finished chapters. */
export const CHAPTER_MINS = 30;
/** Share of a block's length to spend on the timer for it to be kept. */
const BLOCK_SHARE = 0.5;
/** Even a very short block asks for this many minutes. */
const BLOCK_MIN_MINS = 15;
/** A block starts on time within this many minutes of its hour. */
const ON_TIME_MINS = 15;
/** Focus a subject needs for each of its validated reviews. */
const REVIEW_MINS = 5;
/** Validated reviews counted in one day, at most. */
const REVIEWS_A_DAY = 10;
/** A day of the streak: this much confirmed focus. */
const STREAK_DAY_MINS = 15;
/** The smallest subject whose completion means something. */
export const SUBJECT_MIN_CHAPTERS = 5;
/** The smallest deck that can be "perfect". */
const DECK_MIN_CARDS = 20;
/** A session long enough to be one. */
const FULL_SESSION = 25;

const arr = v => (Array.isArray(v) ? v : []);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const best = list => list.reduce((m, v) => Math.max(m, v), 0);
const sum = list => list.reduce((s, v) => s + v, 0);
/** Adds `n` to a Map entry. */
const bump = (map, key, n = 1) => map.set(key, (map.get(key) || 0) + n);

/** Local midnight, `back` days before `now`: calendar days, so a clock change is no trap. */
function dayStart(now, back = 0) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
}

/** The planner's own name for a local day: the ISO date of its local midnight. */
const plannerKey = date => date.toISOString().slice(0, 10);

/* ── Focus ───────────────────────────────────────────────────────────────── */

/** The log as plain sessions: local day, confirmed minutes, start hour. */
function readSessions(log) {
  return arr(log).map(s => {
    const at = Date.parse(s?.at);
    const mins = Math.max(0, num(s?.mins) - num(s?.idle));
    if (!Number.isFinite(at) || mins <= 0) return null;
    const start = new Date(at - num(s.mins) * 60_000);
    return {
      at, mins, day: dayKey(new Date(at)), subj: String(s.subjId || ''), mode: s.mode || 'free',
      startHour: start.getHours() + start.getMinutes() / 60,
    };
  }).filter(Boolean).sort((a, b) => a.at - b.at);
}

/** Whether a session is a whole Pomodoro work period (a minute of slack). */
function isPomodoro(s) {
  if (s.mode === 'pomodoro') return s.mins >= 24;
  return s.mode === 'pomodoro50' && s.mins >= 49;
}

/** The longest run of consecutive items that pass. */
function longestRun(list, test) {
  let run = 0;
  let top = 0;
  for (const item of list) { run = test(item) ? run + 1 : 0; top = Math.max(top, run); }
  return top;
}

function focusFacts(sessions, main, reserve, now) {
  const byDay = new Map();        // day → confirmed minutes
  const byDaySubj = new Map();    // "day|subject" → confirmed minutes
  const pomosByDay = new Map();
  const fullByDay = new Map();
  const morningDays = new Set();
  const since = dayStart(now, 29).getTime();
  let together = 0;
  let pomos30 = 0;
  for (const s of sessions) {
    bump(byDay, s.day, s.mins);
    if (s.subj) bump(byDaySubj, `${s.day}|${s.subj}`, s.mins);
    if (s.mins >= FULL_SESSION) bump(fullByDay, s.day);
    if (isPomodoro(s)) bump(pomosByDay, s.day);
    if (s.at < since) continue;
    if (isPomodoro(s)) pomos30++;
    if (s.mode === 'group') together += s.mins;
    if (s.mins >= FULL_SESSION && s.startHour >= 4 && s.startHour < 8) morningDays.add(s.day);
  }

  // The log, day by day, from the oldest one it knows to today.
  const oldest = sessions.length ? sessions[0].day : dayKey(new Date(now));
  const days = [];
  for (let back = 0; back < 60; back++) {
    const date = dayStart(now, back);
    const key = dayKey(date);
    days.unshift({ key, weekday: date.getDay(), mins: byDay.get(key) || 0 });
    if (key <= oldest) break;
  }

  // Any seven days in a row: their total, and the subjects worked on for an hour.
  let bestWeek = 0;
  let weekSubjects = 0;
  days.forEach((_, i) => {
    const week = days.slice(i, i + 7);
    bestWeek = Math.max(bestWeek, sum(week.map(d => d.mins)));
    const perSubject = new Map();
    for (const [key, mins] of byDaySubj) {
      const [day, subj] = key.split('|');
      if (week.some(d => d.key === day)) bump(perSubject, subj, mins);
    }
    weekSubjects = Math.max(weekSubjects, [...perSubject.values()].filter(m => m >= 60).length);
  });

  // The streak the app shows grows with a single minute. Here each day must
  // hold STREAK_DAY_MINS; a streak older than the log is believed only when
  // the whole log agrees with it.
  const solid = d => d.mins >= STREAK_DAY_MINS;
  const past = [...days].reverse();
  if (past.length && !solid(past[0])) past.shift(); // today is not over
  if (past.length > 29) past.pop(); // the log cuts its oldest day in two
  let streak = past.findIndex(d => !solid(d));
  if (streak < 0) streak = past.length ? Math.max(past.length, num(main.streak)) : 0;

  const studied = Object.values(reserve?.studyTime || {}).map(num);
  return {
    byDay, byDaySubj,
    facts: {
      focusHours: Math.max(0, num(main.totalFocusHours) - num(main.idleMins) / 60),
      bestDay: best([...byDay.values()]),
      bestWeekHours: bestWeek / 60,
      longest: best(sessions.map(s => s.mins)),
      fullInDay: best([...fullByDay.values()]),
      fullRun: longestRun(sessions, s => s.mins >= FULL_SESSION),
      pomos: sessions.filter(isPomodoro).length,
      pomosInDay: best([...pomosByDay.values()]),
      pomos30,
      night: sessions.filter(s => s.mins >= FULL_SESSION && (s.startHour >= 22 || s.startHour < 4)).length,
      early: sessions.filter(s => s.mins >= FULL_SESSION && s.startHour >= 4 && s.startHour < 7).length,
      mornings: morningDays.size,
      weekend: best(days.map((d, i) => (d.weekday === 6
        ? [d, days[i + 1]].filter(x => x && x.mins >= 60).length : 0))),
      weekSubjects,
      subjectHours: best(studied) / 60,
      subjects5h: studied.filter(m => m >= 300).length,
      streak,
      regularDays: days.slice(-30).filter(d => d.mins >= 30).length,
      hourRun: longestRun(days, d => d.mins >= 60),
      togetherHours: together / 60,
    },
  };
}

/* ── Planning ────────────────────────────────────────────────────────────── */

function planningFacts(main, sessions, byDaySubj, now) {
  const planned = new Map(); // planner day → revision blocks
  for (const b of arr(main.blocks)) {
    if (b?.type !== 'rev' || !b.dateStr) continue;
    if (!planned.has(b.dateStr)) planned.set(b.dateStr, []);
    planned.get(b.dateStr).push(b);
  }

  let kept30 = 0;
  let onTime30 = 0;
  let bestDay = 0;
  const weeks = new Map(); // Monday → { blocks, kept, days }
  for (let back = 0; back < 35; back++) {
    const date = dayStart(now, back);
    const blocks = planned.get(plannerKey(date));
    if (!blocks) continue;
    const day = dayKey(date);

    const left = new Map(); // subject → that day's minutes still to share
    let kept = 0;
    for (const b of [...blocks].sort((a, z) => num(a.dur) - num(z.dur))) {
      const subj = String(b.subj);
      if (!left.has(subj)) left.set(subj, byDaySubj.get(`${day}|${subj}`) || 0);
      const need = Math.max(BLOCK_MIN_MINS, num(b.dur) * 60 * BLOCK_SHARE);
      if (b.status !== 'done' || left.get(subj) < need) continue;
      left.set(subj, left.get(subj) - need);
      kept++;
      if (back < 30 && sessions.some(s => s.day === day && s.subj === subj && s.mins >= BLOCK_MIN_MINS
        && Math.abs(s.startHour - num(b.hour)) * 60 <= ON_TIME_MINS)) onTime30++;
    }
    if (back < 30) kept30 += kept;
    bestDay = Math.max(bestDay, kept);

    const monday = dayKey(dayStart(date, (date.getDay() + 6) % 7));
    const week = weeks.get(monday) || { blocks: 0, kept: 0, days: 0 };
    weeks.set(monday, { blocks: week.blocks + blocks.length, kept: week.kept + kept, days: week.days + 1 });
  }

  // A perfect week: eight blocks or more on four days, every one of them kept.
  // Blocks planned for the days to come are not missed yet, only not done.
  const thisMonday = dayKey(dayStart(now, (new Date(now).getDay() + 6) % 7));
  let ahead = 0;
  for (let next = 1; next < 7; next++) {
    const date = dayStart(now, -next);
    if (date.getDay() === 1) break;
    ahead += (planned.get(plannerKey(date)) || []).length;
  }
  const perfect = [...weeks]
    .filter(([monday, w]) => w.blocks >= 8 && w.days >= 4 && w.kept === w.blocks && (monday !== thisMonday || !ahead))
    .map(([monday]) => monday)
    .sort();
  const followed = perfect.some((monday, i) => i > 0
    && dayKey(dayStart(new Date(`${monday}T12:00:00`), 7)) === perfect[i - 1]);

  // Tasks written on an earlier day, all done on the same day.
  const tasks = new Map();
  for (const task of arr(main.todos)) {
    const done = Date.parse(task?.doneAt);
    const made = Date.parse(task?.createdAt);
    if (!task?.done || !Number.isFinite(done) || !Number.isFinite(made)) continue;
    if (dayKey(new Date(made)) < dayKey(new Date(done))) bump(tasks, dayKey(new Date(done)));
  }

  return {
    kept30, onTime30, keptInDay: bestDay,
    perfectWeeks: followed ? 2 : Math.min(1, perfect.length),
    plannedTasks: best([...tasks.values()]),
  };
}

/* ── Chapters and exams ──────────────────────────────────────────────────── */

function chapterFacts(main, reserve, byDaySubj, now) {
  const study = reserve?.studyTime || {};
  const today = dayKey(new Date(now));
  const subjects = arr(main.subjects).map(s => {
    const chapters = arr(s?.chapters);
    const mins = num(study[s?.id]);
    const solid = Math.min(chapters.filter(c => c?.status === 'done').length, Math.floor(mins / CHAPTER_MINS));
    const gold = chapters.filter((c, i) => c?.status === 'done' && num(arr(s?.conf)[i]) >= 5
      && isMastered(main.srData?.[`${s.id}_${i}`])).length;
    return {
      id: String(s?.id), date: typeof s?.date === 'string' ? s.date.slice(0, 10) : '', mins, solid, gold,
      total: chapters.length, share: chapters.length ? solid / chapters.length : 0,
    };
  });

  const real = subjects.filter(s => s.total >= SUBJECT_MIN_CHAPTERS);
  const complete = real.filter(s => s.share >= 1);
  const upcoming = real.filter(s => s.date && s.date >= today);
  // "Every subject" needs several of them, and none that was left aside.
  const filled = subjects.filter(s => s.total > 0);
  const several = real.length >= 4;

  // The last seven days before an exam, each with twenty minutes on its subject.
  const sprint = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) return 0;
    const exam = new Date(`${s.date}T12:00:00`);
    return [1, 2, 3, 4, 5, 6, 7]
      .filter(back => (byDaySubj.get(`${dayKey(dayStart(exam, back))}|${s.id}`) || 0) >= 20).length;
  };
  const twoWeeks = dayKey(dayStart(now, -14));

  return {
    solidChapters: sum(subjects.map(s => s.solid)),
    goldChapters: sum(subjects.map(s => s.gold)),
    bestSubject: Math.floor(best(real.map(s => s.share)) * 100),
    readySubjects: several ? filled.filter(s => s.share >= 0.8).length : 0,
    finishedSubjects: several ? filled.filter(s => s.share >= 1).length : 0,
    subjectsToFinish: Math.max(4, filled.length),
    examReady: Math.floor(best(upcoming.map(s => s.share)) * 100),
    examsReady: complete.filter(s => s.date && s.date >= today).length,
    examSprint: best(subjects.map(sprint)),
    examEarlyHours: best(subjects.filter(s => s.date && s.date >= twoWeeks).map(s => s.mins)) / 60,
  };
}

/* ── Flashcards, QCM and reviews ─────────────────────────────────────────── */

function cardFacts(main, mcq) {
  const seen = new Set();
  const perSubject = new Map();
  let anchored = 0;
  let perfectDecks = 0;
  for (const [key, bucket] of Object.entries(main.flashcards || {})) {
    // Buckets are keyed `<subjectId>_<chapterIndex>`, like srData. Twice the
    // same question, or a card with an empty side, is one card or none.
    const reviewed = arr(main.srData?.[key]?.reviews).length;
    const mine = new Set();
    let known = 0;
    for (const card of arr(bucket)) {
      const q = String(card?.q || '').trim().toLowerCase();
      if (!q || !String(card?.a || '').trim() || mine.has(q)) continue;
      mine.add(q);
      seen.add(q);
      if (card.ok === true) known++;
    }
    if (mine.size) bump(perSubject, key.split('_')[0], mine.size);
    if (reviewed >= 1) anchored += known;
    if (reviewed >= 2 && mine.size >= DECK_MIN_CARDS && known === mine.size) perfectDecks++;
  }
  return {
    cards: seen.size,
    cardSubjects: [...perSubject.values()].filter(n => n >= DECK_MIN_CARDS).length,
    anchored, perfectDecks,
    qcm: sum(Object.values(mcq?.sets || {}).map(set => new Set(arr(set)
      .filter(x => x?.ok === true).map(x => String(x.q || '').trim().toLowerCase())).size)),
  };
}

function reviewFacts(srData, study, now) {
  const perDay = new Map();
  const subjects = new Map(); // subject → its reviews, chapters begun and mastered
  const entries = Object.values(srData || {});
  for (const [key, sr] of Object.entries(srData || {})) {
    const dates = arr(sr?.reviews).filter(Number.isFinite);
    if (!dates.length) continue;
    for (const at of dates) bump(perDay, dayKey(new Date(at)));
    const subj = key.split('_')[0];
    const mine = subjects.get(subj) || { reviews: 0, begun: 0, mastered: 0 };
    mine.reviews += dates.length;
    mine.begun++;
    if (dates.length >= SR_INTERVALS.length) mine.mastered++;
    subjects.set(subj, mine);
  }
  // Each number is held back by the focus its subjects received.
  const backed = (field, mins) => sum([...subjects]
    .map(([subj, mine]) => Math.min(mine[field], Math.floor(num(study?.[subj]) / mins))));
  const begun = backed('begun', REVIEW_MINS);
  const late = entries.some(sr => {
    const due = isMastered(sr) ? null : nextDueMs(sr);
    return due !== null && Number.isFinite(due) && due < now - DAY_MS;
  });
  return {
    reviews: Math.min(backed('reviews', REVIEW_MINS), sum([...perDay.values()].map(n => Math.min(n, REVIEWS_A_DAY)))),
    mastered: backed('mastered', REVIEW_MINS * SR_INTERVALS.length),
    // One late review is enough to be one short.
    upToDate: late ? Math.min(begun, 14) : begun,
  };
}

/* ── The rest of the app ─────────────────────────────────────────────────── */

function rewardFacts(reserve) {
  const podiums = Object.entries(reserve?.podiumClaims || {});
  const quests = reserve?.quests;
  return {
    quests: new Set(arr(quests?.claimed)).size,
    harvester: num(reserve?.purchasedCounts?.autoHarvester),
    // `groupId:week` is the goal itself; its smaller prizes have three parts.
    groveGoals: Object.keys(reserve?.groveClaims || {}).filter(key => key.split(':').length === 2).length,
    podiumDay: podiums.filter(([key]) => key.startsWith('d')).length,
    podiumWeek: podiums.filter(([key]) => key.startsWith('w')).length,
    podiumWeekTop: best(podiums.filter(([key]) => key.startsWith('w')).map(([, coins]) => num(coins))),
  };
}

/** Every number the badges are judged on (lib/badgeRules). */
export function badgeFacts({ main = {}, reserve = {}, mcq = {}, house = {}, referrals = 0 }, now = Date.now()) {
  const sessions = readSessions(main.sessions);
  const { facts, byDaySubj } = focusFacts(sessions, main, reserve, now);
  const xp = num(main.xp);
  return {
    ...facts,
    ...planningFacts(main, sessions, byDaySubj, now),
    ...chapterFacts(main, reserve, byDaySubj, now),
    ...cardFacts(main, mcq),
    ...reviewFacts(main.srData, reserve?.studyTime, now),
    ...rewardFacts(reserve),
    rooms: 0, floors: 0, outdoors: 0, collected: 0, pets: 0, petsTotal: 3, ...house,
    referrals: num(referrals),
    level: levelFromXp(xp).level,
  };
}
