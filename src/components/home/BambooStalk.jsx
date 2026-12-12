/**
 * BambooStalk — the garden's single bamboo, growing and being cut.
 * --------------------------------------------------------------------------
 * Fills its parent (an HTML box of 220 × 480 world units placed by
 * GardenObjects, its base at the bottom centre) with SVG drawings.
 *
 * GROWTH: the stalk is SEGMENTS (8) segments of 30 minutes each
 * (lib/bambooGarden.js). A new segment rises from the node below on a
 * spring, its leaves unfurl a moment later, and the topmost segment grows
 * continuously with the minutes banked in it. The stalk sways gently (a CSS
 * transform on its own HTML box, stopped by prefers-reduced-motion). Full: a
 * warm glow pulses behind it (an HTML box's opacity); the "ready" pill is
 * drawn by the scene above it. Both run on the compositor: an animation that
 * never ends must not repaint the scene behind it every frame.
 *
 * CUT (≈ 1.2 s, `cutFx` = { id, segments, frac, done } describes the stalk that is
 * cut): a slash trail across the foot, the stalk tilts back, falls and
 * bounces on the ground, a few leaves drift down, and the new state (a fresh
 * shoot, or what grew since an auto-harvester cut) rises at the base. The
 * coins flying to the counter are the page's (CoinFlight). Reduced motion:
 * the old stalk simply fades out.
 *
 * Other species chosen in the preferences (prefs.plantId) are drawn by the
 * older GardenPlant, with the same fall. No mound of earth and no shade at
 * the foot (removed 2026-12-11): the plant grows out of the painted ground.
 *
 * The leaves take a hint (30 %) of the main subject's colour (`tints[0]`);
 * the bamboo stays green.
 *
 * Props: { pct, segments, ripe, tints, cutFx, reduced, tint, species }
 */

import { memo, useId } from 'react';
import { motion } from 'motion/react';
import { SEGMENTS } from '../../lib/bambooGarden';
import { mixHex } from '../../lib/house/dayLight';
import { GardenPlant } from '../GardenScene';

const VB_W = 220;
const VB_H = 480;
const BASE_X = 110;
const BASE_Y = 462;
const SEG_H = 44;
const CUT_Y = BASE_Y - 16;

const STALK_LIGHT = '#A2C97C';
const STALK_MID = '#6E9F4A';
const STALK_DARK = '#3F6A2E';
const NODE = '#2F5223';
const LEAF = '#5E8F45';
/** Share of the main subject's colour mixed into the leaves: a hint, the bamboo stays green. */
const SUBJECT_HINT = 0.3;

const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Each drawing fills the bamboo's box; what passes its edges (leaves, the fall) still shows. */
const DRAWING = { position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', display: 'block' };

/** The stalk's shading, light on the left: one per drawing that uses it. */
function StalkGradient({ id, tint }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor={tint(STALK_LIGHT)} />
        <stop offset=".38" stopColor={tint(STALK_MID)} />
        <stop offset="1" stopColor={tint(STALK_DARK)} />
      </linearGradient>
    </defs>
  );
}

/** A long, drooping bamboo leaf from its attachment point. */
function leafPath(x, y, dir, len, droop) {
  const tipX = x + dir * len;
  const tipY = y + droop;
  return `M${x} ${y} Q${x + dir * len * 0.45} ${y - 7} ${tipX} ${tipY}
          Q${x + dir * len * 0.5} ${y + droop * 0.35 + 6} ${x} ${y + 2.2} Z`;
}

