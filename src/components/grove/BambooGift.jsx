/**
 * BambooGift — give one of my drops to anyone's bamboo, from their profile.
 * --------------------------------------------------------------------------
 * Drops used to be given only inside a group's grove, to its members. A
 * student's bamboo is now one and the same everywhere (lib/bamboo), so any
 * profile card (UserProfileModal) offers to water it: how far it is from
 * blooming this week, and my drops left.
 *
 * Hidden when the bamboos cannot be read (the database rules not published).
 *
 * Props: { user (me), targetUid, name (theirs) }
 */

import { useState } from 'react';
import { Droplet, Flower2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { giveDrop, useBamboos } from '../../lib/bamboo';
import { BLOOM_DROPS } from '../../lib/groveGame';
import { notify, reportSaveError } from '../../lib/notify';
import styles from './BambooGift.module.css';

export default function BambooGift({ user, targetUid, name }) {
  const { t } = useTranslation();
  const bamboos = useBamboos([user?.uid, targetUid]);
  const mine = bamboos[user?.uid];
  const theirs = bamboos[targetUid];
  const [busy, setBusy] = useState(false);
  const [splash, setSplash] = useState(0);

  if (!user?.uid || user.isGuest || !targetUid || targetUid === user.uid) return null;
  if (mine === null || theirs === null) return null;

  const drops = mine?.drops ?? 0;
  const fromMe = theirs?.givers?.includes(user.uid);

  async function give() {
    if (busy || drops < 1) return;
    setBusy(true);
    try {
      const ok = await giveDrop(user.uid, targetUid);
      if (ok) {
        setSplash(s => s + 1);
        notify('bamboo.given', 'success', { params: { name } });
      }
    } catch (e) { reportSaveError(e, 'Bamboo — give a drop'); }
    setBusy(false);
  }

  return (
    <div className={styles.gift}>
      <span className={styles.icon} data-bloom={theirs?.bloomed || undefined} aria-hidden="true">
        {theirs?.bloomed ? <Flower2 size={18} /> : <Droplet key={splash} size={18} fill="currentColor" className={splash ? styles.splash : undefined} />}
      </span>
      <span className={styles.text}>
        <strong>{theirs?.bloomed ? t('bamboo.theirBloom') : t('bamboo.theirBamboo', { count: theirs?.received ?? 0, need: BLOOM_DROPS })}</strong>
        <span>{fromMe ? t('bamboo.youWatered') : t('bamboo.giveWhy', { need: BLOOM_DROPS })}</span>
      </span>
      <button type="button" className={styles.give} onClick={give} disabled={busy || drops < 1}
        title={drops < 1 ? t('bamboo.noDrops', { mins: mine?.nextDropIn ?? 60 }) : undefined}>
        <Droplet size={15} fill="currentColor" aria-hidden="true" />
        {drops > 0 ? t('bamboo.give', { count: drops }) : t('bamboo.giveNone')}
      </button>
    </div>
  );
}
