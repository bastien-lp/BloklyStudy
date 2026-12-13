/**
 * MethodArt — three diagrams for the landing page's "methods" section.
 * --------------------------------------------------------------------------
 * Each one explains its idea instead of decorating it. They are decorative
 * next to the text that explains them (aria-hidden), and the only characters
 * inside are numbers, so there is nothing to translate.
 *
 *   SpacedRepetitionArt — forgetting curves: each review at +1, +7 and +30
 *                         days restores the memory, and it then fades slower
 *   ActiveRecallArt     — a question card flipped over to its answer
 *   PomodoroArt         — a 25 + 5 minute dial, and finished sessions piling
 *                         up as the logo's blocks
 *
 * Drawn on a 320 × 200 grid in the Aube palette and the logo's block colours,
 * with one stroke weight and round caps throughout. The tinted tile behind
 * them comes from `.lp-method-art` in landing.css.
 */

import { useId } from 'react';
import { LOGO_BLOCK_COLORS } from '../../lib/brandColors';

const INK = '#1a1612';
const MUTED = '#8a7050';
const ACCENT = '#c85c0a';
const CARD = '#fffdf9';
const LINE = 'rgba(150, 90, 20, .18)';
const [GREEN, YELLOW, RED] = LOGO_BLOCK_COLORS;
const GOLD = '#D4A511';

/** A gradient id that is unique per instance and safe inside url(#…). */
function useSvgId(name) {
  return `${name}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

/* ── Spaced repetition ─────────────────────────────────────────────────── */

const CURVE_TOP = 46;
const CURVE_BASE = 156;
const CURVE_RIGHT = 292;

/** Study, then the three reviews; `spread` is how slowly memory fades after each. */
const REVIEWS = [
  { x: 40, spread: 20, color: RED.fill, label: '0' },
  { x: 82, spread: 40, color: ACCENT, label: '+1' },
  { x: 140, spread: 80, color: GOLD, label: '+7' },
  { x: 214, spread: 260, color: GREEN.fill, label: '+30' },
];

/** Height of the forgetting curve `dx` units after a review. */
function retentionY(dx, spread) {
  return CURVE_TOP + (1 - Math.exp(-dx / spread)) * (CURVE_BASE - CURVE_TOP) * 0.9;
}

/** Each segment's curve and the area under it, computed once. */
const SEGMENTS = REVIEWS.map((review, i) => {
  const end = REVIEWS[i + 1]?.x ?? CURVE_RIGHT;
  const points = [];
  for (let x = review.x; x < end; x += 3) points.push([x, retentionY(x - review.x, review.spread)]);
  points.push([end, retentionY(end - review.x, review.spread)]);
  const line = `M${points.map(([x, y]) => `${x} ${y.toFixed(1)}`).join(' L')}`;
  return {
    ...review,
    line,
    area: `${line} L${end} ${CURVE_BASE} L${review.x} ${CURVE_BASE} Z`,
    endY: points[points.length - 1][1],
  };
});

export function SpacedRepetitionArt() {
  const fade = useSvgId('lp-fade');
  return (
    <svg className="lp-method-art" viewBox="0 0 320 200" aria-hidden="true">
      <defs>
        {SEGMENTS.map((s, i) => (
          <linearGradient key={i} id={`${fade}-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={s.color} stopOpacity=".24" />
            <stop offset="1" stopColor={s.color} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>

      {/* 100 % line and time axis */}
      <line x1="28" y1={CURVE_TOP} x2={CURVE_RIGHT} y2={CURVE_TOP} stroke={LINE} strokeWidth="1.5" strokeDasharray="3 5" strokeLinecap="round" />
      <line x1="28" y1={CURVE_BASE} x2="298" y2={CURVE_BASE} stroke={INK} strokeOpacity=".2" strokeWidth="1.6" strokeLinecap="round" />
      <path d={`M293 ${CURVE_BASE - 4} L298 ${CURVE_BASE} L293 ${CURVE_BASE + 4}`} fill="none" stroke={INK} strokeOpacity=".2" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />

      {SEGMENTS.map((s, i) => <path key={i} d={s.area} fill={`url(#${fade}-${i})`} />)}

      {/* A review lifts the memory back to the top */}
      {SEGMENTS.slice(1).map((s, i) => (
        <line key={s.x} x1={s.x} y1={SEGMENTS[i].endY} x2={s.x} y2={CURVE_TOP + 7}
          stroke={s.color} strokeWidth="1.8" strokeDasharray="2 4" strokeLinecap="round" />
      ))}

      {SEGMENTS.map((s, i) => (
        <path key={i} d={s.line} fill="none" stroke={s.color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      ))}

      {SEGMENTS.map((s, i) => (
        <g key={s.x}>
          {i === 0
            ? <circle cx={s.x} cy={CURVE_TOP} r="5.5" fill={s.color} />
            : <circle cx={s.x} cy={CURVE_TOP} r="6" fill={CARD} stroke={s.color} strokeWidth="2.6" />}
          <circle cx={s.x} cy={CURVE_BASE} r="2.6" fill={INK} fillOpacity=".35" />
          <text x={s.x} y={CURVE_BASE + 22} textAnchor="middle" fontSize="12" fontWeight="700" fill={MUTED}>{s.label}</text>
        </g>
      ))}
    </svg>
  );
}

/* ── Active recall ─────────────────────────────────────────────────────── */

/** A four-point sparkle centred on (cx, cy). */
function sparkle(cx, cy, r) {
  return `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r} Z`;
}

