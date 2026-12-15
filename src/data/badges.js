/**
 * The 100 badges: the single source of the catalogue.
 * --------------------------------------------------------------------------
 * Each badge is { id, family, tier, xp }:
 *   - id     : stable identifier, matched against the account's `earnedBadges`
 *              array. NEVER reuse a retired id for another badge, and never
 *              remove one from an account: an id missing from this list is
 *              simply not shown any more.
 *   - family : what it rewards (BADGE_FAMILIES, in display order).
 *   - tier   : how hard it is (BADGE_TIERS), which sets its XP.
 *   - xp     : XP credited once, when it unlocks (lib/badgeAudit).
 *
 * What unlocks a badge is NOT here: lib/badgeRules.js holds the goal of each
 * one and how it is measured. Names and descriptions are in the i18n `badges`
 * namespace (`<id>_name`, `<id>_desc`), icons in components/BadgeIcon.jsx. A
 * new badge needs the four.
 *
 * THE RULE behind the catalogue (2026-12-15 overhaul): a badge rewards work
 * the app can check, never a box ticked. "All the blocks of a subject done"
 * was won with a single block; now a block counts when its subject was really
 * worked on with the timer that day, a chapter when its subject got the focus
 * time that goes with it, a flashcard when its chapter was reviewed later.
 */

/** XP of each tier, easiest first. Levels give none: XP would feed itself. */
export const BADGE_TIERS = { bronze: 50, silver: 200, gold: 600, legend: 2000 };

/** Display order of the families. */
export const BADGE_FAMILIES = [
  'focus', 'streak', 'planning', 'chapters', 'exams', 'cards', 'reviews', 'house', 'social', 'level', 'thanks',
];

const make = (family, tier) => (id, xp = BADGE_TIERS[tier]) => ({ id, family, tier, xp });
/** The badges of one family, tier by tier. */
const family = (name, tiers) => Object.entries(tiers)
  .flatMap(([tier, ids]) => ids.map(id => make(name, tier)(id, name === 'level' ? 0 : undefined)));

export const BADGES = [
  ...family('focus', {
    bronze: ['pomodoro', 'focus_10h', '120min', 'weekend', 'night_owl', 'early_bird'],
    silver: ['focus_25h', 'focus_50h', 'five_sessions', 'pomodoro_4day', 'sans_faille', 'matinal',
      'all_rounder', 'focus_240day', 'week_10h', 'subject_10h'],
    gold: ['marathonien', 'focus_360day', 'week_20h', 'pomodoro_50m', 'subject_30h', 'balanced_5', 'centurion', 'focus_250'],
    legend: ['focus_500'],
  }),
  ...family('streak', {
    bronze: ['streak3'],
    silver: ['streak7', 'streak14', 'streak21', 'regular_20'],
    gold: ['diamant', 'steady_hour', 'streak60'],
    legend: ['streak100'],
  }),
  ...family('planning', {
    bronze: ['first_bloc'],
    silver: ['blocks_done_25', 'day_kept', 'on_time', 'todo_planned'],
    gold: ['blocks_kept_60', 'on_time_20', 'challenge_week'],
    legend: ['perfect_fortnight'],
  }),
  ...family('chapters', {
    bronze: ['chapter_first'],
    silver: ['chapters_done_10', 'synth100', 'gold_chapter'],
    gold: ['pret', 'conf_stars_10'],
    legend: ['chapters_done_50', 'synth_totale'],
  }),
  ...family('exams', {
    silver: ['exam_early'],
    gold: ['exam_ready', 'exam_sprint'],
    legend: ['exam_all_ready'],
  }),
  ...family('cards', {
    bronze: ['ten_cards'],
    silver: ['cards_100', 'polyglotte', 'mastered_50', 'deck_perfect', 'qcm_30'],
    gold: ['cards_250', 'cards_500', 'mastered_200', 'deck_perfect_5', 'qcm_150'],
    legend: ['mastered_500'],
  }),
  ...family('reviews', {
    bronze: ['first_sr'],
    silver: ['memoriste', 'sr_50', 'sr_master_5', 'sr_clear'],
    gold: ['sr_100', 'sr_master_25'],
    legend: ['sr_300'],
  }),
  ...family('house', {
    bronze: ['quests_3'],
    silver: ['pet_first', 'harvester', 'house_rooms_4', 'house_garden_15'],
    gold: ['house_tower', 'house_collector_100', 'pet_all'],
  }),
  ...family('social', {
    silver: ['together_5h', 'grove_goal', 'podium_day', 'referral_1'],
    gold: ['together_20h', 'podium_week', 'ambassadeur'],
    legend: ['podium_week_win'],
  }),
  ...family('level', {
    bronze: ['level5'],
    silver: ['level10', 'level18'],
    gold: ['level25'],
    legend: ['level40', 'level70'],
  }),
  // Given, not won: joining, and the two that thank a donation (given by hand
  // from the developer console, with the XP they always carried). `welcome`
  // gives no XP: a brand-new account must stay at 0 XP until its referral is
  // recorded (lib/referral registerReferral).
  make('thanks', 'bronze')('welcome', 0),
  make('thanks', 'gold')('soutien', 1000),
  make('thanks', 'legend')('grand_mecene', 3000),
];

const BY_ID = new Map(BADGES.map(b => [b.id, b]));

/** A badge of the catalogue, or undefined when the id was retired. */
export const badgeById = id => BY_ID.get(id);

/** Among an account's `earnedBadges`, those still in the catalogue, each once. */
export const knownBadges = earned => [...new Set(Array.isArray(earned) ? earned : [])].filter(id => BY_ID.has(id));
