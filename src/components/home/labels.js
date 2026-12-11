/**
 * Names shown for the rooms of the house.
 * --------------------------------------------------------------------------
 * A room's name is its kind's (`homeScene.kind.<kind>`); when the house has
 * several rooms of the same kind they are numbered from the ground floor up
 * and left to right ("Bedroom 1", "Bedroom 2"). Pure: `t` comes from the
 * caller's useTranslation().
 */

/** id → displayed name, for every room of the house. */
export function moduleLabels(house, t) {
  const total = {};
  for (const m of house.modules) total[m.kind] = (total[m.kind] || 0) + 1;
  const seen = {};
  const out = {};
  const ordered = [...house.modules].sort((a, b) => a.floor - b.floor || a.order - b.order);
  for (const m of ordered) {
    seen[m.kind] = (seen[m.kind] || 0) + 1;
    const base = t(`homeScene.kind.${m.kind}`);
    out[m.id] = total[m.kind] > 1 ? `${base} ${seen[m.kind]}` : base;
  }
  return out;
}

/** The name of a floor: ground floor, 1st floor, 2nd floor. */
export function floorLabel(floor, t) {
  return t(`homeScene.floor${Math.min(2, Math.max(0, floor))}`);
}
