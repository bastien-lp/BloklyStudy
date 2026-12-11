/**
 * DraggableDock — the floating shortcut dock, docked to a screen edge.
 * --------------------------------------------------------------------------
 * The dock always rests on one edge: horizontal on the top and bottom edges,
 * vertical on the left and right ones (default: bottom, centred).
 *
 * Moving it: press anywhere on it and slide past a small threshold (a plain
 * tap on a button still works). The dock then rolls up into a plain round
 * puck that follows the pointer. Near an edge the puck is pulled towards it,
 * and a faint strip shows where and in which direction the dock will land. On release it snaps to the
 * nearest edge with a little bounce, then unrolls along it. A double-click on
 * the grip sends it back to the bottom centre.
 *
 * Tucking it away (like a picture-in-picture video on iOS): push the puck
 * into the left or right side of the screen (the pointer within STASH_EDGE
 * px of it), or fling it fast towards that side. The dock slides off and
 * leaves a small tab with an arrow on that side; tapping the tab brings the
 * dock back to the edge it was docked on. While tucked away the shortcuts are
 * inert (out of the tab order).
 *
 * The edge and the position along it are remembered in this browser only
 * (`blokly-dock-pos`: { edge, t }, plus { stash: 'left'|'right', sy } while
 * tucked away; sy = the tab's height, 0..1). Position is driven by motion
 * values, so dragging never re-renders the shortcuts inside.
 *
 * Props: { children: (edge) => ReactNode, gripLabel, showLabel }
 *   showLabel names the tab that brings a tucked-away dock back.
 *   `children` receives the current edge so the shortcuts can orient their
 *   hover lift (lib/dockEdge dockLift) and separators (DockSeparator).
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, animate, useMotionValue, useReducedMotion } from 'motion/react';
import { GripVertical, GripHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { isVertical } from '../lib/dockEdge';

const POS_KEY = 'blokly-dock-pos';
const DEFAULT_PLACE = { edge: 'bottom', t: 0.5 };
const EDGES = ['top', 'right', 'bottom', 'left'];

const PUCK = 56;            // diameter of the rolled-up dock
const GAP = 20;             // distance between the docked dock and its edge
const EDGE = 8;             // minimum gap at both ends of the docked dock
const DRAG_THRESHOLD = 6;   // px of travel before a press becomes a drag
const CLICK_GUARD_MS = 400; // a click this soon after a drag ended was the drop
const MAGNET = 90;          // px from an edge where the puck starts being pulled
const PULL = 18;            // strongest pull, right at the edge
const STRIP = 3;            // landing strip thickness
const STRIP_OPACITY = 0.28; // kept faint: a hint, not a highlight
const STASH_EDGE = 18;      // pointer this close to the left/right side: tuck the dock away
const FLING = 1.1;          // px/ms: a release this fast towards a side tucks it away too
const FLING_ZONE = 0.35;    // …when it ends in the outer 35 % of the screen on that side
const VELOCITY_MS = 90;     // the pointer samples the release speed is read from

const FOLLOW = { type: 'spring', stiffness: 700, damping: 42, mass: 0.6 };
const SNAP   = { type: 'spring', stiffness: 380, damping: 19 };  // slight overshoot: the "magnet"
const MORPH  = { type: 'spring', stiffness: 340, damping: 30 };
const INSTANT = { duration: 0 };

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const viewport = () => ({ vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight });

/** The stored value, or null. */
function readStored() {
  try { return JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch { return null; }
}

/** Remembered { edge, t } (t = centre along the edge, 0..1), or the default. */
function readPlace() {
  const p = readStored();
  return p && EDGES.includes(p.edge) && Number.isFinite(p.t) ? { edge: p.edge, t: p.t } : DEFAULT_PLACE;
}

/** Remembered tucked-away state { side, y }, or null. */
function readStash() {
  const p = readStored();
  return p && (p.stash === 'left' || p.stash === 'right')
    ? { side: p.stash, y: Number.isFinite(p.sy) ? clamp(p.sy, 0.12, 0.88) : 0.5 }
    : null;
}

function writePlace(p) {
  try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* no storage: lasts for this visit */ }
}

