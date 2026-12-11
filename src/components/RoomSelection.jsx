/**
 * RoomSelection — the handles and the bubble of an object selected in a room
 * --------------------------------------------------------------------------
 * "Ma maison" (PageReserve): a tapped object is framed like a selection in
 * the notebooks — a dashed box, a round handle above it to turn it, a square
 * handle on its corner to resize it — and a small bubble beside it holds the
 * rest: bring to front, send to back, lock, remove.
 *
 *   - Turning: the angle follows the pointer around the object's centre
 *     (whole degrees; it settles on 0 / 90 / 180 / 270 when close to them).
 *   - Resizing: from the centre, along the pointer's distance to it, within
 *     MIN_SCALE … MAX_SCALE.
 *   - Keyboard: each handle is a button; the left / right (or down / up)
 *     arrows turn by 15° or resize by 15 %.
 *   - A locked object has no handles (it does not move): a quiet frame, a
 *     padlock on its corner, and the bubble to unlock or remove it.
 * While a handle is dragged, onRotate / onScale get each new value with
 * `done: false` (the page previews it), then the last one with `done: true`
 * (the page saves it).
 *
 * The garden uses it too (HomeView): its "room" is then the whole stage, and
 * the bubble holds only what is given — an object outdoors has no front /
 * back or lock, only its removal (`removeLabel`).
 *
 * Props:
 *   box        { x, y, size }  the object's square in the room, px
 *   roomW, roomH                the room's size, px
 *   rot, scale, locked          the object's current state
 *   canRotate                   false: no rotation handle (a pet stays upright)
 *   roomRef                     the room element (pointer → room coordinates)
 *   onRotate(deg, done), onScale(scale, done)
 *   onFront, onBack, onToggleLock (each optional: no button without it),
 *   onRemove, removeLabel (default: "Remove from the room")
 */

