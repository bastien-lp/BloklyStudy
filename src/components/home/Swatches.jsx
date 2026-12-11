/**
 * Swatches — a small code-drawn preview of each option of the home scene.
 * --------------------------------------------------------------------------
 * One 52 × 52 SVG per option, in the colours the renderer uses
 * (lib/house/materials.js), so what a student picks in a toolbar is what
 * appears in the house. No image, no emoji: a few shapes per option, the
 * same rounded stroke everywhere.
 *
 * <Swatch group="wallpaper" id="botanical" />
 */

import { memo } from 'react';
import {
  PAINTS, FLOORINGS, SKIRTINGS, FACADES, ROOF_COLORS, GROUNDS, HORIZON_IMAGES,
} from '../../lib/house/materials';

const S = 52;
const WALL = PAINTS.cream.base;
const WALL_DEEP = PAINTS.cream.deep;
const OAK = FLOORINGS.oak.base;
const SKY_A = '#A9C9E4';
const SKY_B = '#F3E6CF';
const GREEN = '#7FA35C';

function Wallpaper({ id }) {
  const c = WALL_DEEP;
  const motif = {
    stripes: [6, 16, 26, 36, 46].map(x => <rect key={x} x={x} y="0" width="4" height={S} fill={c} />),
    dots: [8, 22, 36, 50].flatMap((y, r) => [6, 20, 34, 48].map(x => (
      <circle key={`${x}-${y}`} cx={x + (r % 2) * 7} cy={y} r="2.2" fill={c} />
    ))),
    grid: [
      ...[10, 23, 36, 49].map(x => <line key={`v${x}`} x1={x} y1="0" x2={x} y2={S} stroke={c} strokeWidth="1.4" />),
      ...[10, 23, 36, 49].map(y => <line key={`h${y}`} x1="0" y1={y} x2={S} y2={y} stroke={c} strokeWidth="1.4" />),
    ],
    herringbone: [0, 13, 26, 39].map(y => (
      <path key={y} d={`M0 ${y + 10} l6.5 -6 l6.5 6 l6.5 -6 l6.5 6 l6.5 -6 l6.5 6 l6.5 -6 l6.5 6`}
        fill="none" stroke={c} strokeWidth="1.8" strokeLinejoin="round" />
    )),
    botanical: [[14, 16, 1], [38, 12, -1], [26, 34, 1], [10, 44, -1], [44, 40, 1]].map(([x, y, d]) => (
      <g key={`${x}${y}`} stroke={c} strokeWidth="1.4" strokeLinecap="round" fill="none">
        <path d={`M${x} ${y + 8} Q${x + d * 2} ${y} ${x} ${y - 8}`} />
        <path d={`M${x} ${y} q${d * 6} -3 ${d * 7} -8 q${-d * 5} 0 ${-d * 7} 8 z`} fill={c} />
        <path d={`M${x} ${y + 4} q${-d * 6} -2 ${-d * 7} -7 q${d * 5} 0 ${d * 7} 7 z`} fill={c} />
      </g>
    )),
  }[id];
  return <>{motif}</>;
}

function Flooring({ id }) {
  const f = FLOORINGS[id] || FLOORINGS.oak;
  return (
    <g>
      <rect width={S} height={S} fill={f.base} />
      {(id === 'oak' || id === 'darkWood') && [11, 24, 37].map((y, i) => (
        <g key={y} stroke={f.seam} strokeWidth="1.4">
          <line x1="0" y1={y} x2={S} y2={y} />
          <line x1={14 + i * 11} y1={y - 13} x2={14 + i * 11} y2={y} />
          <line x1={40 - i * 9} y1={y} x2={40 - i * 9} y2={y + 13} />
        </g>
      ))}
      {id === 'herringbone' && [0, 12, 24, 36, 48].map(x => (
        <path key={x} d={`M${x} 0 l8 8 l-8 8 l8 8 l-8 8 l8 8 l-8 8 l8 8`} fill="none" stroke={f.seam} strokeWidth="1.5" />
      ))}
      {id === 'tiles' && [13, 26, 39].map(v => (
        <g key={v} stroke={f.seam} strokeWidth="1.4">
          <line x1={v} y1="0" x2={v} y2={S} />
          <line x1="0" y1={v} x2={S} y2={v} />
        </g>
      ))}
      {id === 'concrete' && [[12, 14], [33, 9], [40, 30], [18, 38], [28, 24]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" fill={f.seam} />
      ))}
      {id === 'carpet' && [8, 16, 24, 32, 40, 48].map(y => (
        <line key={y} x1="0" y1={y} x2={S} y2={y} stroke={f.seam} strokeWidth="1" strokeDasharray="2 3" />
      ))}
    </g>
  );
}

