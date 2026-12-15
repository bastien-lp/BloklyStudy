/**
 * TodoCord — the to-do list, on a cord hanging above the planning.
 * --------------------------------------------------------------------------
 * The to-do list has no tab of its own any more. A cord hangs from the top
 * edge of the planning page, ending in a small wooden tag ("To-do" and the
 * number of open tasks). Pull the tag down (mouse or finger) or simply click
 * it, and the cork board comes down over the page like a blind; pull the
 * cord again (it now hangs under the board's frame), click outside or press
 * Escape and it rolls back up.
 *
 * The cord is a rope, not a stick: the tag follows the hand in every
 * direction (sideways within reach, downwards with a growing resistance), the
 * rope sags when it is slack and trails behind a moving tag, the tag tilts
 * along it, and letting go swings it back like a pendulum. A pointer passing
 * over it gives it a little push. All of it is two motion values (the tag's
 * offset) and a spring: the rope is redrawn from them, nothing is simulated.
 *
 * The list itself is the to-do page (pages/PageTodo, `embedded`), loaded the
 * first time the board comes down; it reads and writes its data as before.
 * There is no sheet around it: the board's wooden frame is the whole panel.
 *
 * The board comes down over the planning's own width, and its cord hangs from
 * the same spot as the cord at rest: up or down, the tag stays at one place
 * on the screen. Both are measured from the planning page (the closest
 * `[data-todo-anchor]` element) while the board is down, resize included.
 * At rest the cord lives in a toolbar column of its own (PagePlanning), so it
 * never lies over a button, and it is drawn above the planning: a pull
 * passes in front of the grid, not behind its sticky headers.
 *
 * Links that used to open the "todo" tab ask for the blind through
 * lib/todoPanel (see there).
 *
 * Accessibility: the tag is a button (aria-expanded, a 44 px+ target) and
 * works from the keyboard; the blind is a modal dialog that takes the focus,
 * keeps Tab inside and gives the focus back to the cord when it goes up.
 * With reduced motion the blind fades instead of sliding and the cord neither
 * swings nor bounces.
 *
 * Props: { user, openCount: number of open tasks, shown on the tag }
 */

import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  motion, AnimatePresence, animate, useMotionValue, useTransform, useVelocity, useReducedMotion,
} from 'motion/react';
import { ChevronUp } from 'lucide-react';
import { useTranslation } from '../i18n';
import { TODO_PANEL_EVENT, todoPanelRequested, clearTodoPanelRequest } from '../lib/todoPanel';
import { useMediaQuery } from '../lib/useMediaQuery';
import styles from './TodoCord.module.css';

const PageTodo = lazy(() => import('../pages/PageTodo'));

// The cord's shape (px).
const MOUNT_H = 6;        // the little wooden cleat it hangs from
const TAG_W = 58;         // the wooden tag
const TAG_H = 34;
const HOLE_Y = 6;         // the tag's hole, from its top edge: the rope ends there
const CORD_W = 72;        // the cord's own box (the rope may draw outside it)
const LEN_REST = 22;      // the rope at rest, above the planning
const LEN_REST_PHONE = 10;// …on a phone, where the toolbar is tighter
const LEN_HANGING = 26;   // under the lowered board
const EDGE = 6;           // the lowered board keeps this gap to the screen's sides

// How it answers the hand.
const PULL_TRIGGER = 34;  // a pull at least this long lowers / raises the blind
const PULL_SOFT = 56;     // the tag follows the hand freely down to here…
const PULL_MAX = 96;      // …then stiffens, and goes no further
const REACH_X = 64;       // how far sideways the tag can be led
const CLICK_AFTER_PULL = 450; // ms: the click that follows a pull is not a second toggle

// The pendulum: a soft, barely damped spring for x, a firmer one for y.
const SWING = { type: 'spring', stiffness: 150, damping: 6 };
const SETTLE = { type: 'spring', stiffness: 300, damping: 13 };

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** How far down the tag goes for a hand `dy` px below where it grabbed. */
function stretch(dy) {
  if (dy <= 0) return 0;
  return Math.min(PULL_MAX, dy <= PULL_SOFT ? dy : PULL_SOFT + (dy - PULL_SOFT) * 0.35);
}