import { useRef, useState } from 'react';
import { ArrowUp, ArrowDown, Lock, Unlock, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n';

export const MIN_SCALE = 0.4;
export const MAX_SCALE = 2.5;
const STEP_DEG = 15;
const STEP_SCALE = 0.15;
const SNAP_DEG = 4;        // how close to a right angle the turn settles on it
const ROTATE_PX = 34;      // from the box to the rotation handle
const KNOB_PX = 18;        // the handle as drawn
const HIT_PX = 40;         // the handle as touched (fingers)
const BUBBLE_H = 44;
const ACTION_PX = 36;      // one button of the bubble
const BUBBLE_PAD = 4;
const BUBBLE_GAP = 22;     // between the box and the bubble, clear of the resize handle
const EDGE = 6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const normalize = deg => ((Math.round(deg) % 360) + 360) % 360;
/** Settles on a right angle when within SNAP_DEG of it. */
function snapped(deg) {
  const right = Math.round(deg / 90) * 90;
  return normalize(Math.abs(deg - right) <= SNAP_DEG ? right : deg);
}
const roundScale = s => Math.round(clamp(s, MIN_SCALE, MAX_SCALE) * 100) / 100;

export default function RoomSelection({
  box, roomW, roomH, rot = 0, scale = 1, locked = false, roomRef, canRotate = true,
  onRotate, onScale, onFront, onBack, onToggleLock, onRemove, removeLabel,
}) {
  const { t } = useTranslation();
  const drag = useRef(null);
  const [active, setActive] = useState(null); // 'rotate' | 'scale' while a handle is dragged

  // The bubble's width: its buttons, a divider after front / back when more follows.
  const order = !!(onFront || onBack);
  const buttons = [onFront, onBack, onToggleLock, onRemove].filter(Boolean).length;
  const divider = order && !!(onToggleLock || onRemove);
  const BUBBLE_W = 2 * BUBBLE_PAD + buttons * ACTION_PX + Math.max(0, buttons - 1) * 2 + (divider ? 7 : 0);

  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  const bottom = box.y + box.size;
  // The rotation handle above the box, or below it when the room ends too soon
  // (none at all for what stays upright: a pet).
  const rotateAbove = !canRotate || box.y - ROTATE_PX - HIT_PX / 2 >= 0;
  const rotateAt = [clamp(cx, HIT_PX / 2, roomW - HIT_PX / 2), rotateAbove ? box.y - ROTATE_PX : bottom + ROTATE_PX];
  const scaleAt = [clamp(box.x + box.size, HIT_PX / 2, roomW - HIT_PX / 2), clamp(bottom, HIT_PX / 2, roomH - HIT_PX / 2)];

  // The bubble under the box (past the rotation handle when it is there), or above it.
  const below = rotateAbove || locked ? bottom + BUBBLE_GAP : bottom + ROTATE_PX + BUBBLE_GAP;
  const above = (rotateAbove && canRotate && !locked ? box.y - ROTATE_PX - HIT_PX / 2 : box.y - BUBBLE_GAP / 2) - BUBBLE_H - 4;
  const bubbleTop = clamp(below + BUBBLE_H <= roomH - EDGE ? below : above, EDGE, roomH - BUBBLE_H - EDGE);
  const bubbleLeft = clamp(cx - BUBBLE_W / 2, EDGE, roomW - BUBBLE_W - EDGE);

  /** The object's centre on screen (client px). */
  function centre() {
    const r = roomRef.current.getBoundingClientRect();
    return [r.left + cx, r.top + cy];
  }

  function start(kind, e) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const [ox, oy] = centre();
    drag.current = {
      kind, ox, oy, rot, scale,
      angle: Math.atan2(e.clientY - oy, e.clientX - ox),
      dist: Math.max(8, Math.hypot(e.clientX - ox, e.clientY - oy)),
      value: kind === 'rotate' ? rot : scale,
    };
    setActive(kind);
  }

  function move(e) {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'rotate') {
      const turn = ((Math.atan2(e.clientY - d.oy, e.clientX - d.ox) - d.angle) * 180) / Math.PI;
      d.value = snapped(d.rot + turn);
      onRotate(d.value, false);
    } else {
      d.value = roundScale(d.scale * (Math.hypot(e.clientX - d.ox, e.clientY - d.oy) / d.dist));
      onScale(d.value, false);
    }
  }

  function end() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setActive(null);
    if (d.kind === 'rotate') onRotate(d.value, true);
    else onScale(d.value, true);
  }

  function keys(kind, e) {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    if (kind === 'rotate') onRotate(normalize(rot + dir * STEP_DEG), true);
    else onScale(roundScale(scale + dir * STEP_SCALE), true);
  }

  /** A handle: a large touch target around a small drawn knob. */
  const handle = (kind, [x, y], label, round) => (
    <button type="button" aria-label={label} title={label}
      onPointerDown={e => start(kind, e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onLostPointerCapture={end} onKeyDown={e => keys(kind, e)}
      style={{ position: 'absolute', left: x - HIT_PX / 2, top: y - HIT_PX / 2, width: HIT_PX, height: HIT_PX,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, border: 'none',
        background: 'transparent', cursor: kind === 'rotate' ? 'grab' : 'nwse-resize',
        pointerEvents: 'auto', touchAction: 'none' }}>
      <span aria-hidden="true" style={{ width: KNOB_PX, height: KNOB_PX, borderRadius: round ? '50%' : 5,
        background: '#fff', border: '1.5px solid var(--accent)', boxShadow: '0 2px 6px rgba(0,0,0,.3)',
        transform: active === kind ? 'scale(1.2)' : 'none', transition: 'transform .12s' }} />
    </button>
  );

  /** A button of the bubble. */
  const action = (label, Icon, onClick, tone = {}) => (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      aria-pressed={tone.pressed}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36,
        borderRadius: 10, border: 'none', cursor: 'pointer', padding: 0,
        background: tone.bg || 'transparent', color: tone.color || 'var(--text-primary)' }}>
      <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );

  const readout = active === 'rotate' ? `${rot}°` : active === 'scale' ? `${Math.round(scale * 100)} %` : null;
  const readoutAt = active === 'rotate' ? rotateAt : scaleAt;

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 100000, pointerEvents: 'none' }}>
      {/* The frame */}
      <div aria-hidden="true" style={{ position: 'absolute', left: box.x - 4, top: box.y - 4,
        width: box.size + 8, height: box.size + 8, borderRadius: 8,
        border: `1.5px dashed ${locked ? 'rgba(60,64,72,.7)' : 'var(--accent)'}` }} />

      {locked ? (
        /* A locked object: a padlock on the frame's corner, no handles. */
        <span aria-hidden="true" style={{ position: 'absolute', left: box.x + box.size - 9, top: box.y - 17,
          width: 26, height: 26, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: '#2B2F36', color: '#fff', border: '2px solid #fff' }}>
          <Lock size={12} strokeWidth={2.6} />
        </span>
      ) : (
        <>
          {/* The rotation handle on its stem */}
          {canRotate && (
            <>
              <div aria-hidden="true" style={{ position: 'absolute', left: rotateAt[0] - 0.75, width: 1.5,
                top: rotateAbove ? rotateAt[1] : bottom + 4, height: ROTATE_PX - 4, background: 'var(--accent)' }} />
              {handle('rotate', rotateAt, t('house.rotate'), true)}
            </>
          )}
          {handle('scale', scaleAt, t('house.resize'), false)}
        </>
      )}

      {/* The value while a handle is dragged */}
      {readout && (
        <span style={{ position: 'absolute', left: clamp(readoutAt[0] + 18, EDGE, roomW - 64), top: clamp(readoutAt[1] - 34, EDGE, roomH - 30),
          padding: '3px 8px', borderRadius: 8, fontSize: '.72rem', fontWeight: 800, whiteSpace: 'nowrap',
          background: 'var(--bg-modal)', color: 'var(--text-primary)', boxShadow: '0 4px 12px -4px rgba(0,0,0,.45)' }}>
          {readout}
        </span>
      )}

      {/* The bubble (hidden while a handle is dragged, so it never covers the object) */}
      {!active && (
        <div role="toolbar" aria-label={t('house.toolbar')}
          onPointerDown={e => e.stopPropagation()}
          style={{ position: 'absolute', left: bubbleLeft, top: bubbleTop, height: BUBBLE_H, boxSizing: 'border-box',
            display: 'inline-flex', alignItems: 'center', gap: 2, padding: BUBBLE_PAD, borderRadius: 14, pointerEvents: 'auto',
            background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
            boxShadow: '0 12px 28px -12px rgba(0,0,0,.55)', animation: 'room-bubble-in .16s ease-out' }}>
          <style>{'@keyframes room-bubble-in { from { opacity: 0; transform: translateY(-4px); } }'}</style>
          {onFront && action(t('house.front'), ArrowUp, onFront)}
          {onBack && action(t('house.back'), ArrowDown, onBack)}
          {divider && <span aria-hidden="true" style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 2px' }} />}
          {onToggleLock && action(locked ? t('house.unlock') : t('house.lock'), locked ? Lock : Unlock, onToggleLock,
            locked ? { bg: 'rgba(216,162,60,.16)', color: '#D8A23C', pressed: true } : { pressed: false })}
          {onRemove && action(removeLabel || t('house.remove'), Trash2, onRemove, { color: 'var(--danger)' })}
        </div>
      )}
    </div>
  );
}
