/**
 * The shop's aisle icons (lucide), shared by the shelves and the item sheet.
 * Kept out of the component files so those export components only (React
 * Fast Refresh needs that split). Labels come from i18n: `shopCats.<id>`.
 */

import { LayoutGrid, Armchair, WashingMachine, LampCeiling, CookingPot, Frame, Shapes, Leaf, Guitar } from 'lucide-react';

export const AISLE_ICONS = {
  all: LayoutGrid,
  furniture: Armchair,
  appliances: WashingMachine,
  lighting: LampCeiling,
  kitchenware: CookingPot,
  paintings: Frame,
  decor: Shapes,
  plants: Leaf,
  hobbies: Guitar,
};

/**
 * Lower-case, accents and soft hyphens removed, for search: "Étagère" and
 * "etagere" match, and so do the long German names that carry soft hyphens
 * (U+00AD, so they break at a syllable on a narrow price tag).
 */
export function fold(text) {
  return String(text).normalize('NFD').replace(/\p{Diacritic}|\u00AD/gu, '').toLowerCase();
}
