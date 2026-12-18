/**
 * HelpBambooButton — "Aider son bambou": one of my drops for someone's bamboo.
 * --------------------------------------------------------------------------
 * A student's bamboo is one and the same everywhere (lib/bamboo), and anyone
 * can help it. This button does it from wherever that student appears: a
 * group's member list, the ranking, the friends list, a session's
 * participants, their house, their profile (BambooGift).
 *
 * Only MY bamboo is listened to (my drops left); the button gives one drop
 * (lib/bamboo giveDrop, checked again in the transaction), splashes, and says
 * so. Without a drop it rests and tells when the next one comes. It never
 * lets a click reach the row it sits in (which often opens a profile).
 * Hidden for my own row, for a guest, and when the bamboos cannot be read.
 *
 * Props: { targetUid, name, user? (me; defaults to the signed-in account),
 *          variant: 'chip' (icon + "Aider son bambou") | 'icon' (round, small),
 *          shrink? (a chip keeps only its icon on a narrow screen), className?, style? }
 */

import { useState } from 'react';
import { Droplet } from 'lucide-react';
import { auth } from '../../firebase/config';
import { useTranslation } from '../../i18n';
import { giveDrop, useMyBamboo } from '../../lib/bamboo';
import { notify, reportSaveError } from '../../lib/notify';
import styles from './HelpBambooButton.module.css';

export default function HelpBambooButton({ targetUid, name = '', user, variant = 'chip', shrink = false, className, style }) {
  const { t } = useTranslation();
  const me = user?.uid ? user : auth.currentUser ? { uid: auth.currentUser.uid } : null;
  const mine = useMyBamboo(me && !me.isGuest ? me.uid : null);
  const [busy, setBusy] = useState(false);
  const [splash, setSplash] = useState(0);

  if (!me?.uid || me.isGuest || !targetUid || targetUid === me.uid || mine === null) return null;

  const drops = mine?.drops ?? 0;
  const empty = drops < 1;
  const label = t('bamboo.helpOf', { name: name || t('grove.someone') });
  const title = empty ? t('bamboo.noDrops', { mins: mine?.nextDropIn ?? 60 }) : `${label} · ${t('bamboo.drops', { count: drops })}`;

  async function help(e) {
    e.stopPropagation();
    e.preventDefault();
    if (busy || empty) return;
    setBusy(true);
    try {
      if (await giveDrop(me.uid, targetUid)) {
        setSplash(s => s + 1);
        notify('bamboo.given', 'success', { params: { name: name || t('grove.someone') } });
      }
    } catch (err) { reportSaveError(err, 'Bamboo — help'); }
    setBusy(false);
  }

  return (
    <button type="button" className={`${styles.help} ${className || ''}`} data-variant={variant} data-empty={empty || undefined}
      data-shrink={shrink || undefined}
      onClick={help} onPointerDown={e => e.stopPropagation()} disabled={busy}
      aria-label={label} title={title} aria-disabled={empty || undefined} style={style}>
      <Droplet key={splash} size={variant === 'icon' ? 14 : 13} fill="currentColor" aria-hidden="true"
        className={splash ? styles.splash : undefined} />
      {variant === 'chip' && <span>{t('bamboo.help')}</span>}
    </button>
  );
}
