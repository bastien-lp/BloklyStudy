/**
 * SystemBanner — the announcement the administrator writes in the dev panel.
 * --------------------------------------------------------------------------
 * Sits above the app when `config/app.systemMessage` is non-empty, on a
 * surface of its own tinted with the theme's accent, with a title and the
 * message in full-size text: an announcement must not be missed.
 *
 * Its close button asks first (since 2026-12-12): "stop showing this
 * message?" — yes hides it for good, remembered per message text (so an
 * edited announcement reappears while re-reading the same one does not);
 * otherwise it is only hidden for this visit (the tab's session).
 *
 * When maintenance is on, administrators keep working and see this banner say
 * so — otherwise it is very easy to forget the app is closed to everyone else.
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Megaphone, Wrench, X } from 'lucide-react';
import { useTranslation } from '../i18n';

/** The message hidden for good (localStorage) and for this visit (sessionStorage). */
const KEY = 'blokly-dismissed-announce-v1';
const SESSION_KEY = 'blokly-hidden-announce-session-v1';

/** A short stable fingerprint of the message, so an edit re-shows the banner. */
function fingerprint(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return String(h);
}

/** Whether `storage` remembers this message as hidden. */
function remembered(storage, key, id) {
  try { return !!id && storage.getItem(key) === id; } catch { return false; }
}

export function SystemBanner({ message, maintenance = false }) {
  const { t } = useTranslation();
  const id = message ? fingerprint(message) : '';
  const [dismissed, setDismissed] = useState(
    () => remembered(localStorage, KEY, id) || remembered(sessionStorage, SESSION_KEY, id));
  // the close button was pressed: the banner asks whether to hide it for good
  const [asking, setAsking] = useState(false);

  // The maintenance warning is never dismissible: an admin must not lose track
  // of the fact that everyone else is locked out.
  if (!message && !maintenance) return null;
  if (!maintenance && dismissed) return null;

  /** Hides the banner: for good (`forever`) or for this visit. */
  function hide(forever) {
    setDismissed(true);
    try {
      if (forever) localStorage.setItem(KEY, id);
      else sessionStorage.setItem(SESSION_KEY, id);
    } catch { /* storage unavailable: hidden until the page reloads */ }
  }

  const tone = maintenance ? 'var(--danger)' : 'var(--accent)';

  /*
   * A SOLID surface of its own, mixed from the theme's tokens: `--bg-card`
   * is a 2.5–5 % translucent white, indistinguishable from the page on the
   * darkest themes. `--bg-base` is opaque in every theme, which makes the mix
   * predictable. Measured for the maintenance red across all 27 themes, worst
   * case: title 7.97:1, message 12.11:1 (both AAA), border 3.51:1; the
   * accent is mixed the same way, the text is the theme's primary one.
   */
  const surface = {
    background: `color-mix(in srgb, ${tone} 16%, var(--bg-base))`,
    borderBottom: `2px solid ${tone}`,
    color: 'var(--text-primary)',
  };
  // The accent pulled towards the theme's text colour: legible on the tinted
  // surface on light and dark themes alike.
  const accentText = `color-mix(in srgb, ${tone} 40%, var(--text-primary))`;
  const Icon = maintenance ? Wrench : Megaphone;

  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
      role="status" className="system-banner" style={surface}>
      <span className="system-banner-icon" aria-hidden="true"
        style={{ background: `color-mix(in srgb, ${tone} 22%, transparent)`, color: accentText }}>
        <Icon size={18} strokeWidth={2.3} />
      </span>

      <div className="system-banner-body">
        <div className="system-banner-title" style={{ color: accentText }}>
          {maintenance ? t('system.maintenanceAdmin') : t('system.announceLabel')}
        </div>
        {message && <div className="system-banner-text">{message}</div>}

        <AnimatePresence initial={false}>
          {asking && (
            <motion.div key="ask" className="system-banner-ask"
              initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
              <span className="system-banner-question">{t('system.announceAsk')}</span>
              <span className="system-banner-choices">
                <button type="button" className="system-banner-btn is-primary" onClick={() => hide(true)}
                  style={{ background: tone }}>
                  {t('system.announceNever')}
                </button>
                <button type="button" className="system-banner-btn" onClick={() => hide(false)}>
                  {t('system.announceLater')}
                </button>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!maintenance && !asking && (
        <button type="button" onClick={() => setAsking(true)} aria-label={t('system.announceDismiss')}
          className="banner-close">
          <X size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
}

export default SystemBanner;
