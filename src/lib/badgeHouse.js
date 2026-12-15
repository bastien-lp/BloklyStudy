/**
 * badgeHouse — the few numbers the badges read off a house (lib/badgeFacts).
 * Pure. Apart from the other facts because it needs the whole shop catalogue:
 * components/BadgeWatcher loads it on its own, after the app has opened.
 */

import { SHOP_CATALOG } from './houseCatalog';
import { ownedCopies, readHouse } from './house/houseModel';

/** @param {object} reserve  users/{uid}/data/reserve */
export function houseFacts(reserve = {}) {
  const { house } = readHouse(reserve);
  const rooms = house.modules.filter(m => !m.terrace);
  // Garden objects are owned in the shed and outdoors, the rest by purchases.
  const owned = SHOP_CATALOG.filter(item => ownedCopies(house, reserve.purchasedCounts, item.id) > 0);
  return {
    rooms: rooms.length,
    floors: new Set(rooms.map(m => m.floor)).size, // a terrace alone is not a storey
    outdoors: house.garden.items.length,
    collected: owned.length,
    pets: owned.filter(item => item.pet).length,
    petsTotal: SHOP_CATALOG.filter(item => item.pet).length,
  };
}