/** The leaves at one node: a short twig and two or three leaves, unfurling. */
function NodeLeaves({ i, y, leaf, animate }) {
  const dir = i % 2 ? 1 : -1;
  const x = BASE_X + dir * 6;
  const tx = x + dir * 14;
  const ty = y - 9;
  const len = 46 + rand(i) * 14;
  const unfurl = animate
    ? { initial: { scale: 0, rotate: dir * -50 }, animate: { scale: 1, rotate: 0 },
        transition: { delay: 0.32, type: 'spring', stiffness: 90, damping: 13 } }
    : {};
  return (
    <motion.g {...unfurl} style={{ transformBox: 'view-box', originX: `${x}px`, originY: `${y}px` }}>
      <line x1={x} y1={y} x2={tx} y2={ty} stroke={STALK_DARK} strokeWidth="2" strokeLinecap="round" />
      <path d={leafPath(tx, ty, dir, len, 22)} fill={leaf.mid} />
      <path d={leafPath(tx, ty, dir, len * 0.72, -8)} fill={leaf.light} />
      {i % 3 === 0 && <path d={leafPath(tx, ty, dir, len * 0.6, 34)} fill={leaf.dark} />}
      <path d={`M${tx} ${ty} Q${tx + dir * len * 0.45} ${ty - 3} ${tx + dir * len} ${ty + 22}`}
        stroke={leaf.dark} strokeWidth=".9" fill="none" opacity=".55" />
    </motion.g>
  );
}

/** One segment of the stalk, rising from its node. */
function Segment({ i, grow, gradId, leaf, animate }) {
  const y0 = BASE_Y - i * SEG_H;
  const y1 = y0 - SEG_H;
  const w0 = 17 - i * 0.8;
  const w1 = 17 - (i + 1) * 0.8;
  const rise = animate
    ? { initial: { scaleY: 0 }, animate: { scaleY: grow }, transition: { type: 'spring', stiffness: 110, damping: 17, delay: i * 0.06 } }
    : { initial: false, animate: { scaleY: grow } };
  return (
    <motion.g {...rise} style={{ transformBox: 'view-box', originX: `${BASE_X}px`, originY: `${y0}px` }}>
      <path fill={`url(#${gradId})`}
        d={`M${BASE_X - w0 / 2} ${y0} L${BASE_X - w1 / 2} ${y1 + 2} Q${BASE_X} ${y1} ${BASE_X + w1 / 2} ${y1 + 2} L${BASE_X + w0 / 2} ${y0} Z`} />
      <line x1={BASE_X - w0 / 2 + 3.2} y1={y0 - 5} x2={BASE_X - w1 / 2 + 3.2} y2={y1 + 7}
        stroke="#FFFFFF" strokeOpacity=".32" strokeWidth="1.4" strokeLinecap="round" />
      <ellipse cx={BASE_X} cy={y1 + 2.4} rx={w1 / 2 + 1.8} ry="2.6" fill={NODE} />
      <ellipse cx={BASE_X - 1.5} cy={y1 + 1.6} rx={w1 / 2 - 1} ry="1" fill="#FFFFFF" opacity=".25" />
      {i >= 1 && <NodeLeaves i={i} y={y1 + 2} leaf={leaf} animate={animate} />}
    </motion.g>
  );
}

/** The crown on top of the highest segment. */
function Crown({ topY, leaf }) {
  return (
    <g>
      <path d={`M${BASE_X - 3} ${topY + 2} Q${BASE_X} ${topY - 26} ${BASE_X + 1} ${topY - 30} Q${BASE_X + 3} ${topY - 10} ${BASE_X + 3} ${topY + 2} Z`} fill={leaf.light} />
      <path d={leafPath(BASE_X, topY - 4, -1, 40, -14)} fill={leaf.mid} />
      <path d={leafPath(BASE_X, topY - 2, 1, 44, -6)} fill={leaf.light} />
      <path d={leafPath(BASE_X, topY + 2, -1, 34, 16)} fill={leaf.dark} />
    </g>
  );
}

/** The stalk: its segments (the top one partly grown) and its crown. */
function StalkBody({ segments, frac, gradId, leaf, animate }) {
  const topGrow = segments > 0 ? 0.3 + 0.7 * frac : 0;
  const topY = BASE_Y - (segments - 1) * SEG_H - SEG_H * topGrow;
  return (
    <g>
      {Array.from({ length: segments }, (_, i) => (
        <Segment key={i} i={i} grow={i === segments - 1 ? topGrow : 1} gradId={gradId} leaf={leaf} animate={animate} />
      ))}
      {segments > 0 && <Crown topY={topY} leaf={leaf} />}
    </g>
  );
}

