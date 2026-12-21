/**
 * FurnitureLayer — the furniture of one room.
 * --------------------------------------------------------------------------
 * HTML over the room's drawing, in the scene's world layer or in the shop's
 * preview: a box with the room's size (container queries), each object an
 * image of SHOP_CATALOG placed at x / y % of the room and sized in `cqw`
 * (lib/house/furniture.js, furnitureRect), so the same component works at
 * any scale and with any art style. One scale for the whole room (nothing
 * grows towards the front), no drop shadow, and every picture stays whole
 * inside the room: it never slips behind a wall, yet its visible outline can
 * touch one. What a picture looks like is learnt when it loads, then cached.
 * Stacking (furnitureZ): the windows at the back, the pets in front, the
 * rest between; the arrows order the objects within their layer.
 *
 * Editable (Decorate mode): an object follows the finger or the mouse, within
 * the room, and is saved when released; a tap selects it (the page draws its
 * handles); a locked object can be selected but does not move.
 *
 * A pet (catalogue `pet`) is its animated sprite (PetSprite), always alive:
 * it wanders along its whole floor (`span`, from one end of the floor to the
 * other, through the other rooms), or only within its room while that room
 * is decorated. There, the sprite itself is what a finger catches: a tap
 * stops it where it is and keeps that spot (saved), so its handles frame it;
 * while selected or carried it stands still.
 *
 * On a terrace (`night` > 0), every object is darkened at night by a veil
 * cut to its picture, like the garden's (the room's shade only covers the
 * terrace's floor: LightingLayer).
 *
 * Some objects are alive (ObjectFx): the disco balls and the fireworks
 * twinkle over their own picture, the smoke machine's fog spreads through its
 * room, in front of the objects, and stops at the walls.
 *
 * Props: { box: {x, y, w, h} (world units, or null to fill the parent),
 *          items, editable, selectedUid, preview: {uid, patch} | null,
 *          spanLo, spanHi (the floor, world units from the room's left;
 *          default: the room), night (terraces), extra (an element drawn on
 *          top, the shop's candidate), onSelect(uid), onMove(uid, x, y),
 *          onDragChange(uid | null) }
 */

import { memo, useCallback, useRef, useState } from 'react';
import { itemById } from '../../lib/houseCatalog';
import { FOG_Z, furnitureRect, furnitureZ, learnPicture, pictureInfo } from '../../lib/house/furniture';
import { moduleWidthPx, ROOM_H } from '../../lib/house/houseLayout';
import { NIGHT_INK, NIGHT_MIX } from '../../lib/house/dayLight';
import { OBJECT_FX } from '../../lib/house/objectFx';
import { PET_ATLASES } from '../../lib/house/pets';
import ObjectFx from './ObjectFx';
import PetSprite from './PetSprite';

/**
 * A pet on its feet, its sprite scaled to its still picture, free to wander
 * within [lo, hi] (world units from the room's left). `onTrack(getter)` gets
 * where it is now, in world units from its spot.
 */
function PetInRoom({ item, rect, range, paused, hit, veil, onTrack }) {
  const atlas = PET_ATLASES[item.pet] || PET_ATLASES.panda;
  const info = pictureInfo(item.image);
  const aspect = info?.aspect ?? 1;
  const bounds = info?.bounds ?? { t: 0, b: 1 };
  // the still picture's visible part, in units of the box's side
  const ph = Math.min(1, 1 / aspect);
  const visible = Math.max(0.05, (bounds.b - bounds.t) * ph);
  const feet = 0.5 - ph / 2 + bounds.b * ph;
  // world units per atlas pixel, and where the pet may go (from its spot)
  const unit = (rect.side * visible) / atlas.stand;
  const half = rect.side * visible * 0.35;
  const cx = rect.cx;
  const lo = Math.min(0, range[0] + half - cx);
  const hi = Math.max(0, range[1] - half - cx);
  const track = useCallback(get => onTrack?.(() => get() * unit), [onTrack, unit]);
  return (
    <div style={{ position: 'absolute', left: '50%', top: `${feet * 100}%`, width: 0, height: 0 }}>
      <PetSprite pet={item.pet} k={`${(rect.sidePct * visible) / atlas.stand}cqw`} roam={[lo / unit, hi / unit]}
        paused={paused} hit={hit} veil={veil} track={track} />
    </div>
  );
}

