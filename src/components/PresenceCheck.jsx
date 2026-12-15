/**
 * PresenceCheck — "still there?", while the focus timer runs.
 * --------------------------------------------------------------------------
 * NOT MOUNTED since 2026-12-15 (see lib/focusPresence).
 *
 * After PROMPT_MS of focus without a tap, a click or a key, a small card asks
 * for a sign. Any of them, anywhere, answers it (lib/focusPresence listens to
 * the whole page): the card itself is only the reminder. The timer is never
 * stopped, and the XP is never touched — unanswered, the minutes simply stop
 * counting for the day and week rankings, which pay coins (lib/podium).
 *
 * The day's podium prizes are announced by PodiumReward; both are mounted once
 * by AppPage. Nothing is stored in the account.
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from '../i18n';
import { PET_ATLASES } from '../lib/house/pets';
import { GRACE_MS, PROMPT_MS, isFocusingNow, silenceMs, watchPresence } from '../lib/focusPresence';
import PetSprite from './home/PetSprite';
import styles from './PresenceCheck.module.css';

const CHECK_EVERY_MS = 15_000;

export default function PresenceCheck() {
  const { t } = useTranslation();
  // null: nothing to ask. Otherwise the silence, in ms, when last looked at.
  const [silence, setSilence] = useState(null);

  useEffect(() => {
    const stop = watchPresence();
    const look = () => {
      const quiet = silenceMs();
      setSilence(quiet >= PROMPT_MS && isFocusingNow() ? quiet : null);
    };
    const id = setInterval(look, CHECK_EVERY_MS);
    // A sign answers at once, without waiting for the next look.
    const onSign = () => setSilence(null);
    window.addEventListener('pointerdown', onSign);
    window.addEventListener('keydown', onSign);
    return () => {
      stop();
      clearInterval(id);
      window.removeEventListener('pointerdown', onSign);
      window.removeEventListener('keydown', onSign);
    };
  }, []);

  const lapsed = silence !== null && silence >= GRACE_MS;

  return createPortal(
    <AnimatePresence>
      {silence !== null && (
        <motion.button type="button" className={styles.card} onClick={() => setSilence(null)}
          initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }} role="alert">
          <span className={styles.panda} aria-hidden="true">
            <span className={styles.feet}><PetSprite pet="panda" k={`calc(52px / ${PET_ATLASES.panda.stand})`} roam={[0, 0]} /></span>
          </span>
          <span className={styles.text}>
            <strong>{t('presenceCheck.title')}</strong>
            <span>{t(lapsed ? 'presenceCheck.lapsed' : 'presenceCheck.text')}</span>
          </span>
        </motion.button>
      )}
    </AnimatePresence>,
    document.body,
  );
}
