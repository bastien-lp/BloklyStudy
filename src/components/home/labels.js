/**
 * How the rooms of the house are referred to.
 * --------------------------------------------------------------------------
 * Rooms carry no name on screen (the owner removed room naming on
 * 2026-12-11): a room is just a room. Where a text is still needed — the
 * screen reader's list of places, the shop preview's description — a room
 * is described by where it stands: "Room 2 · Ground floor", "Terrace ·
 * First floor". The stored `kind` is left in the data, unused for display.
 * Pure: `t` comes from the caller's useTranslation().
 */

/** The name of a floor: ground floor, 1st floor, 2nd floor. */
export function floorLabel(floor, t) {
  return t(`homeScene.floor${Math.min(2, Math.max(0, floor))}`);
}

/** id → where the room stands, for every room of the house (numbered left to right on its floor). */
export function moduleLabels(house, t) {
  const out = {};
  const seen = {};
  const ordered = [...house.modules].sort((a, b) => a.floor - b.floor || a.order - b.order);
  for (const m of ordered) {
    const floor = floorLabel(m.floor, t);
    if (m.terrace) {
      out[m.id] = t('homeScene.terraceAt', { floor });
    } else {
      seen[m.floor] = (seen[m.floor] || 0) + 1;
      out[m.id] = t('homeScene.roomAt', { n: seen[m.floor], floor });
    }
  }
  return out;
}
