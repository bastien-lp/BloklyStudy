/**
 * NotebookScroller — moving through a notebook from its edge.
 * --------------------------------------------------------------------------
 *   - a strip along the right edge: dragging it (finger, pen or mouse, in
 *     any mode — it is outside the writing area) runs through the notebook,
 *     with the page number shown next to the thumb;
 *   - the page counter at the bottom ("3 / 12"), which opens the pages panel.
 * The thumb follows the scroll position directly (no React render per frame).
 *
 * Props: { scrollRef, count, current (index), onOpenPages, hidden }
 */

import { useEffect, useRef, useState } from 'react';
import { Files } from 'lucide-react';
import { useTranslation } from '../../i18n';

const THUMB_MIN = 40;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default function NotebookScroller({ scrollRef, count, current, onOpenPages }) {
  const { t } = useTranslation();
  const stripRef = useRef(null);
  const thumbRef = useRef(null);
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);

  // The thumb follows the scroll position and the length of the notebook.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const strip = stripRef.current, thumb = thumbRef.current;
      if (!strip || !thumb) return;
      const h = strip.clientHeight;
      const th = Math.max(THUMB_MIN, (h * root.clientHeight) / Math.max(1, root.scrollHeight));
      const max = root.scrollHeight - root.clientHeight;
      thumb.style.height = `${th}px`;
      thumb.style.transform = `translateY(${max > 0 ? (root.scrollTop / max) * (h - th) : 0}px)`;
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(place); };
    root.addEventListener('scroll', request, { passive: true });
    const ro = new ResizeObserver(request);
    ro.observe(root);
    if (root.firstElementChild) ro.observe(root.firstElementChild);
    request();
    return () => { root.removeEventListener('scroll', request); ro.disconnect(); cancelAnimationFrame(frame); };
  }, [scrollRef, count]);

  /** Scrolls so that the thumb sits under the pointer (where it was grabbed). */
  function follow(clientY) {
    const root = scrollRef.current, strip = stripRef.current, thumb = thumbRef.current;
    const r = strip.getBoundingClientRect();
    const th = thumb.offsetHeight;
    const f = clamp((clientY - r.top - drag.current.grab) / Math.max(1, r.height - th), 0, 1);
    root.scrollTop = f * (root.scrollHeight - root.clientHeight);
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const tr = thumbRef.current.getBoundingClientRect();
    // Grabbing the thumb keeps it under the pointer where it was taken; elsewhere it centres there.
    const grab = e.clientY >= tr.top && e.clientY <= tr.bottom ? e.clientY - tr.top : tr.height / 2;
    drag.current = { id: e.pointerId, grab };
    setDragging(true);
    follow(e.clientY);
  }
  function onPointerMove(e) {
    if (drag.current?.id === e.pointerId) follow(e.clientY);
  }
  function onPointerUp(e) {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  const label = t('notebooks.pageOf', { page: current + 1, total: count });
  return (
    <>
      <div ref={stripRef} role="scrollbar" aria-orientation="vertical" aria-label={t('notebooks.scrollStrip')}
        aria-valuemin={1} aria-valuemax={count} aria-valuenow={current + 1}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        style={{ position: 'absolute', top: 10, bottom: 10, right: 0, width: 30, zIndex: 6, touchAction: 'none', cursor: 'ns-resize' }}>
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, right: 7, width: 3, borderRadius: 2,
          background: 'var(--border)', opacity: dragging ? 1 : 0.6 }} />
        <span ref={thumbRef} aria-hidden="true"
          style={{ position: 'absolute', top: 0, right: dragging ? 4 : 5.5, width: dragging ? 9 : 6, height: THUMB_MIN, borderRadius: 5,
            background: dragging ? 'var(--accent)' : 'var(--text-muted)', transition: 'width .15s, right .15s, background .15s',
            display: 'flex', alignItems: 'center' }}>
          {dragging && (
            <span style={{ position: 'absolute', right: 18, padding: '5px 10px', borderRadius: 10, whiteSpace: 'nowrap',
              fontSize: '.78rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums',
              background: 'var(--bg-modal)', color: 'var(--text-primary)', border: '1px solid var(--border-strong)',
              boxShadow: '0 8px 20px -10px rgba(0,0,0,.6)' }}>
              {label}
            </span>
          )}
        </span>
      </div>
      <button onClick={onOpenPages} aria-label={`${label} — ${t('notebooks.pagesPanel')}`} title={t('notebooks.pagesPanel')}
        style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', zIndex: 6,
          display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 14px', borderRadius: 999, cursor: 'pointer',
          border: '1px solid var(--border)', background: 'var(--bg-modal)', color: 'var(--text-secondary)',
          fontSize: '.76rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', boxShadow: '0 8px 24px -12px rgba(0,0,0,.6)' }}>
        <Files size={14} strokeWidth={2.2} /> {label}
      </button>
    </>
  );
}
