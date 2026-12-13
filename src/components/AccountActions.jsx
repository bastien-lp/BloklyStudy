/**
 * AccountActions — the account's settings, in one row of the profile view.
 * --------------------------------------------------------------------------
 * The language, the appearance editor, the About page and signing out used to
 * be scattered: two in the top bar, one in the dock, one in the tab bar. They
 * now live together where a student looks for their account: the profile.
 *
 * The row only calls back: AppPage owns what each action does (it opens the
 * theme editor, switches tab, signs out), exactly as before the move.
 *
 * Props: {
 *   lang, onLangChange(code),   the interface language
 *   onCustomize(),              opens the theme editor
 *   onAbout() | null,           opens the About page (null hides the button:
 *                               the page can be closed from the console)
 *   onInvite() | null,          opens the "invite a friend" sheet (null hides
 *                               it: a guest has no link to share)
 *   onLogout(), logoutLabel,    signs out (a guest "leaves" instead)
 *   style
 * }
 */

import { Palette, HandMetal, Power, Gift } from 'lucide-react';
import { useTranslation } from '../i18n';
import { Button } from './ui';
import { RADIUS } from './ui/scale';
import LanguageSwitcher from './LanguageSwitcher';

/** The language button, dressed like the small secondary buttons beside it. */
const LANG_STYLE = {
  padding: '6px 12px', fontSize: '.72rem', fontWeight: 700, gap: 5,
  border: 'none', borderRadius: RADIUS.pill, background: 'var(--bg-card-hover)',
};

export default function AccountActions({ lang, onLangChange, onCustomize, onAbout, onInvite = null, onLogout, logoutLabel, style }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('profile.accountActions')}
      style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, ...style }}>
      <LanguageSwitcher lang={lang} onChange={onLangChange} align="left" showName style={LANG_STYLE} />
      <Button size="sm" icon={Palette} onClick={onCustomize}>{t('profile.customize')}</Button>
      {onAbout && <Button size="sm" icon={HandMetal} onClick={onAbout}>{t('app.tabWhoarewe')}</Button>}
      {onInvite && <Button size="sm" icon={Gift} onClick={onInvite}>{t('referral.invite')}</Button>}
      {/* Pushed to the end of the row, away from the everyday settings. */}
      <Button size="sm" variant="ghost" danger icon={Power} onClick={onLogout} style={{ marginLeft: 'auto' }}>
        {logoutLabel || t('app.logout')}
      </Button>
    </div>
  );
}
