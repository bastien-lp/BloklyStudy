/**
 * The privacy policy's version, and the addresses of the legal pages.
 * --------------------------------------------------------------------------
 * The pages are plain HTML files, readable without an account and without
 * JavaScript: scripts/build-legal-pages.mjs writes them into public/ from
 * src/legal/content/{lang}.js at every build.
 *
 * POLICY_VERSION is what each account's acceptance is recorded against
 * (src/lib/consent.js). RAISE IT when the policy changes in a way that matters
 * to users (new data, new purpose, new recipient, longer retention): everyone is
 * then asked to accept again at their next visit. For a typo, leave it.
 *
 * This module imports nothing: Node reads it as well as the app.
 */

/** The date the current text was published, YYYY-MM-DD. */
export const POLICY_VERSION = '2026-12-15';

/** The age of digital consent in Belgium (law of 30 July 2018, article 7). */
export const MIN_AGE = 13;

/** Months a report is kept once it has been dealt with (src/lib/reports.js). */
export const REPORT_RETENTION_MONTHS = 12;

export const LEGAL_LANGS = ['fr', 'en', 'es', 'de'];

/** Folder of each page, by language: https://bloklystudy.app/{folder}/ */
export const LEGAL_PATHS = {
  privacy: { fr: 'confidentialite', en: 'privacy', es: 'privacidad', de: 'datenschutz' },
  notice: { fr: 'mentions-legales', en: 'legal-notice', es: 'aviso-legal', de: 'impressum' },
};
