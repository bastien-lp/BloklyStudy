/**
 * HouseStructure — the shell of the house, drawn over its rooms.
 * --------------------------------------------------------------------------
 * An SVG group in world units, from lib/house/houseLayout.js: the slabs
 * between floors, the thin walls between rooms with their doorways, the
 * outer walls cut in the facade material (render, light wood cladding, white
 * stone, brick), the glazed door to the garden and its step, the foundation,
 * and the roofs (mono-pitch, gable or flat with a parapet; lower parts of the
 * house get a lean-to or a flat roof against the wall above).
 *
 * Everything outdoors goes through `tint` (lib/house/dayLight.js), so the
 * shell sinks into the night with the garden. Memoised on what it draws.
 *
 * Props: { layout, exterior, uid, tint }
 */

import { memo } from 'react';
import { FACADES, ROOF_COLORS } from '../../lib/house/materials';
import { DOOR_H, ROOF_OVERHANG, ROOF_THICK, PLINTH } from '../../lib/house/houseLayout';

const PARTITION = '#DED4C5';
const PARTITION_EDGE = '#C7BBA9';
const PASSAGE = '#B5A898';
const DOOR_WOOD = '#8C6A4A';
const GLASS = '#CFE3EA';

/** The facade material as an SVG pattern, aligned on the world. */
function FacadePattern({ id, kind, c }) {
  const common = { id, patternUnits: 'userSpaceOnUse' };
  if (kind === 'brick') {
    return (
      <pattern {...common} width="28" height="14">
        <rect width="28" height="14" fill={c.base} />
        <path d="M0 0.5H28 M0 7.5H28 M7 0.5V7.5 M21 7.5V14" stroke={c.line} strokeWidth="1.3" />
      </pattern>
    );
  }
  if (kind === 'wood') {
    return (
      <pattern {...common} width="12" height="40">
        <rect width="12" height="40" fill={c.base} />
        <path d="M0.5 0V40" stroke={c.line} strokeWidth="1.2" />
        <path d="M4 6V14" stroke={c.shade} strokeWidth=".8" opacity=".6" />
      </pattern>
    );
  }
  if (kind === 'stone') {
    return (
      <pattern {...common} width="36" height="24">
        <rect width="36" height="24" fill={c.base} />
        <path d="M0 0.5H36 M0 12.5H36 M12 0.5V12.5 M30 12.5V24" stroke={c.line} strokeWidth="1" />
      </pattern>
    );
  }
  return (
    <pattern {...common} width="40" height="40">
      <rect width="40" height="40" fill={c.base} />
      <circle cx="9" cy="13" r=".8" fill={c.line} opacity=".5" />
      <circle cx="29" cy="31" r=".8" fill={c.line} opacity=".5" />
    </pattern>
  );
}

