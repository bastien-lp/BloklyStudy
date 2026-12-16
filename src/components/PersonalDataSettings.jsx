/**
 * PersonalDataSettings — "My data", at the end of the profile's settings sheet.
 * --------------------------------------------------------------------------
 * Download everything (lib/accountExport), read the privacy policy and the legal
 * notice, delete the account. Deleting opens a screen of its own in place of the
 * app (components/AccountDeletion), so this only asks for it.
 *
 * Props: { user }
 */

import { useId } from 'react';
import { Database, Download, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n';
import { legalLink } from '../legal/links';
import { requestAccountDeletion } from '../lib/accountDeletionRequest';
import { useAccountDownload } from '../lib/useAccountDownload';
import { Button } from './ui';
import styles from './ProfileSettings.module.css';

function DataRow({ hint, children }) {
  return (
    <div className={styles.dataRow}>
      {children}
      <span className={styles.switchHint}>{hint}</span>
    </div>
  );
}

export default function PersonalDataSettings({ user }) {
  const { t, lang } = useTranslation();
  const titleId = useId();
  const [download, downloading] = useAccountDownload(user);

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.sectionTitle}>
        <Database size={15} strokeWidth={2.2} aria-hidden="true" /> {t('account.sectionTitle')}
      </h3>
      <DataRow hint={t('account.downloadHint')}>
        <Button icon={Download} onClick={download} disabled={downloading}>
          {t(downloading ? 'account.downloading' : 'account.download')}
        </Button>
      </DataRow>
      <DataRow hint={t('account.deleteHint')}>
        <Button icon={Trash2} danger onClick={requestAccountDeletion}>{t('account.delete')}</Button>
      </DataRow>
      <p className={styles.legalLinks}>
        <a {...legalLink('privacy', lang)}>{t('legal.privacy')}</a>
        <a {...legalLink('notice', lang)}>{t('legal.notice')}</a>
      </p>
    </section>
  );
}