/** A little wall with the floor at its foot, the base of several swatches. */
function WallFloor({ paint = WALL, children, floorY = 40 }) {
  return (
    <g>
      <rect width={S} height={floorY} fill={paint} />
      <rect y={floorY} width={S} height={S - floorY} fill={OAK} />
      {children}
    </g>
  );
}

/** A little house, for the roof and facade swatches. */
function MiniHouse({ roof = 'gable', roofColor = 'slate', facade = 'render' }) {
  const rc = ROOF_COLORS[roofColor] || ROOF_COLORS.slate;
  const fc = FACADES[facade] || FACADES.render;
  const roofPath = {
    gable: 'M8 26 L26 11 L44 26 Z',
    mono: 'M8 26 L8 18 L44 12 L44 26 Z',
    flat: 'M10 21 H42 V26 H10 Z',
  }[roof];
  return (
    <g>
      <rect width={S} height={S} fill={SKY_A} />
      <rect y="42" width={S} height="10" fill={GREEN} />
      <rect x="11" y="25" width="30" height="18" fill={fc.base} />
      <path d={roofPath} fill={rc.base} stroke={rc.edge} strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="22" y="32" width="8" height="11" rx="1" fill={fc.shade} />
    </g>
  );
}

function Facade({ id }) {
  const fc = FACADES[id] || FACADES.render;
  return (
    <g>
      <rect width={S} height={S} fill={fc.base} />
      {id === 'wood' && [9, 18, 27, 36, 45].map(x => <line key={x} x1={x} y1="0" x2={x} y2={S} stroke={fc.line} strokeWidth="1.6" />)}
      {id === 'stone' && [0, 13, 26, 39].map((y, r) => (
        <g key={y} stroke={fc.line} strokeWidth="1.2">
          <line x1="0" y1={y} x2={S} y2={y} />
          {[0, 1, 2].map(i => <line key={i} x1={(r % 2 ? 9 : 18) + i * 18} y1={y} x2={(r % 2 ? 9 : 18) + i * 18} y2={y + 13} />)}
        </g>
      ))}
      {id === 'brick' && [0, 7, 14, 21, 28, 35, 42, 49].map((y, r) => (
        <g key={y} stroke={fc.line} strokeWidth="1.2">
          <line x1="0" y1={y} x2={S} y2={y} />
          {[0, 1, 2, 3].map(i => <line key={i} x1={(r % 2 ? 6 : 13) + i * 14} y1={y} x2={(r % 2 ? 6 : 13) + i * 14} y2={y + 7} />)}
        </g>
      ))}
      {id === 'render' && <rect x="0" y="0" width={S} height="14" fill={fc.shade} opacity=".35" />}
    </g>
  );
}

function Ground({ id }) {
  const g = GROUNDS[id] || GROUNDS.lawn;
  return (
    <g>
      <rect width={S} height={S} fill={g.top} />
      <rect y="38" width={S} height="14" fill={g.front} />
      {id === 'lawn' && [[8, 12], [20, 24], [36, 10], [44, 28], [14, 32]].map(([x, y]) => (
        <path key={`${x}${y}`} d={`M${x} ${y} l2 -5 M${x + 3} ${y} l-1 -6`} stroke={g.detail} strokeWidth="1.4" strokeLinecap="round" />
      ))}
      {id === 'gravel' && [[8, 10], [18, 22], [30, 12], [42, 24], [12, 30], [36, 32], [24, 6]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill={g.detail} />
      ))}
      {id === 'meadow' && [[10, 14], [26, 22], [40, 12], [18, 30], [44, 30]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="2.4" fill={g.detail} />
      ))}
    </g>
  );
}

