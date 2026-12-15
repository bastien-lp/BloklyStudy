/**
 * PodiumReward — what waits to be collected when the app opens.
 * --------------------------------------------------------------------------
 * A moment after the app opens, looks for finished podiums (lib/podium:
 * yesterday's, last week's) and for last week's shared jars (lib/weekJars).
 * Nothing to collect, nothing shows. Otherwise a present waits, or the jar
 * when there is nothing else; opening it pays everything (one transaction a
 * prize, so each once), and it bursts. Closing it keeps the prizes for the
 * next visit, as long as their day or week is the last finished one.
 *
 * Mounted once by AppPage, for signed-in accounts only.
 *
 * Props: { user, main (the account's main document, null until loaded),
 *   onSettled() (nothing was waiting, or the window was closed: whatever else
 *   wants the student's attention may come) }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Medal, Users, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { reportSaveError } from '../lib/notify';
import { claimPodiums, pendingPodiums } from '../lib/podium';
import { claimJar } from '../lib/groupGrove';
import { pendingJars } from '../lib/weekJars';
import { CoinIcon } from './GardenScene';
import GiftBox from './GiftBox';
import CoinJar from './grove/CoinJar';
import styles from './PodiumReward.module.css';

/** Lets the app settle before it celebrates. */
const LOOK_AFTER_MS = 4000;

export default function PodiumReward({ user, main, onSettled }) {
  const { t, formatNumber } = useTranslation();
  const titleId = useId();
  const [wins, setWins] = useState([]);
  const [jars, setJars] = useState([]);
  const [paid, setPaid] = useState(0);       // coins received, once opened
  const [busy, setBusy] = useState(false);
  const [shut, setShut] = useState(false);
  const [looked, setLooked] = useState(false);
  const openRef = useRef(null);

  // Looked for once, when the account's document is there (it names the rooms
  // I worked in); the one it has by then is the one read.
  const mainRef = useRef(main);
  useEffect(() => { mainRef.current = main; });
  const loaded = !!main;
  useEffect(() => {
    if (!loaded) return undefined;
    let alive = true;
    // Asked again at the next visit if it fails; one failing hides nothing of the other.
    const look = (what, found) => found.catch(e => { console.warn(`[${what}] not checked`, e); return []; });
    const id = setTimeout(async () => {
      const [podiums, full] = await Promise.all([
        look('podium', pendingPodiums(user)),
        look('jars', pendingJars(user, mainRef.current?.sessions)),
      ]);
      if (!alive) return;
      setWins(podiums);
      setJars(full);
      setLooked(true);
    }, LOOK_AFTER_MS);
    return () => { alive = false; clearTimeout(id); };
  }, [user, loaded]);

  const open = wins.length + jars.length > 0 && !shut;
  const settled = looked && !open;
  useEffect(() => { if (settled) onSettled?.(); }, [settled, onSettled]);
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
    let coins = 0;
    let failed = false;
    try {
      if (wins.length) coins += await claimPodiums(user.uid, wins);
      for (const jar of jars) coins += await claimJar(user.uid, jar.room, jar.coins);
    } catch (e) { failed = true; reportSaveError(e, 'Podium — prize'); } // what was not paid waits for the next visit
    if (coins > 0) setPaid(coins);
    else if (!failed) setShut(true); // already collected on another device
    setBusy(false);
  }

  const total = [...wins, ...jars].reduce((sum, w) => sum + w.coins, 0);
  const onlyJars = wins.length === 0;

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

            <span className={styles.gift}>
              {onlyJars ? <CoinJar fill={1} size={132} open={paid > 0} /> : <GiftBox tone="gold" size={104} open={paid > 0} />}
            </span>

            <h2 id={titleId} className={styles.title}>{t(onlyJars ? 'jar.readyTitle' : 'podium.wonTitle')}</h2>
            <ul className={styles.wins}>
              {wins.map(w => (
                <li key={w.key} data-rank={w.rank + 1}>
                  <Medal size={18} strokeWidth={2.2} aria-hidden="true" />
                  {t(w.period === 'day' ? 'podium.wonDay' : 'podium.wonWeek', { rank: t(`podium.rank${w.rank + 1}`) })}
                </li>
              ))}
              {jars.map(jar => (
                <li key={jar.key}>
                  <Users size={18} strokeWidth={2.2} aria-hidden="true" />
                  {jar.open ? t('jar.ofOpen') : t('jar.ofRoom', { name: jar.name })}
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
