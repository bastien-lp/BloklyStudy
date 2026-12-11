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
 *
 * Editable (Decorate mode): an object follows the finger or the mouse, within
 * the room, and is saved when released; a tap selects it (the page draws its
 * handles); a locked object can be selected but does not move.
 *
 * Props: { box: {x, y, w, h} (world units, or null to fill the parent),
 *          items, editable, preview: {uid, patch} | null, extra (an element
 *          drawn on top, the shop's candidate), onSelect(uid), onMove(uid, x, y),
 *          onDragChange(uid | null) }
 */

import { memo, useRef, useState } from 'react';
import { itemById } from '../../lib/houseCatalog';
import { furnitureRect, furnitureZ, learnPicture, pictureInfo } from '../../lib/house/furniture';
import { moduleWidthPx, ROOM_H } from '../../lib/house/houseLayout';

function FurnitureItem({ placed, item, roomW, roomH, editable, dragging, onDown, onMove, onUp }) {
  // Re-render once the picture is known: its outline sets the room's limits.
  const [, setKnown] = useState(() => pictureInfo(item.image) != null);
  const rect = furnitureRect(placed, item, roomW, roomH);
  return (
    <div
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      style={{
        position: 'absolute', left: `${rect.x}%`, top: `${rect.y}%`,
        width: `${rect.sidePct}cqw`, height: `${rect.sidePct}cqw`,
        transform: `translate(-50%, -50%) rotate(${placed.rot || 0}deg)${dragging ? ' scale(1.06)' : ''}`,
        transition: dragging ? 'none' : 'transform .18s ease-out',
        zIndex: furnitureZ(placed) + (dragging ? 1000 : 0),
        pointerEvents: editable ? 'auto' : 'none', touchAction: 'none',
        cursor: editable ? (placed.locked ? 'pointer' : 'grab') : 'default',
      }}>
      <img src={item.image} alt="" draggable={false}
        onLoad={e => {
          learnPicture(item.image, e.currentTarget);
          setKnown(true);
        }}
        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block',
          userSelect: 'none', WebkitUserSelect: 'none', pointerEvents: 'none' }} />
    </div>
  );
}

function FurnitureLayer({ box, roomWidth, items, editable = false, preview = null, extra = null, onSelect, onMove, onDragChange }) {
  const [drag, setDrag] = useState(null);   // { uid, x, y } while an object follows the pointer
  const start = useRef(null);
  const roomW = box ? box.w : moduleWidthPx(roomWidth || 'M');
  const roomH = box ? box.h : ROOM_H;

  function down(e, p, item) {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    // The drag starts from where the object is drawn (inside the room).
    const at = furnitureRect(p, item, roomW, roomH);
    start.current = { uid: p.uid, p, item, px: e.clientX, py: e.clientY, x: at.x, y: at.y, rect, locked: !!p.locked, moved: false };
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
    setDrag({ uid: s.uid, x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100 });
  }
  function up() {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) { onSelect?.(s.uid); return; }
    onDragChange?.(null);
    setDrag(null);
    if (drag?.uid === s.uid) onMove?.(s.uid, drag.x, drag.y);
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
            dragging={drag?.uid === raw.uid}
            onDown={e => down(e, p, item)} onMove={move} onUp={up} />
        );
      })}
      {extra}
    </div>
  );
}

export default memo(FurnitureLayer);
