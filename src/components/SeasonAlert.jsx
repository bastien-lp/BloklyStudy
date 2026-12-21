/**
 * SeasonAlert — "the Christmas collection is here", a window at the opening.
 * --------------------------------------------------------------------------
 * Shown when a limited-time collection (lib/seasons.js) is on sale: once when
 * the student first opens the app during it, and once more on its last day. A
 * few of its objects, alive, under the season's sky, until when it lasts, and the way
 * to the shop. It waits for the rewards (`ready`) and for a free moment
 * (lib/useQuietMoment), and showing it is what counts as announcing it.
 *
 * What was announced is remembered per account on this browser (localStorage
 * `blokly-season-seen-{uid}` = "{season}:{first day}:{stage}"), never in the
 * account's data.
 *
 * Mounted once by AppPage, for signed-in accounts only.
 *
 * Props: { user, ready, onShown() (it has opened), onShop() (to the shop) }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CalendarClock, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { itemById } from '../lib/houseCatalog';
import { lastDay } from '../lib/seasons';
import { useQuietMoment } from '../lib/useQuietMoment';
import { useSeason } from '../lib/useSeason';
import ObjectFx from './home/ObjectFx';
import SeasonSky from './shop/SeasonSky';
import styles from './SeasonAlert.module.css';

/**
 * The objects of the scene: catalogue id, centre and width (% of its width),
 * and how far down it hangs (% of its height) for those that do not stand on
 * the ground.
 */
const DISPLAY = {
  christmas: [
    { id: 'chemineeBrique', x: 25, w: 31 }, { id: 'sapinNoel', x: 74, w: 28 }, { id: 'pereNoel', x: 50, w: 22 },
    { id: 'cadeauVert', x: 9, w: 11 }, { id: 'cadeauRouge', x: 91, w: 13 },
  ],
  newYear: [
    { id: 'bouleDisco', x: 14, w: 19, hang: 0 }, { id: 'ballons2027', x: 50, w: 38, hang: 11 },
    { id: 'enceinteScene', x: 12, w: 15 }, { id: 'machineFumee', x: 38, w: 16 }, { id: 'fontaineFeu', x: 85, w: 24 },
  ],
};

const seenKey = uid => `blokly-season-seen-${uid}`;

/** What is being announced: the collection, then its last day. */
const stageOf = ({ season, left }) => `${season.id}:${season.from}:${left === 0 ? 'last' : 'open'}`;

function wasSeen(uid, stage) {
  try { return localStorage.getItem(seenKey(uid)) === stage; } catch { return false; }
}

export default function SeasonAlert({ user, ready, onShown, onShop }) {
  const { t, formatDate } = useTranslation();
  const ids = useId();
  const onNow = useSeason();
  // What the open window announces, kept as it was when it opened.
  const [open, setOpen] = useState(null); // { season, left } | null
  const cardRef = useRef(null);

  useQuietMoment(!!(ready && onNow && !open && !wasSeen(user.uid, stageOf(onNow))), () => {
    try { localStorage.setItem(seenKey(user.uid), stageOf(onNow)); } catch { /* no storage: shown again next time */ }
    setOpen(onNow);
    onShown?.();
  });

  useEffect(() => {
    if (!open) return undefined;
    cardRef.current?.focus({ preventScroll: true });
    const onKey = e => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const season = open?.season;
  const last = open?.left === 0;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
          <motion.div ref={cardRef} tabIndex={-1} className={styles.card} role="dialog" aria-modal="true"
            aria-labelledby={`${ids}-title`} aria-describedby={`${ids}-text`}
            initial={{ y: 26, scale: .96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 27 }}>
            <div className={styles.scene} data-season={season.id} aria-hidden="true">
              <SeasonSky season={season.id} />
              {DISPLAY[season.id].map(({ id, x, w, hang }) => (
                <span key={id} className={styles.object}
                  style={{ left: `${x}%`, width: `${w}%`, ...(hang === undefined ? { bottom: '4%' } : { top: `${hang}%` }) }}>
                  <img src={itemById(id).image} alt="" draggable={false} />
                  <ObjectFx itemId={id} />
                </span>
              ))}
            </div>
            <button type="button" className={styles.close} onClick={() => setOpen(null)} aria-label={t('common.close')}>
              <X size={17} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <div className={styles.text}>
              <h2 id={`${ids}-title`}>{t(last ? 'shopSeason.alertLastTitle' : `shopSeason.${season.id}AlertTitle`)}</h2>
              <p id={`${ids}-text`}>{t(`shopSeason.${season.id}AlertText`)}</p>
              <p className={styles.until}>
                <CalendarClock size={15} strokeWidth={2.3} aria-hidden="true" />
                {last ? t('shopSeason.alertLast')
                  : t('shopSeason.alertUntil', { date: formatDate(lastDay(season), { day: 'numeric', month: 'long' }) })}
              </p>
              <div className={styles.actions}>
                <button type="button" className={styles.go} onClick={() => { setOpen(null); onShop(); }}>
                  {t('shopSeason.alertGo')} <ArrowRight size={17} strokeWidth={2.5} aria-hidden="true" />
                </button>
                <button type="button" className={styles.later} onClick={() => setOpen(null)}>{t('shopSeason.alertLater')}</button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
