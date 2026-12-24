/**
 * PetSprite — an animal of the Réserve, alive in the scene.
 * --------------------------------------------------------------------------
 * Plays a pet's atlas (lib/house/pets.js). A pet does little things in
 * sequence (PET_BEHAVIOURS): looks around, sits and waves, eats, plays,
 * hops, stretches, naps — and now and then walks somewhere else within
 * `roam`, at a stroll, a trot or a dash (PET_GAITS). After a walk it keeps
 * facing the way it went, and its side-on poses turn that way too (the
 * frames are mirrored). What it picks depends on the time of day — by
 * night it mostly sleeps, longer, and hardly walks (nightNow, the scene's
 * own cycle) — and never the same thing twice in a row, so it does not
 * look like a loop. Each pet starts at its own moment.
 *
 * Drawn from its feet: the component is anchored on (0, 0) of its parent,
 * which the caller puts where the pet stands (FurnitureLayer in a room,
 * GardenObjects outdoors). `k` is the CSS length of one atlas pixel, so the
 * standing pose is as tall as the pet's still picture. With reduced motion,
 * the pet stands still, facing the viewer.
 *
 * It moves softly: a walk speeds up and slows down (WALK_CURVE, shared by the
 * CSS transition and where(), so a tap and a pause catch it where it is
 * drawn), the body bobs at each step (more at a trot, most at a dash), a new
 * pose lands with a short squash from the feet, and at rest the pet breathes,
 * slower asleep. All of it is transform only, run by CSS and Web Animations:
 * React renders when a frame changes, never once per screen refresh.
 *
 * While `paused` (the pet is selected or carried) it stops where it is and
 * faces the viewer. When `roam` shrinks and leaves it outside (its room
 * starts being decorated), it walks back in. `track(getter)` hands the
 * caller a function giving where the pet is now, in atlas pixels from its
 * spot (mid-walk too), so a tap can catch it there. With `hit`, the sprite
 * itself takes the pointer (the caller's element gets the events).
 *
 * SpriteFrame (exported) draws one frame of any atlas, darkened at night by
 * a veil cut to the frame's own shape (the same mask as the outdoors'
 * pictures); the harvesting panda (HarvestPanda) uses it too, without the
 * body's motions (`life`), so its DOM is unchanged.
 *
 * Props of PetSprite: { pet ('panda' | 'shiba' | 'cat'), k (CSS length),
 *   roam: [lo, hi] in atlas pixels from its spot (lo <= 0 <= hi), veil (0–1),
 *   paused, hit, track }
 */

import { memo, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  PET_ATLASES, PET_FRAMES, PET_GAITS, PET_BEHAVIOURS, PET_WALK_SHARE, FACING_RIGHT, nightNow,
} from '../../lib/house/pets';
import { NIGHT_INK } from '../../lib/house/dayLight';
import styles from './PetSprite.module.css';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const between = ([a, b]) => a + Math.random() * (b - a);
/** A [day, night] pair at this darkness. */
const mix = ([day, night], n) => day + (night - day) * n;

/**
 * The walk's easing, cubic-bezier control points: it starts from a standstill,
 * keeps an even pace and brakes. The CSS transition and where() both use it.
 */
const WALK_CURVE = [0.2, 0, 0.8, 1];
const WALK_EASE = `cubic-bezier(${WALK_CURVE.join(', ')})`;
/** Its top speed against the average (the slope at the middle): a walk lasts this much longer, so the top speed stays the gait's. */
const WALK_STRETCH = (1 - WALK_CURVE[1]) / (1 - WALK_CURVE[0]);

/** WALK_CURVE at `p` (0–1 of the time): the share of the way done. */
function curveAt(p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const [x1, y1, x2, y2] = WALK_CURVE;
  const bezier = (t, a, b) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  // the curve's own parameter for this time, by halving (x rises with t)
  let lo = 0;
  let hi = 1;
  let t = p;
  for (let i = 0; i < 30; i += 1) {
    const x = bezier(t, x1, x2);
    if (Math.abs(x - p) < 1e-6) break;
    if (x < p) lo = t; else hi = t;
    t = (lo + hi) / 2;
  }
  return bezier(t, y1, y2);
}

/** A new pose lands: a short squash from the feet, then back (transform only). */
const SQUASH = [
  { transform: 'scale(1, 1)' },
  { transform: 'scale(1.045, .94)', offset: 0.35 },
  { transform: 'scale(.985, 1.02)', offset: 0.7 },
  { transform: 'scale(1, 1)' },
];
const SQUASH_MS = 180;

/** One breath at rest, and asleep. */
const BREATH_MS = 2800;
const SLEEP_BREATH_MS = 4600;

/** One of `list`, by weight (`weightOf`), or the first one. */
function pick(list, weightOf) {
  const weights = list.map(weightOf);
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i += 1) {
    r -= weights[i];
    if (r <= 0 && weights[i] > 0) return list[i];
  }
  return list[0];
}

/** A behaviour for this darkness; the last one is not picked again, the one before seldom. */
const pickBehaviour = (night, recent) => pick(PET_BEHAVIOURS,
  b => mix(b.weight, night) * (b.id === recent[0] ? 0 : b.id === recent[1] ? 0.35 : 1));