/** Docked size as { len, thick }: along the dock's axis and across it. */
function measure(el, edge) {
  const r = el.getBoundingClientRect();
  return isVertical(edge) ? { len: r.height, thick: r.width } : { len: r.width, thick: r.height };
}

/** Centre of the docked dock for a place, kept fully on screen. */
function restCenter({ edge, t }, { len, thick }, vw, vh) {
  // Too long for the edge (tiny screens): centre it rather than pin one end.
  const along = span => (len + 2 * EDGE > span ? span / 2 : clamp(t * span, EDGE + len / 2, span - EDGE - len / 2));
  if (edge === 'top')   return { x: along(vw), y: GAP + thick / 2 };
  if (edge === 'left')  return { x: GAP + thick / 2, y: along(vh) };
  if (edge === 'right') return { x: vw - GAP - thick / 2, y: along(vh) };
  return { x: along(vw), y: vh - GAP - thick / 2 };
}

/** The edge nearest to a point, as a place. */
function nearestPlace(x, y, { len }, vw, vh) {
  const dist = { left: x, right: vw - x, top: y, bottom: vh - y };
  // A vertical dock that would not fit the screen height docks top or bottom.
  if (len + 2 * EDGE > vh) { delete dist.left; delete dist.right; }
  const edge = Object.keys(dist).reduce((a, b) => (dist[b] < dist[a] ? b : a));
  return { edge, t: isVertical(edge) ? y / vh : x / vw };
}

/** Where a dock that is tucked away waits: just past its side of the screen. */
function stashCenter(stash, { len, thick }, vw, vh) {
  const off = Math.max(len, thick, PUCK) / 2 + 24;
  return { x: stash.side === 'left' ? -off : vw + off, y: stash.y * vh };
}

/** Pointer speed (px/ms) over the last VELOCITY_MS of a drag. */
function releaseVelocity(samples) {
  const last = samples[samples.length - 1];
  const first = samples.find(s => last.t - s.t <= VELOCITY_MS) || last;
  const dt = last.t - first.t;
  return dt > 0 ? { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt } : { x: 0, y: 0 };
}

/** The side a release tucks the dock into, or null: pushed into it, or flung at it. */
function stashSide(samples, vw) {
  const { x } = samples[samples.length - 1];
  if (x <= STASH_EDGE) return 'left';
  if (x >= vw - STASH_EDGE) return 'right';
  const v = releaseVelocity(samples);
  if (Math.abs(v.x) < FLING || Math.abs(v.x) < 1.5 * Math.abs(v.y)) return null;
  if (v.x < 0 && x < vw * FLING_ZONE) return 'left';
  if (v.x > 0 && x > vw * (1 - FLING_ZONE)) return 'right';
  return null;
}

/** Pull a puck position towards the nearest edge once it is within MAGNET px. */
function magnetize(x, y, vw, vh) {
  const dist = { left: x, right: vw - x, top: y, bottom: vh - y };
  const edge = Object.keys(dist).reduce((a, b) => (dist[b] < dist[a] ? b : a));
  const k = Math.max(0, 1 - dist[edge] / MAGNET) ** 2 * PULL;
  const px = x + (edge === 'left' ? -k : edge === 'right' ? k : 0);
  const py = y + (edge === 'top' ? -k : edge === 'bottom' ? k : 0);
  const r = PUCK / 2 + 4;
  return { x: clamp(px, r, vw - r), y: clamp(py, r, vh - r) };
}

/** Thin divider between dock buttons, across the dock's axis. */
export function DockSeparator({ edge }) {
  const v = isVertical(edge);
  return <div style={{ width: v ? 28 : 1, height: v ? 1 : 28, background: 'var(--border)', flexShrink: 0 }} />;
}

