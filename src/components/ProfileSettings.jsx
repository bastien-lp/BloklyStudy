/**
 * ProfileSettings — the profile's settings sheet, behind the gear button.
 * --------------------------------------------------------------------------
 * Gathers what used to sit in the profile tab under the information form:
 *   - reminders and push notifications (components/NotificationSettings);
 *   - privacy: the visibility switches and who may visit the house;
 *   - the blocked people (components/BlockedPeople);
 *   - the account's data: download, policy, deletion (components/PersonalDataSettings).
 *
 * The privacy values still belong to PageProfile (they are saved with the
 * profile, in `users/{uid}/data/main.profile.privacy` and `leaderboard/{uid}`),
 * so this sheet only draws them and calls back; "Save" runs the profile's own
 * save. The other sections act on their own.
 *
 * Props: {
 *   open, onClose, user,
 *   options: [{ k, l, d }]   — the on/off privacy settings,
 *   privacy, onToggle(k), onHouse(value),
 *   houseValues, houseDefault,
 *   onSave, saving, saved, notificationsOpen,
 * }
 */

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Settings, X, Lock, Save, Check } from 'lucide-react';
import { useTranslation } from '../i18n';
import NotificationSettings from './NotificationSettings';
import BlockedPeople from './BlockedPeople';
import PersonalDataSettings from './PersonalDataSettings';
import { Button } from './ui';
import styles from './ProfileSettings.module.css';

export default function ProfileSettings({
  open, onClose, user, options, privacy, onToggle, onHouse, houseValues, houseDefault,
  onSave, saving, saved, notificationsOpen,
}) {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const titleId = useId();
  const closeRef = useRef(null);

  // Escape closes; focus starts on the close button.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const id = setTimeout(() => closeRef.current?.focus(), 60);
    return () => { document.removeEventListener('keydown', onKey); clearTimeout(id); };
  }, [open, onClose]);

  const house = privacy.house || houseDefault;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby={titleId}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: 0.2 }}>
            <header className={styles.head}>
              <h2 id={titleId} className={styles.title}>
                <Settings size={18} strokeWidth={2.2} aria-hidden="true" /> {t('profile.settingsTitle')}
              </h2>
              <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
                <X size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </header>

            {notificationsOpen && (
              <section className={styles.section}>
                <NotificationSettings user={user} />
              </section>
            )}

            <section className={styles.section} aria-labelledby={`${titleId}-privacy`}>
              <h3 id={`${titleId}-privacy`} className={styles.sectionTitle}>
                <Lock size={15} strokeWidth={2.2} aria-hidden="true" /> {t('profile.privacyTitle')}
              </h3>
              <ul className={styles.switches}>
                {options.map(p => (
                  <li key={p.k} className={styles.switchRow}>
                    <span className={styles.switchText}>
                      <span className={styles.switchLabel}>{p.l}</span>
                      <span className={styles.switchHint}>{p.d}</span>
                    </span>
                    <button type="button" role="switch" aria-checked={!!privacy[p.k]} aria-label={p.l}
                      className={styles.switch} onClick={() => onToggle(p.k)}>
                      <span className={styles.knob} />
                    </button>
                  </li>
                ))}
              </ul>

              <div className={styles.house} role="radiogroup" aria-label={t('house.privacyTitle')}>
                <span className={styles.switchLabel}>{t('house.privacyTitle')}</span>
                <span className={styles.switchHint}>{t('house.privacyDesc')}</span>
                <div className={styles.pills}>
                  {houseValues.map(v => (
                    <button key={v} type="button" role="radio" aria-checked={house === v}
                      className={styles.pill} onClick={() => onHouse(v)}>
                      {t(`house.vis_${v}`)}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <footer className={styles.foot}>
              <Button variant="primary" icon={saved ? Check : Save} onClick={onSave} disabled={saving}>
                {saving ? t('profile.saving') : saved ? t('profile.saved') : t('profile.save')}
              </Button>
            </footer>

            <BlockedPeople user={user} />
            <PersonalDataSettings user={user} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
