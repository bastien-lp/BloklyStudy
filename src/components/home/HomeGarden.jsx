/**
 * HomeGarden — the ground of the home scene and the garden's fixed decor.
 * --------------------------------------------------------------------------
 * An SVG group in world units (lib/house/houseLayout.js): the ground running
 * under the whole scene — the garden band and the front lawn below the
 * ground line (the same ground coming on towards the viewer, so the house
 * stands in its garden rather than on a block of earth) — two trees left of
 * the house, and on the garden plot the fence along its back edge and the
 * path from the garden door. The objects a student places and the bamboo are
 * drawn by GardenObjects, in the HTML layer, so they can be dragged and
 * stacked by depth.
 *
 * Painted pictures where there are some (materials.js): lawn, sand, forest
 * floor, pavement, snow and autumn leaves are each one painted field
 * (GROUND_IMAGES, repeated and mirrored), each fence a painted panel repeated
 * along the plot (FENCE_IMAGES), the trees the garden's own pictures. Gravel,
 * meadow and the paths are still drawn in code.
 *
 * Outdoors, so everything darkens at night: drawn colours go through `tint`,
 * pictures get a veil of the night's blue cut to their own shape (Painted),
 * the same mix as `tint`.
 * Props: { layout, look: { ground, fence, path }, tint, night, uid }
 */

import { memo } from 'react';
import {
  GROUNDS, GROUND_IMAGES, FENCE_IMAGES, GARDEN_ITEM_SPECS, GARDEN_ITEM_SIZE,
} from '../../lib/house/materials';
import { GARDEN_DEPTH, SOIL_DEPTH } from '../../lib/house/houseLayout';
import { NIGHT_INK, NIGHT_MIX } from '../../lib/house/dayLight';

const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const PAD = 600;

/** The two trees left of the house: the garden's pictures, smaller. x: their centre; dy: base below the band's top. */
const SCENERY = [
  { id: 'cypress', x: 34, dy: 34, height: 180 },
  { id: 'poplar', x: 70, dy: 48, height: 130 },
];

/**
 * Pictures that darken at night: drawn as they are, then a veil of the
 * night's blue cut to their own shape (an alpha mask made of the same
 * pictures), as strong as `tint` makes drawn colours.
 * @param {string} maskId  unique id of the mask
 * @param {{x,y,w,h}} box  what the pictures cover, world units
 */
function Painted({ maskId, box, night, children }) {
  const veil = night * NIGHT_MIX;
  return (
    <g>
      {children}
      {veil > 0 && (
        <>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={box.x} y={box.y} width={box.w} height={box.h} style={{ maskType: 'alpha' }}>
            {children}
          </mask>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={NIGHT_INK} opacity={veil} mask={`url(#${maskId})`} />
        </>
      )}
    </g>
  );
}

/**
 * A painted ground from x0 to x1: copies of its picture side by side, every
 * other one mirrored, its solid grass from the band's top down to the bottom
 * of the scene, then its last colour below.
 */
function PaintedGround({ image, x0, x1, bandTop, bottom, tint, night, maskId }) {
  const k = (bottom - bandTop) / (image.h - image.solidRow);
  const w = image.w * k;
  const h = image.h * k;
  const y = bandTop - image.solidRow * k;
  const copies = Array.from({ length: Math.ceil((x1 - x0) / w) }, (_, i) => {
    const left = x0 + i * w;
    // half a unit over each neighbour, so no hairline shows between copies
    return (
      <image key={i} href={image.src} x={left - 0.5} y={y} width={w + 1} height={h} preserveAspectRatio="none"
        transform={i % 2 ? `translate(${2 * left + w} 0) scale(-1 1)` : undefined} />
    );
  });
  return (
    <g>
      <Painted maskId={maskId} night={night} box={{ x: x0 - 1, y, w: x1 - x0 + 2, h }}>{copies}</Painted>
      <rect x={x0} y={bottom - 0.5} width={x1 - x0} height={PAD} fill={tint(image.bottom)} />
    </g>
  );
}

