/**
 * outdoor — what a thing looks like when it stands outdoors.
 * --------------------------------------------------------------------------
 * Since 2026-12-11 anything the shop sells can be set down outdoors (the
 * garden, a terrace, a flat roof), not only the garden's own objects and
 * trees. This is the one place that says how big each kind is drawn there
 * and how it behaves, so the scene (GardenObjects), its glows (LightingLayer)
 * and the drag (gardenPlace.js) agree:
 *   - a garden object or tree (materials.js GARDEN_ITEM_SPECS): its painted
 *     picture at its garden size, exactly as before;
 *   - any other shop item: its picture at the house's one scale, from its
 *     real height (furniture.js drawnHeight), so a chair outdoors is the size
 *     of the same chair indoors. Its width comes from the picture's
 *     proportions once it has loaded (pictureInfo); before that it counts
 *     as square, and GardenObjects draws again when the picture arrives.
 *     What goes on a wall or hangs from a ceiling hangs on the fence;
 *     lights glow at night from a third of their height.
 */

import { GARDEN_ITEM_SPECS } from './materials';
import { itemById } from '../houseCatalog';
import { drawnHeight, pictureInfo } from './furniture';

/** Where the light of a shop lamp set down outdoors is: share of its height, from the top. */
const ITEM_GLOW = 0.3;

/**
 * How a kind is drawn outdoors, or null for a kind the scene does not know.
 * @param {string} kind  a garden kind or a shop item id
 * @returns {{src: string, w: number, h: number, mount: 'fence'|null, glow: number|null, pet: string|null}|null}
 *   w, h: drawn size, world units; glow: where its light is (share of its
 *   height from the top), null when it is not a light; pet: its animated
 *   sprite (lib/house/pets.js), null for a still object.
 */
export function outdoorSpec(kind) {
  const g = GARDEN_ITEM_SPECS[kind];
  if (g) {
    return {
      src: g.src, w: Math.round((g.height * g.w) / g.h), h: g.height,
      mount: g.mount || null, glow: g.glow ?? null, pet: null,
    };
  }
  const item = itemById(kind);
  if (!item) return null;
  const h = drawnHeight(item.h);
  const aspect = pictureInfo(item.image)?.aspect ?? 1;
  return {
    src: item.image, w: h * aspect, h,
    mount: item.type === 'mur' || item.type === 'plafond' ? 'fence' : null,
    glow: item.glow ? ITEM_GLOW : null,
    pet: item.pet || null,
  };
}
