/**
 * BadgesShelf — the 100 badges: those won, and how far the others are.
 * --------------------------------------------------------------------------
 * Pure display, in the profile. `earnedBadges` is the list of badge ids of
 * `users/{uid}/data/main`; the catalogue is data/badges.js, the goals are
 * lib/badgeRules.js. The progress comes from the facts BadgeWatcher publishes,
 * the very numbers that unlock the badges.
 *
 * Closed, it shows the three closest badges and the ones won; open, the whole
 * catalogue, family by family. A badge opens its sheet: what to do, where one
 * stands, what it pays.
 *
 * Props: { earnedBadges }
 */

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Check, ChevronDown, ShieldCheck, X } from 'lucide-react';
import { BADGES, BADGE_FAMILIES, BADGE_TIERS, badgeById, knownBadges } from '../data/badges';
import { badgeProgress } from '../lib/badgeRules';
import { useBadgeFacts } from '../lib/badgeAudit';
import { useTranslation } from '../i18n';
import BadgeIcon from './BadgeIcon';
import { FAMILY_COLOR, TIER_COLOR } from './badgeColors';
import styles from './BadgesShelf.module.css';

/** How many of the closest badges are put forward. */
const CLOSEST = 3;

/** "12 / 25 h": hours keep one decimal below ten, everything else is whole. */
function useProgressText() {
  const { formatNumber } = useTranslation();
  return ({ value, goal, unit }) => {
    const shown = unit === 'h' && value < 10 ? Math.floor(value * 10) / 10 : Math.floor(value);
    return `${formatNumber(shown)} / ${formatNumber(goal)}${unit ? ` ${unit}` : ''}`;
  };
}

function Medal({ id, won, progress, onOpen }) {
  const { t } = useTranslation();
  const name = t(`badges.${id}_name`);
  return (
    <button type="button" className={styles.medal} data-won={won || undefined} onClick={() => onOpen(id)}
      aria-label={`${name} — ${t(won ? 'badges.won' : 'badges.toWin')}`}>
      <BadgeIcon id={id} size={56} locked={!won} progress={progress ? progress.value / progress.goal : 0} />
      <span className={styles.name}>{name}</span>
    </button>
  );
}

/** What to do for a badge, where one stands, and what it pays. */
function BadgeSheet({ id, won, progress, onClose }) {
  const { t, formatNumber } = useTranslation();
  const write = useProgressText();
  const badge = badgeById(id);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const measured = progress && progress.unit !== 'hidden' && Number.isFinite(progress.goal) && progress.goal > 1;
  return createPortal(
    <motion.div className={styles.backdrop} onClick={onClose}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className={styles.sheet} role="dialog" aria-modal="true" aria-label={t(`badges.${id}_name`)}
        style={{ '--c': FAMILY_COLOR[badge.family] }} onClick={e => e.stopPropagation()}
        initial={{ y: 26, scale: .95 }} animate={{ y: 0, scale: 1 }} exit={{ y: 16, scale: .97 }}
        transition={{ type: 'spring', stiffness: 330, damping: 27 }}>
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')} autoFocus><X size={18} /></button>
        <BadgeIcon id={id} size={96} locked={!won} progress={progress ? progress.value / progress.goal : 0} />
        <span className={styles.tier}>
          <i style={{ background: TIER_COLOR[badge.tier] }} aria-hidden="true" />
          {t(`badges.tier_${badge.tier}`)} · {t(`badges.family_${badge.family}`)}
        </span>
        <h3>{t(`badges.${id}_name`)}</h3>
        <p>{t(`badges.${id}_desc`)}</p>
        {won ? (
          <span className={styles.done}><Check size={15} strokeWidth={2.8} aria-hidden="true" /> {t('badges.won')}</span>
        ) : measured && (
          <div className={styles.bar}>
            <span><i style={{ width: `${Math.min(100, progress.value / progress.goal * 100)}%` }} /></span>
            <b>{write(progress)}</b>
          </div>
        )}
        {badge.xp > 0 && <span className={styles.xp}>+{formatNumber(badge.xp)} XP</span>}
      </motion.div>
    </motion.div>,
    document.body,
  );
}

