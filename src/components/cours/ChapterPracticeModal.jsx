/**
 * ChapterPracticeModal — full-screen flashcard or QCM revision session launched
 * directly from a chapter notebook card.
 * --------------------------------------------------------------------------
 * Covers the viewport in a portal over document.body (paired with best-effort
 * browser Fullscreen API via lib/fullscreen) so nothing distracts from the
 * session. Pressing Escape, exiting browser full screen, or clicking Close
 * returns straight to the chapter notebook.
 *
 * Props: { mode: 'cards' | 'mcq', items, chapterName, subjectColor,
 *          onDone(results), onClose() }
 */

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Layers, ListChecks, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import FlashcardStack from '../FlashcardStack';
import McqPlayer from '../quiz/McqPlayer';
import { exitFullscreen, isFullscreen } from '../../lib/fullscreen';
import styles from './ChapterPracticeModal.module.css';

export default function ChapterPracticeModal({
  mode, items, chapterName, subjectColor, onDone, onClose,
}) {
  const { t } = useTranslation();
  const latestClose = useRef(onClose);
  useEffect(() => { latestClose.current = onClose; }, [onClose]);

  // Lock page scroll, close on Escape, and stay in sync if the user leaves
  // browser full screen (Esc / system back gesture).
  useEffect(() => {
    let wasFull = isFullscreen();
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';

    const onChange = () => {
      const now = isFullscreen();
      if (wasFull && !now) latestClose.current();
      wasFull = now;
    };
    const onKey = e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        latestClose.current();
      }
    };

    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    window.addEventListener('keydown', onKey);

    return () => {
      root.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
      exitFullscreen();
    };
  }, []);

  const isMcq = mode === 'mcq';
  const ModeIcon = isMcq ? ListChecks : Layers;
  const modeLabel = isMcq ? t('mcq.modeMcq') : t('cours.flashTitle');

  return createPortal(
    <motion.div
      className={styles.overlay}
      style={{ '--c': subjectColor || 'var(--accent)' }}
      role="dialog"
      aria-modal="true"
      aria-label={`${chapterName} — ${modeLabel}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <header className={styles.header}>
        <div className={styles.titleWrap}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.chapter}>{chapterName}</span>
          <span className={styles.badge}>
            <ModeIcon size={13} strokeWidth={2.4} aria-hidden="true" />
            {modeLabel}
          </span>
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label={t('common.close')}
          title={t('common.close')}
        >
          <X size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </header>

      <div className={styles.stage}>
        {isMcq ? (
          <div className={styles.mcqWrap}>
            <McqPlayer items={items} onDone={onDone} onQuit={onClose} />
          </div>
        ) : (
          <div className={styles.stackWrap}>
            <FlashcardStack cards={items} onDone={onDone} />
          </div>
        )}
      </div>
    </motion.div>,
    document.body,
  );
}
