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
 * The edge and the position along it are remembered in this browser only
 * (`blokly-dock-pos`). Position is driven by motion values, so dragging never
 * re-renders the shortcuts inside.
 *
 * Props: { children: (edge) => ReactNode, gripLabel }
 *   `children` receives the current edge so the shortcuts can orient their
 *   hover lift (lib/dockEdge dockLift) and separators (DockSeparator).
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue, useReducedMotion } from 'motion/react';
import { GripVertical, GripHorizontal } from 'lucide-react';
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

const FOLLOW = { type: 'spring', stiffness: 700, damping: 42, mass: 0.6 };
const SNAP   = { type: 'spring', stiffness: 380, damping: 19 };  // slight overshoot: the "magnet"
const MORPH  = { type: 'spring', stiffness: 340, damping: 30 };
const INSTANT = { duration: 0 };

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const viewport = () => ({ vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight });

/** Remembered { edge, t } (t = centre along the edge, 0..1), or the default. */
function readPlace() {
  try {
    const p = JSON.parse(localStorage.getItem(POS_KEY) || 'null');
    return p && EDGES.includes(p.edge) && Number.isFinite(p.t) ? p : DEFAULT_PLACE;
  } catch { return DEFAULT_PLACE; }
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

export default function DraggableDock({ children, gripLabel }) {
  const reduce = useReducedMotion();
  const [place, setPlace] = useState(readPlace);
  const [rolled, setRolled] = useState(false);     // dragging: wound into the puck
  const [settling, setSettling] = useState(false); // unrolling after a drop
  const ref = useRef(null);
  const placeRef = useRef(place);   // same as `place`, readable from handlers/effects
  const size = useRef({ len: 0, thick: 0 });
  const press = useRef(null);       // live press: { id, x, y, moved }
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
      const c = restCenter(placeRef.current, size.current, vw, vh);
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

  // Unrolled: measure the real size in the new orientation and fine-tune.
  function onMorphComplete() {
    if (rolled || !ref.current) return;
    setSettling(false);
    size.current = measure(ref.current, placeRef.current.edge);
    const { vw, vh } = viewport();
    const c = restCenter(placeRef.current, size.current, vw, vh);
    animate(cx, c.x, spring(MORPH)); animate(cy, c.y, spring(MORPH));
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (press.current?.moved) return; // a second finger during a drag
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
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

      <motion.div ref={ref}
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
    </>
  );
}
