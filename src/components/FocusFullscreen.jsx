/**
 * FocusFullscreen — the focus timer, full screen, and nothing else.
 * --------------------------------------------------------------------------
 * The digits fill the screen in landscape, the subject's name written large
 * under them. The progress ring becomes a thick border running along the
 * screen edges, starting at the top centre and emptying like the ring does.
 * It follows the outline of the display itself, rounded corners and notch side
 * included (lib/screenShape), while the digits stay clear of the notch.
 *
 * No button is visible: a tap (or a key) shows the controls for a few
 * seconds, the digits stepping back to make room; moving a mouse only brings
 * the pointer back. On a phone held upright where the orientation could not be locked,
 * the whole stage is turned a quarter so it reads in landscape.
 * Space pauses/resumes, Escape leaves.
 *
 * The browser's own full screen is requested by the caller (lib/fullscreen,
 * which needs the click's user gesture); leaving it (Esc, back gesture)
 * closes this view too.
 *
 * Used by the solo study timer and by a group's live session
 * (GroupSessionPanel's SessionFocusView), which adds the optional props.
 *
 * Props: { timeLeft, totalTime, running, subject, onToggle, onExit,
 *          color?, detail?, toggleLabel?, onSwitchView?, switchLabel?, label?, zIndex?, extra? }
 *   subject: { name, color } written under the digits, or null.
 *   onToggle: play / pause; without it (a session's guest) there is no such
 *     control and Space does nothing. toggleLabel replaces its label.
 *   color: the border while running (default the accent; a break is green).
 *   detail: a quieter line under the subject (who is in the session).
 *   onSwitchView: a control to switch to another view (switchLabel).
 *   extra: something that stays in view at the top of the stage, controls or
 *     not (a break's leaf game invitation, grove/BreakLeafInvite).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, Minimize2, Users } from 'lucide-react';
import { useTranslation } from '../i18n';
import { formatClock } from '../lib/duration';
import { isFullscreen } from '../lib/fullscreen';
import { coverScreen, screenCorner } from '../lib/screenShape';

const REVEAL_MS = 3000; // how long a tap keeps the controls on screen
const EDGE_GAP = 3;     // between the screen edge and the border

const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
const viewportSize = () => ({ w: window.innerWidth, h: window.innerHeight });

/** Border thickness: bold, growing with the screen (10 px on a phone, up to 18). */
const strokeFor = (w, h) => Math.round(Math.max(10, Math.min(18, Math.min(w, h) * 0.026)));

/**
 * Border path of a w×h stage, clockwise from the top centre, corners of
 * radius r. `inset` is the distance from the edge to the stroke's centre line.
 */
function borderPath(w, h, r, inset) {
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const k = Math.max(0, Math.min(r - inset, (x1 - x0) / 2, (y1 - y0) / 2));
  const arc = (x, y) => (k ? `A ${k} ${k} 0 0 1 ${x} ${y}` : '');
  return [
    `M ${w / 2} ${y0}`,
    `H ${x1 - k}`, arc(x1, y0 + k),
    `V ${y1 - k}`, arc(x1 - k, y1),
    `H ${x0 + k}`, arc(x0, y1 - k),
    `V ${y0 + k}`, arc(x0 + k, y0),
    `H ${w / 2}`,
  ].join(' ');
}

