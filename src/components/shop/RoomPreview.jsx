/**
 * RoomPreview — a shop item tried out in one of the student's rooms.
 * ----------------------------------------------------------------------------
 * Draws the room with the home scene's own renderer (RoomSnapshot: its
 * paint, wallpaper, floor, by daylight) and everything already placed
 * in it (FurnitureLayer: same position, size, rotation and stacking as in the
 * house), then the candidate item at the spot where "place it now" would put
 * it, softly lit so it stands out. A window (placed or tried on) opens the
 * wall behind its panes onto the snapshot's sky. Read-only: nothing here is
 * saved.
 *
 * The box keeps the room's proportions (its width S…XL, its height fixed),
 * and sizes use the same maths as the house (lib/house/furniture.js), so the
 * preview matches what the student will see after placing the item.
 */

import { useId, useState } from 'react';
import { moduleWidthPx, ROOM_H } from '../../lib/house/houseLayout';
import { furnitureRect, learnPicture, pictureInfo } from '../../lib/house/furniture';
import { RoomSnapshot } from '../home/RoomModule';
import FurnitureLayer from '../home/FurnitureLayer';
import ObjectFx from '../home/ObjectFx';

/** The item being tried, at its spot; re-measured once its picture is known (its size depends on it). */
function Candidate({ item, spot, roomW }) {
  const [, setKnown] = useState(() => pictureInfo(item.image) != null);
  const at = furnitureRect({ ...spot, scale: 1, rot: 0 }, item, roomW, ROOM_H);
  return (
    <div className="bshop-preview-obj is-candidate"
      style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${at.sidePct}cqw`, height: `${at.sidePct}cqw`,
        // above the room's three layers (furnitureZ): the object being tried shows whole
        transform: 'translate(-50%, -50%)', zIndex: 1000000 }}>
      <img src={item.image} alt="" draggable={false}
        onLoad={e => { learnPicture(item.image, e.currentTarget); setKnown(true); }} />
      <ObjectFx itemId={item.id} contain />
    </div>
  );
}

/**
 * @param {object}   props
 * @param {object}   props.module    the room (a house module)
 * @param {object}   props.item      the catalogue item being previewed
 * @param {{x:number,y:number}} props.spot  where it would be placed (%)
 * @param {string}   props.label     caption shown on the picture
 * @param {string}   props.alt       accessible description of the preview
 */
export default function RoomPreview({ module, item, spot, label, alt }) {
  const uid = `rp${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const w = moduleWidthPx(module.width);
  const candidate = <Candidate key={item.id} item={item} spot={spot} roomW={w} />;
  // a window being tried on opens the wall behind its panes, like a placed one
  const cut = item.cat === 'windows' ? [{ uid: 'candidate', itemId: item.id, ...spot, rot: 0, scale: 1 }] : null;
  return (
    <div className="bshop-preview" role="img" aria-label={alt} style={{ aspectRatio: `${w} / ${ROOM_H}` }}>
      <RoomSnapshot module={module} uid={uid} extra={cut} />
      <FurnitureLayer box={null} roomWidth={module.width} items={module.placedItems} extra={candidate} />
      <span className="bshop-preview-label" aria-hidden="true">{label}</span>
    </div>
  );
}
