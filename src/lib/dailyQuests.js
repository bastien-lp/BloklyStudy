/**
 * Daily quests — three small goals a day, paid in coins, and a present at the end.
 * --------------------------------------------------------------------------
 * Pure: reads the main and reserve documents, writes nothing, takes its clock
 * as an argument. The page draws the result and stores what a move returns.
 *
 * DESIGN
 *   - No new tracking. Every quest is measured from data the app already
 *     stores (the focus log, finished tasks, validated reviews, planner
 *     blocks), so a quest can never disagree with the rest of the app.
 *   - One quest of each kind: FOCUS (the timer is the heart of the app),
 *     STUDY (reviews, the next exam, several subjects) and PLAN (blocks,
 *     tasks, studying with others).
 *   - Only quests the student can do today are drawn: no "three reviews" with
 *     nothing due, no 90 minutes for someone who does 20 a day, nothing that
 *     leads to a closed page (`fits`). Among them, the uid and the date
 *     choose, so it changes every day and from one student to the next.
 *   - What fits moves during the day (a review done is no longer due), so the
 *     draw is kept for the day once seen. One quest a day can be swapped.
 *   - Claiming is what pays; reaching the goal only unlocks the button. The
 *     three claimed open the day's present, worth more each day in a row.
 *
 * STORED in `reserve.quests`:
 *   { day, claimed: [ids],                  since the beginning
 *     ids: [3 ids], swapped, bonus,         today's draw, swap used, present taken
 *     streak, lastFull }                    full days in a row, the last of them
 */

import { isDue } from '../data/repetition';
import { dayKey, daysBetween } from './dayKeys';
import { focusForDay } from './focusDay';
import { activeSubjects } from './subjectArchive';

/** The present of the day: its first value, what each day in a row adds, and for how long. */
const GIFT_COINS = 30;
const GIFT_STEP = 5;
export const GIFT_DAYS = 7;
/** A focus long enough to be a session, and to count for a subject. */
const FULL_SESSION = 25;
const SUBJECT_MINS = 15;
/** The exams near enough for a quest. */
const EXAM_DAYS = 45;

/** Local YYYY-MM-DD, the key every "today" test uses. */
export const questDayKey = (now = new Date()) => dayKey(new Date(now));

const asArray = v => (Array.isArray(v) ? v : []);
/** The subjects a quest can be about: an archived one is done with. */
const liveSubjects = main => activeSubjects(main?.subjects);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const sum = list => list.reduce((n, v) => n + v, 0);
const shift = (now, days) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/**
 * The planner writes `dateStr` as the ISO form of LOCAL midnight, which east
 * of UTC is the previous calendar date. Blocks are matched with the very same
 * computation rather than by parsing, exactly like lib/weeklyRecap.js.
 */
const blocksOf = (main, date) => {
  const key = shift(date, 0).toISOString().slice(0, 10);
  return asArray(main?.blocks).filter(b => b?.dateStr === key);
};

/** Today's sessions of the focus log. */
const sessionsOf = (main, now) => asArray(main?.sessions)
  .filter(s => s?.at && dayKey(new Date(s.at)) === dayKey(now) && num(s.mins) > 0);

/** Minutes of focus a day, over the seven days before this one: the student's own rhythm. */
const usualMins = (main, now) => sum([1, 2, 3, 4, 5, 6, 7].map(back => focusForDay(main, shift(now, -back)).mins)) / 7;

/** Today's minutes by subject: { [subjectId]: mins }. */
function minsBySubject(main, now) {
  const mins = {};
  for (const s of sessionsOf(main, now)) {
    if (s.subjId != null && s.subjId !== '') mins[s.subjId] = (mins[s.subjId] || 0) + num(s.mins);
  }
  return mins;
}

/** Chapter reviews validated today. */
const reviewsDone = (main, now) => sum(Object.values(main?.srData || {})
  .map(sr => asArray(sr?.reviews).filter(at => Number.isFinite(at) && dayKey(new Date(at)) === dayKey(now)).length));

/** Chapter reviews still due. */
const reviewsDue = (main, now) => liveSubjects(main).reduce((n, s) => n
  + asArray(s?.chapters).filter((_, i) => {
    const sr = main?.srData?.[`${s.id}_${i}`];
    return sr && isDue(sr, now.getTime());
  }).length, 0);

/** The subject of the next exam, when it is near. */
function nextExam(main, now) {
  const today = dayKey(now);
  return liveSubjects(main)
    .map(s => ({ id: s?.id, name: s?.name, day: typeof s?.date === 'string' ? s.date.slice(0, 10) : '' }))
    .filter(s => s.name && /^\d{4}-\d{2}-\d{2}$/.test(s.day) && s.day >= today && daysBetween(today, s.day) <= EXAM_DAYS)
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))[0] || null;
}

const tasksDone = (main, now) => asArray(main?.todos)
  .filter(task => task?.done && task.doneAt && dayKey(new Date(task.doneAt)) === dayKey(now)).length;

const always = () => true;