/**
 * The rope from its anchor (0, 0) to the tag's hole, as a quadratic curve.
 * `px`, `py`: the tag's offset from rest; `v`: its sideways speed (px/s).
 * A slack rope (hole closer than its length) sags under its own weight; a
 * moving tag drags the middle of the rope behind it.
 */
function ropeShape(px, py, v, len) {
  const hx = px;
  const hy = len + py;
  const slack = Math.max(0, len - Math.hypot(hx, hy));
  const lag = Math.max(-26, Math.min(26, -v * 0.05));
  return { hx, hy, cx: hx / 2 + lag, cy: hy / 2 + slack * 0.9 };
}

/** One cord and its wooden tag: the tag is a button to click, pull or swing. */
function Cord({ open, count, onToggle, buttonRef, controls, length, mount = false, swingIn = false, className }) {
  const { t, formatNumber } = useTranslation();
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);    // the tag's offset from rest
  const y = useMotionValue(0);
  const vx = useVelocity(x);
  const ropePath = useTransform([x, y, vx], ([px, py, v]) => {
    const r = ropeShape(px, py, v, length);
    return `M 0 0 Q ${r.cx} ${r.cy} ${r.hx} ${r.hy}`;
  });
  // The tag hangs along the end of the rope (a little less, it has weight).
  const tagTilt = useTransform([x, y, vx], ([px, py, v]) => {
    const r = ropeShape(px, py, v, length);
    return (-Math.atan2(r.hx - r.cx, r.hy - r.cy) * 180 / Math.PI) * 0.7;
  });
  const grab = useRef(null);      // { id, sx, sy, bx, by } while a pointer holds the tag
  const pulledAt = useRef(-Infinity);

  // Under the lowered board, the cord arrives with a little swing.
  useEffect(() => {
    if (!swingIn || reduceMotion) return undefined;
    const run = animate(x, 0, { ...SWING, velocity: 150, delay: 0.25 });
    return () => run.stop();
  }, [swingIn, reduceMotion, x]);

  function swingBack() {
    if (reduceMotion) { x.set(0); y.set(0); return; }
    animate(x, 0, SWING);
    animate(y, 0, SETTLE);
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    x.stop(); y.stop();
    grab.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, bx: x.get(), by: y.get() };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function onPointerMove(e) {
    const g = grab.current;
    if (g?.id !== e.pointerId) return;
    const dx = g.bx + e.clientX - g.sx;
    const dy = g.by + e.clientY - g.sy;
    x.set(REACH_X * Math.tanh(dx / REACH_X));                   // sideways: a soft limit
    y.set(dy >= 0 ? stretch(dy) : Math.max(-length * 0.6, dy * 0.5)); // up: the rope goes slack
  }
  function onPointerUp(e) {
    const g = grab.current;
    if (g?.id !== e.pointerId) return;
    grab.current = null;
    if (e.clientY - g.sy >= PULL_TRIGGER) {
      pulledAt.current = performance.now();
      onToggle();
    }
    swingBack();
  }
  function onPointerCancel() {
    grab.current = null;
    swingBack();
  }
  // A mouse passing over the tag pushes it away from the side it came from.
  function onPointerEnter(e) {
    if (e.pointerType !== 'mouse' || grab.current || reduceMotion) return;
    const r = e.currentTarget.getBoundingClientRect();
    const away = e.clientX < r.left + r.width / 2 ? 1 : -1;
    animate(x, 0, { ...SWING, velocity: 95 * away });
  }
  function onClick() {
    // A pull already toggled: the click the browser sends after it is not a second one.
    if (performance.now() - pulledAt.current < CLICK_AFTER_PULL) return;
    onToggle();
  }

  const top = mount ? MOUNT_H : 0;
  return (
    <span className={`${styles.cord} ${className || ''}`} data-open={open ? '' : undefined}
      style={{ width: CORD_W, height: top + length + TAG_H - HOLE_Y + 8 }}>
      {mount && <span className={styles.mount} aria-hidden="true" />}
      <svg className={styles.rope} style={{ top }} width="1" height="1" aria-hidden="true">
        <motion.path d={ropePath} className={styles.ropeBase} />
        <motion.path d={ropePath} className={styles.ropeTwist} />
      </svg>
      <motion.button ref={buttonRef} type="button" data-cord="" className={styles.tag}
        style={{ top: top + length - HOLE_Y, width: TAG_W, height: TAG_H, marginLeft: -TAG_W / 2,
          x, y, rotate: tagTilt, transformOrigin: `50% ${HOLE_Y}px` }}
        aria-expanded={open} aria-controls={controls}
        aria-label={open ? t('planning.todoCordClose') : t('planning.todoCordOpen', { count })}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel} onPointerEnter={onPointerEnter} onClick={onClick}>
        <span className={styles.tagText} aria-hidden="true">{t('app.tabTodo')}</span>
        {open
          ? <span className={styles.badge} aria-hidden="true"><ChevronUp size={12} strokeWidth={3} /></span>
          : count > 0 && <span className={styles.badge} aria-hidden="true">{formatNumber(count)}</span>}
      </motion.button>
    </span>
  );
}

