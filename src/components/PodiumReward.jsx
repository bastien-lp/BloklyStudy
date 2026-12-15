/**
 * PodiumReward — "you finished 2nd yesterday": the prize to unwrap.
 * --------------------------------------------------------------------------
 * A moment after the app opens, looks for finished podiums still to collect
 * (lib/podium: yesterday's, last week's). Nothing to collect, nothing shows.
 * Otherwise a present waits; opening it pays the coins (a transaction, so
 * once), and the box bursts. Closing it keeps the prize for the next visit, as
 * long as the day or the week is the last finished one.
 *
 * Mounted once by AppPage, for signed-in accounts only.
 *
 * Props: { user }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Medal, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { reportSaveError } from '../lib/notify';
import { claimPodiums, pendingPodiums } from '../lib/podium';
import { CoinIcon } from './GardenScene';
import GiftBox from './GiftBox';
import styles from './PodiumReward.module.css';

/** Lets the app settle before it celebrates. */
const LOOK_AFTER_MS = 4000;

export default function PodiumReward({ user }) {
  const { t, formatNumber } = useTranslation();
  const titleId = useId();
  const [wins, setWins] = useState([]);
  const [paid, setPaid] = useState(0);       // coins received, once opened
  const [busy, setBusy] = useState(false);
  const [shut, setShut] = useState(false);
  const openRef = useRef(null);

  useEffect(() => {
    let alive = true;
    const id = setTimeout(() => {
      pendingPodiums(user)
        .then(found => { if (alive && found.length) setWins(found); })
        .catch(e => console.warn('[podium] not checked', e)); // asked again at the next visit
    }, LOOK_AFTER_MS);
    return () => { alive = false; clearTimeout(id); };
  }, [user]);

  const open = wins.length > 0 && !shut;
  useEffect(() => {
    if (!open) return undefined;
    openRef.current?.focus({ preventScroll: true });
    const onKey = e => { if (e.key === 'Escape') setShut(true); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function unwrap() {
    if (busy || paid) return;
    setBusy(true);
    try {
      const coins = await claimPodiums(user.uid, wins);
      if (coins > 0) setPaid(coins);
      else setShut(true); // already collected on another device
    } catch (e) { reportSaveError(e, 'Podium — prize'); }
    setBusy(false);
  }

  const total = wins.reduce((sum, w) => sum + w.coins, 0);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={e => e.target === e.currentTarget && setShut(true)}>
          <motion.div className={styles.card} role="dialog" aria-modal="true" aria-labelledby={titleId}
            initial={{ y: 22, scale: .95 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}>
            <button type="button" className={styles.close} onClick={() => setShut(true)} aria-label={t('common.close')}>
              <X size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>

            <span className={styles.gift}><GiftBox tone="gold" size={104} open={paid > 0} /></span>

            <h2 id={titleId} className={styles.title}>{t('podium.wonTitle')}</h2>
            <ul className={styles.wins}>
              {wins.map(w => (
                <li key={w.key} data-rank={w.rank + 1}>
                  <Medal size={18} strokeWidth={2.2} aria-hidden="true" />
                  {t(w.period === 'day' ? 'podium.wonDay' : 'podium.wonWeek', { rank: t(`podium.rank${w.rank + 1}`) })}
                </li>
              ))}
            </ul>

            {paid > 0 ? (
              <>
                <motion.p className={styles.coins} initial={{ scale: .4 }} animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 13, delay: .15 }} role="status">
                  +{formatNumber(paid)} <CoinIcon size={26} />
                </motion.p>
                <button type="button" className={styles.action} onClick={() => setShut(true)}>{t('podium.thanks')}</button>
              </>
            ) : (
              <button ref={openRef} type="button" className={styles.action} onClick={unwrap} disabled={busy}>
                {t('podium.open')} · +{formatNumber(total)} <CoinIcon size={16} />
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
