/**
 * GardenObjects — what stands outdoors: the objects and trees a student
 * placed, and the bamboo.
 * --------------------------------------------------------------------------
 * HTML in the scene's world layer, positioned in world units, so the objects
 * stack (the student's `z` from the arrows, then the depth: further back =
 * drawn first; gardenPlace.js gardenStackZ) and can be dragged. The layer
 * is its own stacking context (`isolation`): that order stays inside it,
 * so the scene's layers keep theirs — a terrace's glass railing, drawn
 * after the objects standing on the terrace, stays in front of them. The
 * scene draws it three times (HouseScene): the objects sent behind the
 * house, before the house (seen through its windows); those standing on a
 * terrace, before the railings; those on the ground and the flat roofs,
 * above the house, with the bamboo — an object on the front strip stands in
 * front of the house.
 *
 * Each object is its picture: a garden object or tree at its garden size,
 * any other shop item at the house's scale (lib/house/outdoor.js), resized
 * by its `scale` and turned by its `rot` (the handles, like furniture); a
 * shop item's width is known once its picture has loaded, and the layer
 * draws again then. A pet is its animated sprite (PetSprite), always alive,
 * wandering around its spot (gardenRoam) and never turned. Where an object
 * is drawn is lib/house/gardenPlace.js: anywhere along the ground, in front
 * of the house where the house stands, hung on the fence, on a terrace or
 * on a flat roof. With `veil`, a veil of the night's blue cut to the
 * picture's shape (a CSS mask of the same picture) darkens it like the rest
 * of the outdoors; the lights glow (LightingLayer).
 *
 * While `editable` (the garden in Décorer), an object follows the finger
 * anywhere in the scene — onto a terrace or a roof too — and is saved when
 * released (the spot it is drawn at); a tap selects it (the page draws its
 * handles). A pet is caught by its sprite: a tap stops it where it is and
 * keeps that spot. The bamboo never moves. The object being dragged stays in
 * the layer it started in until it is dropped.
 *
 * Props: { layout, items, fence, veil, plant (the BambooStalk element, or
 *          null), editable, selectedUid, preview ({ uid, patch } a handle
 *          being moved), night, onSelect(uid), onMove(uid, { x, y, on }),
 *          onDragChange(uid | null), children (drawn among the objects, by
 *          depth: the harvesting panda) }
 */

import { memo, useCallback, useRef, useState } from 'react';
import { gardenItemPlace, gardenSpotAt, gardenRoam, gardenStackZ } from '../../lib/house/gardenPlace';
import { outdoorSpec } from '../../lib/house/outdoor';
import { learnPicture, pictureInfo } from '../../lib/house/furniture';
import { NIGHT_INK, NIGHT_MIX } from '../../lib/house/dayLight';
import { PET_ATLASES } from '../../lib/house/pets';
import ObjectFx from './ObjectFx';
import PetSprite from './PetSprite';

/** Added to the z-index of the object being dragged: above everything in its layer. */
const DRAG_LIFT = 50000000;