export default function TodoCord({ user, openCount = 0 }) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const phone = useMediaQuery('(max-width: 639px)');
  // A link may have asked for the blind before the planning was on screen.
  const [open, setOpen] = useState(todoPanelRequested);
  const cordRef = useRef(null);
  const layerRef = useRef(null);
  const sheetRef = useRef(null);
  const blindRef = useRef(null);
  const wasOpen = useRef(open);
  const panelId = useId();

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen(o => !o), []);

  // The waiting request is now served; later ones arrive as an event.
  useEffect(() => {
    clearTodoPanelRequest();
    const onRequest = () => { clearTodoPanelRequest(); setOpen(true); };
    window.addEventListener(TODO_PANEL_EVENT, onRequest);
    return () => window.removeEventListener(TODO_PANEL_EVENT, onRequest);
  }, []);

  // Down: the focus goes into the list. Up again: back to the cord.
  useEffect(() => {
    if (open) sheetRef.current?.focus({ preventScroll: true });
    else if (wasOpen.current) cordRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  // The lowered board takes the planning's width, so its cord hangs where the
  // resting one does. Written straight on the element: it is layout, not state.
  useLayoutEffect(() => {
    if (!open) return undefined;
    function fit() {
      const blind = blindRef.current;
      const page = cordRef.current?.closest('[data-todo-anchor]') || cordRef.current?.parentElement?.offsetParent;
      if (!blind || !page) return;
      const r = page.getBoundingClientRect();
      const left = Math.max(EDGE, r.left);
      const right = Math.min(window.innerWidth - EDGE, r.right);
      if (right - left < 200) return;          // nothing sensible to align on
      Object.assign(blind.style, { left: left + 'px', width: (right - left) + 'px', margin: '0' });
    }
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      // Something open inside the list (the done tray) closes first.
      if (layerRef.current?.querySelector('[aria-expanded="true"]:not([data-cord])')) return;
      e.stopPropagation();
      close();
      return;
    }
    // Tab stays inside the blind (the note editor keeps its own loop).
    if (e.key !== 'Tab' || e.defaultPrevented || !layerRef.current) return;
    const items = [...layerRef.current.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length > 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === sheetRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  }

  const slide = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
    : {
        initial: { y: '-102%' },
        animate: { y: 0 },
        exit: { y: '-102%', transition: { duration: 0.34, ease: [0.45, 0, 0.75, 0.25] } },
        transition: { type: 'spring', stiffness: 190, damping: 24 },
      };

  return (
    <>
      <Cord mount open={open} count={openCount} onToggle={toggle} length={phone ? LEN_REST_PHONE : LEN_REST}
        buttonRef={cordRef} controls={panelId} className={styles.resting} />

      {createPortal(
        <AnimatePresence>
          {open && (
            <div key="todo-blind" ref={layerRef} className={styles.layer} onKeyDown={onKeyDown}>
              <motion.div className={styles.scrim} aria-hidden="true" onClick={close}
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0.15 : 0.3 }} />
              <motion.div ref={blindRef} id={panelId} className={styles.blind} role="dialog" aria-modal="true"
                aria-label={t('planning.todoPanel')} {...slide}>
                <div ref={sheetRef} className={styles.sheet} tabIndex={-1}>
                  <Suspense fallback={<p className={styles.loading}>{t('common.loading')}</p>}>
                    <PageTodo user={user} embedded />
                  </Suspense>
                </div>
                <Cord open count={openCount} onToggle={close} length={LEN_HANGING} swingIn className={styles.hanging} />
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