/** One wall: plain, or with its doorway (a passage, a glazed door, the garden door). */
function Wall({ wall, facadeFill, edge, tint }) {
  const outer = wall.kind !== 'inner';
  const fill = outer ? facadeFill : PARTITION;
  const doorTop = wall.y + wall.h - DOOR_H;
  if (!wall.door) {
    return (
      <g>
        <rect x={wall.x} y={wall.y} width={wall.w} height={wall.h} fill={fill} />
        <line x1={wall.x + 0.5} y1={wall.y} x2={wall.x + 0.5} y2={wall.y + wall.h} stroke={outer ? edge : PARTITION_EDGE} strokeWidth="1" />
        <line x1={wall.x + wall.w - 0.5} y1={wall.y} x2={wall.x + wall.w - 0.5} y2={wall.y + wall.h} stroke={outer ? edge : PARTITION_EDGE} strokeWidth="1" />
      </g>
    );
  }
  return (
    <g>
      <rect x={wall.x} y={wall.y} width={wall.w} height={doorTop - wall.y} fill={fill} />
      <line x1={wall.x} y1={doorTop} x2={wall.x + wall.w} y2={doorTop} stroke={outer ? edge : PARTITION_EDGE} strokeWidth="1.4" />
      {wall.kind === 'inner' ? (
        <rect x={wall.x} y={doorTop + 1} width={wall.w} height={DOOR_H - 1} fill={PASSAGE} />
      ) : (
        <g>
          <rect x={wall.x} y={doorTop + 1} width={wall.w} height={DOOR_H - 1} fill={tint(GLASS)} opacity=".75" />
          <rect x={wall.x + 0.5} y={doorTop + 1} width={wall.w - 1} height={DOOR_H - 1.5} fill="none" stroke={tint(DOOR_WOOD)} strokeWidth="2" />
          <line x1={wall.x + wall.w / 2} y1={doorTop + DOOR_H * 0.52} x2={wall.x + wall.w / 2} y2={doorTop + DOOR_H * 0.62}
            stroke={tint('#3B3128')} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {wall.gardenDoor && (
        <g>
          {/* the step and the mat outside the garden door */}
          <rect x={wall.x + wall.w - 2} y={wall.y + wall.h - 7} width="34" height="7" rx="1.5" fill={tint('#B9B1A4')} />
          <rect x={wall.x + wall.w + 2} y={wall.y + wall.h - 9} width="22" height="2.5" rx="1" fill={tint('#8C6A4A')} />
        </g>
      )}
    </g>
  );
}

/** A gutter, at the low end of a pitched roof. */
const Gutter = ({ x, y, color }) => <circle cx={x} cy={y} r="4.5" fill={color} />;

function Roof({ roof, facadeFill, c, rc, tint }) {
  const { x0, x1, baseY, h, style } = roof;
  const T = ROOF_THICK;
  const leftOH = roof.leanLeft ? 0 : ROOF_OVERHANG;
  const rightOH = ROOF_OVERHANG;
  const board = tint(rc.base);
  const boardEdge = tint(rc.edge);
  const attic = tint('#8F7E6B');

  if (style === 'flat') {
    const parapetW = 12;
    const parapetH = 24;
    return (
      <g>
        <rect x={x0} y={baseY - T} width={x1 - x0} height={T} fill={facadeFill} />
        <rect x={x0} y={baseY - T - 3} width={x1 - x0} height="3" fill={boardEdge} />
        {!roof.leanLeft && <rect x={x0} y={baseY - T - parapetH} width={parapetW} height={parapetH} fill={facadeFill} />}
        <rect x={x1 - parapetW} y={baseY - T - parapetH} width={parapetW} height={parapetH} fill={facadeFill} />
        {!roof.leanLeft && <rect x={x0 - 2} y={baseY - T - parapetH - 4} width={parapetW + 4} height="4" rx="1" fill={board} />}
        <rect x={x1 - parapetW - 2} y={baseY - T - parapetH - 4} width={parapetW + 4} height="4" rx="1" fill={board} />
        <line x1={x0} y1={baseY - 0.5} x2={x1} y2={baseY - 0.5} stroke={tint(c.line)} strokeWidth="1" />
      </g>
    );
  }

  if (style === 'gable') {
    const mid = (x0 + x1) / 2;
    const peak = baseY - h;
    const slope = h / ((x1 - x0) / 2);
    const yAt = x => peak + Math.abs(x - mid) * slope;
    const lx = x0 - leftOH;
    const rx = x1 + rightOH;
    return (
      <g>
        <path d={`M${x0} ${baseY} L${mid} ${peak + 4} L${x1} ${baseY} Z`} fill={facadeFill} />
        <path d={`M${x0 + 16} ${baseY - 2} L${mid} ${peak + 22} L${x1 - 16} ${baseY - 2} Z`} fill={attic} />
        <path d={`M${x0 + 16} ${baseY - 2} L${mid} ${peak + 22} L${x1 - 16} ${baseY - 2} Z`} fill="#000" opacity=".12" />
        <circle cx={mid} cy={baseY - h * 0.42} r="9" fill={tint('#2D3A48')} stroke={tint('#F1ECE3')} strokeWidth="2.5" />
        <path d={`M${lx} ${yAt(lx)} L${mid} ${peak - T * 0.2} L${rx} ${yAt(rx)} L${rx} ${yAt(rx) + T} L${mid} ${peak + T} L${lx} ${yAt(lx) + T} Z`} fill={board} />
        <path d={`M${lx} ${yAt(lx)} L${mid} ${peak - T * 0.2} L${rx} ${yAt(rx)}`} fill="none" stroke="#FFFFFF" strokeOpacity=".22" strokeWidth="1.5" />
        <path d={`M${lx} ${yAt(lx) + T} L${mid} ${peak + T} L${rx} ${yAt(rx) + T}`} fill="none" stroke={boardEdge} strokeWidth="2" />
        <Gutter x={lx + 3} y={yAt(lx) + T + 3} color={boardEdge} />
        <Gutter x={rx - 3} y={yAt(rx) + T + 3} color={boardEdge} />
      </g>
    );
  }

  // mono-pitch: rises to the right, or (a lean-to) rises to the wall on its left
  const low = 16;
  const lx = x0 - leftOH;
  const rx = x1 + rightOH;
  const yAt = x => {
    const t = (x - x0) / (x1 - x0);
    return roof.leanLeft ? baseY - h + (h - low) * t : baseY - low - (h - low) * t;
  };
  return (
    <g>
      <path d={`M${x0} ${baseY} L${x0} ${yAt(x0) + T} L${x1} ${yAt(x1) + T} L${x1} ${baseY} Z`} fill={facadeFill} />
      <path d={`M${x0 + 14} ${baseY - 2} L${x0 + 14} ${yAt(x0 + 14) + T + 8} L${x1 - 14} ${yAt(x1 - 14) + T + 8} L${x1 - 14} ${baseY - 2} Z`} fill={attic} />
      <path d={`M${x0 + 14} ${baseY - 2} L${x0 + 14} ${yAt(x0 + 14) + T + 8} L${x1 - 14} ${yAt(x1 - 14) + T + 8} L${x1 - 14} ${baseY - 2} Z`} fill="#000" opacity=".12" />
      <path d={`M${lx} ${yAt(lx)} L${rx} ${yAt(rx)} L${rx} ${yAt(rx) + T} L${lx} ${yAt(lx) + T} Z`} fill={board} />
      <line x1={lx} y1={yAt(lx)} x2={rx} y2={yAt(rx)} stroke="#FFFFFF" strokeOpacity=".22" strokeWidth="1.5" />
      <line x1={lx} y1={yAt(lx) + T} x2={rx} y2={yAt(rx) + T} stroke={boardEdge} strokeWidth="2" />
      <Gutter x={roof.leanLeft ? rx - 3 : lx + 3} y={(roof.leanLeft ? yAt(rx) : yAt(lx)) + T + 3} color={boardEdge} />
    </g>
  );
}

function HouseStructure({ layout, exterior, uid, tint }) {
  const facade = FACADES[exterior.facade] || FACADES.render;
  const c = { base: tint(facade.base), shade: tint(facade.shade), line: tint(facade.line) };
  const rc = ROOF_COLORS[exterior.roofColor] || ROOF_COLORS.slate;
  const patternId = `${uid}-facade`;
  const facadeFill = `url(#${patternId})`;

  return (
    <g>
      <defs><FacadePattern id={patternId} kind={exterior.facade} c={c} /></defs>

      {layout.slabs.map((s, i) => (
        s.kind === 'base' ? (
          <g key={`s${i}`}>
            <rect x={s.x} y={s.y} width={s.w} height={PLINTH} fill={c.shade} />
            <rect x={s.x} y={s.y} width={s.w} height="3" fill={c.line} />
            <rect x={s.x} y={s.y + PLINTH - 4} width={s.w} height="4" fill="#000" opacity=".12" />
          </g>
        ) : (
          <g key={`s${i}`}>
            <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={facadeFill} />
            <rect x={s.x} y={s.y + s.h - 2} width={s.w} height="2" fill={c.line} />
            <line x1={s.x} y1={s.y + 0.6} x2={s.x + s.w} y2={s.y + 0.6} stroke="#FFFFFF" strokeOpacity=".3" strokeWidth="1.2" />
          </g>
        )
      ))}

      {layout.walls.map((w, i) => <Wall key={`w${i}`} wall={w} facadeFill={facadeFill} edge={c.line} tint={tint} />)}

      {layout.roofs.map((r, i) => <Roof key={`r${i}`} roof={r} facadeFill={facadeFill} c={c} rc={rc} tint={tint} />)}
    </g>
  );
}

export default memo(HouseStructure);
