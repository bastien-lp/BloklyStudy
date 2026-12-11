/**
 * RoomModule — one room of the house, drawn in code.
 * --------------------------------------------------------------------------
 * A front cross-section, like a dollhouse: the back wall (paint, wallpaper),
 * the floor strip with a little depth and the skirting. No built-in window,
 * no ceiling light, no stairs: the walls are left free for the student's
 * furniture. No perspective, no image asset: everything is SVG in world units
 * (lib/house/houseLayout.js), so it stays crisp at any zoom.
 *
 * Windows are furniture (the shop's 'windows' aisle) with transparent panes:
 * where one hangs, the back wall is cut out behind its panes (WallHoles,
 * lib/house/windowPanes.js), so the sky, the horizon and the garden drawn
 * behind the house show through the glass. The cut follows the window as it
 * is drawn (furnitureRect: spot, size, rotation, a handle being dragged); a
 * window being moved shows the wall until it is set down.
 *
 * Depth comes from a few cheap, consistent cues drawn once: a soft vertical
 * light on the wall, ambient occlusion in the corners and where the wall
 * meets the floor and the ceiling, a darker back to the floor and a thin
 * highlight on its front edge.
 *
 * Exports (components only):
 *   SceneDefs     gradients shared by every room — rendered once per <svg>
 *   RoomBack      the room behind its furniture (an SVG group)
 *   RoomFront     what stands in front of the furniture (a terrace's railing)
 *   RoomSnapshot  a room alone in its own <svg>, for the shop's preview
 *
 * Colours come from lib/house/materials.js; reference: docs/house-system.md §4.2.
 */

import { memo, useEffect, useSyncExternalStore } from 'react';
import { PAINTS, FLOORINGS, SKIRTINGS } from '../../lib/house/materials';
import { ROOM_H, FLOOR_BACK, moduleWidthPx } from '../../lib/house/houseLayout';
import { itemById } from '../../lib/houseCatalog';
import { furnitureRect } from '../../lib/house/furniture';
import { loadPanes, paneMask, panesVersion, subscribePanes } from '../../lib/house/windowPanes';

/** A repeatable pseudo-random value in [0, 1) for an index. */
const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/* ── Shared gradients ───────────────────────────────────────────────────── */

