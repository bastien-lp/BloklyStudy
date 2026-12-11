/**
 * LightingLayer — what lies in front of the furniture: terrace railings and
 * the light of the evening.
 * --------------------------------------------------------------------------
 * SVG group in world units, drawn above the furniture and the garden objects,
 * never catching a pointer. By day it only holds the terraces' glass
 * railings. As night falls (lib/house/dayLight.js, `night` 0 → 1) each room
 * darkens — less when a lamp lights it — then warm radial glows are laid on
 * top: every lamp placed in the room (catalogue items with `glow: true`, the
 * ceiling lights included, lit from their shade) and the garden's lights
 * (materials.js, GARDEN_ITEM_SPECS with `glow`: lamp posts, lanterns, the
 * fire pit), lit where their flame or bulb is.
 * A room has no built-in light: its night light is the lamps the student
 * placed. No filter, no blend mode:
 * plain translucent shapes, cheap on a tablet.
 *
 * Props: { layout, house, night, glowId, band }
 *   glowId  id of the warm radial gradient (RoomModule's SceneDefs)
 *   band    the garden's object band in world units (GardenObjects)
 */

import { memo } from 'react';
import { itemById } from '../../lib/houseCatalog';
import { furnitureRect } from '../../lib/house/furniture';
import { GARDEN_ITEM_SIZE, GARDEN_ITEM_SPECS, gardenItemSpot } from '../../lib/house/materials';
import { RoomFront } from './RoomModule';

const SHADE = '#0F1533';

function LightingLayer({ layout, house, night, glowId, band }) {
  const lastIds = new Set(layout.floors.map(f => layout.modules.filter(m => m.floor === f.index).at(-1)?.id));
  const dark = night > 0.02;
  const lights = house.garden.items.filter(it => GARDEN_ITEM_SPECS[it.kind]?.glow != null);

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
        return (
          <g key={`n-${box.id}`}>
            {/* half of every hour is night: a room stays readable without a lamp */}
            <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={SHADE} opacity={night * (lit ? 0.26 : 0.42)} />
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

      {dark && lights.map(it => {
        const at = gardenItemSpot(it, band, house.garden.fence);
        const size = GARDEN_ITEM_SIZE[it.kind];
        const cx = band.x + (at.x / 100) * band.w;
        // from the object's base, up to its light (glow: share of its height from the top)
        const cy = band.y + (at.y / 100) * band.h - at.lift - size.h * (1 - GARDEN_ITEM_SPECS[it.kind].glow);
        return <circle key={it.uid} cx={cx} cy={cy} r={Math.max(48, Math.min(90, size.h * 0.75))} fill={`url(#${glowId})`} opacity={night} />;
      })}
    </g>
  );
}

export default memo(LightingLayer);