function Fence({ id }) {
  const base = (
    <>
      <rect width={S} height={S} fill={SKY_A} />
      <rect y="38" width={S} height="14" fill={GROUNDS.lawn.top} />
    </>
  );
  const fence = {
    picket: (
      <g fill="#F3EEE4" stroke="#CFC6B6" strokeWidth=".8">
        <rect x="2" y="27" width={S - 4} height="3" />
        {[6, 15, 24, 33, 42].map(x => <path key={x} d={`M${x} 40 V22 l3 -3 l3 3 V40 Z`} />)}
      </g>
    ),
    woven: (
      <g>
        {[22, 28, 34].map(y => <rect key={y} x="3" y={y} width={S - 6} height="5" rx="2" fill="#A98157" stroke="#7E5E3E" strokeWidth=".8" />)}
        {[4, 46].map(x => <rect key={x} x={x - 2} y="18" width="4" height="22" fill="#6B4E33" />)}
      </g>
    ),
    hedge: <path d="M0 40 V26 Q6 16 13 24 Q19 14 26 23 Q33 14 39 24 Q46 16 52 26 V40 Z" fill="#567A43" />,
    iron: (
      <g stroke="#34383C" strokeWidth="1.6" strokeLinecap="round">
        <line x1="2" y1="24" x2="50" y2="24" />
        {[6, 13, 20, 27, 34, 41, 48].map(x => <line key={x} x1={x} y1="20" x2={x} y2="40" />)}
      </g>
    ),
    none: null,
  }[id];
  return <g>{base}{fence}</g>;
}

function GardenPathSwatch({ id }) {
  const g = GROUNDS.lawn;
  const path = {
    stones: [[10, 30, 7], [24, 36, 8], [40, 30, 7], [30, 22, 5]].map(([x, y, r]) => (
      <ellipse key={`${x}${y}`} cx={x} cy={y} rx={r} ry={r * 0.6} fill="#D6CFC3" stroke="#B5AC9C" strokeWidth="1" />
    )),
    gravel: <path d="M0 34 Q26 22 52 34 V44 Q26 32 0 44 Z" fill="#DDD3C1" />,
    boards: [6, 18, 30, 42].map(x => <rect key={x} x={x} y="26" width="9" height="16" rx="1" fill="#B58C61" stroke="#8C6A47" strokeWidth="1" />),
    none: null,
  }[id];
  return (
    <g>
      <rect width={S} height={S} fill={g.top} />
      {path}
    </g>
  );
}

/** A painted horizon: a square of its picture, centred on its horizon row. */
function PaintedHorizon({ image }) {
  const side = image.h * 0.62;
  const vx = (image.w - side) / 2;
  const vy = Math.max(0, Math.min(image.h - side, image.horizonRow - side * 0.62));
  return (
    <svg x="0" y="0" width={S} height={S} viewBox={`${vx} ${vy} ${side} ${side}`} preserveAspectRatio="xMidYMid slice">
      <image href={image.src} width={image.w} height={image.h} />
    </svg>
  );
}