export function ActiveRecallArt() {
  const blur = useSvgId('lp-card-shadow');
  return (
    <svg className="lp-method-art" viewBox="0 0 320 200" aria-hidden="true">
      <defs>
        <filter id={blur} x="-20%" y="-20%" width="140%" height="160%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      {/* The answer, behind */}
      <g transform="rotate(6 203 100)">
        <rect x="128" y="52" width="150" height="96" rx="14" fill="#FBEFE2" stroke={LINE} strokeWidth="1.2" />
        <circle cx="156" cy="80" r="11" fill={GREEN.fill} />
        <path d="M150.5 80.5 l4 4 l7.5 -8" fill="none" stroke={CARD} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="176" y="74" width="78" height="6" rx="3" fill={MUTED} fillOpacity=".38" />
        <rect x="176" y="86" width="54" height="6" rx="3" fill={MUTED} fillOpacity=".24" />
        <rect x="146" y="110" width="110" height="6" rx="3" fill={MUTED} fillOpacity=".24" />
        <rect x="146" y="122" width="82" height="6" rx="3" fill={MUTED} fillOpacity=".24" />
      </g>

      {/* The question, in front */}
      <g transform="rotate(-6 119 104)">
        <rect x="46" y="64" width="150" height="96" rx="14" fill="#7a4410" opacity=".16" filter={`url(#${blur})`} />
        <rect x="44" y="56" width="150" height="96" rx="14" fill={CARD} stroke={LINE} strokeWidth="1.2" />
        <rect x="58" y="70" width="26" height="5" rx="2.5" fill={RED.fill} />
        <text x="84" y="131" textAnchor="middle" fontSize="50" fontWeight="600" fill={ACCENT}
          style={{ '--font-family': 'var(--lp-display)' }}>?</text>
        <rect x="112" y="94" width="66" height="6" rx="3" fill={INK} fillOpacity=".16" />
        <rect x="112" y="106" width="46" height="6" rx="3" fill={INK} fillOpacity=".12" />
        <rect x="112" y="118" width="58" height="6" rx="3" fill={INK} fillOpacity=".12" />
      </g>

      {/* Turn it over */}
      <path d="M150 40 C 175 18, 215 18, 238 38" fill="none" stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" strokeDasharray="0.1 6" />
      <path d="M235.1 29.4 L238 38 L229.2 36.2" fill="none" stroke={ACCENT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

      <path d={sparkle(286, 58, 8)} fill={YELLOW.fill} />
      <path d={sparkle(300, 80, 4.5)} fill={GOLD} />
    </svg>
  );
}

/* ── Pomodoro ──────────────────────────────────────────────────────────── */

const DIAL = { cx: 102, cy: 100, r: 58 };

/** A point on the dial, `deg` degrees clockwise from twelve o'clock. */
function dialPoint(deg, r = DIAL.r) {
  const a = (deg * Math.PI) / 180;
  return [DIAL.cx + r * Math.sin(a), DIAL.cy - r * Math.cos(a)];
}

/** A clockwise arc of the dial between two angles. */
function dialArc(from, to) {
  const [x0, y0] = dialPoint(from);
  const [x1, y1] = dialPoint(to);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${DIAL.r} ${DIAL.r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Finished sessions, stacked like the logo (bottom first), then the one under way. */
const SESSION_BLOCKS = [
  { x: 194, y: 134, ...RED },
  { x: 204, y: 108, ...YELLOW },
  { x: 214, y: 82, ...GREEN },
];

export function PomodoroArt() {
  return (
    <svg className="lp-method-art" viewBox="0 0 320 200" aria-hidden="true">
      {/* One tick per minute, a longer one every five */}
      {Array.from({ length: 30 }, (_, m) => {
        const long = m % 5 === 0;
        const [x0, y0] = dialPoint(m * 12, long ? 69 : 71);
        const [x1, y1] = dialPoint(m * 12, 76);
        return <line key={m} x1={x0} y1={y0} x2={x1} y2={y1} stroke={MUTED} strokeOpacity={long ? 0.7 : 0.35} strokeWidth={long ? 2.2 : 1.5} strokeLinecap="round" />;
      })}

      {/* 25 minutes of focus, then 5 of break */}
      <circle cx={DIAL.cx} cy={DIAL.cy} r={DIAL.r} fill="none" stroke={ACCENT} strokeOpacity=".1" strokeWidth="13" />
      <path d={dialArc(9, 291)} fill="none" stroke={ACCENT} strokeWidth="13" strokeLinecap="round" />
      <path d={dialArc(309, 351)} fill="none" stroke={GREEN.fill} strokeWidth="13" strokeLinecap="round" />

      <text x={DIAL.cx} y={DIAL.cy + 6} textAnchor="middle" fontSize="25" fontWeight="700" fill={INK}
        style={{ fontVariantNumeric: 'tabular-nums' }}>25:00</text>
      <text x={DIAL.cx} y={DIAL.cy + 27} textAnchor="middle" fontSize="12" fontWeight="700" fill="#178a43">+5:00</text>

      {/* Sessions pile up as blocks */}
      <ellipse cx="248" cy="166" rx="58" ry="5" fill="#7a4410" opacity=".1" />
      {SESSION_BLOCKS.map(b => (
        <g key={b.y}>
          <rect x={b.x} y={b.y} width="86" height="22" rx="6.5" fill={b.fill} />
          <rect x={b.x + 10} y={b.y + 9} width="25" height="4" rx="2" fill={b.bar} />
        </g>
      ))}
      <rect x="224" y="56" width="86" height="22" rx="6.5" fill={ACCENT} fillOpacity=".06"
        stroke={ACCENT} strokeWidth="1.8" strokeDasharray="4 4" />
      <rect x="228" y="60" width="50" height="14" rx="4.5" fill={ACCENT} fillOpacity=".28" />
    </svg>
  );
}
