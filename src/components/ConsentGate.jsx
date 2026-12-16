/**
 * ConsentGate — asks to accept the privacy policy before the app opens.
 * --------------------------------------------------------------------------
 * Shown in place of the app by App.jsx when the account has not accepted the
 * policy in force (lib/consent.js): an account made before the policy existed,
 * one that Google created from the "log in" tab, or any account once the policy
 * has changed.
 *
 * Refusing must not trap anyone: from here one can sign out, take their data
 * away or delete the account, all without accepting.
 *
 * Props: { user, previous, onAccept, onSignOut, onDelete }
 *   `previous` is the version accepted before, null the first time.
 */

import { useState } from 'react';
import { Download, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { useTranslation } from '../i18n';
import { POLICY_VERSION } from '../legal/policy';
import { useAccountDownload } from '../lib/useAccountDownload';
import { Button } from './ui';
import ConsentCheckbox from './ConsentCheckbox';

export default function ConsentGate({ user, previous, onAccept, onSignOut, onDelete }) {
  const { t, formatDate } = useTranslation();
  const [checked, setChecked] = useState(false);
  const [download, downloading] = useAccountDownload(user);
  const since = formatDate(`${POLICY_VERSION}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' });

  function submit(e) {
    e.preventDefault();
    if (checked) onAccept();
  }

  return (
    <main style={{
      minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 24, background: 'var(--bg-base)', color: 'var(--text-primary)', boxSizing: 'border-box',
    }}>
      <div style={{ width: '100%', maxWidth: 460 }}>
        <ShieldCheck size={30} strokeWidth={1.8} color="var(--accent)" aria-hidden="true" />
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.25, margin: '14px 0 10px' }}>
          {t(previous ? 'legal.gateUpdatedTitle' : 'legal.gateTitle')}
        </h1>
        <p style={{ fontSize: '.92rem', lineHeight: 1.65, color: 'var(--text-secondary)', margin: '0 0 22px' }}>
          {previous ? t('legal.gateUpdatedText', { date: since }) : t('legal.gateText')}
        </p>

        <form onSubmit={submit}>
          <ConsentCheckbox checked={checked} onChange={setChecked} color="var(--text-primary)" />
          <Button type="submit" variant="primary" size="lg" full disabled={!checked}
            style={{ marginTop: 20, color: 'var(--bg-base)' }}>
            {t('legal.gateContinue')}
          </Button>
        </form>

        <p style={{ fontSize: '.8rem', lineHeight: 1.6, color: 'var(--text-muted)', margin: '28px 0 10px' }}>
          {t('legal.gateRefuse')}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button size="sm" icon={LogOut} onClick={onSignOut}>{t('app.logout')}</Button>
          <Button size="sm" icon={Download} onClick={download} disabled={downloading}>
            {t(downloading ? 'account.downloading' : 'account.download')}
          </Button>
          <Button size="sm" icon={Trash2} danger onClick={onDelete}>{t('account.delete')}</Button>
        </div>
      </div>
    </main>
  );
}