/** Gradients every room uses, by id `${uid}-<name>`; one copy per <svg>. */
export function SceneDefs({ uid }) {
  return (
    <defs>
      <linearGradient id={`${uid}-wallLight`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity=".12" />
        <stop offset=".55" stopColor="#FFFFFF" stopOpacity="0" />
        <stop offset="1" stopColor="#000000" stopOpacity=".07" />
      </linearGradient>
      <linearGradient id={`${uid}-aoL`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#1E140C" stopOpacity=".22" />
        <stop offset="1" stopColor="#1E140C" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${uid}-aoR`} x1="1" y1="0" x2="0" y2="0">
        <stop offset="0" stopColor="#1E140C" stopOpacity=".22" />
        <stop offset="1" stopColor="#1E140C" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${uid}-aoT`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1E140C" stopOpacity=".2" />
        <stop offset="1" stopColor="#1E140C" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${uid}-aoB`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1E140C" stopOpacity="0" />
        <stop offset="1" stopColor="#1E140C" stopOpacity=".13" />
      </linearGradient>
      <linearGradient id={`${uid}-floorShade`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1E140C" stopOpacity=".24" />
        <stop offset=".35" stopColor="#1E140C" stopOpacity=".06" />
        <stop offset="1" stopColor="#FFFFFF" stopOpacity=".07" />
      </linearGradient>
      <radialGradient id={`${uid}-glow`}>
        <stop offset="0" stopColor="#FFD9A0" stopOpacity=".75" />
        <stop offset=".45" stopColor="#FFC47A" stopOpacity=".3" />
        <stop offset="1" stopColor="#FFB565" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/* ── Wallpapers and floors ──────────────────────────────────────────────── */

function Wallpaper({ id, kind, color }) {
  const common = { id, patternUnits: 'userSpaceOnUse' };
  if (kind === 'stripes') {
    return <pattern {...common} width="28" height="28"><rect x="0" width="11" height="28" fill={color} opacity=".32" /><rect x="15" width="2" height="28" fill={color} opacity=".22" /></pattern>;
  }
  if (kind === 'dots') {
    return <pattern {...common} width="26" height="26"><circle cx="6" cy="6" r="2.3" fill={color} opacity=".5" /><circle cx="19" cy="19" r="2.3" fill={color} opacity=".5" /></pattern>;
  }
  if (kind === 'grid') {
    return <pattern {...common} width="30" height="30"><path d="M30 0V30H0" fill="none" stroke={color} strokeWidth="1.2" opacity=".42" /></pattern>;
  }
  if (kind === 'herringbone') {
    return <pattern {...common} width="24" height="16"><path d="M0 12 L12 4 L24 12 M0 16 L12 8 L24 16" fill="none" stroke={color} strokeWidth="1.6" opacity=".38" /></pattern>;
  }
  if (kind === 'botanical') {
    return (
      <pattern {...common} width="58" height="58">
        <g fill={color} opacity=".42">
          <path d="M14 40 q2 -12 10 -20" stroke={color} strokeWidth="1.3" fill="none" />
          <path d="M17 31 q-9 -2 -10 -9 q8 0 10 9 Z" />
          <path d="M21 24 q7 -6 13 -3 q-5 6 -13 3 Z" />
          <path d="M23 19 q-1 -8 4 -11 q2 7 -4 11 Z" />
          <path d="M46 14 q3 -6 8 -6 q-1 6 -8 6 Z" />
          <circle cx="44" cy="46" r="2.2" />
        </g>
      </pattern>
    );
  }
  return null;
}

/** The floor surface's details, in room coordinates (top = the floor's back line). */
function FloorDetails({ kind, w, top, depth, colors, patternId }) {
  const lines = [];
  if (kind === 'oak' || kind === 'darkWood' || kind === 'carpet' || kind === 'concrete') {
    if (kind === 'carpet') {
      return (
        <g>
          <rect x="10" y={top + 6} width={w - 20} height={depth - 14} fill="none" stroke={colors.seam} strokeWidth="1.4" opacity=".7" />
          {Array.from({ length: Math.floor(w / 9) }, (_, i) => (
            <circle key={i} cx={6 + i * 9 + (i % 2) * 3} cy={top + 10 + (i % 5) * (depth - 18) / 5} r=".9" fill={colors.edge} opacity=".35" />
          ))}
        </g>
      );
    }
    if (kind === 'concrete') {
      return (
        <g>
          {Array.from({ length: Math.floor(w / 6) }, (_, i) => (
            <circle key={i} cx={rand(i) * w} cy={top + 3 + rand(i + 50) * (depth - 6)} r={rand(i + 90) > 0.8 ? 1.2 : 0.7}
              fill={colors.edge} opacity=".3" />
          ))}
          {Array.from({ length: Math.floor(w / 160) }, (_, i) => (
            <line key={`s${i}`} x1={(i + 1) * 160} y1={top} x2={(i + 1) * 160} y2={top + depth} stroke={colors.seam} strokeWidth="1" />
          ))}
        </g>
      );
    }
    // Wooden planks running along the room, joints staggered row by row.
    const rows = 4;
    const rowH = depth / rows;
    for (let r = 0; r < rows; r += 1) {
      const y = top + r * rowH;
      if (r > 0) lines.push(<line key={`r${r}`} x1="0" y1={y} x2={w} y2={y} stroke={colors.seam} strokeWidth="1" opacity=".75" />);
      for (let jx = (r * 37) % 92 + 30; jx < w; jx += 92) {
        lines.push(<line key={`j${r}-${jx}`} x1={jx} y1={y} x2={jx} y2={y + rowH} stroke={colors.seam} strokeWidth="1" opacity=".7" />);
      }
    }
    return <g>{lines}</g>;
  }
  if (kind === 'tiles') {
    const rows = 3;
    const rowH = depth / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c * 28 < w; c += 1) {
        if ((r + c) % 2) lines.push(<rect key={`t${r}-${c}`} x={c * 28} y={top + r * rowH} width="28" height={rowH} fill="#000" opacity=".035" />);
      }
      lines.push(<line key={`r${r}`} x1="0" y1={top + r * rowH} x2={w} y2={top + r * rowH} stroke={colors.seam} strokeWidth="1.2" />);
    }
    for (let c = 1; c * 28 < w; c += 1) {
      lines.push(<line key={`c${c}`} x1={c * 28} y1={top} x2={c * 28} y2={top + depth} stroke={colors.seam} strokeWidth="1.2" />);
    }
    return <g>{lines}</g>;
  }
  // herringbone parquet
  return (
    <g>
      <defs>
        <pattern id={patternId} patternUnits="userSpaceOnUse" width="24" height="12">
          <path d="M0 12 L12 0 M12 12 L24 0" stroke={colors.seam} strokeWidth="1.2" />
          <path d="M0 0 L12 12 M12 0 L24 12" stroke={colors.seam} strokeWidth=".8" opacity=".55" />
        </pattern>
      </defs>
      <rect x="0" y={top} width={w} height={depth} fill={`url(#${patternId})`} />
    </g>
  );
}

/* ── Windows: the wall opens behind their panes ─────────────────────────── */

/**
 * The windows hanging in a room, as they are drawn now: a handle being
 * dragged (`preview`) is applied, the window being moved (`lifted`) is left
 * out. Each entry: { placed, item }.
 */
function windowsOf(module, preview, lifted) {
  return (module.placedItems || [])
    .filter(p => p.uid !== lifted)
    .map(p => ({ placed: preview?.uid === p.uid ? { ...p, ...preview.patch } : p, item: itemById(p.itemId) }))
    .filter(({ item }) => item?.cat === 'windows');
}

/**
 * The mask of a room's back wall: the whole wall, minus the panes of its
 * windows (black in each window's mask picture, see windowPanes.js). A
 * window whose picture is still loading cuts nothing yet.
 */
function WallHoles({ id, w, wallH, roomH, windows }) {
  useSyncExternalStore(subscribePanes, panesVersion, panesVersion);
  const srcs = windows.map(({ item }) => item.image).join('|');
  useEffect(() => {
    srcs.split('|').forEach(loadPanes);
  }, [srcs]);
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={w} height={wallH}>
      <rect width={w} height={wallH} fill="#FFFFFF" />
      {windows.map(({ placed, item }) => {
        const href = paneMask(item.image);
        if (!href) return null;
        const at = furnitureRect(placed, item, w, roomH);
        const cx = (at.x / 100) * w;
        const cy = (at.y / 100) * roomH;
        return (
          <image key={placed.uid} href={href} x={cx - at.side / 2} y={cy - at.side / 2}
            width={at.side} height={at.side} preserveAspectRatio="xMidYMid meet"
            transform={placed.rot ? `rotate(${placed.rot} ${cx} ${cy})` : undefined} />
        );
      })}
    </mask>
  );
}

/* ── The room ───────────────────────────────────────────────────────────── */

/**
 * A room behind its furniture.
 * @param {{x,y,w,h}} box     the room's inside, world units
 * @param {object}    module  the module (style, terrace, placedItems)
 * @param {string}    uid     prefix of the shared gradients (SceneDefs)
 * @param {object}   [preview] { uid, patch } a handle being dragged on a piece of furniture
 * @param {string}   [lifted]  uid of the furniture being moved (its window cut waits)
 */
function RoomBackImpl({ box, module, uid, preview = null, lifted = null }) {
  const { w, h } = box;
  const wallH = h * FLOOR_BACK;
  const depth = h - wallH;
  const style = module.style;
  const paint = PAINTS[style.paint] || PAINTS.cream;
  const floor = FLOORINGS[style.flooring] || FLOORINGS.oak;
  const skirting = SKIRTINGS[style.skirting];
  const pid = `${uid}-${module.id}`;
  const windows = module.terrace ? [] : windowsOf(module, preview, lifted);

  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      {!module.terrace && (
        <defs>
          {style.wallpaper !== 'none' && <Wallpaper id={`${pid}-wp`} kind={style.wallpaper} color={paint.deep} />}
          {windows.length > 0 && <WallHoles id={`${pid}-holes`} w={w} wallH={wallH} roomH={h} windows={windows} />}
        </defs>
      )}
      {!module.terrace && (
        <g mask={windows.length ? `url(#${pid}-holes)` : undefined}>
          <rect width={w} height={wallH} fill={paint.base} />
          {style.wallpaper !== 'none' && <rect width={w} height={wallH} fill={`url(#${pid}-wp)`} />}
          <rect width={w} height={wallH} fill={`url(#${uid}-wallLight)`} />
          {/* ambient occlusion where the wall meets the sides and the ceiling */}
          <rect x="0" y="0" width="20" height={wallH} fill={`url(#${uid}-aoL)`} />
          <rect x={w - 20} y="0" width="20" height={wallH} fill={`url(#${uid}-aoR)`} />
          <rect x="0" y="0" width={w} height="18" fill={`url(#${uid}-aoT)`} />
          <rect x="0" y={wallH - 16} width={w} height="16" fill={`url(#${uid}-aoB)`} />
          {skirting && (
            <g>
              <rect x="0" y={wallH - 8} width={w} height="8" fill={skirting} />
              <line x1="0" y1={wallH - 8} x2={w} y2={wallH - 8} stroke="#FFFFFF" strokeOpacity=".35" strokeWidth=".8" />
            </g>
          )}
        </g>
      )}

      {/* the floor strip */}
      <rect x="0" y={wallH} width={w} height={depth} fill={floor.base} />
      <FloorDetails kind={style.flooring} w={w} top={wallH} depth={depth} colors={floor} patternId={`${pid}-floor`} />
      <rect x="0" y={wallH} width={w} height={depth} fill={`url(#${uid}-floorShade)`} />
      <line x1="0" y1={h - 0.75} x2={w} y2={h - 0.75} stroke="#FFFFFF" strokeOpacity=".4" strokeWidth="1.5" />

    </g>
  );
}

/** Where the room's windows hang, as a string: their cuts are the only furniture the room draws. */
const windowsKey = ({ module, preview = null, lifted = null }) => JSON.stringify(
  windowsOf(module, preview, lifted).map(({ placed: p }) => [p.uid, p.itemId, p.x, p.y, p.rot || 0, p.scale ?? 1]),
);

/** Only redraws when what it draws changes — never for the other furniture or the camera. */
function sameRoom(a, b) {
  return a.uid === b.uid
    && a.box.x === b.box.x && a.box.y === b.box.y && a.box.w === b.box.w && a.box.h === b.box.h
    && a.module.id === b.module.id && a.module.terrace === b.module.terrace
    && JSON.stringify(a.module.style) === JSON.stringify(b.module.style)
    && windowsKey(a) === windowsKey(b);
}

export const RoomBack = memo(RoomBackImpl, sameRoom);

/** In front of the furniture: a terrace's glass railing. Nothing for a closed room. */
export function RoomFront({ box, module, isLast }) {
  if (!module.terrace) return null;
  const { w, h } = box;
  const top = h - 64;
  const posts = Math.max(2, Math.round(w / 90));
  return (
    <g transform={`translate(${box.x} ${box.y})`}>
      <rect x="0" y={top} width={w} height="60" fill="#DCEEF2" opacity=".2" />
      <line x1="0" y1={top} x2={w} y2={top} stroke="#6E777C" strokeWidth="3" strokeLinecap="round" />
      <line x1="0" y1={h - 4} x2={w} y2={h - 4} stroke="#6E777C" strokeWidth="2" />
      {Array.from({ length: posts + 1 }, (_, i) => (
        <line key={i} x1={(w * i) / posts} y1={top} x2={(w * i) / posts} y2={h - 2} stroke="#6E777C" strokeWidth="2" />
      ))}
      <line x1="6" y1={top + 8} x2={w * 0.4} y2={top + 8} stroke="#FFFFFF" strokeOpacity=".35" strokeWidth="1.2" />
      {isLast && <rect x={w - 3} y={top - 2} width="6" height="64" rx="2" fill="#6E777C" />}
    </g>
  );
}

/**
 * A room alone, filling its parent (which keeps the room's aspect ratio):
 * the room by daylight, with a sky and a hill behind it for its windows. For
 * the shop. `extra`: furniture drawn over it that is not placed (the shop's
 * candidate), so a window being tried on opens the wall too.
 */
export function RoomSnapshot({ module, uid, extra = null }) {
  const w = moduleWidthPx(module.width);
  const h = ROOM_H;
  const shown = extra ? { ...module, placedItems: [...module.placedItems, ...extra] } : module;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}>
      <SceneDefs uid={uid} />
      <defs>
        <linearGradient id={`${uid}-snapSky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9CC2E2" />
          <stop offset="1" stopColor="#F2E7D3" />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={`url(#${uid}-snapSky)`} />
      <path d={`M0 ${h * 0.62} Q${w * 0.3} ${h * 0.46} ${w * 0.55} ${h * 0.58} T${w} ${h * 0.55} V${h} H0 Z`} fill="#93B087" />
      <RoomBack box={{ x: 0, y: 0, w, h }} module={shown} uid={uid} />
    </svg>
  );
}