/**
 * The catalogue. `measure` returns how far the student is, `goal` how far they
 * must go (`mins`: both are minutes), `go` the tab the quest is done in,
 * `needs` the features (lib/features) it cannot do without, `fits` whether it
 * makes sense today. `about` gives its sentence what it names.
 */
export const QUESTS = [
  // ── Focus ──
  { id: 'focus25', kind: 'focus', goal: 25, coins: 20, mins: true, go: 'study',
    fits: (m, now) => usualMins(m, now) < 75, measure: (m, now) => focusForDay(m, now).mins },
  { id: 'focus60', kind: 'focus', goal: 60, coins: 40, mins: true, go: 'study',
    fits: always, measure: (m, now) => focusForDay(m, now).mins },
  { id: 'focus90', kind: 'focus', goal: 90, coins: 60, mins: true, go: 'study',
    fits: (m, now) => usualMins(m, now) >= 45, measure: (m, now) => focusForDay(m, now).mins },
  { id: 'full2', kind: 'focus', goal: 2, coins: 35, go: 'study',
    fits: always, measure: (m, now) => sessionsOf(m, now).filter(s => num(s.mins) >= FULL_SESSION).length },
  { id: 'long45', kind: 'focus', goal: 45, coins: 40, mins: true, go: 'study',
    fits: (m, now) => usualMins(m, now) >= 25, measure: (m, now) => Math.max(0, ...sessionsOf(m, now).map(s => num(s.mins))) },

  // ── Study ──
  { id: 'review1', kind: 'study', goal: 1, coins: 15, go: 'repetition', needs: ['repetition'],
    fits: (m, now) => { const n = reviewsDue(m, now) + reviewsDone(m, now); return n >= 1 && n < 3; }, measure: reviewsDone },
  { id: 'review3', kind: 'study', goal: 3, coins: 30, go: 'repetition', needs: ['repetition'],
    fits: (m, now) => reviewsDue(m, now) + reviewsDone(m, now) >= 3, measure: reviewsDone },
  { id: 'exam25', kind: 'study', goal: 25, coins: 30, mins: true, go: 'study',
    fits: (m, now) => !!nextExam(m, now),
    about: (m, now) => ({ subject: nextExam(m, now)?.name || '' }),
    measure: (m, now) => minsBySubject(m, now)[nextExam(m, now)?.id] || 0 },
  { id: 'subjects2', kind: 'study', goal: 2, coins: 30, go: 'study',
    fits: m => liveSubjects(m).length >= 2,
    measure: (m, now) => Object.values(minsBySubject(m, now)).filter(n => n >= SUBJECT_MINS).length },

  // ── Plan and share ──
  { id: 'block1', kind: 'plan', goal: 1, coins: 20, go: 'planning', needs: ['planning'],
    fits: (m, now) => blocksOf(m, now).length > 0,
    measure: (m, now) => blocksOf(m, now).filter(b => b.status === 'done').length },
  { id: 'plan2', kind: 'plan', goal: 2, coins: 15, go: 'planning', needs: ['planning'],
    fits: m => liveSubjects(m).length > 0, measure: (m, now) => blocksOf(m, shift(now, 1)).length },
  { id: 'todo3', kind: 'plan', goal: 3, coins: 20, go: 'todo', needs: ['planning', 'todo'],
    fits: (m, now) => asArray(m?.todos).filter(task => task && !task.done).length + tasksDone(m, now) >= 3, measure: tasksDone },
  { id: 'together25', kind: 'plan', goal: 25, coins: 35, mins: true, go: 'groups', needs: ['groups', 'groupSessions'], account: true,
    fits: always, measure: (m, now) => sum(sessionsOf(m, now).filter(s => s.mode === 'group').map(s => num(s.mins))) },
];

const KINDS = ['focus', 'study', 'plan'];
const questById = id => QUESTS.find(q => q.id === id);

/** Small deterministic hash: the same text always gives the same number. */
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The quests this student can do today, in an order of their own that turns by one every day. */
function doable(main, ctx, now) {
  const fits = QUESTS.filter(q => (!q.account || !ctx.guest)
    && (q.needs || []).every(id => ctx.isOpen?.(id) ?? true) && q.fits(main, now));
  const own = fits.sort((a, b) => hash(`${ctx.uid}|${a.id}`) - hash(`${ctx.uid}|${b.id}`));
  const day = Math.round(shift(now, 0).getTime() / 86_400_000);
  return KINDS.flatMap(kind => {
    const list = own.filter(q => q.kind === kind);
    return list.map((_, i) => list[(day + i) % list.length]);
  });
}

/** Three quests, one of each kind; a kind with nothing to do leaves its place to the others. */
function drawQuests(main, ctx, now, kept = []) {
  const list = doable(main, ctx, now).filter(q => !kept.includes(q.id));
  const ids = [...kept];
  for (const kind of KINDS) {
    if (ids.length >= KINDS.length) break;
    if (ids.some(id => questById(id).kind === kind)) continue;
    const quest = list.find(q => q.kind === kind);
    if (quest) ids.push(quest.id);
  }
  // Two focus quests would be one and the same: the rest comes from the others first.
  for (const quest of [...list.filter(q => q.kind !== 'focus'), ...list]) {
    if (ids.length >= KINDS.length) break;
    if (!ids.includes(quest.id)) ids.push(quest.id);
  }
  return ids;
}

