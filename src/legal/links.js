/**
 * Links from the app to the legal pages (static files, see ./policy.js).
 * They open in a new tab: the visitor keeps the form they were filling in.
 */

import { asset } from '../lib/assets';
import { LEGAL_PATHS } from './policy';

/**
 * @param {'privacy'|'notice'} page
 * @param {string} lang  the app's language; French when the page has none
 */
export function legalHref(page, lang) {
  const folder = LEGAL_PATHS[page][lang] || LEGAL_PATHS[page].fr;
  // Vite's dev server answers a folder with the app: name the file there.
  return asset(`${folder}/${import.meta.env.DEV ? 'index.html' : ''}`);
}

/** Props of every link to a legal page. */
export const legalLink = (page, lang) => ({ href: legalHref(page, lang), target: '_blank', rel: 'noopener' });
