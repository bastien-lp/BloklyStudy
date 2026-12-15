/**
 * What the landing page lists: the screenshots and the feature catalogue.
 * --------------------------------------------------------------------------
 * Plain data, so the components stay component-only (React Fast Refresh) and
 * a Node script can read it to rebuild the static copy in index.html and
 * public/llms.txt.
 *
 * Each id maps to i18n keys in the `landing` namespace:
 *   screenshot 'planning'  →  shotPlanning (caption and alt text),
 *                              file public/landing/shots/planning.webp
 *   family 'organize'      →  catOrganizeTitle, catOrganizeText
 *   feature 'autoPlan'     →  fAutoPlanTitle, fAutoPlanText
 * Feature icons live in FeatureCatalog.jsx (FEATURE_ICONS).
 */

/** Screenshots, in display order. */
export const SHOT_IDS = [
  'planning', 'subjects', 'syntheses', 'study', 'flashcards', 'repetition',
  'todo', 'stats', 'exams', 'progress', 'reserve',
];

/** The eight families and their features, in reading order. */
export const FEATURE_FAMILIES = [
  { id: 'organize', features: ['planner', 'autoPlan', 'calendars', 'templates', 'todo', 'exams', 'grades'] },
  { id: 'focus', features: ['timer', 'sounds', 'immersive', 'follow'] },
  { id: 'memorize', features: ['cards', 'aiCards', 'pdfCards', 'mcq', 'spaced', 'revCount', 'community'] },
  { id: 'understand', features: ['syntheses', 'confidence', 'docs', 'library'] },
  { id: 'track', features: ['progress', 'stats', 'readiness', 'journal'] },
  { id: 'together', features: ['groups', 'groupShare', 'liveQuiz', 'groupFocus', 'friends', 'leaderboard'] },
  { id: 'reserve', features: ['xp', 'quests', 'bamboo', 'house', 'decor', 'pets', 'visits', 'species'] },
  { id: 'customize', features: ['themes', 'fonts', 'languages', 'notifications', 'install', 'privacy', 'guide'] },
];

/** How many features the catalogue lists. */
export const FEATURE_COUNT = FEATURE_FAMILIES.reduce((n, family) => n + family.features.length, 0);

/** 'autoPlan' → 'AutoPlan', to build i18n keys. */
export const keyPart = id => id[0].toUpperCase() + id.slice(1);