/** A gait for this darkness. */
const pickGait = night => pick(Object.keys(PET_GAITS), id => mix(PET_GAITS[id].weight, night));

/** How long a pose is held: its own range, stretched towards `night` in the dark. */
function holdMs(step, night) {
  if (!step.night) return between(step.ms);
  return between([mix([step.ms[0], step.night[0]], night), mix([step.ms[1], step.night[1]], night)]);
}

/**
 * One frame of an atlas, its feet on (0, 0) of its parent.
 * @param {object} props
 * @param {object} props.atlas  { src, cols, rows, cell: [w, h], baseline }
 * @param {number} props.frame  index, row by row
 * @param {string} props.k      CSS length of one atlas pixel
 * @param {number} [props.dx]   shift to the right, atlas pixels
 * @param {number} [props.ease] ms the shift takes, 0 = at once
 * @param {string} [props.curve] its CSS timing function (linear by default)
 * @param {number} [props.veil] night veil, 0–1
 * @param {boolean} [props.flip] mirrored (facing the other way)
 * @param {boolean} [props.hit]  takes the pointer
 * @param {object} [props.life] the body's motions, or none: { step (ms a step
 *   takes, 0 = not walking), bob (atlas px), breath (ms a breath takes, 0 = none) }
 * @param {object} [props.bodyRef] ref to the body (the squash is played on it)
 */
export function SpriteFrame({
  atlas, frame, k, dx = 0, ease = 0, curve = 'linear', veil = 0, flip = false, hit = false, life = null, bodyRef = null,
}) {
  const [cw, ch] = atlas.cell;
  const col = frame % atlas.cols;
  const row = Math.floor(frame / atlas.cols);
  const size = `${atlas.cols * 100}% ${atlas.rows * 100}%`;
  const pos = `${atlas.cols > 1 ? (col / (atlas.cols - 1)) * 100 : 0}% ${atlas.rows > 1 ? (row / (atlas.rows - 1)) * 100 : 0}%`;
  const px = n => `calc(${n} * ${k})`;
  const sheet = `url("${atlas.src}")`;
  const art = (
    <div style={{
      position: 'absolute', inset: 0, transform: flip ? 'scaleX(-1)' : undefined,
      backgroundImage: sheet, backgroundSize: size, backgroundPosition: pos, backgroundRepeat: 'no-repeat',
    }}>
      {veil > 0 && (
        <span style={{
          position: 'absolute', inset: 0, background: NIGHT_INK, opacity: veil,
          WebkitMaskImage: sheet, maskImage: sheet, WebkitMaskSize: size, maskSize: size,
          WebkitMaskPosition: pos, maskPosition: pos, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
        }} />
      )}
    </div>
  );
  const motion = life?.step ? styles.walking : life?.breath ? styles.breathing : '';
  return (
    // the outer box walks (its own transition), the body bobs, breathes and
    // squashes from the feet, the frame turns round at once
    <div aria-hidden="true" style={{
      position: 'absolute', left: px(-cw / 2), top: px(-atlas.baseline), width: px(cw), height: px(ch),
      transform: `translateX(${px(dx)})`, transition: ease ? `transform ${Math.round(ease)}ms ${curve}` : 'none',
      pointerEvents: hit ? 'auto' : 'none', cursor: hit ? 'grab' : undefined, touchAction: hit ? 'none' : undefined,
    }}>
      {life ? (
        <div ref={bodyRef} className={`${styles.body} ${motion}`} style={{
          transformOrigin: `50% ${(atlas.baseline / ch) * 100}%`,
          '--pet-step': `${Math.round(life.step)}ms`, '--pet-bob': px(life.bob), '--pet-breath': `${life.breath}ms`,
        }}>
          {art}
        </div>
      ) : art}
    </div>
  );
}

const STILL = { x: 0, frame: PET_FRAMES.front, ease: 0, flip: false, gait: null };