/** A garden object's picture, darkened at night by a veil cut to its own shape. */
function Picture({ src, night, hidden = false, onLearn }) {
  const veil = hidden ? 0 : night * NIGHT_MIX;
  return (
    <>
      <img src={src} alt="" draggable={false} decoding="async"
        onLoad={e => { if (!pictureInfo(src) && learnPicture(src, e.currentTarget)) onLearn?.(); }}
        style={{ width: '100%', height: '100%', display: 'block', userSelect: 'none', WebkitUserSelect: 'none', pointerEvents: 'none',
          visibility: hidden ? 'hidden' : 'visible' }} />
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

/** A living pet on its feet, wandering around its spot (world units → atlas pixels). */
function OutdoorPet({ pet, at, roam, veil, paused, hit, onTrack }) {
  const atlas = PET_ATLASES[pet];
  const unit = at.h / atlas.stand;
  const track = useCallback(get => onTrack?.(() => get() * unit), [onTrack, unit]);
  return (
    <div style={{ position: 'absolute', left: '50%', top: '100%', width: 0, height: 0 }}>
      <PetSprite pet={pet} k={`${unit}px`} roam={[roam[0] / unit, roam[1] / unit]}
        veil={veil} paused={paused} hit={hit} track={track} />
    </div>
  );
}

function GardenObjects({
  layout, items, fence = 'none', veil = true, plant = null, editable, selectedUid, preview = null, night,
  onSelect, onMove, onDragChange, children = null,
}) {
  const [drag, setDrag] = useState(null);   // { uid, x, y, on } the stored spot while an object is dragged
  // bumped when a shop item's picture is first known: its width is drawn from it
  const [, setLearnt] = useState(0);
  const learnt = () => setLearnt(n => n + 1);
  const start = useRef(null);
  const boxRef = useRef(null);
  // where each pet is now: uid → () => world units from its spot
  const pets = useRef(new Map());
  const onTrack = useCallback((uid, get) => pets.current.set(uid, get), []);
  const { world } = layout;

  function down(e, item, at) {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    // screen pixels per world unit, from the layer's drawn width
    const k = boxRef.current.getBoundingClientRect().width / world.w;
    // a pet is caught where it has walked to
    const away = outdoorSpec(item.kind)?.pet ? (pets.current.get(item.uid)?.() || 0) : 0;
    const caught = Math.abs(away) > 2 ? gardenSpotAt(item, at.x + away, at.y, layout, fence) : null;
    start.current = { uid: item.uid, item, px: e.clientX, py: e.clientY, x: at.x + away, y: at.y, k, caught, moved: false };
  }
  function move(e) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.px;
    const dy = e.clientY - s.py;
    if (!s.moved && Math.hypot(dx, dy) < 6) return;
    if (!s.moved) onDragChange?.(s.uid);
    s.moved = true;
    // kept on the gesture too: a quick drop can come before the next render
    s.spot = gardenSpotAt(s.item, s.x + dx / s.k, s.y + dy / s.k, layout, fence);
    setDrag({ uid: s.uid, ...s.spot });
  }
  function up() {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) {
      if (s.caught) onMove?.(s.uid, s.caught);
      onSelect?.(s.uid);
      return;
    }
    onDragChange?.(null);
    setDrag(null);
    if (s.spot) onMove?.(s.uid, { x: s.spot.x, y: s.spot.y, on: s.spot.on });
  }

  const bamboo = layout.garden.bamboo;

  return (
    <div ref={boxRef} style={{
      position: 'absolute', left: 0, top: 0, width: world.w, height: world.h, pointerEvents: 'none', isolation: 'isolate',
    }}>
      {plant && (
        // The bamboo stands among the objects, by depth.
        <div data-bamboo-anchor data-tour="tour-home-garden" style={{
          position: 'absolute', left: bamboo.x - 110, top: bamboo.y - 462,
          width: 220, height: 480, zIndex: Math.round(bamboo.y) + 10,
        }}>
          {plant}
        </div>
      )}

      {items.map(raw => {
        const spec = outdoorSpec(raw.kind);
        if (!spec) return null;
        let item = preview?.uid === raw.uid ? { ...raw, ...preview.patch } : raw;
        if (drag?.uid === raw.uid) item = { ...item, ...drag };
        const at = gardenItemPlace(item, layout, fence);
        const dragging = drag?.uid === raw.uid;
        const selected = editable && selectedUid === raw.uid;
        const pet = spec.pet && PET_ATLASES[spec.pet] ? spec.pet : null;
        return (
          <div key={raw.uid}
            onPointerDown={e => down(e, item, at)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            style={{
              position: 'absolute', left: at.x - at.w / 2, top: at.y - at.h - at.lift,
              width: at.w, height: at.h,
              // the arrows' order, then the depth (hung on the fence: furthest back)
              zIndex: gardenStackZ(item, at) + (dragging ? DRAG_LIFT : 0),
              // a pet is caught by its sprite, wherever it has walked to
              pointerEvents: editable && !pet ? 'auto' : 'none', touchAction: 'none', cursor: editable ? 'grab' : 'default',
              transform: !pet && item.rot ? `rotate(${item.rot}deg)` : undefined,
            }}>
            <Picture src={spec.src} night={veil ? night : 0} hidden={!!pet} onLearn={learnt} />
            {/* the disco balls and the fireworks twinkle, the smoke machine smokes */}
            <ObjectFx itemId={raw.kind} dim={veil ? night * NIGHT_MIX : 0} />
            {pet && (
              // a new spot (dropped, or caught by a tap) starts the pet there afresh
              <OutdoorPet key={`${item.x},${item.y},${item.on || ''}`} pet={pet} at={at}
                roam={gardenRoam(item, at, layout)} veil={veil ? night * NIGHT_MIX : 0}
                paused={selected || dragging} hit={!!editable} onTrack={get => onTrack(raw.uid, get)} />
            )}
          </div>
        );
      })}
      {children}
    </div>
  );
}

export default memo(GardenObjects);
