/**
 * GeometryOverlay — draws the drawing instrument lying on a page.
 * --------------------------------------------------------------------------
 * Ruler (mm graduations, cm numbers), set square, protractor (1° graduations,
 * numbered every 10°) and compass (needle, pencil, dashed guide circle and its
 * radius). Everything is in page units inside the page's SVG, turned by the
 * instrument's angle; sizes meant for the eye (knobs, labels) are given in
 * screen pixels and divided by `k` (px per page unit) so they stay readable at
 * any zoom. What the instrument does with a pen is in lib/geometryTools.
 *
 * Props: { inst, k }
 */

import { useTranslation } from '../../i18n';
import { MM, RULER, SQUARE, PROTRACTOR, knobOf, knobStemOf, formatCm } from '../../lib/geometryTools';

const BODY = { fill: 'rgba(255,255,255,.62)', stroke: 'rgba(40,50,70,.55)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' };
const TICK = { fill: 'none', stroke: 'rgba(30,40,60,.75)', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' };
const INK = 'rgba(30,40,60,.85)';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Millimetre ticks along a leg of `mm` millimetres: tick i is drawn by `tick(position, length)`. */
function graduations(mm, tick) {
  const d = [];
  for (let i = 0; i <= mm; i++) d.push(tick(i * MM, (i % 10 === 0 ? 5.5 : i % 5 === 0 ? 3.8 : 2.2) * MM));
  return d.join(' ');
}

const RULER_TICKS = graduations(200, (x, len) => `M${x.toFixed(2)},0 V${len.toFixed(2)}`);
const SQUARE_TICKS = graduations(110, (p, len) => `M${p.toFixed(2)},0 V${len.toFixed(2)} M0,${p.toFixed(2)} H${len.toFixed(2)}`);
const PROTRACTOR_TICKS = (() => {
  const d = [];
  for (let a = 0; a <= 180; a++) {
    const t = (a * Math.PI) / 180;
    const len = (a % 10 === 0 ? 6 : a % 5 === 0 ? 4 : 2.4) * MM;
    const [c, s] = [Math.cos(t), -Math.sin(t)];
    const r = PROTRACTOR.r;
    d.push(`M${(r * c).toFixed(2)},${(r * s).toFixed(2)} L${((r - len) * c).toFixed(2)},${((r - len) * s).toFixed(2)}`);
  }
  return d.join(' ');
})();

function Label({ x, y, size, children, anchor = 'middle' }) {
  return <text x={x} y={y} fontSize={size} textAnchor={anchor} dominantBaseline="middle" fill={INK} fontFamily={FONT}>{children}</text>;
}

/** The rotation knob (on a stem when it sits outside the body), with the current angle beside it. */
function Knob({ at: [x, y], stem, angle, u }) {
  return (
    <g>
      {stem && <line x1={stem[0]} y1={stem[1]} x2={x} y2={y} style={{ ...TICK, strokeWidth: 1.5 }} />}
      <circle cx={x} cy={y} r={u(13)} style={{ fill: 'var(--accent)', fillOpacity: 0.9, stroke: '#fff', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }} />
      <path d={`M${x - u(6)},${y} A${u(6)},${u(6)} 0 1 1 ${x},${y + u(6)}`} style={{ fill: 'none', stroke: '#fff', strokeWidth: 1.6, vectorEffect: 'non-scaling-stroke' }} />
      <Label x={x + u(22)} y={y} size={u(12)} anchor="start">{`${Math.round(angle) % 360}°`}</Label>
    </g>
  );
}

export default function GeometryOverlay({ inst, k }) {
  const { lang } = useTranslation();
  const u = px => px / k;
  const knob = knobOf(inst);
  const cmLabels = (count, place) => Array.from({ length: count + 1 }, (_, cm) => place(cm));

  return (
    <g transform={`translate(${inst.x} ${inst.y}) rotate(${inst.angle})`} aria-hidden="true">
      {inst.type === 'ruler' && (
        <>
          <rect width={RULER.len} height={RULER.width} rx={1.2 * MM} style={BODY} />
          <path d={RULER_TICKS} style={TICK} />
          {cmLabels(20, cm => <Label key={cm} x={cm * 10 * MM} y={8.6 * MM} size={2.8 * MM}>{cm}</Label>)}
        </>
      )}

      {inst.type === 'square' && (
        <>
          <path d={`M0,0 H${SQUARE.leg} L0,${SQUARE.leg} Z`} style={BODY} />
          <path d={SQUARE_TICKS} style={TICK} />
          <path d={`M${6 * MM},0 V${6 * MM} H0`} style={TICK} />
          {cmLabels(11, cm => cm > 0 && (
            <g key={cm}>
              <Label x={cm * 10 * MM} y={8.4 * MM} size={2.6 * MM}>{cm}</Label>
              <Label x={8.4 * MM} y={cm * 10 * MM} size={2.6 * MM}>{cm}</Label>
            </g>
          ))}
        </>
      )}

      {inst.type === 'protractor' && (
        <>
          <path d={`M${-PROTRACTOR.r},0 A${PROTRACTOR.r},${PROTRACTOR.r} 0 0 1 ${PROTRACTOR.r},0 Z`} style={BODY} />
          <path d={PROTRACTOR_TICKS} style={TICK} />
          {Array.from({ length: 19 }, (_, i) => {
            const t = (i * 10 * Math.PI) / 180;
            const r = PROTRACTOR.r - 9 * MM;
            return <Label key={i} x={r * Math.cos(t)} y={-r * Math.sin(t)} size={2.4 * MM}>{i * 10}</Label>;
          })}
          <path d={`M${-u(8)},0 H${u(8)} M0,${-u(8)} V${u(8)}`} style={{ ...TICK, strokeWidth: 1.5 }} />
        </>
      )}

      {inst.type === 'compass' && (() => {
        const r = inst.radius;
        const hinge = [r / 2, -Math.max(25 * MM, r * 0.55)];
        const leg = { stroke: 'rgba(55,60,70,.9)', strokeWidth: 4, strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' };
        return (
          <>
            <circle r={r} style={{ fill: 'none', stroke: 'var(--accent)', strokeWidth: 1.2, strokeDasharray: '6 6', vectorEffect: 'non-scaling-stroke' }} />
            <line x1={0} y1={0} x2={hinge[0]} y2={hinge[1]} style={leg} />
            <line x1={hinge[0]} y1={hinge[1]} x2={r} y2={0} style={leg} />
            <circle cx={hinge[0]} cy={hinge[1]} r={u(7)} style={{ fill: 'rgba(55,60,70,.95)' }} />
            <circle r={u(9)} style={{ fill: '#fff', stroke: 'rgba(55,60,70,.9)', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }} />
            <circle r={u(2.5)} style={{ fill: 'rgba(55,60,70,.9)' }} />
            <circle cx={r} cy={0} r={u(10)} style={{ fill: 'var(--accent)', stroke: '#fff', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }} />
            <line x1={0} y1={0} x2={r} y2={0} style={{ ...TICK, strokeDasharray: '3 4' }} />
            <Label x={r / 2} y={u(14)} size={u(12)}>{formatCm(r, lang)}</Label>
          </>
        );
      })()}

      {knob && <Knob at={knob} stem={knobStemOf(inst)} angle={inst.angle} u={u} />}
    </g>
  );
}
