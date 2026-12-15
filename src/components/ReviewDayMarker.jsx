/**
 * ReviewDayMarker — the spaced reviews of one day, as a planner chip.
 * --------------------------------------------------------------------------
 * A solid chip in a day header of the planner (week, phone day and month
 * views): the repeat icon, the feature's name ("Rév. J") and the count, so it
 * reads at a glance and says what it is. Where the room is short it keeps the
 * icon and the count only: `compact`, or inside a CSS size container narrower
 * than the full chip (the week grid's day columns are one). Tapping it opens a
 * short list of that day's reviews and a link to the review page. Nothing is added to the grid and nothing is scheduled:
 * the reviews stay where they are managed, on the Rév. J page.
 *
 * The list is drawn in a portal, fixed on screen next to the marker, so the
 * planner's scrolling grid and sticky headers never clip it. It closes on
 * Escape, on a tap outside and when the page scrolls.
 *
 * The exam timeline uses it for a whole week (or a few): it passes its own
 * `heading`, and items that carry `dayAt` (ms) show their day in the list.
 *
 * Props: {
 *   items     reviews of the day (lib/reviewDays pendingReviews items, `dayAt` optional)
 *   date      the day (Date), for the list's title
 *   heading   replaces the list's title (a span of days rather than one day)
 *   onReview  opens the review page; null hides the link
 *   compact   icon and count only (the label stays in the accessible name)
 *   className extra class for placement
 * }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Repeat, ArrowRight } from 'lucide-react';
import { useTranslation } from '../i18n';
import styles from './ReviewDayMarker.module.css';

const PANEL_W = 260;

export default function ReviewDayMarker({ items, date, heading = null, onReview = null, compact = false, className = '' }) {
  const { t, formatDate } = useTranslation();
  const [anchor, setAnchor] = useState(null); // the marker's rect while the list is open
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!anchor) return undefined;
    const close = () => setAnchor(null);
    const onKey = e => { if (e.key === 'Escape') { close(); buttonRef.current?.focus(); } };
    const onDown = e => {
      if (panelRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [anchor]);

  if (!items?.length) return null;
  const count = items.length;

  function toggle(e) {
    // The month cell and the week header react to clicks of their own.
    e.stopPropagation();
    setAnchor(a => (a ? null : buttonRef.current.getBoundingClientRect()));
  }

  // Below the marker, or above it when the screen ends first; never past the edges.
  let panelStyle = null;
  if (anchor) {
    // clientWidth leaves out the page scrollbar, which innerWidth counts.
    const viewW = document.documentElement.clientWidth || window.innerWidth;
    const left = Math.min(Math.max(8, anchor.left + anchor.width / 2 - PANEL_W / 2), viewW - PANEL_W - 8);
    const below = window.innerHeight - anchor.bottom > 220;
    panelStyle = below
      ? { left, top: anchor.bottom + 6 }
      : { left, bottom: window.innerHeight - anchor.top + 6 };
  }

  const status = item => (item.dayDiff < 0 ? t('repetition.whenLate') : null);
  const title = heading || t('planning.reviewsTitle', { date: formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) });

  return (
    <>
      <button ref={buttonRef} type="button" onClick={toggle}
        className={`${styles.marker} ${compact ? styles.compact : ''} ${className}`}
        aria-label={t('planning.reviewsCount', { count })}
        aria-expanded={Boolean(anchor)} aria-controls={anchor ? panelId : undefined}
        title={t('planning.reviewsCount', { count })}>
        <Repeat size={12} strokeWidth={2.6} aria-hidden="true" />
        {!compact && <span className={styles.label} aria-hidden="true">{t('planning.reviewsChip')}</span>}
        <span className={styles.count} aria-hidden="true">{count}</span>
      </button>

      {anchor && createPortal(
        <div ref={panelRef} id={panelId} role="dialog" aria-label={title}
          className={styles.panel} style={{ ...panelStyle, width: PANEL_W }}
          onClick={e => e.stopPropagation()}>
          <div className={styles.title}>
            <Repeat size={13} strokeWidth={2.4} aria-hidden="true" />
            {title}
          </div>
          <ul className={styles.list}>
            {items.map(item => (
              <li key={item.key} className={styles.item}>
                <span className={styles.dot} style={{ '--c': item.s.color || 'var(--accent)' }} aria-hidden="true" />
                <span className={styles.names}>
                  <span className={styles.subject}>{item.s.name}</span>
                  <span className={styles.chapter}>{item.chapName}</span>
                </span>
                {status(item)
                  ? <span className={styles.late}>{status(item)}</span>
                  : item.dayAt != null && <span className={styles.day}>{formatDate(item.dayAt, { weekday: 'short', day: 'numeric' })}</span>}
              </li>
            ))}
          </ul>
          {onReview && (
            <button type="button" className={styles.link} onClick={() => { setAnchor(null); onReview(); }}>
              {t('planning.reviewsOpen')} <ArrowRight size={13} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