function Horizon({ id }) {
  const painted = HORIZON_IMAGES[id];
  const scene = painted ? null : {
    forest: [8, 18, 28, 38, 48].map((x, i) => (
      <path key={x} d={`M${x} 40 L${x - 6} 40 L${x} ${22 - (i % 2) * 6} L${x + 6} 40 Z`} fill="#4F6E4A" />
    )),
    hills: (
      <g>
        <path d="M0 40 Q14 18 28 32 Q40 22 52 30 V40 Z" fill="#8FAA78" />
        <path d="M0 40 Q20 30 36 38 Q46 34 52 36 V40 Z" fill="#6F8E5C" />
      </g>
    ),
    city: [[4, 22, 9], [14, 16, 8], [23, 26, 10], [34, 12, 7], [42, 20, 9]].map(([x, y, w]) => (
      <rect key={x} x={x} y={y} width={w} height={40 - y} fill="#7A8694" />
    )),
    sea: (
      <g>
        <rect y="28" width={S} height="12" fill="#5F93B5" />
        <path d="M6 33 q3 -2 6 0 M26 36 q3 -2 6 0 M40 31 q3 -2 6 0" stroke="#D9ECF6" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>
    ),
  }[id];
  return (
    <g>
      <defs>
        <linearGradient id={`sw-sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY_A} />
          <stop offset="1" stopColor={SKY_B} />
        </linearGradient>
      </defs>
      <rect width={S} height={S} fill={`url(#sw-sky-${id})`} />
      {painted ? <PaintedHorizon image={painted} /> : scene}
      {!painted && <rect y="40" width={S} height="12" fill={GROUNDS.lawn.top} />}
    </g>
  );
}

function GardenItem({ id }) {
  const item = {
    lantern: (
      <g>
        <line x1="26" y1="44" x2="26" y2="22" stroke="#3E3A36" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="20" y="10" width="12" height="14" rx="2" fill="#FFE2A3" stroke="#3E3A36" strokeWidth="1.6" />
        <path d="M18 10 h16 l-3 -4 h-10 z" fill="#3E3A36" />
      </g>
    ),
    bench: (
      <g stroke="#6B4E33" strokeWidth="1.2">
        <rect x="8" y="22" width="36" height="5" rx="1.5" fill="#B58C61" />
        <rect x="8" y="30" width="36" height="5" rx="1.5" fill="#A27A51" />
        <path d="M12 35 v9 M40 35 v9" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    ),
    pond: (
      <g>
        <ellipse cx="26" cy="34" rx="20" ry="8" fill="#8C8172" />
        <ellipse cx="26" cy="33" rx="17" ry="6" fill="#5E95B3" />
        <ellipse cx="20" cy="32" rx="4" ry="1.4" fill="#BFE0EE" opacity=".8" />
        <circle cx="33" cy="33" r="2.4" fill="#6E9F4A" />
      </g>
    ),
  }[id];
  return (
    <g>
      <rect width={S} height={S} fill={SKY_B} />
      <rect y="40" width={S} height="12" fill={GROUNDS.lawn.top} />
      {item}
    </g>
  );
}

function SwatchBody({ group, id }) {
  switch (group) {
    case 'paint': {
      const p = PAINTS[id] || PAINTS.cream;
      return (
        <g>
          <rect width={S} height={S} fill={p.base} />
          <rect y="38" width={S} height="14" fill={p.deep} />
        </g>
      );
    }
    case 'wallpaper':
      return <WallFloor floorY={S}><Wallpaper id={id} /></WallFloor>;
    case 'flooring':
      return <Flooring id={id} />;
    case 'skirting':
      return (
        <WallFloor floorY={38}>
          {SKIRTINGS[id] && <rect y="31" width={S} height="7" fill={SKIRTINGS[id]} />}
        </WallFloor>
      );
    case 'facade':
      return <Facade id={id} />;
    case 'roof':
      return <MiniHouse roof={id} />;
    case 'roofColor':
      return <MiniHouse roofColor={id} />;
    case 'ground':
      return <Ground id={id} />;
    case 'fence':
      return <Fence id={id} />;
    case 'path':
      return <GardenPathSwatch id={id} />;
    case 'horizon':
      return <Horizon id={id} />;
    case 'gardenItem':
      return <GardenItem id={id} />;
    default:
      return <rect width={S} height={S} fill={WALL} />;
  }
}

function Swatch({ group, id }) {
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" height="100%" aria-hidden="true" style={{ display: 'block' }}>
      <SwatchBody group={group} id={id} />
    </svg>
  );
}

export default memo(Swatch);
