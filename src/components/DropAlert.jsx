/**
 * DropAlert — a slim banner at the top when someone waters my bamboo.
 * --------------------------------------------------------------------------
 * "Lina added a drop to your bamboo", with their face. It shows the drops
 * received since the last banner on this browser, whether they arrive while
 * the app is open or were waiting when it opened; several givers at once read
 * "Lina and 2 others watered your bamboo". It fades away by itself after a
 * few seconds; "See" opens the Réserve, where the bamboo's panel lists who
 * watered it this week (BambooGivers).
 *
 * What was already announced is remembered per account on this browser
 * (localStorage `blokly-drops-seen-{uid}` = { week, by: { fromUid: n } }),
 * never in the account's data. Drops come from lib/bamboo (bambooWater/{uid}).
 *
 * Props: { user, onOpen() }
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Droplet, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import { useMyBamboo } from '../lib/bamboo';
import { useCardName } from '../lib/avatars';
import UserAvatar from './UserAvatar';

/** How long the banner stays when left alone. */
const SHOW_MS = 8000;
/** The water blue of the drops (GardenTab, BambooDropsTag): a fixed colour, the same on every theme. */
const WATER = 'rgb(62, 156, 199)';
const WATER_RING = 'rgba(62, 156, 199, .5)';

const seenKey = uid => `blokly-drops-seen-${uid}`;

function readSeen(uid) {
  try {
    const value = JSON.parse(localStorage.getItem(seenKey(uid)) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/** The drops given since the last banner, most first: [{ uid, n (new drops only) }]. Pure. */
function freshDrops(care, seen) {
  if (!care?.gifts?.length) return [];
  const before = seen?.week === care.week ? seen.by || {} : {};
  return care.gifts
    .map(g => ({ uid: g.uid, n: g.n - Math.max(0, Number(before[g.uid]) || 0) }))
    .filter(g => g.n > 0)
    .sort((a, b) => b.n - a.n);
}

export default function DropAlert({ user, onOpen }) {
  const { t } = useTranslation();
  const care = useMyBamboo(user?.uid);
  const [seen, setSeen] = useState(() => readSeen(user.uid));
  const fresh = freshDrops(care, seen);
  const first = fresh[0] || null;
  const name = useCardName(first?.uid);
  const freshKey = fresh.map(g => `${g.uid}:${g.n}`).join(',');

  // The latest state, for the timer that closes the banner.
  const latest = useRef(care);
  useEffect(() => { latest.current = care; });

  /** Remembers every drop of the week as announced, here and on this browser. */
  const markSeen = useCallback(() => {
    const now = latest.current;
    if (!now) return;
    const next = { week: now.week, by: Object.fromEntries((now.gifts || []).map(g => [g.uid, g.n])) };
    setSeen(next);
    try { localStorage.setItem(seenKey(user.uid), JSON.stringify(next)); } catch { /* no storage */ }
  }, [user.uid]);

  // Left alone, the banner goes away (a new drop starts the wait again).
  useEffect(() => {
    if (!freshKey) return undefined;
    const timer = setTimeout(markSeen, SHOW_MS);
    return () => clearTimeout(timer);
  }, [freshKey, markSeen]);

  const who = name || t('bamboo.someone');
  return (
    <div style={{ position: 'fixed', top: 70, left: 0, right: 0, zIndex: 1140, display: 'flex', justifyContent: 'center',
      padding: '0 16px', pointerEvents: 'none' }}>
      <AnimatePresence>
        {first && (
          <motion.div key="drop" role="status" aria-live="polite"
            initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            transition={{ duration: .25, ease: 'easeOut' }}
            style={{ pointerEvents: 'auto', maxWidth: '100%', display: 'flex', alignItems: 'center', gap: 10,
              padding: '6px 8px 6px 6px', borderRadius: 999, background: 'var(--bg-modal)',
              boxShadow: `0 12px 32px -14px rgba(0,0,0,.5), inset 0 0 0 1.5px ${WATER_RING}` }}>
            <span style={{ position: 'relative', flexShrink: 0, display: 'inline-flex' }}>
              <UserAvatar uid={first.uid} pseudo={name} size={28} />
              <span aria-hidden="true" style={{ position: 'absolute', right: -4, bottom: -3, width: 16, height: 16, borderRadius: '50%',
                display: 'grid', placeItems: 'center', background: WATER, color: '#fff', boxShadow: '0 0 0 2px var(--bg-modal)' }}>
                <Droplet size={9} fill="currentColor" strokeWidth={2.4} />
              </span>
            </span>
            <span style={{ minWidth: 0, fontSize: '.78rem', lineHeight: 1.35, color: 'var(--text-primary)' }}>
              <strong>{who}</strong>{' '}
              {fresh.length > 1
                ? t('bamboo.andOthersWatered', { count: fresh.length - 1 })
                : t('bamboo.addedDrop', { count: first.n })}
            </span>
            <button type="button" onClick={() => { markSeen(); onOpen?.(); }}
              style={{ flexShrink: 0, padding: '5px 12px', borderRadius: 999, border: 'none', cursor: 'pointer',
                background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.72rem', fontWeight: 700 }}>
              {t('bamboo.seeMine')}
            </button>
            <button type="button" onClick={markSeen} aria-label={t('common.close')}
              style={{ flexShrink: 0, display: 'flex', padding: 3, border: 'none', background: 'transparent',
                color: 'var(--text-muted)', cursor: 'pointer' }}>
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
