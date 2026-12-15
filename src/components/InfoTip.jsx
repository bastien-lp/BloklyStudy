/**
 * InfoTip — a small "i" that opens a few lines of explanation.
 * --------------------------------------------------------------------------
 * For rules worth having at hand but not worth reading every time. Opens on a
 * click or a tap (never on hover alone: phones have none), closes on a second
 * one, on Escape or on a click anywhere else.
 *
 * Props: { label (what it explains, for the button), children }
 */

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import styles from './InfoTip.module.css';

/** Kept between the bubble and the edges of the screen. */
const MARGIN = 12;

export default function InfoTip({ label, children }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rootRef = useRef(null);
  const bubbleRef = useRef(null);

  // Near a screen edge, the bubble slides sideways to stay whole.
  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!open || !el) return;
    el.style.setProperty('--shift', '0px');
    const { left, right } = el.getBoundingClientRect();
    const over = right - (document.documentElement.clientWidth - MARGIN);
    const shift = over > 0 ? -over : Math.max(0, MARGIN - left);
    el.style.setProperty('--shift', `${shift}px`);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    // Captured first, so Escape closes the bubble and not the window around it.
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <span className={styles.root} ref={rootRef}>
      <button type="button" className={styles.button} onClick={() => setOpen(o => !o)}
        aria-expanded={open} aria-controls={id} aria-label={label} title={label}>
        <Info size={17} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && <span id={id} ref={bubbleRef} className={styles.bubble} role="note">{children}</span>}
    </span>
  );
}
