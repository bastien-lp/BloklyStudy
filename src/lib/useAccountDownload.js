/**
 * The "Download my data" button, wherever it is shown: the profile's settings,
 * the privacy policy gate, the account deletion screen.
 * --------------------------------------------------------------------------
 *   const [download, downloading] = useAccountDownload(user);
 * The export itself (lib/accountExport) is loaded on the first use. Success, a
 * partial file and a failure are each said in a toast.
 */

import { useState } from 'react';
import { useTranslation } from '../i18n';
import { notify, reportError } from './notify';

export function useAccountDownload(user) {
  const { t } = useTranslation();
  const [downloading, setDownloading] = useState(false);

  async function download() {
    if (downloading) return;
    setDownloading(true);
    try {
      const { downloadAccountData } = await import('./accountExport');
      const missing = await downloadAccountData(user, t);
      if (missing.length) notify('account.downloadPartial', 'error');
      else notify('account.downloadDone', 'success');
    } catch (e) {
      reportError(e, 'account export', 'account.downloadFailed');
    }
    setDownloading(false);
  }

  return [download, downloading];
}
