/**
 * GardenObjects — what stands in the garden: the bamboo and the objects and
 * trees a student placed.
 * --------------------------------------------------------------------------
 * HTML in the scene's world layer, over the garden's ground band, so the
 * objects stack by depth (further back = drawn first) and can be dragged.
 * Each object is its painted picture (materials.js, GARDEN_ITEM_SPECS); at
 * night a veil of the night's blue cut to the picture's shape (a CSS mask of
 * the same picture) darkens it like the rest of the outdoors, and the lights
 * glow (LightingLayer).
 *
 * Positions: x / y in % of the band (lib/house/houseModel.js, GardenItem);
 * `band` gives the band in world units. Every object has one size wherever it
 * stands (no growth towards the front) and stays whole inside the garden
 * (gardenItemSpot). An object hung on the fence (a wall fountain, a wall
 * lantern) sits half-way up it and only slides along it. While `editable`
 * (the garden's Decor tab), an object follows the finger, within the garden,
 * and is saved when released; a tap selects it. The bamboo never moves.
 *
 * Props: { band, bamboo, items, fence, editable, selectedUid, night,
 *          onSelect(uid), onMove(uid, x, y), plant (the BambooStalk element) }
 */

import { memo, useRef, useState } from 'react';
import { GARDEN_ITEM_SIZE, GARDEN_ITEM_SPECS, gardenItemSpot } from '../../lib/house/materials';
import { NIGHT_INK, NIGHT_MIX } from '../../lib/house/dayLight';

/** A garden object's picture, darkened at night by a veil cut to its own shape. */
function Picture({ src, night }) {
  const veil = night * NIGHT_MIX;
  return (
    <>
      <img src={src} alt="" draggable={false} decoding="async"
        style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none', WebkitUserSelect: 'none', pointerEvents: 'none' }} />
      {veil > 0 && (
        <span aria-hidden="true" style={{
          position: 'absolute', inset: 0, background: NIGHT_INK, opacity: veil, pointerEvents: 'none',
          WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`,
          WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
        }} />
      )}
    </>
  );
}

function GardenObjects({ band, bamboo, items, fence = 'none', editable, selectedUid, night, onSelect, onMove, plant }) {
  const [drag, setDrag] = useState(null);   // { uid, x, y } while an object is dragged
  const start = useRef(null);

  function down(e, item) {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    const at = gardenItemSpot(item, band, fence);
    start.current = { uid: item.uid, kind: item.kind, px: e.clientX, py: e.clientY, x: at.x, y: at.y, rect, moved: false };
  }
  function move(e) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.px;
    const dy = e.clientY - s.py;
    if (!s.moved && Math.hypot(dx, dy) < 6) return;
    s.moved = true;
    const at = gardenItemSpot({ kind: s.kind, x: s.x + (dx / s.rect.width) * 100, y: s.y + (dy / s.rect.height) * 100 }, band, fence);
    setDrag({ uid: s.uid, x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 });
  }
  function up() {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) { onSelect?.(s.uid); return; }
    setDrag(null);
    if (drag?.uid === s.uid) onMove?.(s.uid, drag.x, drag.y);
  }

  // The bamboo stands among the objects, by depth.
  const bambooY = ((bamboo.y - band.y) / band.h) * 100;

  return (
    <div style={{ position: 'absolute', left: band.x, top: band.y, width: band.w, height: band.h, pointerEvents: 'none' }}>
      <div data-bamboo-anchor data-tour="tour-home-garden" style={{
        position: 'absolute', left: `${((bamboo.x - band.x) / band.w) * 100}%`, top: `${bambooY}%`,
        width: 220, height: 480, marginLeft: -110, marginTop: -462, zIndex: Math.round(bambooY) + 10,
      }}>
        {plant}
      </div>

      {items.map(raw => {
        const spec = GARDEN_ITEM_SPECS[raw.kind];
        if (!spec) return null;
        const item = drag?.uid === raw.uid ? { ...raw, x: drag.x, y: drag.y } : raw;
        const size = GARDEN_ITEM_SIZE[item.kind];
        const at = gardenItemSpot(item, band, fence);
        const selected = editable && selectedUid === item.uid;
        return (
          <div key={item.uid}
            onPointerDown={e => down(e, item)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            style={{
              position: 'absolute', left: `${at.x}%`, top: `${at.y}%`,
              width: size.w, height: size.h,
              marginLeft: -size.w / 2, marginTop: -size.h - at.lift,
              // hung on the fence: behind everything standing on the grass
              zIndex: at.hung ? 5 : Math.round(at.y) + 10,
              pointerEvents: editable ? 'auto' : 'none', touchAction: 'none', cursor: editable ? 'grab' : 'default',
              outline: selected ? '3px dashed rgba(255,255,255,.9)' : 'none', outlineOffset: 6, borderRadius: 8,
            }}>
            <Picture src={spec.src} night={night} />
          </div>
        );
      })}
    </div>
  );
}

export default memo(GardenObjects);
