/**
 * PipTimerView — the focus timer inside the floating window
 * --------------------------------------------------------------------------
 * What Document Picture-in-Picture shows (see lib/timerPip and
 * focus/useTimerPip, which renders it in the floating window with its own
 * React root): the ring emptying like the page's dial, the digits, the phase
 * above them, the subject below, and play / pause. Everything is sized from
 * the window (vmin), which the user can resize. Space plays / pauses.
 *
 * It counts down by itself from `state.endAt`, with the floating window's own
 * clock, so it keeps moving while the page sits in a background tab. No
 * animation library here: the page's animation frames stop in a hidden tab,
 * CSS transitions run in the window that shows them.
 *
 * Props: { state } — the TimerState of lib/timerPip (labels already translated).
 */

import { useEffect, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';
import { formatClock } from '../lib/duration';
import { secondsLeft } from '../lib/timerPip';

const R = 45;            // ring radius, in the 100-unit drawing
const LINE = 5.5;        // ring thickness, same units
const CIRC = 2 * Math.PI * R;

export default function PipTimerView({ state }) {
  const { running, totalTime, color = 'var(--accent)', title, titleColor, detail, onToggle, toggleLabel } = state;
  const boxRef = useRef(null);
  const [now, setNow] = useState(Date.now);

  // The latest play / pause, for the keyboard listener set up once.
  const toggleRef = useRef(onToggle);
  useEffect(() => { toggleRef.current = onToggle; });

  // Tick with the floating window's clock while the countdown runs.
  useEffect(() => {
    if (!running) return undefined;
    const win = boxRef.current.ownerDocument.defaultView;
    const id = win.setInterval(() => setNow(Date.now()), 250);
    return () => win.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const doc = boxRef.current.ownerDocument;
    const onKey = e => {
      if (e.code !== 'Space' || !toggleRef.current) return;
      e.preventDefault();
      toggleRef.current();
    };
    doc.addEventListener('keydown', onKey);
    return () => doc.removeEventListener('keydown', onKey);
  }, []);

  const left = secondsLeft(state, now);
  const pct = totalTime > 0 ? Math.max(0, Math.min(1, left / totalTime)) : 1;
  const clock = formatClock(left);
  const ring = running ? color : 'var(--border-strong)';

  return (
    <div ref={boxRef}
      style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', overflow: 'hidden',
        background: 'var(--bg-base)', color: 'var(--text-primary)', fontFamily: 'var(--font-family)', userSelect: 'none' }}>
      <div style={{ position: 'relative', width: '88vmin', height: '88vmin' }}>
        <svg viewBox="0 0 100 100" aria-hidden="true"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', transform: 'rotate(-90deg)', overflow: 'visible' }}>
          <circle cx="50" cy="50" r={R} fill="none" stroke={ring} strokeWidth={LINE} opacity={0.16}
            style={{ transition: 'stroke .3s' }} />
          <circle cx="50" cy="50" r={R} fill="none" stroke={ring} strokeWidth={LINE} strokeLinecap="round"
            strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - pct)}
            style={{ transition: 'stroke-dashoffset .5s ease-out, stroke .3s' }} />
        </svg>

        <div style={{ position: 'absolute', inset: '15%', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: '2vmin', textAlign: 'center', minWidth: 0 }}>
          {detail && (
            <span style={{ maxWidth: '100%', fontSize: '4.4vmin', fontWeight: 700, color,
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {detail}
            </span>
          )}
          <span role="timer" aria-live="off"
            style={{ fontSize: clock.length > 5 ? '14vmin' : '18vmin', fontWeight: 800, lineHeight: 1,
              fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em',
              opacity: running ? 1 : 0.6, transition: 'opacity .3s' }}>
            {clock}
          </span>
          {title && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '1.6vmin', maxWidth: '100%',
              fontSize: '4.6vmin', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {titleColor && (
                <span style={{ width: '2.2vmin', height: '2.2vmin', borderRadius: '50%', background: titleColor, flexShrink: 0 }} />
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
            </span>
          )}
          {onToggle && (
            <button type="button" onClick={onToggle} aria-label={toggleLabel} title={toggleLabel}
              style={{ marginTop: '1.5vmin', width: '13vmin', height: '13vmin', minWidth: 32, minHeight: 32,
                borderRadius: '50%', border: 'none', cursor: 'pointer', display: 'grid', placeItems: 'center',
                background: running ? 'var(--bg-card-hover)' : 'var(--accent)',
                color: running ? 'var(--text-primary)' : 'var(--bg-base)', transition: 'background .2s, color .2s' }}>
              {running
                ? <Pause style={{ width: '46%', height: '46%' }} strokeWidth={0} fill="currentColor" />
                : <Play style={{ width: '46%', height: '46%', marginLeft: '8%' }} strokeWidth={0} fill="currentColor" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
