/**
 * MyBambooCard — my one bamboo, in the Social tab.
 * --------------------------------------------------------------------------
 * The bamboo used to exist only inside each group's grove, so a student
 * without a group never met its drops, its bloom or the leaf game. This card
 * shows the same bamboo (lib/bamboo) where everyone passes: its height (the
 * Réserve bamboo), the drops I can give (to anyone, from their profile), the
 * drops I received this week and its bloom — collected here once a week,
 * wherever it was watered — and the leaf game (grove/LeafGameModal).
 *
 * Hidden for a guest, and when the bamboo cannot be read (the database rules
 * not published yet): nothing else in the tab depends on it.
 *
 * Props: { user }
 */

import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Droplet, Flower2, Leaf } from 'lucide-react';
import { doc, getDoc } from '../../firebase/firestore';
import { db } from '../../firebase/config';
import { useTranslation } from '../../i18n';
import { useMyBamboo } from '../../lib/bamboo';
import { BLOOM_COINS, BLOOM_DROPS } from '../../lib/groveGame';
import { bambooKey, claimBambooBonus, groveWeek } from '../../lib/groupGrove';
import { notify, reportSaveError } from '../../lib/notify';
import { CoinIcon } from '../GardenScene';
import GroveStalk from '../grove/GroveStalk';
import LeafGameModal from '../grove/LeafGameModal';
import styles from './MyBambooCard.module.css';

export default function MyBambooCard({ user }) {
  const { t, formatNumber } = useTranslation();
  const mine = useMyBamboo(user?.uid);
  const [playing, setPlaying] = useState(false);
  const [claims, setClaims] = useState(null);
  const [busy, setBusy] = useState(false);

  // Whether this week's bloom was already collected (my reserve's claims).
  useEffect(() => {
    if (!user?.uid || user.isGuest) return undefined;
    let alive = true;
    getDoc(doc(db, 'users', user.uid, 'data', 'reserve'))
      .then(snap => { if (alive) setClaims(snap.exists() ? snap.data().groveClaims || {} : {}); })
      .catch(() => { if (alive) setClaims({}); });
    return () => { alive = false; };
  }, [user?.uid, user?.isGuest]);

  if (!user?.uid || user.isGuest || mine === null) return null;

  const bloomKey = bambooKey('bloom', groveWeek());
  const collected = !!claims?.[bloomKey];
  const canCollect = !!mine?.bloomed && claims !== null && !collected;

  async function collectBloom() {
    if (!canCollect || busy) return;
    setBusy(true);
    try {
      const got = await claimBambooBonus(user.uid, 'bloom', BLOOM_COINS);
      setClaims(c => ({ ...c, [bloomKey]: true }));
      if (got > 0) notify('grove.gotCoins', 'success', { params: { coins: formatNumber(got) } });
    } catch (e) { reportSaveError(e, 'Bamboo — bloom'); }
    setBusy(false);
  }

  const drops = mine?.drops ?? 0;
  const received = mine?.received ?? 0;

  return (
    <section className={styles.card} aria-labelledby="my-bamboo-title">
      <span className={styles.stalk} aria-hidden="true">
        <GroveStalk growth={mine?.growth ?? 0} bloomed={!!mine?.bloomed} hue={92} />
      </span>

      <div className={styles.text}>
        <h2 id="my-bamboo-title" className={styles.title}>{t('bamboo.cardTitle')}</h2>
        <p className={styles.sub}>{t('bamboo.cardSub')}</p>
        <div className={styles.facts}>
          <span className={styles.fact} data-tone="water" title={t('grove.dropsHint')}>
            <Droplet size={14} fill="currentColor" aria-hidden="true" />
            {drops > 0 ? t('bamboo.drops', { count: drops }) : t('bamboo.noDrops', { mins: mine?.nextDropIn ?? 60 })}
          </span>
          <span className={styles.fact} data-tone={mine?.bloomed ? 'bloom' : undefined}>
            <Flower2 size={14} aria-hidden="true" />
            {mine?.bloomed ? t('bamboo.bloomed') : t('bamboo.received', { count: received, need: BLOOM_DROPS })}
          </span>
        </div>
        <p className={styles.hint}>{t('bamboo.giveHint')}</p>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.play} onClick={() => setPlaying(true)}>
          <Leaf size={16} fill="currentColor" aria-hidden="true" /> {t('grove.leafTitle')}
        </button>
        {mine?.bloomed && (
          <button type="button" className={styles.collect} onClick={collectBloom} disabled={!canCollect || busy}>
            {collected ? t('grove.got') : <>+{BLOOM_COINS} <CoinIcon size={13} /></>}
          </button>
        )}
      </div>

      <AnimatePresence>
        {playing && <LeafGameModal key="leaf" user={user} onClose={() => setPlaying(false)} />}
      </AnimatePresence>
    </section>
  );
}
