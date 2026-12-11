/**
 * The shop's aisle icons (lucide), shared by the shelves and the item sheet.
 * Kept out of the component files so those export components only (React
 * Fast Refresh needs that split). Labels come from i18n: `shopCats.<id>`.
 */

import {
  LayoutGrid, Armchair, Bath, WashingMachine, LampCeiling, CookingPot, Croissant, Grid2x2, Frame, Shapes, Leaf,
  BrushCleaning, Guitar, Trees, PawPrint, Music, Dumbbell, PlugZap,
} from 'lucide-react';

export const AISLE_ICONS = {
  all: LayoutGrid,
  furniture: Armchair,
  bath: Bath,
  appliances: WashingMachine,
  fixtures: PlugZap,
  lighting: LampCeiling,
  kitchenware: CookingPot,
  food: Croissant,
  windows: Grid2x2,
  paintings: Frame,
  decor: Shapes,
  plants: Leaf,
  garden: Trees,
  household: BrushCleaning,
  hobbies: Guitar,
  music: Music,
  sport: Dumbbell,
  pets: PawPrint,
};

/**
 * Lower-case, accents and soft hyphens removed, for search: "Étagère" and
 * "etagere" match, and so do the long German names that carry soft hyphens
 * (U+00AD, so they break at a syllable on a narrow price tag).
 */
export function fold(text) {
  return String(text).normalize('NFD').replace(/\p{Diacritic}|\u00AD/gu, '').toLowerCase();
}
