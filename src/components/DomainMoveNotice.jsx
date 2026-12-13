/**
 * DomainMoveNotice — "Blokly has a new address", for the students who knew the old one.
 * --------------------------------------------------------------------------
 * The site moved from https://bastien-lp.github.io/BloklyStudy/ to
 * https://bloklystudy.app/ on 2026-12-12. GitHub redirects the old address at
 * once, so nothing can be shown THERE: this notice is shown here, to the people
 * who used the app before the move. A home-screen icon added from the old
 * address keeps pointing at it and may open badly (in a browser frame rather
 * than as an app): the fix is to remove it and add Blokly again.
 *
 * Who sees it — the closest the app can get to "came through the old address"
 * (the redirect itself leaves no trace a page can read):
 *   - a real account (not a guest visit) created before the move: the old
 *     address was the only one then;
 *   - not inside an app installed from the new address (standalone display):
 *     that student has already done what the notice asks;
 *   - not dismissed yet on this browser ("Got it" is remembered here only);
 *   - until SHOW_UNTIL, after which it is simply never shown.
 * Nothing is written to the account.
 */

import { useState } from 'react';
import { Signpost } from 'lucide-react';
import { useTranslation } from '../i18n';
import { isStandalone } from '../lib/pwa';
import { Button } from './ui';

/** The move (the custom domain went live on the evening of 2026-12-12). */
const MOVED_AT = Date.parse('2026-12-13T00:00:00+01:00');
/** After this date the notice has done its job and never shows. */
const SHOW_UNTIL = Date.parse('2027-06-30T00:00:00+02:00');
const SEEN_KEY = 'blokly-domain-move-seen';

/** Whether this account and this browser should see the notice. */
function shouldShow(user) {
  if (!user || user.isGuest) return false;
  if (Date.now() > SHOW_UNTIL) return false;
  const created = Date.parse(user.metadata?.creationTime || '');
  if (!Number.isFinite(created) || created >= MOVED_AT) return false;
  if (isStandalone()) return false;
  try { return !localStorage.getItem(SEEN_KEY); } catch { return true; }
}

export default function DomainMoveNotice({ user }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(() => shouldShow(user));
  if (!shown) return null;

  function dismiss() {
    try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch { /* private mode: this visit only */ }
    setShown(false);
  }

  return (
    <div role="status"
      style={{ display: 'flex', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px 14px',
        padding: '10px clamp(12px, 3vw, 22px)', background: 'var(--accent-subtle)',
        borderBottom: '1px solid var(--border)', color: 'var(--text-primary)' }}>
      <Signpost size={18} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
      <p style={{ margin: 0, flex: '1 1 260px', fontSize: '.78rem', lineHeight: 1.5 }}>
        <strong style={{ fontWeight: 800 }}>{t('install.moveTitle')}</strong>
        <span style={{ color: 'var(--text-secondary)' }}> · {t('install.moveText')}</span>
      </p>
      <Button size="sm" variant="primary" onClick={dismiss} style={{ flexShrink: 0 }}>
        {t('install.moveOk')}
      </Button>
    </div>
  );
}
