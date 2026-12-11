/**
 * LightingLayer — what lies in front of the furniture: terrace railings and
 * the light of the evening.
 * --------------------------------------------------------------------------
 * SVG group in world units, drawn above the furniture and the garden objects
 * standing on terraces, never catching a pointer. By day it only holds the
 * terraces' glass railings. As night falls (lib/house/dayLight.js, `night`
 * 0 → 1) each room darkens — less when a lamp lights it; a terrace only on
 * its floor, the sky above it stays the sky's — then warm radial
 * glows are laid on top: every lamp placed in the room (catalogue items with
 * `glow: true`, the ceiling lights included, lit from their shade) and the
 * garden's lights standing on a terrace.
 * The garden's lights on the ground glow from GardenGlows, a second layer
 * drawn above the objects of the ground (HouseScene): those stand in front
 * of the house and must not be shaded with its rooms.
 * Outdoor lights: lib/house/outdoor.js, a spec with `glow` (lamp posts,
 * lanterns, the fire pit), lit where their flame or bulb is.
 * A room has no built-in light: its night light is the lamps the student
 * placed. No filter, no blend mode:
 * plain translucent shapes, cheap on a tablet.
 *
 * Props: { layout, house, night, glowId }
 *   glowId  id of the warm radial gradient (RoomModule's SceneDefs)
 */

import { memo } from 'react';
import { itemById } from '../../lib/houseCatalog';
import { furnitureRect } from '../../lib/house/furniture';
import { outdoorSpec } from '../../lib/house/outdoor';
import { gardenItemPlace } from '../../lib/house/gardenPlace';
import { FLOOR_BACK } from '../../lib/house/houseLayout';
import { RoomFront } from './RoomModule';

const SHADE = '#0F1533';

/**
 * The glows of the garden's lights among `items`, at night.
 * Each one from the object's base up to its light (glow: share of its height from the top).
 */
function gardenGlows(items, layout, fence, night, glowId) {
  return items.filter(it => outdoorSpec(it.kind)?.glow != null).map(it => {
    const at = gardenItemPlace(it, layout, fence);
    const cy = at.y - at.lift - at.h * (1 - outdoorSpec(it.kind).glow);
    return <circle key={it.uid} cx={at.x} cy={cy} r={Math.max(48, Math.min(90, at.h * 0.75))} fill={`url(#${glowId})`} opacity={night} />;
  });
}

/** The glows of the garden's lights standing on the ground (see the header). Props: { layout, items, fence, night, glowId } */
export const GardenGlows = memo(function GardenGlows({ layout, items, fence, night, glowId }) {
  if (night <= 0.02) return null;
  return <g style={{ pointerEvents: 'none' }}>{gardenGlows(items, layout, fence, night, glowId)}</g>;
});

function LightingLayer({ layout, house, night, glowId }) {
  const lastIds = new Set(layout.floors.map(f => layout.modules.filter(m => m.floor === f.index).at(-1)?.id));
  const dark = night > 0.02;
  const terraceIds = new Set(layout.modules.filter(m => m.module.terrace).map(m => m.id));
  const onTerraces = house.garden.items.filter(it => terraceIds.has(it.on));

  return (
    <g style={{ pointerEvents: 'none' }}>
      {layout.modules.map(box => (
        <RoomFront key={`f-${box.id}`} box={box} module={box.module} isLast={lastIds.has(box.id)} />
      ))}

      {dark && layout.modules.map(box => {
        const { module } = box;
        const lamps = module.placedItems
          .map(p => ({ p, item: itemById(p.itemId) }))
          .filter(({ item }) => item?.glow);
        const lit = lamps.length > 0;
        // A terrace is open to the sky: only its floor is shaded (what stands
        // on it has its own veil, like the garden), so no darker box shows
        // against the sky above it.
        const top = module.terrace ? box.y + box.h * FLOOR_BACK : box.y;
        return (
          <g key={`n-${box.id}`}>
            {/* half of every hour is night: a room stays readable without a lamp */}
            <rect x={box.x} y={top} width={box.w} height={box.y + box.h - top} fill={SHADE} opacity={night * (lit ? 0.26 : 0.42)} />
            {lamps.map(({ p, item }) => {
              const at = furnitureRect(p, item, box.w, box.h);
              // the light: a pendant's shade hangs low in its picture, a lamp's bulb sits high
              const lift = item.type === 'plafond' ? -0.25 : 0.22;
              return (
                <circle key={p.uid} cx={box.x + (at.x / 100) * box.w} cy={box.y + (at.y / 100) * box.h - at.side * lift}
                  r={Math.max(60, at.side * 1.3)} fill={`url(#${glowId})`} opacity={night} />
              );
            })}
          </g>
        );
      })}

      {dark && gardenGlows(onTerraces, layout, house.garden.fence, night, glowId)}
    </g>
  );
}

export default memo(LightingLayer);
