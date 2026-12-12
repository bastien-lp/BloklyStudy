/**
 * HouseWelcome — the message that opens the new house, once per account.
 * ----------------------------------------------------------------------------
 * Shown in the middle of the screen the first time the Home tab opens after
 * the house was rebuilt and every house reset (2026-12-12): what changed,
 * what the house can do, the developer's gift waiting in the shop, and where
 * to report a problem (the About page's contact form). The red panda of the
 * house plays on a strip of meadow at the top (PetSprite), like the shop's
 * pet corner.
 *
 * Mounted on `document.body`, so no transformed ancestor moves it. Escape,
 * a tap outside, the close button or "Let's go" close it; PageReserve
 * records that it was read (`relaunch.seen`) and never shows it again.
 *
 * Props: { open, gift (coins waiting in the shop; 0: none), onClose, onContact }
 */

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Hammer, Armchair, Trees, PawPrint, Sprout, Gift, Mail, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PET_ATLASES } from '../../lib/house/pets';
import PetSprite from './PetSprite';

/** What the house can do, one line each (texts: houseWelcome.<id>Title / <id>Text). */
const FEATURES = [
  { id: 'build', Icon: Hammer },
  { id: 'decor', Icon: Armchair },
  { id: 'garden', Icon: Trees },
  { id: 'pets', Icon: PawPrint },
  { id: 'bamboo', Icon: Sprout },
];
/** How far the red panda wanders either side, in atlas pixels. */
const PANDA_ROAM = 90;

export default function HouseWelcome({ open, gift = 0, onClose, onContact }) {
  const { t, formatNumber } = useTranslation();
  const titleId = useId();
  const startRef = useRef(null);

  // Escape closes; the main button takes the focus once the card is in.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const timer = setTimeout(() => startRef.current?.focus({ preventScroll: true }), 80);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(timer);
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="hwel-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: .25 }} onClick={e => e.target === e.currentTarget && onClose()}>
          <motion.div className="hwel" role="dialog" aria-modal="true" aria-labelledby={titleId}
            initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, scale: .98 }}
            transition={{ duration: .32, ease: [0.22, 1, 0.36, 1] }}>

            <div className="hwel-meadow" aria-hidden="true">
              <span className="hwel-feet">
                <PetSprite pet="panda" k={`calc(var(--hwel-pet-px) / ${PET_ATLASES.panda.stand})`}
                  roam={[-PANDA_ROAM, PANDA_ROAM]} />
              </span>
            </div>

            <button type="button" className="hwel-close" onClick={onClose} aria-label={t('common.close')}>
              <X size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>

            <div className="hwel-body">
              <span className="hwel-kicker">{t('houseWelcome.kicker')}</span>
              <h2 id={titleId} className="hwel-title">{t('houseWelcome.title')}</h2>
              <p className="hwel-intro">{t('houseWelcome.intro')}</p>

              <ul className="hwel-list">
                {FEATURES.map(({ id, Icon }) => (
                  <li key={id}>
                    <span className="hwel-icon"><Icon size={17} strokeWidth={2.2} aria-hidden="true" /></span>
                    <span><strong>{t(`houseWelcome.${id}Title`)}</strong> {t(`houseWelcome.${id}Text`)}</span>
                  </li>
                ))}
                {gift > 0 && (
                  <li className="is-gift">
                    <span className="hwel-icon"><Gift size={17} strokeWidth={2.2} aria-hidden="true" /></span>
                    <span>
                      <strong>{t('houseWelcome.giftTitle')}</strong> {t('houseWelcome.giftText', { coins: formatNumber(gift) })}
                    </span>
                  </li>
                )}
              </ul>

              <p className="hwel-feedback">{t('houseWelcome.feedback')}</p>

              <div className="hwel-actions">
                <button type="button" className="hwel-btn" onClick={onContact}>
                  <Mail size={16} strokeWidth={2.2} aria-hidden="true" /> {t('houseWelcome.contact')}
                </button>
                <button ref={startRef} type="button" className="hwel-btn is-primary" onClick={onClose}>
                  {t('houseWelcome.start')}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
