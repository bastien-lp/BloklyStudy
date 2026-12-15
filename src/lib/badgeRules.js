/**
 * badgeRules — the goal of each badge and the number it is measured on.
 * --------------------------------------------------------------------------
 * Pure. A rule is [goal, fact, unit?]: the badge unlocks when the fact
 * (lib/badgeFacts, which says what counts as proof) reaches the goal. `goal`
 * may itself be a fact, when it depends on the account (all the subjects).
 * The same numbers draw the progress bars of the badge shelf, so what is
 * shown and what unlocks can never disagree.
 *
 * `unit` only tells how to write the progress: 'h' hours, 'min' minutes,
 * '%' a share; nothing for a plain count. `null` marks a badge given by hand.
 *
 * The goals are the wording of the i18n descriptions: change both together.
 */

import { BADGES } from '../data/badges';
import { PRIZES } from './podium';

const RULES = {
  // Focus
  pomodoro: [1, 'pomos'],
  pomodoro_4day: [4, 'pomosInDay'],
  pomodoro_50m: [50, 'pomos30'],
  focus_10h: [10, 'focusHours', 'h'],
  focus_25h: [25, 'focusHours', 'h'],
  focus_50h: [50, 'focusHours', 'h'],
  centurion: [100, 'focusHours', 'h'],
  focus_250: [250, 'focusHours', 'h'],
  focus_500: [500, 'focusHours', 'h'],
  '120min': [120, 'bestDay', 'min'],
  focus_240day: [240, 'bestDay', 'min'],
  focus_360day: [360, 'bestDay', 'min'],
  week_10h: [10, 'bestWeekHours', 'h'],
  week_20h: [20, 'bestWeekHours', 'h'],
  weekend: [2, 'weekend'],
  marathonien: [180, 'longest', 'min'],
  five_sessions: [5, 'fullInDay'],
  sans_faille: [10, 'fullRun'],
  night_owl: [1, 'night'],
  early_bird: [1, 'early'],
  matinal: [5, 'mornings'],
  all_rounder: [4, 'weekSubjects'],
  subject_10h: [10, 'subjectHours', 'h'],
  subject_30h: [30, 'subjectHours', 'h'],
  balanced_5: [5, 'subjects5h'],

  // Regularity
  streak3: [3, 'streak'],
  streak7: [7, 'streak'],
  streak14: [14, 'streak'],
  streak21: [21, 'streak'],
  diamant: [30, 'streak'],
  streak60: [60, 'streak'],
  streak100: [100, 'streak'],
  regular_20: [20, 'regularDays'],
  steady_hour: [14, 'hourRun'],

  // Planning
  first_bloc: [1, 'kept30'],
  blocks_done_25: [25, 'kept30'],
  blocks_kept_60: [60, 'kept30'],
  day_kept: [4, 'keptInDay'],
  on_time: [5, 'onTime30'],
  on_time_20: [20, 'onTime30'],
  challenge_week: [1, 'perfectWeeks'],
  perfect_fortnight: [2, 'perfectWeeks'],
  todo_planned: [5, 'plannedTasks'],

  // Chapters
  chapter_first: [1, 'solidChapters'],
  chapters_done_10: [10, 'solidChapters'],
  chapters_done_50: [50, 'solidChapters'],
  synth100: [100, 'bestSubject', '%'],
  pret: ['subjectsToFinish', 'readySubjects'],
  synth_totale: ['subjectsToFinish', 'finishedSubjects'],
  gold_chapter: [1, 'goldChapters'],
  conf_stars_10: [10, 'goldChapters'],

  // Exams
  exam_early: [5, 'examEarlyHours', 'h'],
  exam_ready: [100, 'examReady', '%'],
  exam_sprint: [7, 'examSprint'],
  exam_all_ready: [3, 'examsReady'],

  // Flashcards and QCM
  ten_cards: [10, 'cards'],
  cards_100: [100, 'cards'],
  cards_250: [250, 'cards'],
  cards_500: [500, 'cards'],
  polyglotte: [3, 'cardSubjects'],
  mastered_50: [50, 'anchored'],
  mastered_200: [200, 'anchored'],
  mastered_500: [500, 'anchored'],
  deck_perfect: [1, 'perfectDecks'],
  deck_perfect_5: [5, 'perfectDecks'],
  qcm_30: [30, 'qcm'],
  qcm_150: [150, 'qcm'],

  // Spaced reviews
  first_sr: [1, 'reviews'],
  memoriste: [25, 'reviews'],
  sr_50: [50, 'reviews'],
  sr_100: [100, 'reviews'],
  sr_300: [300, 'reviews'],
  sr_master_5: [5, 'mastered'],
  sr_master_25: [25, 'mastered'],
  sr_clear: [15, 'upToDate'],

  // The house and its garden
  quests_3: [3, 'quests'],
  harvester: [1, 'harvester'],
  pet_first: [1, 'pets'],
  pet_all: ['petsTotal', 'pets'],
  house_rooms_4: [4, 'rooms'],
  house_tower: [3, 'floors'],
  house_garden_15: [15, 'outdoors'],
  house_collector_100: [100, 'collected'],

  // Together
  together_5h: [5, 'togetherHours', 'h'],
  together_20h: [20, 'togetherHours', 'h'],
  grove_goal: [1, 'groveGoals'],
  podium_day: [1, 'podiumDay'],
  podium_week: [1, 'podiumWeek'],
  podium_week_win: [PRIZES.week[0], 'podiumWeekTop', 'hidden'],
  referral_1: [1, 'referrals'],
  ambassadeur: [3, 'referrals'],

  // Levels
  level5: [5, 'level'],
  level10: [10, 'level'],
  level18: [18, 'level'],
  level25: [25, 'level'],
  level40: [40, 'level'],
  level70: [70, 'level'],

  // Joining, and the thanks for a donation (given by hand)
  welcome: [0, 'level'],
  soutien: null,
  grand_mecene: null,
};

/** The ids a program must never grant: they thank a donation. */
export const isGivenByHand = id => RULES[id] === null;

/**
 * Where an account stands for one badge.
 * @returns {{ goal, value, unit, done }|null}  null for a badge given by hand
 */
export function badgeProgress(id, facts) {
  const rule = RULES[id];
  if (!rule || !facts) return null;
  const [target, fact, unit = ''] = rule;
  const goal = typeof target === 'string' ? Number(facts[target]) || Infinity : target;
  const value = Number(facts[fact]) || 0;
  return { goal, value: Math.min(value, goal), unit, done: value >= goal };
}

/** The badges earned and not held yet, in catalogue order. */
export function newBadges(facts, held = []) {
  const owned = new Set(held);
  return BADGES.filter(b => !owned.has(b.id) && badgeProgress(b.id, facts)?.done).map(b => b.id);
}
