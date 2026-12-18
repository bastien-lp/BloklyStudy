/**
 * BreakLeafInvite — "it's the break: a round of falling leaves?"
 * --------------------------------------------------------------------------
 * Shown while a Pomodoro break runs: in the solo timer (PageStudy), in the bar
 * of a shared session (GroupSessionPanel), and in their full-screen focus
 * views (FocusFullscreen's `extra`, SessionFullscreen). A tap opens the leaf
 * game (LeafGameModal) on the student's one bamboo (lib/bamboo), so a break
 * can win the day's drops. It never starts anything by itself.
 *
 * It is meant to be seen: a few leaves fall around it and its button
 * breathes (both still when the system asks for reduced motion).
 *
 * The game is put in document.body: a focus view's stage is moved (and turned
 * on an upright phone), which would otherwise carry the game with it.
 *
 * Props: { user? (defaults to the signed-in account),
 *          variant: 'card' (default) | 'chip' (a single button, for a bar)
 *                   | 'floating' (over a full-screen timer),
 *          compact? (same as variant 'chip'), style? }
 */

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Leaf } from 'lucide-react';
import { auth } from '../../firebase/config';
import { GUEST_UID, isGuestSession } from '../../firebase/guest';
import { useTranslation } from '../../i18n';
import { LEAF_GOALS } from '../../lib/groveGame';
import LeafGameModal from './LeafGameModal';
import styles from './BreakLeafInvite.module.css';

/** The falling leaves around the invitation: where they start, how they fall. */
const FALLING = [
  { x: '8%', delay: 0, ms: 3600, size: 11 },
  { x: '34%', delay: 1.4, ms: 4200, size: 9 },
  { x: '63%', delay: .6, ms: 3900, size: 12 },
  { x: '88%', delay: 2.2, ms: 4500, size: 10 },
];

function FallingLeaves() {
  return (
    <span className={styles.falling} aria-hidden="true">
      {FALLING.map((leaf, i) => (
        <span key={i} className={styles.leaf}
          style={{ left: leaf.x, animationDelay: `${leaf.delay}s`, animationDuration: `${leaf.ms}ms` }}>
          <Leaf size={leaf.size} fill="currentColor" strokeWidth={1.6} />
        </span>
      ))}
    </span>
  );
}

export default function BreakLeafInvite({ user, variant = 'card', compact = false, style }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const me = user || (auth.currentUser ? { uid: auth.currentUser.uid } : isGuestSession() ? { uid: GUEST_UID, isGuest: true } : null);
  if (!me?.uid) return null;
  const kind = compact ? 'chip' : variant;
  const play = e => { e.stopPropagation(); setOpen(true); };

  return (
    <>
      {kind === 'chip' ? (
        <button type="button" className={styles.chip} onClick={play} style={style}>
          <Leaf size={14} fill="currentColor" aria-hidden="true" className={styles.sway} /> {t('grove.leafTitle')}
        </button>
      ) : (
        <motion.div className={kind === 'floating' ? styles.floating : styles.card} style={style}
          onPointerDown={e => e.stopPropagation()}
          initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .4, ease: 'easeOut' }}>
          <FallingLeaves />
          <span className={styles.icon} aria-hidden="true"><Leaf size={18} fill="currentColor" className={styles.sway} /></span>
          <span className={styles.text}>
            <strong>{t('bamboo.breakTitle')}</strong>
            <span>{t('bamboo.breakText', { one: LEAF_GOALS[0], two: LEAF_GOALS[1] })}</span>
          </span>
          <button type="button" className={styles.play} onClick={play}>{t('grove.leafPlay')}</button>
        </motion.div>
      )}
      {createPortal(
        <AnimatePresence>
          {open && <LeafGameModal key="leaf" user={me} onClose={() => setOpen(false)} />}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