/** A fresh shoot, when nothing has grown yet. */
function Sprout({ leaf, delay }) {
  return (
    <motion.g initial={{ scale: 0 }} animate={{ scale: 1 }}
      transition={{ delay, type: 'spring', stiffness: 140, damping: 12 }}
      style={{ transformBox: 'view-box', originX: `${BASE_X}px`, originY: `${BASE_Y}px` }}>
      <path d={`M${BASE_X} ${BASE_Y} C${BASE_X - 3} ${BASE_Y - 14} ${BASE_X + 3} ${BASE_Y - 24} ${BASE_X} ${BASE_Y - 36}`}
        stroke={STALK_MID} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d={leafPath(BASE_X, BASE_Y - 30, -1, 22, -6)} fill={leaf.light} />
      <path d={leafPath(BASE_X, BASE_Y - 24, 1, 20, 2)} fill={leaf.mid} />
    </motion.g>
  );
}

/** The cut of the stalk described by `fx` (see the header). */
function CutBamboo({ fx, gradId, leaf, reduced, clipId }) {
  const body = <StalkBody segments={fx.segments} frac={fx.frac} gradId={gradId} leaf={leaf} animate={false} />;
  if (reduced) {
    return (
      <motion.g initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.45 }}>{body}</motion.g>
    );
  }
  const height = fx.segments * SEG_H;
  return (
    <g>
      <defs><clipPath id={clipId}><rect x={-VB_W} y={-VB_H} width={VB_W * 3} height={CUT_Y + VB_H} /></clipPath></defs>
      {/* the stump, left for a moment */}
      <motion.g initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 1.5, times: [0, 0.75, 1] }}>
        <rect x={BASE_X - 8.5} y={CUT_Y} width="17" height={BASE_Y - CUT_Y} fill={`url(#${gradId})`} />
        <ellipse cx={BASE_X} cy={CUT_Y} rx="8.5" ry="2.6" fill="#E7F0C8" />
      </motion.g>
      {/* the stalk tilts back, falls, bounces, fades */}
      <motion.g
        initial={{ rotate: 0, y: 0, opacity: 1 }}
        animate={{ rotate: [0, -5, 79, 72, 76], y: [0, -3, 20, 12, 16], opacity: [1, 1, 1, 1, 0] }}
        transition={{ duration: 1.2, times: [0, 0.14, 0.6, 0.76, 1], ease: ['easeOut', 'easeIn', 'easeOut', 'easeInOut'] }}
        style={{ transformBox: 'view-box', originX: `${BASE_X}px`, originY: `${CUT_Y}px` }}>
        <g clipPath={`url(#${clipId})`}>{body}</g>
      </motion.g>
      {/* the slash */}
      <motion.path d={`M${BASE_X - 46} ${CUT_Y + 12} Q${BASE_X} ${CUT_Y - 4} ${BASE_X + 50} ${CUT_Y - 16}`}
        stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" fill="none"
        initial={{ pathLength: 0, opacity: 0.35 }} animate={{ pathLength: 1, opacity: [0.35, 0.35, 0] }}
        transition={{ pathLength: { duration: 0.16, ease: 'easeOut' }, opacity: { duration: 0.5, times: [0, 0.4, 1] } }} />
      <motion.path d={`M${BASE_X - 46} ${CUT_Y + 12} Q${BASE_X} ${CUT_Y - 4} ${BASE_X + 50} ${CUT_Y - 16}`}
        stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" fill="none"
        initial={{ pathLength: 0, opacity: 1 }} animate={{ pathLength: 1, opacity: [1, 1, 0] }}
        transition={{ pathLength: { duration: 0.16, ease: 'easeOut' }, opacity: { duration: 0.45, times: [0, 0.5, 1] } }} />
      {/* leaves drifting down */}
      {Array.from({ length: 6 }, (_, i) => {
        const startY = BASE_Y - Math.max(60, height * (0.35 + rand(i) * 0.6));
        const side = i % 2 ? 1 : -1;
        return (
          <motion.path key={i} d={leafPath(BASE_X, startY, side, 20, 6)} fill={i % 3 ? leaf.mid : leaf.light}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0 }}
            animate={{
              x: [0, side * 18, side * -8, side * 26], y: [0, (BASE_Y - startY) * 0.4, (BASE_Y - startY) * 0.75, BASE_Y - startY - 6],
              rotate: [0, side * 80, side * 170, side * 260], opacity: [0, 1, 1, 0],
            }}
            transition={{ duration: 1.25 + rand(i + 9) * 0.35, delay: 0.12 + i * 0.05, ease: 'easeInOut' }}
            style={{ transformBox: 'fill-box', originX: '50%', originY: '50%' }} />
        );
      })}
    </g>
  );
}