export default function DraggableDock({ children, gripLabel, showLabel }) {
  const reduce = useReducedMotion();
  const [place, setPlace] = useState(readPlace);
  const [stash, setStash] = useState(readStash);   // tucked away: { side, y } or null
  const [rolled, setRolled] = useState(false);     // dragging: wound into the puck
  const [settling, setSettling] = useState(false); // unrolling after a drop
  const ref = useRef(null);
  const placeRef = useRef(place);   // same as `place`, readable from handlers/effects
  const stashRef = useRef(stash);   // same as `stash`
  const size = useRef({ len: 0, thick: 0 });
  const press = useRef(null);       // live press: { id, x, y, moved, samples }
  const dragEndedAt = useRef(0);    // time the last drag ended, to swallow its click

  // Centre of the dock, and of the landing strip shown while dragging.
  const cx = useMotionValue(0);
  const cy = useMotionValue(0);
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);
  const gw = useMotionValue(0);
  const gh = useMotionValue(0);
  const gOpacity = useMotionValue(0);

  const spring = cfg => (reduce ? INSTANT : cfg);

  // Measure the docked dock and put it on its edge — before the first paint,
  // and again whenever the window is resized or rotated.
  useLayoutEffect(() => {
    function settle() {
      if (press.current?.moved || !ref.current) return;
      size.current = measure(ref.current, placeRef.current.edge);
      const { vw, vh } = viewport();
      const c = stashRef.current
        ? stashCenter(stashRef.current, size.current, vw, vh)
        : restCenter(placeRef.current, size.current, vw, vh);
      cx.set(c.x); cy.set(c.y);
    }
    settle();
    window.addEventListener('resize', settle);
    return () => window.removeEventListener('resize', settle);
  }, [cx, cy]);

  /** Move the landing strip to where the dock would dock from (x, y). */
  function showLanding(x, y, vw, vh) {
    const next = nearestPlace(x, y, size.current, vw, vh);
    const c = restCenter(next, size.current, vw, vh);
    const v = isVertical(next.edge);
    const offset = GAP / 2 + size.current.thick / 2;  // the strip sits between dock and edge
    const lx = next.edge === 'left' ? c.x - offset : next.edge === 'right' ? c.x + offset : c.x;
    const ly = next.edge === 'top' ? c.y - offset : next.edge === 'bottom' ? c.y + offset : c.y;
    animate(gx, lx, spring(FOLLOW)); animate(gy, ly, spring(FOLLOW));
    animate(gw, v ? STRIP : size.current.len, spring(MORPH)); animate(gh, v ? size.current.len : STRIP, spring(MORPH));
    animate(gOpacity, STRIP_OPACITY, { duration: 0.2 });
  }

  /** Snap to a place: magnet spring to its edge, then unroll along it. */
  function dockTo(next) {
    stashRef.current = null;
    setStash(null);
    placeRef.current = next;
    setPlace(next);
    writePlace(next);
    const { vw, vh } = viewport();
    const c = restCenter(next, size.current, vw, vh);
    animate(cx, c.x, spring(SNAP)); animate(cy, c.y, spring(SNAP));
    animate(gOpacity, 0, { duration: 0.25 });
    setRolled(false);
    setSettling(true);
  }

  /** Slide off a side, leaving the tab; the docked place is kept for the way back. */
  function stashTo(side, y) {
    const next = { side, y: clamp(y, 0.12, 0.88) };
    stashRef.current = next;
    setStash(next);
    writePlace({ ...placeRef.current, stash: side, sy: next.y });
    const { vw, vh } = viewport();
    const c = stashCenter(next, size.current, vw, vh);
    animate(cx, c.x, spring(SNAP)); animate(cy, c.y, spring(SNAP));
    animate(gOpacity, 0, { duration: 0.2 });
  }

  /** The tab was tapped: the dock comes out of that side, back to its edge. */
  function unstash(e) {
    const s = stashRef.current;
    if (!s) return;
    const { vw, vh } = viewport();
    const from = stashCenter(s, size.current, vw, vh);
    cx.set(from.x); cy.set(from.y);
    dockTo(placeRef.current);
    // From the keyboard (no pointer position), focus follows into the dock.
    if (e?.detail === 0) requestAnimationFrame(() => ref.current?.querySelector('button, a[href]')?.focus({ preventScroll: true }));
  }

  // Unrolled: measure the real size in the new orientation and fine-tune.
  function onMorphComplete() {
    if (rolled || stashRef.current || !ref.current) return;
    setSettling(false);
    size.current = measure(ref.current, placeRef.current.edge);
    const { vw, vh } = viewport();
    const c = restCenter(placeRef.current, size.current, vw, vh);
    animate(cx, c.x, spring(MORPH)); animate(cy, c.y, spring(MORPH));
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (press.current?.moved) return; // a second finger during a drag
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, samples: [] };
  }

  function onPointerMove(e) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (!p.moved) {
      // Released outside the dock before it became a drag: a later hover
      // (no button down) must not pick the dock up.
      if (e.buttons === 0) { press.current = null; return; }
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
      p.moved = true;
      // Captured only once it is a drag: capturing on press would retarget
      // the click away from the button that was tapped.
      e.currentTarget.setPointerCapture(e.pointerId);
      // Docked size, before rolling up (mid-unroll it is not final yet: keep the last one).
      if (!settling) size.current = measure(ref.current, placeRef.current.edge);
      setRolled(true);
    }
    const { vw, vh } = viewport();
    p.samples.push({ x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (p.samples.length > 12) p.samples.shift();
    // Pushed into a side: the puck already half slips under it, no landing strip.
    const tuck = e.clientX <= STASH_EDGE ? 'left' : e.clientX >= vw - STASH_EDGE ? 'right' : null;
    if (tuck) {
      animate(cx, tuck === 'left' ? 0 : vw, spring(FOLLOW));
      animate(cy, clamp(e.clientY, PUCK, vh - PUCK), spring(FOLLOW));
      animate(gOpacity, 0, { duration: 0.15 });
      return;
    }
    const target = magnetize(e.clientX, e.clientY, vw, vh);
    animate(cx, target.x, spring(FOLLOW)); animate(cy, target.y, spring(FOLLOW));
    showLanding(e.clientX, e.clientY, vw, vh);
  }

  function endPress(e) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    if (!p.moved) return;
    dragEndedAt.current = performance.now();
    const { vw, vh } = viewport();
    // Only a real release can tuck it away (a cancelled pointer has no position).
    const side = e.type === 'pointerup' && p.samples.length ? stashSide(p.samples, vw) : null;
    if (side) { stashTo(side, p.samples[p.samples.length - 1].y / vh); return; }
    dockTo(nearestPlace(cx.get(), cy.get(), size.current, vw, vh));
  }

  // Safety net: a drag always ends, even if the browser takes the pointer away.
  // Only the dock's own capture counts: on touch, the tapped button loses its
  // implicit capture (and that event bubbles here) right when the drag starts.
  function onLostCapture(e) {
    if (e.target === e.currentTarget) endPress(e);
  }

  // The pointer is released over a button after a drag: that is a drop, not a press.
  function onClickCapture(e) {
    if (performance.now() - dragEndedAt.current < CLICK_GUARD_MS) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  // Back to the bottom centre: roll up, travel, unroll.
  function resetPlace() {
    if (!settling) size.current = measure(ref.current, placeRef.current.edge);
    setRolled(true);
    setTimeout(() => dockTo(DEFAULT_PLACE), reduce ? 0 : 180);
  }

  const vertical = isVertical(place.edge);
  const Grip = vertical ? GripHorizontal : GripVertical;

  return (
    <>
      {/* Landing strip: where, and in which direction, the dock will land. */}
      <motion.div aria-hidden="true"
        style={{ position: 'fixed', left: 0, top: 0, x: gx, y: gy, width: gw, height: gh, translate: '-50% -50%',
          opacity: gOpacity, borderRadius: 99, background: 'var(--accent)',
          zIndex: 199, pointerEvents: 'none' }} />

      <motion.div ref={ref} inert={!!stash}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={endPress} onPointerCancel={endPress} onLostPointerCapture={onLostCapture}
        onClickCapture={onClickCapture}
        initial={false}
        animate={rolled
          ? { width: PUCK, height: PUCK, borderRadius: PUCK / 2 }
          : { width: 'auto', height: 'auto', borderRadius: 20 }}
        transition={reduce ? INSTANT : rolled ? MORPH : { ...MORPH, delay: 0.08 }}
        onAnimationComplete={onMorphComplete}
        style={{
          position: 'fixed', left: 0, top: 0, x: cx, y: cy, translate: '-50% -50%', zIndex: 200,
          boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: vertical ? '8px 8px 16px' : '8px 16px 8px 8px',
          background: 'var(--bg-nav)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid var(--border-strong)', boxShadow: '0 8px 40px rgba(0,0,0,.4)',
          overflow: rolled || settling ? 'hidden' : 'visible',
          touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none',
          cursor: rolled ? 'grabbing' : 'grab',
        }}>

        {/* The shortcuts, wound away while rolled. */}
        <motion.div initial={false}
          animate={{ opacity: rolled ? 0 : 1, scale: rolled ? 0.55 : 1 }}
          transition={reduce ? INSTANT : { duration: rolled ? 0.14 : 0.22, delay: rolled ? 0 : 0.12 }}
          style={{ display: 'flex', flexDirection: vertical ? 'column' : 'row', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {/* Kept narrow: the dock must still fit a 360 px phone. */}
          <div title={gripLabel} aria-hidden="true" onDoubleClick={resetPlace}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
              [vertical ? 'marginBottom' : 'marginRight']: -2, color: 'var(--text-muted)', opacity: 0.6 }}>
            <Grip size={14} strokeWidth={2} />
          </div>
          {children(place.edge)}
        </motion.div>

      </motion.div>

      {/* Tucked away: the tab on that side brings it back. The button is a
          44 px target; the visible tab is the narrow strip at the edge. */}
      <AnimatePresence>
        {stash && (
          <motion.button key="dock-tab" type="button" onClick={unstash}
            aria-label={showLabel} title={showLabel}
            initial={{ x: stash.side === 'left' ? -36 : 36, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: stash.side === 'left' ? -36 : 36, opacity: 0 }}
            transition={reduce ? INSTANT : { type: 'spring', stiffness: 420, damping: 32, delay: 0.12 }}
            style={{ position: 'fixed', top: `${stash.y * 100}%`, [stash.side]: 0, translate: '0 -50%', zIndex: 200,
              width: 44, height: 84, padding: 0, border: 'none', background: 'transparent', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: stash.side === 'left' ? 'flex-start' : 'flex-end' }}>
            <span aria-hidden="true"
              style={{ width: 24, height: 72, display: 'flex', alignItems: 'center', justifyContent: 'center',
                borderRadius: stash.side === 'left' ? '0 16px 16px 0' : '16px 0 0 16px',
                background: 'var(--bg-nav)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)',
                border: '1px solid var(--border-strong)', [stash.side === 'left' ? 'borderLeft' : 'borderRight']: 'none',
                boxShadow: '0 8px 30px rgba(0,0,0,.35)', color: 'var(--text-primary)' }}>
              {stash.side === 'left'
                ? <ChevronRight size={18} strokeWidth={2.6} />
                : <ChevronLeft size={18} strokeWidth={2.6} />}
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
