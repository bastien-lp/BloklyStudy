/**
 * BadgeWatcher — grants badges the moment they are earned, and celebrates them.
 * --------------------------------------------------------------------------
 * Mounted once by AppPage. Each time the account changes (its main document,
 * its reserve, its QCM sets) the facts are worked out again and the new badges
 * granted (lib/badgeFacts → badgeRules → badgeAudit). The validated
 * invitations, which depend on others, are read when the app opens and again
 * after each focus session.
 *
 * A card then shows what was won, one badge at a time. Many at once (an
 * account that was owed some) are announced together, never one by one.
 *
 * Props: { user, main } — `main` is null until the first snapshot.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { db } from '../firebase/config';
import { badgeById } from '../data/badges';
import { useTranslation } from '../i18n';
import { badgeFacts } from '../lib/badgeFacts';
import { newBadges } from '../lib/badgeRules';
import { grantBadges, publishBadgeFacts } from '../lib/badgeAudit';
import { loadReferralStats, onFocusBanked } from '../lib/referral';
import BadgeIcon from './BadgeIcon';
import styles from './BadgeWatcher.module.css';

/** Documents often change in a row (a session writes two): judge them once. */
const SETTLE_MS = 1200;
/** After a refusal (offline, rules), leave it alone for a while. */
const RETRY_MS = 60_000;
const SHOW_MS = 7000;
/** Above this many, they are announced in a single card. */
const ONE_BY_ONE = 3;

/** The house's numbers; a house that cannot be read only silences its own badges. */
function houseOf(read, reserve) {
  try { return read?.of(reserve); } catch { return undefined; }
}

/** The card of one win: a single badge, or several announced together. */
function WinCard({ ids, onClose }) {
  const { t, formatNumber } = useTranslation();
  const xp = ids.reduce((n, id) => n + (badgeById(id)?.xp || 0), 0);
  const single = ids.length === 1 ? ids[0] : null;

  useEffect(() => {
    const id = setTimeout(onClose, SHOW_MS);
    return () => clearTimeout(id);
  }, [onClose]);

  return (
    <motion.div className={styles.card} data-celebration role="status"
      initial={{ opacity: 0, y: 28, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 18 }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
      <span className={styles.icons}>
        {ids.slice(0, 3).map((id, i) => (
          <motion.span key={id} className={styles.icon} initial={{ rotate: -25, scale: .4 }} animate={{ rotate: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 13, delay: .12 + i * .08 }}>
            <BadgeIcon id={id} size={single ? 54 : 42} />
          </motion.span>
        ))}
      </span>
      <span className={styles.text}>
        <span className={styles.kicker}>{t(single ? 'badges.wonOne' : 'badges.wonMany', { count: ids.length })}</span>
        <strong>{single ? t(`badges.${single}_name`) : ids.slice(0, 3).map(id => t(`badges.${id}_name`)).join(', ')}</strong>
        {single && <span className={styles.desc}>{t(`badges.${single}_desc`)}</span>}
        {xp > 0 && <span className={styles.xp}>+{formatNumber(xp)} XP</span>}
      </span>
      <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}><X size={16} /></button>
    </motion.div>
  );
}

export default function BadgeWatcher({ user, main }) {
  const uid = user?.uid;
  const [reserve, setReserve] = useState(null);
  const [mcq, setMcq] = useState(null);
  const [referrals, setReferrals] = useState(0);
  const [readHouse, setReadHouse] = useState(null); // { of: houseFacts }, once loaded
  const [wins, setWins] = useState([]);           // lists of ids waiting to be shown
  const pausedUntil = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    if (!uid) return undefined;
    import('../lib/badgeHouse').then(m => setReadHouse({ of: m.houseFacts })).catch(() => {});
    // A missing document is an empty one; a refused read only silences its badges.
    const follow = (name, set) => onSnapshot(doc(db, 'users', uid, 'data', name),
      snap => set(snap.exists() ? snap.data() : {}), () => set({}));
    const stops = [follow('reserve', setReserve), follow('mcq', setMcq)];
    return () => stops.forEach(stop => stop());
  }, [uid]);

  useEffect(() => {
    if (!uid) return undefined;
    let alive = true;
    const load = () => loadReferralStats(user).then(s => { if (alive) setReferrals(s.qualified); }).catch(() => {});
    load();
    const stop = onFocusBanked(load);
    return () => { alive = false; stop(); };
  }, [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!uid || !main || !reserve || !mcq) return undefined;
    const id = setTimeout(async () => {
      const facts = badgeFacts({ main, reserve, mcq, referrals, house: houseOf(readHouse, reserve) });
      publishBadgeFacts(facts);
      const due = newBadges(facts, main.earnedBadges);
      if (!due.length || busy.current || Date.now() < pausedUntil.current) return;
      busy.current = true;
      try {
        const added = (await grantBadges(uid, due)).filter(b => b !== 'welcome');
        if (added.length) setWins(list => [...list, ...(added.length > ONE_BY_ONE ? [added] : added.map(b => [b]))]);
      } catch {
        pausedUntil.current = Date.now() + RETRY_MS;
      } finally {
        busy.current = false;
      }
    }, SETTLE_MS);
    return () => clearTimeout(id);
  }, [uid, main, reserve, mcq, referrals, readHouse]);

  useEffect(() => () => publishBadgeFacts(null), [uid]);

  const next = useCallback(() => setWins(list => list.slice(1)), []);

  return createPortal(
    <AnimatePresence mode="wait">
      {wins.length > 0 && <WinCard key={wins[0].join()} ids={wins[0]} onClose={next} />}
    </AnimatePresence>,
    document.body,
  );
}