export default function BadgesShelf({ earnedBadges = [] }) {
  const { t } = useTranslation();
  const write = useProgressText();
  const facts = useBadgeFacts();
  const [active, setActive] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const won = useMemo(() => new Set(knownBadges(earnedBadges)), [earnedBadges]);
  const progress = useMemo(() => Object.fromEntries(BADGES.map(b => [b.id, badgeProgress(b.id, facts)])), [facts]);
  const closest = useMemo(() => BADGES
    .filter(b => !won.has(b.id) && progress[b.id]?.value > 0 && progress[b.id].goal > 1 && progress[b.id].unit !== 'hidden')
    .sort((a, b) => progress[b.id].value / progress[b.id].goal - progress[a.id].value / progress[a.id].goal)
    .slice(0, CLOSEST), [won, progress]);

  const medal = b => <Medal key={b.id} id={b.id} won={won.has(b.id)} progress={progress[b.id]} onOpen={setActive} />;

  return (
    <div className={styles.shelf}>
      <div className={styles.head}>
        <strong>{won.size}</strong>
        <span>{t('stats.badgesUnlocked', { count: BADGES.length })}</span>
        <ul className={styles.tiers}>
          {Object.keys(BADGE_TIERS).map(tier => {
            const all = BADGES.filter(b => b.tier === tier);
            return (
              <li key={tier}>
                <i style={{ background: TIER_COLOR[tier] }} data-legend={tier === 'legend' || undefined} aria-hidden="true" />
                {t(`badges.tier_${tier}`)} <b>{all.filter(b => won.has(b.id)).length}/{all.length}</b>
              </li>
            );
          })}
        </ul>
      </div>

      {closest.length > 0 && (
        <section>
          <h4 className={styles.title}>{t('badges.closest')}</h4>
          <ul className={styles.closest}>
            {closest.map(b => (
              <li key={b.id}>
                <button type="button" onClick={() => setActive(b.id)} style={{ '--c': FAMILY_COLOR[b.family] }}>
                  <BadgeIcon id={b.id} size={44} />
                  <span className={styles.closeText}>
                    <strong>{t(`badges.${b.id}_name`)}</strong>
                    <span className={styles.track}><i style={{ width: `${progress[b.id].value / progress[b.id].goal * 100}%` }} /></span>
                    <small>{write(progress[b.id])}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showAll ? BADGE_FAMILIES.map(family => {
        const all = BADGES.filter(b => b.family === family);
        return (
          <section key={family}>
            <h4 className={styles.title} style={{ '--c': FAMILY_COLOR[family] }}>
              <i aria-hidden="true" /> {t(`badges.family_${family}`)}
              <small>{all.filter(b => won.has(b.id)).length}/{all.length}</small>
            </h4>
            <div className={styles.grid}>{all.map(medal)}</div>
          </section>
        );
      }) : won.size > 0 && <div className={styles.grid}>{BADGES.filter(b => won.has(b.id)).map(medal)}</div>}

      <p className={styles.proof}><ShieldCheck size={16} aria-hidden="true" /> {t('badges.proof')}</p>

      <button type="button" className={styles.toggle} onClick={() => setShowAll(open => !open)} aria-expanded={showAll}>
        {showAll ? t('stats.collapse') : t('stats.showAll', { count: BADGES.length - won.size })}
        <ChevronDown size={16} strokeWidth={2.4} aria-hidden="true" data-open={showAll || undefined} />
      </button>

      <AnimatePresence>
        {active && <BadgeSheet key={active} id={active} won={won.has(active)} progress={progress[active]} onClose={() => setActive(null)} />}
      </AnimatePresence>
    </div>
  );
}