export default function FocusFullscreen({
  timeLeft, totalTime, running, subject, onToggle, onExit,
  color = 'var(--accent)', detail = null, toggleLabel, onSwitchView, switchLabel, label, zIndex = 3000, extra = null,
}) {
  const { t } = useTranslation();
  const [vp, setVp] = useState(viewportSize);
  const rootRef = useRef(null);
  const [shown, setShown] = useState(true); // controls: visible at entry, then on tap
  const [cursorOn, setCursorOn] = useState(true); // mouse moved lately: show the pointer (not the controls)
  const hideTimer = useRef(null);
  const cursorTimer = useRef(null);
  const latest = useRef({ onToggle, onExit });
  useEffect(() => { latest.current = { onToggle, onExit }; });

  const scheduleHide = useCallback(() => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShown(false), REVEAL_MS);
  }, []);
  const reveal = useCallback(() => { setShown(true); scheduleHide(); }, [scheduleHide]);

  function wakeCursor(e) {
    if (e.pointerType !== 'mouse') return;
    setCursorOn(true);
    clearTimeout(cursorTimer.current);
    cursorTimer.current = setTimeout(() => setCursorOn(false), REVEAL_MS);
  }

  useEffect(() => {
    scheduleHide();
    return () => { clearTimeout(hideTimer.current); clearTimeout(cursorTimer.current); };
  }, [scheduleHide]);

  // The whole display, and its size as it really is: the view's own box is
  // measured, because the window's figures lag behind a rotation on a phone.
  useEffect(() => {
    const uncover = coverScreen();
    const el = rootRef.current;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight) setVp({ w: el.clientWidth, h: el.clientHeight });
    });
    observer.observe(el);
    return () => { observer.disconnect(); uncover(); };
  }, []);

  // Space pauses/resumes, Escape leaves, any key shows the controls.
  useEffect(() => {
    function onKey(e) {
      // A key aimed inside another dialog above this view (the leaf game of a
      // break) belongs to it.
      if (e.target instanceof Node && e.target !== document.body && !rootRef.current?.contains(e.target)) return;
      if (e.key === 'Escape') { latest.current.onExit(); return; }
      reveal();
      // A focused control handles its own Space press.
      if (e.key === ' ' && e.target.tagName !== 'BUTTON' && latest.current.onToggle) { e.preventDefault(); latest.current.onToggle(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reveal]);

  // Leaving the browser's full screen (Esc, back gesture) closes the view.
  useEffect(() => {
    let wasFull = isFullscreen();
    function onChange() {
      const full = isFullscreen();
      if (wasFull && !full) latest.current.onExit();
      wasFull = full;
    }
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  // Upright phone (orientation not locked): turn the stage to landscape.
  const turned = vp.h > vp.w && isTouchDevice();
  const W = turned ? vp.h : vp.w;
  const H = turned ? vp.w : vp.h;
  const pct = totalTime > 0 ? Math.max(0, Math.min(1, timeLeft / totalTime)) : 1;

  // Digits as large as the stage allows: width in em of "MM:SS" (tabular digits).
  // With a subject, a little height goes to its name underneath.
  const clock = formatClock(timeLeft);
  const digits = clock.replace(/\D/g, '').length;
  const widthEm = digits * 0.62 + 0.32;
  // Something kept in view at the top (extra) takes a band off the digits.
  const digitsMaxH = (subject ? (detail ? 60 : 66) : 74) - (extra ? 12 : 0); // cqh
  const stroke = strokeFor(W, H);
  const path = borderPath(W, H, screenCorner(), stroke / 2 + EDGE_GAP);
  // Room kept on both sides for the notch, wherever it is: the larger of the
  // two, so the digits stay centred. Turned, the stage's sides are the
  // screen's top and bottom.
  const notch = turned
    ? 'max(env(safe-area-inset-top, 0px), env(safe-area-inset-bottom, 0px))'
    : 'max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))';
  const control = { border: 'none', borderRadius: '50%', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center' };

  return (
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={label || t('study.fullscreen')}
      onPointerDown={reveal} onPointerMove={wakeCursor}
      style={{ position: 'fixed', inset: 0, zIndex, background: 'var(--bg-base)', overflow: 'hidden',
        touchAction: 'none', overscrollBehavior: 'contain', userSelect: 'none', WebkitUserSelect: 'none',
        cursor: shown || cursorOn ? 'default' : 'none' }}>
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: W, height: H, containerType: 'size',
        transform: `translate(-50%, -50%)${turned ? ' rotate(90deg)' : ''}` }}>

        {/* The ring, unrolled along the screen edges. */}
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true"
          style={{ position: 'absolute', inset: 0 }}>
          <path d={path} fill="none" stroke="var(--border-strong)" strokeWidth={stroke} />
          {pct > 0 && (
            <path d={path} fill="none" pathLength={1} strokeDasharray={`${pct} 1`}
              stroke={running ? color : 'var(--text-muted)'} strokeWidth={stroke} strokeLinecap="round"
              style={{ transition: 'stroke-dasharray 1s linear, stroke .4s' }} />
          )}
        </svg>

        {/* The digits and the subject, filling the stage — moving up and
            stepping back while the controls show, to leave them room. */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: '2cqh', paddingTop: extra ? '12cqh' : 0,
          opacity: running ? 1 : 0.45, transform: shown ? 'translateY(-6cqh) scale(.68)' : 'none',
          transition: 'transform .35s ease, opacity .4s' }}>
          <span style={{ fontSize: `min((90cqw - 2 * ${notch}) / ${widthEm.toFixed(2)}, ${digitsMaxH}cqh)`, fontWeight: 800, lineHeight: 1,
            fontFamily: 'var(--font-family)', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em',
            color: 'var(--text-primary)' }}>
            {clock}
          </span>
          {subject && (
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35em', maxWidth: '86cqw',
              fontSize: 'min(12cqh, 7cqw)', fontWeight: 700, lineHeight: 1.15, color: 'var(--text-secondary)' }}>
              <span style={{ width: '0.42em', height: '0.42em', borderRadius: '50%', background: subject.color, flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subject.name}</span>
            </span>
          )}
          {detail && (
            <span style={{ maxWidth: '86cqw', fontSize: 'min(5.5cqh, 3.4cqw)', fontWeight: 600, lineHeight: 1.2,
              color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {detail}
            </span>
          )}
        </div>

        {/* Always in view, above the digits (a break's invitation). */}
        {extra && (
          <div style={{ position: 'absolute', left: 0, right: 0, top: 'max(22px, 6cqh)', zIndex: 2,
            display: 'flex', justifyContent: 'center', padding: '0 24px', pointerEvents: 'none' }}>
            <div style={{ pointerEvents: 'auto' }}>{extra}</div>
          </div>
        )}

        {/* Controls: only after a tap, for a few seconds. */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'flex-end', padding: 'max(26px, 7cqh) 24px',
          opacity: shown ? 1 : 0, pointerEvents: shown ? 'auto' : 'none', transition: 'opacity .35s ease' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            {onSwitchView && (
              <button onClick={onSwitchView} aria-label={switchLabel} title={switchLabel}
                style={{ ...control, width: 52, height: 52, background: 'var(--bg-nav)', color: 'var(--text-secondary)' }}>
                <Users size={20} strokeWidth={2.2} />
              </button>
            )}
            {onToggle && (
              <button onClick={onToggle} aria-label={toggleLabel || (running ? t('study.pause') : t('study.resume'))}
                title={toggleLabel || (running ? t('study.pause') : t('study.resume'))}
                style={{ ...control, width: 64, height: 64, background: 'var(--accent)', color: 'var(--bg-base)',
                  boxShadow: '0 8px 30px var(--accent-glow)' }}>
                {running
                  ? <Pause size={28} strokeWidth={0} fill="currentColor" />
                  : <Play size={28} strokeWidth={0} fill="currentColor" style={{ marginLeft: 4 }} />}
              </button>
            )}
            <button onClick={onExit} aria-label={t('study.exitFullscreen')} title={t('study.exitFullscreen')}
              style={{ ...control, width: 52, height: 52, background: 'var(--bg-nav)', color: 'var(--text-secondary)' }}>
              <Minimize2 size={20} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
