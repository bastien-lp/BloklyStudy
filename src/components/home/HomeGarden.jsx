/**
 * HomeGarden — the ground of the home scene and the garden's fixed decor.
 * --------------------------------------------------------------------------
 * An SVG group in world units (lib/house/houseLayout.js): the ground band
 * running under the whole scene (lawn, gravel or meadow), the front lawn
 * below the ground line (the same ground coming on towards the viewer, so
 * the house stands in its garden rather than on a block of earth), a couple
 * of shrubs left of the house, and on the
 * garden plot the fence along its back edge and the path from the garden
 * door. The objects a student places (lantern, bench, pond) and the bamboo
 * are drawn by GardenObjects, in the HTML layer, so they can be dragged and
 * stacked by depth.
 *
 * Outdoors, so every colour goes through `tint` (it darkens at night).
 * Props: { layout, look: { ground, fence, path }, tint, uid }
 */

import { memo } from 'react';
import { GROUNDS } from '../../lib/house/materials';
import { GARDEN_DEPTH, SOIL_DEPTH } from '../../lib/house/houseLayout';

const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const PAD = 600;

function Fence({ kind, x0, x1, base, tint }) {
  if (kind === 'none') return null;
  const w = x1 - x0;
  if (kind === 'hedge') {
    let d = `M${x0} ${base + 2}`;
    for (let x = x0, i = 0; x < x1; x += 30, i += 1) {
      const h = 54 + rand(i + 7) * 12;
      d += ` Q${x + 15} ${base - h - 10} ${Math.min(x1, x + 30)} ${base - h + 6}`;
    }
    d += ` L${x1} ${base + 2} Z`;
    return (
      <g>
        <path d={d} fill={tint('#55794A')} />
        <rect x={x0} y={base - 16} width={w} height="18" fill={tint('#46663D')} />
        {Array.from({ length: Math.floor(w / 22) }, (_, i) => (
          <circle key={i} cx={x0 + 10 + i * 22 + rand(i) * 8} cy={base - 26 - rand(i + 40) * 26} r="3"
            fill={tint('#7FA66A')} opacity=".7" />
        ))}
      </g>
    );
  }
  if (kind === 'woven') {
    const stakes = Math.max(2, Math.floor(w / 46));
    return (
      <g>
        {Array.from({ length: stakes + 1 }, (_, i) => (
          <rect key={i} x={x0 + (w * i) / stakes - 2.5} y={base - 62} width="5" height="62" rx="2" fill={tint('#7A5C3E')} />
        ))}
        {[14, 26, 38, 50].map((h, r) => {
          let d = `M${x0} ${base - h}`;
          for (let x = x0; x < x1; x += 23) d += ` q11.5 ${r % 2 ? 4 : -4} 23 0`;
          return <path key={h} d={d} fill="none" stroke={tint(r % 2 ? '#A07E57' : '#8E6E4A')} strokeWidth="5.5" strokeLinecap="round" />;
        })}
      </g>
    );
  }
  if (kind === 'iron') {
    return (
      <g stroke={tint('#2F3236')} fill={tint('#2F3236')}>
        <line x1={x0} y1={base - 50} x2={x1} y2={base - 50} strokeWidth="2.5" />
        <line x1={x0} y1={base - 12} x2={x1} y2={base - 12} strokeWidth="2.5" />
        {Array.from({ length: Math.floor(w / 12) + 1 }, (_, i) => {
          const x = x0 + i * 12;
          return (
            <g key={i}>
              <line x1={x} y1={base} x2={x} y2={base - 58} strokeWidth="1.8" />
              <path d={`M${x - 3} ${base - 58} L${x} ${base - 65} L${x + 3} ${base - 58} Z`} stroke="none" />
            </g>
          );
        })}
      </g>
    );
  }
  // picket
  const count = Math.floor(w / 17);
  return (
    <g>
      <rect x={x0} y={base - 40} width={w} height="4.5" fill={tint('#D9D0C1')} />
      <rect x={x0} y={base - 18} width={w} height="4.5" fill={tint('#D9D0C1')} />
      {Array.from({ length: count + 1 }, (_, i) => {
        const x = x0 + i * 17;
        return (
          <g key={i}>
            <path d={`M${x} ${base} V${base - 48} L${x + 4.5} ${base - 55} L${x + 9} ${base - 48} V${base} Z`} fill={tint('#F1EBDF')} />
            <path d={`M${x + 6.5} ${base} V${base - 50} L${x + 9} ${base - 48} V${base} Z`} fill={tint('#D6CCBB')} />
          </g>
        );
      })}
    </g>
  );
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

function HomeGarden({ layout, look, tint, uid }) {
  const { world, garden, groundY } = layout;
  const g = GROUNDS[look.ground] || GROUNDS.lawn;
  const bandTop = garden.bandTop;
  const x0 = -PAD;
  const x1 = world.w + PAD;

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
      {look.ground !== 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 26) }, (_, i) => {
        const x = x0 + i * 26 + rand(i) * 14;
        const y = bandTop + 8 + rand(i + 70) * (GARDEN_DEPTH - 14);
        return (
          <path key={i} d={`M${x} ${y} q-2 -7 -5 -9 M${x} ${y} q1 -8 4 -10`}
            stroke={tint(g.detail)} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".8" />
        );
      })}
      {look.ground === 'meadow' && Array.from({ length: Math.floor((x1 - x0) / 38) }, (_, i) => (
        <circle key={`f${i}`} cx={x0 + i * 38 + rand(i + 5) * 20} cy={bandTop + 10 + rand(i + 200) * (GARDEN_DEPTH - 20)}
          r="2.6" fill={tint(i % 3 ? '#F4E9C8' : '#E8C86A')} />
      ))}
      {look.ground === 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 9) }, (_, i) => (
        <circle key={`g${i}`} cx={x0 + i * 9 + rand(i) * 5} cy={bandTop + 4 + rand(i + 400) * (GARDEN_DEPTH - 8)}
          r={0.8 + rand(i + 800) * 1.1} fill={tint(g.detail)} opacity=".7" />
      ))}

      {/* shrubs left of the house */}
      {[0, 1].map(i => {
        const cx = 40 + i * 34;
        const base = bandTop + 34 + i * 14;
        return (
          <g key={i}>
            <ellipse cx={cx} cy={base + 2} rx="30" ry="6" fill="#000" opacity=".1" />
            <path d={`M${cx - 30} ${base} Q${cx - 34} ${base - 40} ${cx - 6} ${base - 46} Q${cx + 10} ${base - 64} ${cx + 26} ${base - 38} Q${cx + 36} ${base - 16} ${cx + 28} ${base} Z`}
              fill={tint(i ? '#6E9356' : '#5A7F4B')} />
            <circle cx={cx - 8} cy={base - 36} r="4" fill={tint('#8FB273')} opacity=".7" />
          </g>
        );
      })}

      <Fence kind={look.fence} x0={garden.x + 10} x1={garden.x + garden.w - 10} base={bandTop + 8} tint={tint} />
      <GardenPath kind={look.path} x0={garden.x + 30} x1={garden.x + garden.w - 30} cy={groundY - GARDEN_DEPTH * 0.24} tint={tint} />

      {/* the front lawn: the ground comes on towards the viewer, a shade
          darker, with the band's grass leaning over its edge */}
      <rect x={x0} y={groundY} width={x1 - x0} height={world.h - groundY + PAD} fill={`url(#${uid}-front)`} />
      {look.ground !== 'gravel' && Array.from({ length: Math.floor((x1 - x0) / 14) }, (_, i) => (
        <path key={`l${i}`} d={`M${x0 + i * 14} ${groundY - 1} l4 ${4 + rand(i) * 4} l4 ${-4 - rand(i) * 4} Z`} fill={tint(g.top)} />
      ))}
      {look.ground === 'gravel'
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
      {look.ground === 'meadow' && Array.from({ length: Math.floor((x1 - x0) / 34) }, (_, i) => (
        <circle key={`ff${i}`} cx={x0 + rand(i + 2700) * (x1 - x0)} cy={groundY + 16 + rand(i + 3100) * (SOIL_DEPTH - 22)}
          r="2.8" fill={tint(i % 3 ? '#F4E9C8' : '#E8C86A')} />
      ))}
    </g>
  );
}

export default memo(HomeGarden);