/** A picture's night veil: the night's blue, cut to the picture (shown whole, `contain`). */
function Veil({ src, amount }) {
  if (!(amount > 0)) return null;
  return (
    <span aria-hidden="true" style={{
      position: 'absolute', inset: 0, background: NIGHT_INK, opacity: amount, pointerEvents: 'none',
      WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`,
      WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskPosition: 'center', maskPosition: 'center',
      WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
    }} />
  );
}

function FurnitureItem({
  placed, item, roomW, roomH, editable, dragging, selected, span, veil, onDown, onMove, onUp, onTrack,
}) {
  // Re-render once the picture is known: its outline sets the room's limits.
  const [, setKnown] = useState(() => pictureInfo(item.image) != null);
  const rect = furnitureRect(placed, item, roomW, roomH);
  const pet = !!item.pet;
  const fx = OBJECT_FX[item.id]?.kind;
  const frame = {
    position: 'absolute', left: `${rect.x}%`, top: `${rect.y}%`,
    width: `${rect.sidePct}cqw`, height: `${rect.sidePct}cqw`,
    // a pet stays on its feet (it walks along the floor), whatever its `rot`
    transform: `translate(-50%, -50%) rotate(${pet ? 0 : placed.rot || 0}deg)${dragging ? ' scale(1.06)' : ''}`,
    transition: dragging ? 'none' : 'transform .18s ease-out',
  };
  return (
    <>
    <div
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      style={{
        ...frame,
        // the room's layers (windows, objects, pets); the one dragged above all
        zIndex: furnitureZ(placed, item) + (dragging ? 1000000 : 0),
        // a pet is caught by its sprite, wherever it has walked to
        pointerEvents: editable && !pet ? 'auto' : 'none', touchAction: 'none',
        cursor: editable ? (placed.locked ? 'pointer' : 'grab') : 'default',
      }}>
      <img src={item.image} alt="" draggable={false} decoding="async"
        onLoad={e => {
          learnPicture(item.image, e.currentTarget);
          setKnown(true);
        }}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block',
          userSelect: 'none', WebkitUserSelect: 'none', pointerEvents: 'none',
          // a pet: the picture is only loaded, to learn its size
          visibility: pet ? 'hidden' : 'visible' }} />
      {!pet && <Veil src={item.image} amount={veil} />}
      {fx === 'twinkle' && <ObjectFx itemId={item.id} contain dim={veil} />}
      {pet && (
        // a new spot (dropped, or caught by a tap) starts the pet there afresh
        <PetInRoom key={`${placed.x},${placed.y}`} item={item} rect={{ ...rect, cx: (rect.x / 100) * roomW }}
          range={editable ? [0, roomW] : span} paused={selected || dragging} hit={editable}
          veil={veil} onTrack={onTrack} />
      )}
    </div>
    {fx === 'fog' && (
      // the room's box, which the fog does not leave, with the machine's own inside
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: FOG_Z }}>
        <div style={frame}><ObjectFx itemId={item.id} contain dim={veil} /></div>
      </div>
    )}
    </>
  );
}

function FurnitureLayer({
  box, roomWidth, items, editable = false, selectedUid = null, preview = null,
  spanLo = null, spanHi = null, night = 0, extra = null, onSelect, onMove, onDragChange,
}) {
  const [drag, setDrag] = useState(null);   // { uid, x, y } while an object follows the pointer
  const start = useRef(null);
  // where each pet is now: uid → () => world units from its spot
  const pets = useRef(new Map());
  const onTrack = useCallback((uid, get) => pets.current.set(uid, get), []);
  const roomW = box ? box.w : moduleWidthPx(roomWidth || 'M');
  const roomH = box ? box.h : ROOM_H;
  const span = [spanLo ?? 0, spanHi ?? roomW];
  const veil = night * NIGHT_MIX;

  function down(e, p, item) {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    // The drag starts from where the object is drawn (inside the room); a
    // pet from where it has walked to.
    const away = item.pet ? (pets.current.get(p.uid)?.() || 0) : 0;
    const from = away ? { ...p, x: p.x + (away / roomW) * 100 } : p;
    const at = furnitureRect(from, item, roomW, roomH);
    const caught = item.pet && Math.abs(at.x - furnitureRect(p, item, roomW, roomH).x) > 0.3
      ? { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 } : null;
    start.current = { uid: p.uid, p, item, px: e.clientX, py: e.clientY, x: at.x, y: at.y, rect, caught, locked: !!p.locked, moved: false };
  }
  function move(e) {
    const s = start.current;
    if (!s || s.locked) return;
    const dx = e.clientX - s.px;
    const dy = e.clientY - s.py;
    if (!s.moved && Math.hypot(dx, dy) < 6) return;
    if (!s.moved) onDragChange?.(s.uid);
    s.moved = true;
    // Kept inside the room: the spot is the one the object is drawn at.
    const at = furnitureRect({
      ...s.p,
      x: s.x + (dx / s.rect.width) * 100,
      y: s.y + (dy / s.rect.height) * 100,
    }, s.item, roomW, roomH);
    // kept on the gesture too: a quick drop can come before the next render
    s.spot = { x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 };
    setDrag({ uid: s.uid, ...s.spot });
  }
  function up() {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) {
      // a pet caught away from its spot stays where it was caught
      if (s.caught) onMove?.(s.uid, s.caught.x, s.caught.y);
      onSelect?.(s.uid);
      return;
    }
    onDragChange?.(null);
    setDrag(null);
    if (s.spot) onMove?.(s.uid, s.spot.x, s.spot.y);
  }

  const list = [...items].sort((a, b) => a.y - b.y);
  return (
    <div style={{
      position: 'absolute',
      ...(box ? { left: box.x, top: box.y, width: box.w, height: box.h } : { inset: 0 }),
      containerType: 'inline-size',
      pointerEvents: editable ? 'auto' : 'none',
    }}>
      {list.map(raw => {
        const item = itemById(raw.itemId);
        if (!item) return null;
        let p = preview?.uid === raw.uid ? { ...raw, ...preview.patch } : raw;
        if (drag?.uid === raw.uid) p = { ...p, x: drag.x, y: drag.y };
        return (
          <FurnitureItem key={raw.uid} placed={p} item={item} roomW={roomW} roomH={roomH} editable={editable}
            dragging={drag?.uid === raw.uid} selected={editable && selectedUid === raw.uid}
            span={span} veil={veil}
            onDown={e => down(e, p, item)} onMove={move} onUp={up}
            onTrack={get => onTrack(raw.uid, get)} />
        );
      })}
      {extra}
    </div>
  );
}

export default memo(FurnitureLayer);
