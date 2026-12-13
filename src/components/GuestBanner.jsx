/**
 * Guest session UI — what a visitor trying the app without an account sees.
 * --------------------------------------------------------------------------
 * GuestBanner: a slim notice above the app, always visible during a guest
 * session (see firebase/guest.js). It says the one thing that matters — nothing
 * is saved — and offers the two ways out: create an account, or leave.
 *
 * GuestLocked: shown in place of a screen that only makes sense with a real
 * account (study groups and friends, the public profile).
 *
 * Both use the theme tokens only, so they follow every theme.
 */

import { CircleDashed, UserPlus, LogOut, Lock } from 'lucide-react';
import { useTranslation } from '../i18n';
import { endGuestSession } from '../firebase/guest';
import { Button, EmptyState } from './ui';

export default function GuestBanner() {
  const { t } = useTranslation();
  return (
    <div role="status"
      style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 14px',
        padding: '9px clamp(12px, 3vw, 22px)', background: 'var(--accent-subtle)',
        borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }}>
      <CircleDashed size={17} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" style={{ flexShrink: 0 }} />
      <p style={{ margin: 0, flex: '1 1 260px', fontSize: '.78rem', lineHeight: 1.5 }}>
        <strong style={{ fontWeight: 800 }}>{t('guest.bannerTitle')}</strong>
        <span style={{ color: 'var(--text-secondary)' }}> · {t('guest.bannerText')}</span>
      </p>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <Button size="sm" variant="primary" icon={UserPlus} onClick={() => endGuestSession('signup')}>
          {t('guest.createAccount')}
        </Button>
        <Button size="sm" variant="ghost" icon={LogOut} onClick={() => endGuestSession()}>
          {t('guest.leave')}
        </Button>
      </div>
    </div>
  );
}

/** @param {{ tab: 'groups'|'profile' }} props  the screen being replaced */
export function GuestLocked({ tab }) {
  const { t } = useTranslation();
  return (
    <EmptyState icon={Lock} title={t('guest.lockedTitle')}
      description={t(tab === 'profile' ? 'guest.lockedProfile' : 'guest.lockedGroups')}
      style={{ margin: '2rem auto' }}
      action={
        <Button variant="primary" icon={UserPlus} onClick={() => endGuestSession('signup')}>
          {t('guest.createAccount')}
        </Button>
      } />
  );
}