/** What is stored for today, completed. A draw begun by an older version keeps what was claimed. */
function readToday(main, reserve, ctx, now) {
  const stored = reserve?.quests || {};
  const day = questDayKey(now);
  const today = stored.day === day;
  const claimed = today ? asArray(stored.claimed) : [];
  const ids = today ? asArray(stored.ids).filter(questById) : [];
  const drawn = ids.length === KINDS.length;
  const gap = stored.lastFull ? daysBetween(stored.lastFull, day) : NaN;
  return {
    drawn,
    day, claimed,
    ids: drawn ? ids : drawQuests(main, ctx, now, claimed.filter(questById).slice(0, KINDS.length)),
    swapped: today && stored.swapped === true,
    bonus: today && stored.bonus === true,
    streak: gap === 0 || gap === 1 ? num(stored.streak) : 0, // full days in a row, today's included once taken
    lastFull: stored.lastFull || null,
  };
}

/** What goes in the document. */
const toStore = ({ day, claimed, ids, swapped, bonus, streak, lastFull }) => ({ day, claimed, ids, swapped, bonus, streak, lastFull });

/** The present's value on the n-th full day in a row. */
const giftValue = n => GIFT_COINS + GIFT_STEP * (Math.min(Math.max(n, 1), GIFT_DAYS) - 1);

/**
 * Today's quests with their progress, their claim state and the day's present.
 *
 * @param {object} main     the main document
 * @param {object} reserve  the reserve document (for `quests`)
 * @param {object} ctx      { uid, guest, isOpen(featureId) }
 * @param {Date}   now
 */
export function questState(main = {}, reserve = {}, ctx = {}, now = new Date()) {
  const today = readToday(main, reserve, ctx, now);
  const canSwap = !today.swapped && doable(main, ctx, now).some(q => !today.ids.includes(q.id));
  const quests = today.ids.map(questById).map(q => {
    const reached = Math.max(0, Math.floor(num(q.measure(main, now))));
    const claimed = today.claimed.includes(q.id);
    const done = claimed || reached >= q.goal;
    return {
      id: q.id, kind: q.kind, goal: q.goal, coins: q.coins, mins: !!q.mins, go: q.go, about: q.about?.(main, now) || {},
      current: done ? q.goal : reached, done, claimed, claimable: done && !claimed,
      swappable: !done && canSwap,
    };
  });
  const left = quests.filter(q => !q.claimed).length;
  return {
    dayKey: today.day,
    quests,
    claimable: sum(quests.filter(q => q.claimable).map(q => q.coins)),
    allDone: quests.length > 0 && quests.every(q => q.done),
    /** Whether today's draw is already in the document (see openDay). */
    drawn: today.drawn,
    gift: {
      left,
      taken: today.bonus,
      ready: quests.length > 0 && left === 0 && !today.bonus,
      coins: giftValue(today.streak + (today.bonus ? 0 : 1)),
      streak: today.streak,
    },
  };
}

/*
 * MOVES. Each returns what to store, { quests, coins? }, or null when it is
 * not allowed: unknown quest, goal not reached, already done. The caller pays
 * `coins` and writes `quests` together, from the document it has just read, so
 * nothing can be paid twice nor without having been earned.
 */

/** Keeps today's draw, the first time it is seen. */
export function openDay(main, reserve, ctx, now = new Date()) {
  const today = readToday(main, reserve, ctx, now);
  return today.drawn || today.ids.length === 0 ? null : { quests: toStore(today) };
}

/** Collects a finished quest. */
export function claimQuest(main, reserve, ctx, questId, now = new Date()) {
  const quest = questState(main, reserve, ctx, now).quests.find(q => q.id === questId);
  if (!quest?.claimable) return null;
  const today = readToday(main, reserve, ctx, now);
  return { coins: quest.coins, quests: toStore({ ...today, claimed: [...today.claimed, questId] }) };
}

/** Opens the day's present, once the three quests are collected. */
export function openGift(main, reserve, ctx, now = new Date()) {
  const { gift } = questState(main, reserve, ctx, now);
  if (!gift.ready) return null;
  const today = readToday(main, reserve, ctx, now);
  return { coins: gift.coins, quests: toStore({ ...today, bonus: true, streak: today.streak + 1, lastFull: today.day }) };
}

/** Puts another quest in the place of one, once a day: of the same kind if there is one. */
export function swapQuest(main, reserve, ctx, questId, now = new Date()) {
  const quest = questState(main, reserve, ctx, now).quests.find(q => q.id === questId);
  if (!quest?.swappable) return null;
  const today = readToday(main, reserve, ctx, now);
  const others = doable(main, ctx, now).filter(q => !today.ids.includes(q.id));
  const other = others.find(q => q.kind === quest.kind) || others[0];
  if (!other) return null;
  return { quests: toStore({ ...today, ids: today.ids.map(id => (id === questId ? other.id : id)), swapped: true }) };
}
