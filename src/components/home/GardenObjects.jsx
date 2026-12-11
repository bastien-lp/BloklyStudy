/**
 * GardenObjects — what stands in the garden: the bamboo and the objects a
 * student placed (lanterns, benches, a pond).
 * --------------------------------------------------------------------------
 * HTML in the scene's world layer, over the garden's ground band, so the
 * objects stack by depth (further back = drawn first) and can be dragged.
 * Each object is a small code-drawn SVG; lanterns light up at night (their
 * glow is the LightingLayer's).
 *
 * Positions: x / y in % of the band (lib/house/houseModel.js, GardenItem);
 * `band` gives the band in world units. Every object has one size wherever it
 * stands (no growth towards the front) and stays whole inside the garden
 * (gardenItemSpot). While `editable` (the garden's Decor tab), an object
 * follows the finger, within the garden, and is saved when released; a tap
 * selects it. The bamboo never moves.
 *
 * Props: { band, bamboo, items, editable, selectedUid, night, tint,
 *          onSelect(uid), onMove(uid, x, y), plant (the BambooStalk element) }
 */

import { memo, useRef, useState } from 'react';
import { GARDEN_ITEM_SIZE, gardenItemSpot } from '../../lib/house/materials';

function Lantern({ night, tint }) {
  const lit = night > 0.12;
  return (
    <svg viewBox="0 0 40 108" width="100%" height="100%" aria-hidden="true" style={{ overflow: 'visible' }}>
      <ellipse cx="20" cy="106" rx="12" ry="3" fill="#000" opacity=".15" />
      <rect x="17.5" y="40" width="5" height="66" rx="1.5" fill={tint('#33302C')} />
      <rect x="13" y="100" width="14" height="6" rx="1.5" fill={tint('#2A2724')} />
      <path d="M8 18 L20 6 L32 18 Z" fill={tint('#2F2C29')} />
      <rect x="10" y="18" width="20" height="24" rx="2" fill={lit ? '#FFD88A' : tint('#E9E1CE')} />
      <rect x="10" y="18" width="20" height="24" rx="2" fill="none" stroke={tint('#2F2C29')} strokeWidth="2.4" />
      <line x1="20" y1="18" x2="20" y2="42" stroke={tint('#2F2C29')} strokeWidth="1.6" />
      {lit && <circle cx="20" cy="30" r="4" fill="#FFF4D6" />}
      <rect x="15" y="2" width="10" height="4" rx="2" fill={tint('#2F2C29')} />
    </svg>
  );
}

function Bench({ tint }) {
  const wood = tint('#A37A52');
  const woodDark = tint('#83603F');
  const iron = tint('#3B3A38');
  return (
    <svg viewBox="0 0 128 60" width="100%" height="100%" aria-hidden="true" style={{ overflow: 'visible' }}>
      <ellipse cx="64" cy="58" rx="58" ry="4" fill="#000" opacity=".14" />
      <rect x="12" y="6" width="104" height="7" rx="2" fill={wood} />
      <rect x="12" y="16" width="104" height="7" rx="2" fill={woodDark} />
      <rect x="8" y="32" width="112" height="8" rx="2" fill={wood} />
      <rect x="8" y="39" width="112" height="3" fill="#000" opacity=".15" />
      <path d="M16 4 V58 M112 4 V58 M16 40 L10 58 M112 40 L118 58" stroke={iron} strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M16 30 q-8 0 -8 8 M112 30 q8 0 8 8" stroke={iron} strokeWidth="3" fill="none" />
    </svg>
  );
}

function Pond({ tint }) {
  return (
    <svg viewBox="0 0 196 54" width="100%" height="100%" aria-hidden="true" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id="hs-pond-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={tint('#3F7682')} />
          <stop offset="1" stopColor={tint('#6FA9B1')} />
        </linearGradient>
      </defs>
      <ellipse cx="98" cy="29" rx="96" ry="24" fill={tint('#A39A8B')} />
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return <ellipse key={i} cx={98 + Math.cos(a) * 90} cy={29 + Math.sin(a) * 21} rx="10" ry="5.5" fill={tint(i % 2 ? '#B7AE9F' : '#9C9282')} />;
      })}
      <ellipse cx="98" cy="28" rx="80" ry="17" fill="url(#hs-pond-water)" />
      <ellipse cx="80" cy="22" rx="34" ry="4" fill="#FFFFFF" opacity=".22" />
      <path d="M126 30 a10 6 0 1 0 1 -6 l-6 4 Z" fill={tint('#5F9348')} />
      <circle cx="129" cy="27" r="2.6" fill={tint('#F4D3DE')} />
      <path d="M62 34 a8 4.6 0 1 1 1 4 l-5 -2 Z" fill={tint('#6E9F52')} />
    </svg>
  );
}

const DRAWINGS = { lantern: Lantern, bench: Bench, pond: Pond };

function GardenObjects({ band, bamboo, items, editable, selectedUid, night, tint, onSelect, onMove, plant }) {
  const [drag, setDrag] = useState(null);   // { uid, x, y } while an object is dragged
  const start = useRef(null);

  function down(e, item) {
    if (!editable) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    const at = gardenItemSpot(item, band);
    start.current = { uid: item.uid, kind: item.kind, px: e.clientX, py: e.clientY, x: at.x, y: at.y, rect, moved: false };
  }
  function move(e) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.px;
    const dy = e.clientY - s.py;
    if (!s.moved && Math.hypot(dx, dy) < 6) return;
    s.moved = true;
    const at = gardenItemSpot({ kind: s.kind, x: s.x + (dx / s.rect.width) * 100, y: s.y + (dy / s.rect.height) * 100 }, band);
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
        const item = drag?.uid === raw.uid ? { ...raw, x: drag.x, y: drag.y } : raw;
        const size = GARDEN_ITEM_SIZE[item.kind];
        const at = gardenItemSpot(item, band);
        const Drawing = DRAWINGS[item.kind];
        const selected = editable && selectedUid === item.uid;
        return (
          <div key={item.uid}
            onPointerDown={e => down(e, item)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            style={{
              position: 'absolute', left: `${at.x}%`, top: `${at.y}%`,
              width: size.w, height: size.h,
              marginLeft: -size.w / 2, marginTop: size.anchor === 'base' ? -size.h : -size.h / 2,
              zIndex: Math.round(at.y) + (item.kind === 'pond' ? 0 : 10),
              pointerEvents: editable ? 'auto' : 'none', touchAction: 'none', cursor: editable ? 'grab' : 'default',
              outline: selected ? '3px dashed rgba(255,255,255,.9)' : 'none', outlineOffset: 6, borderRadius: 8,
            }}>
            <Drawing night={night} tint={tint} />
          </div>
        );
      })}
    </div>
  );
}

export default memo(GardenObjects);