function BambooStalk({ pct = 0, segments = 0, ripe = false, tints = [], cutFx = null, reduced = false, tint = c => c, species = 'bamboo' }) {
  const id = useId().replace(/:/g, '');
  const gradId = `${id}-stalk`;
  const leaf = {
    light: tint('#8DBA64'),
    mid: tint(/^#[0-9a-f]{6}$/i.test(tints[0] || '') ? mixHex(LEAF, tints[0], SUBJECT_HINT) : LEAF),
    dark: tint('#3E6B30'),
  };
  // The state after a cut appears once the old stalk has fallen.
  const after = cutFx ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { delay: reduced ? 0.2 : 0.85, duration: 0.35 } } : {};
  // Once the page marks the cut `done`, the fallen stalk is unmounted; the key
  // stays the same so the new state is not grown again.
  const playing = !!cutFx && !cutFx.done;

  if (species !== 'bamboo') {
    // The other species keep their own drawing (components/GardenScene).
    const plant = p => <GardenPlant species={species} pct={p} ripe={ripe && p >= 1} tints={tints} idle={!reduced} soil={false} />;
    return (
      <div style={{ position: 'absolute', left: -20, right: -20, bottom: -26 }}>
        {playing && (
          <motion.div initial={{ rotate: 0, opacity: 1 }}
            animate={reduced ? { opacity: 0 } : { rotate: [0, -4, 74, 68, 72], opacity: [1, 1, 1, 1, 0] }}
            transition={{ duration: reduced ? 0.45 : 1.2, times: reduced ? undefined : [0, 0.14, 0.6, 0.76, 1] }}
            style={{ position: 'absolute', inset: 0, transformOrigin: '50% 88%' }}>
            {plant(1)}
          </motion.div>
        )}
        <motion.div key={cutFx?.id || 'plant'} {...after}>{plant(pct)}</motion.div>
      </div>
    );
  }

  const frac = segments > 0 ? Math.max(0, Math.min(1, pct * SEGMENTS - (segments - 1))) : 0;
  // Two drawings over each other: the standing stalk, in an HTML box that
  // sways (a composited CSS transform: home.css .hs-sway), then the tuft at
  // its foot and the cut, which stay still. Each has its own gradient.
  return (
    <>
      {ripe && !playing && <div className="hs-ripe" aria-hidden="true" />}

      <motion.div key={cutFx?.id || 'stalk'} className="hs-fill" {...after}>
        <div className={reduced ? 'hs-fill' : 'hs-fill hs-sway'}>
          <svg viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden="true" style={DRAWING}>
            <StalkGradient id={gradId} tint={tint} />
            {segments === 0
              ? <Sprout leaf={leaf} delay={cutFx ? (reduced ? 0.2 : 0.9) : 0.1} />
              : <StalkBody segments={segments} frac={frac} gradId={gradId} leaf={leaf} animate />}
          </svg>
        </div>
      </motion.div>

      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden="true" style={DRAWING}>
        {/* a tuft at the foot */}
        <g stroke={tint('#4F7A38')} strokeWidth="2.2" strokeLinecap="round" fill="none">
          <path d={`M${BASE_X - 20} ${BASE_Y + 1} q-4 -10 -10 -13`} />
          <path d={`M${BASE_X - 13} ${BASE_Y + 2} q1 -12 -3 -17`} />
          <path d={`M${BASE_X + 15} ${BASE_Y + 2} q2 -11 8 -15`} />
          <path d={`M${BASE_X + 22} ${BASE_Y + 1} q5 -7 12 -8`} />
        </g>
        {playing && (
          <>
            <StalkGradient id={`${gradId}-cut`} tint={tint} />
            <CutBamboo key={cutFx.id} fx={cutFx} gradId={`${gradId}-cut`} leaf={leaf} reduced={reduced} clipId={`${id}-cut`} />
          </>
        )}
      </svg>
    </>
  );
}

export default memo(BambooStalk);