/** A fence: its painted panel repeated from x0 to x1, standing on `base`. */
function Fence({ kind, x0, x1, base, night, maskId }) {
  const image = FENCE_IMAGES[kind];
  if (!image) return null;
  const k = image.height / image.h;
  // a whole number of panels, each sharing its end posts with its neighbours
  const n = Math.max(1, Math.round((x1 - x0 - (image.w - image.step) * k) / (image.step * k)));
  const sx = (x1 - x0) / ((n * image.step + image.w - image.step) * k);
  const panelW = image.w * k * sx;
  const step = image.step * k * sx;
  const h = image.h * k;
  const panels = Array.from({ length: n }, (_, i) => (
    <image key={i} href={image.src} x={x0 + i * step} y={base - h} width={panelW} height={h} preserveAspectRatio="none" />
  ));
  return <Painted maskId={maskId} night={night} box={{ x: x0, y: base - h, w: x1 - x0, h }}>{panels}</Painted>;
}

/** The trees left of the house (SCENERY). */
function Scenery({ bandTop, night, maskId }) {
  const trees = SCENERY.map(t => {
    const spec = GARDEN_ITEM_SPECS[t.id];
    const w = (t.height * GARDEN_ITEM_SIZE[t.id].w) / spec.height;
    return (
      <image key={t.id} href={spec.src} x={t.x - w / 2} y={bandTop + t.dy - t.height}
        width={w} height={t.height} preserveAspectRatio="none" />
    );
  });
  const top = bandTop + Math.min(...SCENERY.map(t => t.dy - t.height));
  return <Painted maskId={maskId} night={night} box={{ x: 0, y: top, w: 120, h: bandTop + 60 - top }}>{trees}</Painted>;
}

function GardenPath({ kind, x0, x1, cy, tint }) {
  if (kind === 'none') return null;
  if (kind === 'gravel') {
    return (
      <g>
        <rect x={x0} y={cy - 11} width={x1 - x0} height="22" rx="11" fill={tint('#DCD2C0')} />
        {Array.from({ length: Math.floor((x1 - x0) / 7) }, (_, i) => (
          <circle key={i} cx={x0 + 6 + i * 7} cy={cy - 7 + rand(i) * 14} r={0.9 + rand(i + 30) * 0.9} fill={tint('#A89A82')} opacity=".6" />
        ))}
      </g>
    );
  }
  if (kind === 'boards') {
    return (
      <g>
        {Array.from({ length: Math.floor((x1 - x0) / 34) }, (_, i) => (
          <g key={i}>
            <rect x={x0 + i * 34} y={cy - 9} width="30" height="18" rx="2" fill={tint('#A57E57')} />
            <line x1={x0 + i * 34 + 2} y1={cy - 2} x2={x0 + i * 34 + 28} y2={cy - 2} stroke={tint('#8A6644')} strokeWidth="1" />
            <rect x={x0 + i * 34} y={cy + 7} width="30" height="2.5" fill="#000" opacity=".15" />
          </g>
        ))}
      </g>
    );
  }
  // stepping stones
  return (
    <g>
      {Array.from({ length: Math.floor((x1 - x0) / 46) }, (_, i) => {
        const cx = x0 + 20 + i * 46;
        const dy = (i % 2 ? 3 : -2);
        return (
          <g key={i}>
            <ellipse cx={cx} cy={cy + dy + 2} rx="17" ry="6.5" fill="#000" opacity=".12" />
            <ellipse cx={cx} cy={cy + dy} rx="17" ry="6.5" fill={tint('#BDB4A6')} />
            <ellipse cx={cx - 4} cy={cy + dy - 1.5} rx="8" ry="2.2" fill="#FFFFFF" opacity=".22" />
          </g>
        );
      })}
    </g>
  );
}

