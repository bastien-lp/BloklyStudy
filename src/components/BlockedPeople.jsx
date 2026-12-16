/**
 * BlockedPeople — the people I blocked, in the profile's settings sheet.
 * --------------------------------------------------------------------------
 * Always shown, so the setting can be found before it is needed. What a block
 * does: lib/blocks.
 *
 * Props: { user }
 */

import { useId, useState } from 'react';
import { Ban } from 'lucide-react';
import { useTranslation } from '../i18n';
import { unblockPerson, useBlocks } from '../lib/blocks';
import { reportSaveError } from '../lib/notify';
import { Button } from './ui';
import styles from './ProfileSettings.module.css';

export default function BlockedPeople({ user }) {
  const { t, lang } = useTranslation();
  const titleId = useId();
  const { list } = useBlocks();
  const [busy, setBusy] = useState(null); // uid being unblocked

  async function unblock(uid) {
    setBusy(uid);
    try { await unblockPerson(user, uid, lang); } catch (e) { reportSaveError(e, 'Safety — unblock'); }
    setBusy(null);
  }

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.sectionTitle}>
        <Ban size={15} strokeWidth={2.2} aria-hidden="true" /> {t('safety.listTitle')}
      </h3>
      {list.length === 0 ? (
        <span className={styles.switchHint}>{t('safety.listEmpty')}</span>
      ) : (
        <ul className={styles.switches}>
          {list.map(person => (
            <li key={person.uid} className={styles.switchRow}>
              <span className={styles.switchLabel}>{person.pseudo || '?'}</span>
              <Button size="sm" disabled={busy === person.uid} onClick={() => unblock(person.uid)}
                aria-label={t('safety.unblockName', { pseudo: person.pseudo })}>
                {t('safety.unblock')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
