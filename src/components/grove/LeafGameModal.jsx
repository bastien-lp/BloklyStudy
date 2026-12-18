/**
 * LeafGameModal — the leaf game ("Pluie de feuilles"), anywhere in the app.
 * --------------------------------------------------------------------------
 * The game used to live only in a group's grove. It is now played on its own
 * too: during a Pomodoro break (PageStudy), during the break of a shared
 * session (GroupSessionPanel) and from the Social tab (social/MyBambooCard).
 * Wherever it is played, the round goes to the student's ONE bamboo
 * (lib/bamboo saveLeafRound): the same best of the day, the same drops.
 *
 * The scene is the grove's (GroveScene) with my own bamboo standing in it,
 * and the game over it (LeafCatch), as in a group's grove. Callers put it in
 * document.body (BreakLeafInvite), so a focus view's turned stage never
 * holds it.
 *
 * Props: { user, onClose }
 */

import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Droplet } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { leafDrops } from '../../lib/groveGame';
import { saveLeafRound, useMyBamboo } from '../../lib/bamboo';
import { reportSaveError } from '../../lib/notify';
import GroveScene from './GroveScene';
import LeafCatch from './LeafCatch';
import styles from './LeafGameModal.module.css';

export default function LeafGameModal({ user, onClose }) {
  const { t } = useTranslation();
  const mine = useMyBamboo(user?.uid);

  // A modal over everything, the focus views included. Keys are caught first,
  // on the way down: Escape closes the game (not the focus view under it), and
  // a key aimed at nothing in the game (Space on the page) stops here, so it
  // does not pause the timer below. Keys on the game's leaves go through.
  const rootRef = useRef(null);
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (!rootRef.current?.contains(e.target)) e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const row = {
    uid: user?.uid || 'me', pseudo: '', mins: mine?.shared || 0,
    growth: mine?.growth ?? 0, bloomed: !!mine?.bloomed, received: mine?.received || 0,
  };

  function endRound(score) {
    if (!user?.uid) return;
    saveLeafRound(user.uid, score, leafDrops).catch(e => reportSaveError(e, 'Leaf game — save'));
  }

  return (
    <motion.div ref={rootRef} className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      role="dialog" aria-modal="true" aria-label={t('grove.leafTitle')}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div className={styles.panel} initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }}
        transition={{ duration: .24, ease: 'easeOut' }}>
        <GroveScene rows={[row]} myUid={row.uid} selected={null} splash={null} still
          nameOf={() => t('grove.me')} onSelect={() => {}}>
          <LeafCatch best={mine?.leaves || 0} onDone={endRound} onClose={onClose} />
        </GroveScene>
        <p className={styles.foot}>
          <span className={styles.drops}><Droplet size={15} fill="currentColor" aria-hidden="true" /> {mine?.drops ?? 0}</span>
          <span>{t('bamboo.giveHint')}</span>
        </p>
      </motion.div>
    </motion.div>
  );
}