/** A ground drawn in code (gravel, meadow): the band, then the front lawn under the ground line. */
function DrawnGround({ kind, x0, x1, world, bandTop, groundY, tint, uid }) {
  const g = GROUNDS[kind] || GROUNDS.lawn;
  return (
    <g>
      <defs>
        <linearGradient id={`${uid}-band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".16" />
          <stop offset=".45" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity=".08" />
        </linearGradient>
        <linearGradient id={`${uid}-front`} gradientUnits="userSpaceOnUse" x1="0" y1={groundY} x2="0" y2={groundY + SOIL_DEPTH}>
          <stop offset="0" stopColor={tint(g.front)} />
          <stop offset="1" stopColor={tint(g.deep)} />
        </linearGradient>
      </defs>

      {/* the ground band, with a little depth */}
      <rect x={x0} y={bandTop} width={x1 - x0} height={groundY - bandTop + 1} fill={tint(g.top)} />
      <rect x={x0} y={bandTop} width={x1 - x0} height={groundY - bandTop} fill={`url(#${uid}-band)`} />
      {kind !== 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 26) }, (_, i) => {
        const x = x0 + i * 26 + rand(i) * 14;
        const y = bandTop + 8 + rand(i + 70) * (GARDEN_DEPTH - 14);
        return (
          <path key={i} d={`M${x} ${y} q-2 -7 -5 -9 M${x} ${y} q1 -8 4 -10`}
            stroke={tint(g.detail)} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".8" />
        );
      })}
      {kind === 'meadow' && Array.from({ length: Math.floor((x1 - x0) / 38) }, (_, i) => (
        <circle key={`f${i}`} cx={x0 + i * 38 + rand(i + 5) * 20} cy={bandTop + 10 + rand(i + 200) * (GARDEN_DEPTH - 20)}
          r="2.6" fill={tint(i % 3 ? '#F4E9C8' : '#E8C86A')} />
      ))}
      {kind === 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 9) }, (_, i) => (
        <circle key={`g${i}`} cx={x0 + i * 9 + rand(i) * 5} cy={bandTop + 4 + rand(i + 400) * (GARDEN_DEPTH - 8)}
          r={0.8 + rand(i + 800) * 1.1} fill={tint(g.detail)} opacity=".7" />
      ))}

      {/* the front lawn: the ground comes on towards the viewer, a shade
          darker, with the band's grass leaning over its edge */}
      <rect x={x0} y={groundY} width={x1 - x0} height={world.h - groundY + PAD} fill={`url(#${uid}-front)`} />
      {kind !== 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 14) }, (_, i) => (
        <path key={`l${i}`} d={`M${x0 + i * 14} ${groundY - 1} l4 ${4 + rand(i) * 4} l4 ${-4 - rand(i) * 4} Z`} fill={tint(g.top)} />
      ))}
      {kind === 'gravel'
        ? Array.from({ length: Math.floor((x1 - x0) / 7) }, (_, i) => (
          <circle key={`fp${i}`} cx={x0 + rand(i + 1500) * (x1 - x0)} cy={groundY + 6 + rand(i + 1900) * (SOIL_DEPTH - 8)}
            r={0.9 + rand(i + 2300) * 1.3} fill={tint(g.detail)} opacity=".75" />
        ))
        : Array.from({ length: Math.floor((x1 - x0) / 11) }, (_, i) => {
          const x = x0 + rand(i + 1500) * (x1 - x0);
          const y = groundY + 18 + rand(i + 1900) * (SOIL_DEPTH - 22);
          return (
            <path key={`ft${i}`} d={`M${x} ${y} q-2 -7 -5 -9 M${x} ${y} q1 -8 4 -10 M${x} ${y} q0 -6 0 -11`}
              stroke={tint(i % 3 ? g.top : g.deep)} strokeWidth="1.7" fill="none" strokeLinecap="round" opacity=".85" />
          );
        })}
      {kind === 'meadow' && Array.from({ length: Math.floor((x1 - x0) / 34) }, (_, i) => (
        <circle key={`ff${i}`} cx={x0 + rand(i + 2700) * (x1 - x0)} cy={groundY + 16 + rand(i + 3100) * (SOIL_DEPTH - 22)}
          r="2.8" fill={tint(i % 3 ? '#F4E9C8' : '#E8C86A')} />
      ))}
    </g>
  );
}

function HomeGarden({ layout, look, tint, night = 0, uid }) {
  const { world, garden, groundY } = layout;
  const bandTop = garden.bandTop;
  const x0 = -PAD;
  const x1 = world.w + PAD;
  const painted = GROUND_IMAGES[look.ground];

  return (
    <g>
      {painted ? (
        <PaintedGround image={painted} x0={x0} x1={x1} bandTop={bandTop} bottom={world.h}
          tint={tint} night={night} maskId={`${uid}-groundVeil`} />
      ) : (
        <DrawnGround kind={look.ground} x0={x0} x1={x1} world={world} bandTop={bandTop} groundY={groundY} tint={tint} uid={uid} />
      )}

      <Scenery bandTop={bandTop} night={night} maskId={`${uid}-treesVeil`} />
      <Fence kind={look.fence} x0={garden.x + 10} x1={garden.x + garden.w - 10} base={bandTop + 8}
        night={night} maskId={`${uid}-fenceVeil`} />
      <GardenPath kind={look.path} x0={garden.x + 30} x1={garden.x + garden.w - 30} cy={groundY - GARDEN_DEPTH * 0.24} tint={tint} />
    </g>
  );
}

export default memo(HomeGarden);
