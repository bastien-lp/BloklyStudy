/**
 * OnlineBadge — the green "N online" pill in the top bar, and who that is.
 * --------------------------------------------------------------------------
 * The pill is a button: it opens a small popover under itself listing the
 * students studying right now (components/PresenceCard → PresenceList), each
 * one opening their profile. Click outside, press Escape or click the pill
 * again to close it.
 *
 * The popover is portalled to <body>: the top bar blurs what is behind it
 * (backdrop-filter), which would otherwise trap a fixed child inside it. Its
 * place is measured from the pill when it opens (and on resize), kept inside
 * the screen — on a phone it spans the width.
 *
 * Props: { count, user, onOpenConv }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useTranslation } from '../i18n';
import { PresenceList } from './PresenceCard';

const POP_W = 300;   // the popover's width on a wide screen
const EDGE = 10;     // its least distance to the screen's sides

/** Where the popover goes, under the pill and inside the screen. */
function placeUnder(el) {
  const r = el.getBoundingClientRect();
  const width = Math.min(POP_W, window.innerWidth - 2 * EDGE);
  const left = Math.min(Math.max(EDGE, r.right - width), window.innerWidth - EDGE - width);
  return { top: r.bottom + 8, left, width };
}

export default function OnlineBadge({ count, user, onOpenConv }) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [place, setPlace] = useState(null);   // null: closed
  const pillRef = useRef(null);
  const popRef = useRef(null);
  const popId = useId();
  const open = place !== null;

  function toggle() {
    setPlace(p => (p ? null : placeUnder(pillRef.current)));
  }

  // Outside click, Escape and resize, while open.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => {
      // A profile opened from the list renders inside the popover: it counts as inside.
      if (popRef.current?.contains(e.target) || pillRef.current?.contains(e.target)) return;
      setPlace(null);
    };
    const onKey = e => {
      if (e.key !== 'Escape') return;
      setPlace(null);
      pillRef.current?.focus();
    };
    const onResize = () => setPlace(placeUnder(pillRef.current));
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return (
    <>
      <button ref={pillRef} type="button" onClick={toggle}
        aria-expanded={open} aria-controls={popId} aria-label={t('app.onlineOpen', { count })}
        style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '3px 7px', borderRadius: 12, cursor: 'pointer',
          font: 'inherit', background: open ? 'rgba(39,174,96,.18)' : 'rgba(39,174,96,.1)',
          border: '1px solid rgba(39,174,96,.2)', transition: 'background .15s' }}>
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: '#27AE60', display: 'inline-block' }} />
        <span aria-hidden="true" style={{ fontSize: '0.6rem', color: 'color-mix(in srgb, #27AE60 70%, var(--text-primary))', fontWeight: 700, display: 'inline-block' }}>
          {count}<span className="hide-mobile">{t('app.onlineSuffix')}</span>
        </span>
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div key="online-pop" ref={popRef} id={popId} role="dialog" aria-label={t('stats.presenceTitle')}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: .16, ease: 'easeOut' }}
              style={{ position: 'fixed', top: place.top, left: place.left, width: place.width, zIndex: 1200,
                boxSizing: 'border-box', padding: 14, borderRadius: 16,
                background: 'var(--bg-modal)', border: '1px solid var(--border)',
                boxShadow: '0 14px 40px rgba(0,0,0,.18)' }}>
              <PresenceList user={user} onOpenConv={friend => { setPlace(null); onOpenConv?.(friend); }} />
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
