/**
 * GradeDrawer — the average calculator, tucked away at the side of the page.
 * --------------------------------------------------------------------------
 * A small pocket calculator peeks out of the right edge of the screen (an LCD
 * screen and a few keys, drawn in CSS). Hovering pulls it out a little;
 * clicking it (or Enter) slides a drawer in from the right: a calculator body
 * whose screen names it, holding the average calculator itself
 * (components/GradeCalculator), which reads and writes its data as before.
 *
 * The drawer is a modal dialog: it takes the focus, keeps Tab inside, closes
 * with Escape, the close key, or a click on the dimmed page, and gives the
 * focus back to the calculator at the edge. With reduced motion it fades
 * instead of sliding, and the peeking calculator does not move on hover.
 *
 * Both are portalled to <body>: they are fixed to the screen, and the page
 * they come from animates (a transform would trap them).
 *
 * NOTE: the tag carries `data-tour="tour-progress-grades"` (the Progression
 * guided tour points at it) — keep it.
 *
 * Props: { user }
 */

import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useTranslation } from '../i18n';
import styles from './GradeDrawer.module.css';

const GradeCalculator = lazy(() => import('./GradeCalculator'));

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function GradeDrawer({ user }) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const tagRef = useRef(null);
  const panelRef = useRef(null);
  const wasOpen = useRef(false);
  const titleId = useId();
  const panelId = useId();

  // In: the focus goes to the drawer. Out again: back to the calculator tag.
  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true });
    else if (wasOpen.current) tagRef.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      if (e.defaultPrevented) return;
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter(el => el.getClientRects().length > 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  }

  const slide = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: .15 } }
    : {
        initial: { x: '104%' },
        animate: { x: 0 },
        exit: { x: '104%', transition: { duration: .3, ease: [.45, 0, .75, .25] } },
        transition: { type: 'spring', stiffness: 210, damping: 26 },
      };

  return createPortal(
    <>
      <button ref={tagRef} type="button" className={styles.tag} data-tour="tour-progress-grades"
        data-open={open ? '' : undefined} data-still={reduceMotion ? '' : undefined}
        onClick={() => setOpen(true)} aria-expanded={open} aria-controls={panelId} aria-label={t('progress.gradesOpen')}
        title={t('progress.gradesOpen')}>
        <span className={styles.tagBody} aria-hidden="true">
          <span className={styles.tagScreen}>{t('progress.gradesLcd')}</span>
          <span className={styles.tagKeys}>
            {Array.from({ length: 9 }, (_, i) => <span key={i} data-accent={i === 8 ? '' : undefined} />)}
          </span>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <div key="grade-drawer" className={styles.layer} onKeyDown={onKeyDown}>
            <motion.div className={styles.scrim} aria-hidden="true" onClick={() => setOpen(false)}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? .15 : .3 }} />
            <motion.div ref={panelRef} id={panelId} className={styles.drawer} role="dialog" aria-modal="true"
              aria-labelledby={titleId} tabIndex={-1} {...slide}>
              <div className={styles.lcd}>
                <span id={titleId} className={styles.lcdText}>{t('exams.calcTitle')}</span>
                <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label={t('progress.gradesClose')}>
                  <X size={18} strokeWidth={2.6} aria-hidden="true" />
                </button>
              </div>
              <div className={styles.paper}>
                <Suspense fallback={<p className={styles.loading}>{t('common.loading')}</p>}>
                  <GradeCalculator user={user} />
                </Suspense>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
}