function PetSprite({ pet, k, roam = [0, 0], veil = 0, paused = false, hit = false, track = null }) {
  const atlas = PET_ATLASES[pet] || PET_ATLASES.panda;
  const reduced = !!useReducedMotion();
  const [view, setView] = useState(STILL);
  // what the timers read: always the latest props
  const live = useRef({ roam, paused });
  useEffect(() => { live.current = { roam, paused }; });
  // the running pet's controls: where it is, pause, resume, check its range
  const ctl = useRef(null);
  // the body, where a new pose's squash is played
  const body = useRef(null);

  useEffect(() => {
    if (reduced) return undefined;
    const stand = atlas.stand;
    const st = { x: 0, face: Math.random() < 0.5 ? -1 : 1, recent: [], walk: null, frame: PET_FRAMES.front };
    let alive = true;
    let timer = null;
    let ticker = null;
    const show = patch => { if (alive) setView(v => ({ ...v, ...patch })); };
    /** A new pose (not a walking step): shown, and it lands with a squash. */
    const pose = patch => {
      if (!alive) return;
      const changed = patch.frame !== st.frame;
      st.frame = patch.frame;
      show(patch);
      if (changed) body.current?.animate?.(SQUASH, { duration: SQUASH_MS, easing: 'ease-out' });
    };
    const clear = () => { clearTimeout(timer); clearInterval(ticker); timer = null; ticker = null; };
    const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    const standing = () => (st.face > 0 ? PET_FRAMES.standRight : PET_FRAMES.standLeft);
    /** Where the pet is now (atlas px from its spot), mid-walk too. */
    const where = () => {
      const w = st.walk;
      if (!w) return st.x;
      return w.from + (w.to - w.from) * curveAt((performance.now() - w.t0) / w.ms);
    };

    function walkTo(to, gaitId) {
      const gait = PET_GAITS[gaitId] || PET_GAITS.stroll;
      const from = where();
      const ms = (Math.abs(to - from) / (gait.speed * stand)) * 1000 * WALK_STRETCH;
      if (ms < 250) { later(next, 400); return; }
      st.face = to > from ? 1 : -1;
      const right = st.face > 0;
      const cycle = right ? gait.right : (gait.left || gait.right);
      const flip = !right && !gait.left;
      st.walk = { from, to, t0: performance.now(), ms };
      st.x = to;
      let i = 0;
      clearInterval(ticker);
      pose({ x: to, ease: ms, frame: cycle[0], flip, gait: gaitId });
      ticker = setInterval(() => {
        i += 1;
        st.frame = cycle[i % cycle.length];
        show({ frame: st.frame });
      }, 1000 / gait.steps);
      later(() => {
        clearInterval(ticker);
        ticker = null;
        st.walk = null;
        pose({ ease: 0, frame: standing(), flip: false, gait: null });
        later(next, between([400, 1300]));
      }, ms);
    }

    /** A walk somewhere else within reach: not a shuffle, and a dash goes a good way. */
    function wander(gaitId) {
      const [lo, hi] = live.current.roam;
      if (hi - lo < stand * 0.6) { later(next, 900); return; }
      const from = where();
      const least = stand * (gaitId === 'dash' ? 1.6 : 0.6);
      let to = between([lo, hi]);
      if (Math.abs(to - from) < least) to = clamp(from + (to >= from ? 1 : -1) * least * 1.3, lo, hi);
      walkTo(to, gaitId);
    }

    function play(behaviour, i) {
      if (i >= behaviour.steps.length) { later(next, between([300, 900])); return; }
      const step = behaviour.steps[i];
      if (step.walk) { wander(step.walk); return; }
      const flip = !!step.face && FACING_RIGHT.has(step.frame) && st.face < 0;
      pose({ frame: step.frame, flip, ease: 0 });
      later(() => play(behaviour, i + 1), holdMs(step, nightNow()));
    }

    function next() {
      if (!alive || live.current.paused) return;
      const [lo, hi] = live.current.roam;
      const x = where();
      // outside its range (it just shrank): back in first
      if (x < lo - 1 || x > hi + 1) { walkTo(clamp(x, lo, hi), 'stroll'); return; }
      const night = nightNow();
      if (Math.random() < mix(PET_WALK_SHARE, night)) { wander(pickGait(night)); return; }
      const behaviour = pickBehaviour(night, st.recent);
      st.recent = [behaviour.id, st.recent[0]];
      play(behaviour, 0);
    }

    ctl.current = {
      where,
      pause() {
        st.x = where();
        st.walk = null;
        clear();
        pose({ x: st.x, ease: 0, frame: PET_FRAMES.front, flip: false, gait: null });
      },
      resume() { later(next, between([600, 2600])); },
      recheck() {
        const [lo, hi] = live.current.roam;
        const x = where();
        if (live.current.paused || (x >= lo - 1 && x <= hi + 1)) return;
        clear();
        walkTo(clamp(x, lo, hi), 'stroll');
      },
    };
    // every pet starts at its own moment
    later(next, 600 + Math.random() * 2600);
    return () => {
      alive = false;
      clear();
      ctl.current = null;
    };
  }, [reduced, atlas]);

  useEffect(() => {
    const c = ctl.current;
    if (!c) return;
    if (paused) c.pause();
    else c.resume();
  }, [paused]);

  const [lo, hi] = roam;
  useEffect(() => { ctl.current?.recheck(); }, [lo, hi]);

  useEffect(() => { track?.(() => ctl.current?.where() ?? 0); }, [track]);

  const v = reduced ? STILL : view;
  // the body's motions; none with reduced motion
  const gait = v.gait ? PET_GAITS[v.gait] : null;
  const life = reduced ? null : gait
    ? { step: 1000 / gait.steps, bob: gait.bob, breath: 0 }
    : { step: 0, bob: 0, breath: v.frame === PET_FRAMES.sleep ? SLEEP_BREATH_MS : BREATH_MS };
  return (
    <SpriteFrame atlas={atlas} frame={v.frame} k={k} dx={v.x} ease={v.ease} curve={WALK_EASE} veil={veil}
      flip={v.flip} hit={hit} life={life} bodyRef={body} />
  );
}

export default memo(PetSprite);
