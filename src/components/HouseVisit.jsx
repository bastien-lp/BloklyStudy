/**
 * HouseVisit — looking at someone else's house.
 * --------------------------------------------------------------------------
 * Read-only by construction: it loads the owner's `reserve` document once and
 * draws it with the Réserve's own renderer (components/home/HouseScene,
 * `readOnly`): the same house, garden, bamboo, furniture and light of the
 * hour, so a home looks the same to its owner and to a visitor. A visitor can
 * pan, zoom, tap a room to look closer and come back — nothing else: no
 * handle, no toolbar, nothing written.
 *
 * Whether the door opens at all is decided by lib/houseVisit.js and enforced
 * by the Firestore rules; this screen only reports what it is told.
 *
 * Their bamboo shows the drops it received this week (lib/bamboo), and a
 * visitor can help it with one of theirs (grove/HelpBambooButton).
 *
 * Props: { uid, pseudo, visibility, isFriend, isSelf, onClose }
 */

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Home, X, ChevronLeft, Lock, DoorClosed } from 'lucide-react';
import { useTranslation } from '../i18n';
import { canVisitHouse, visitDenialReason, loadHouse, houseSize } from '../lib/houseVisit';
import { moduleById } from '../lib/house/houseModel';
import { countDrawn } from '../lib/houseCatalog';
import HouseScene from './home/HouseScene';
import HelpBambooButton from './grove/HelpBambooButton';
import BambooDropsTag from './home/BambooDropsTag';
import { useBamboos } from '../lib/bamboo';

export default function HouseVisit({ uid, pseudo, visibility, isFriend, isSelf, onClose }) {
  const { t } = useTranslation();
  const allowed = canVisitHouse({ visibility, isFriend, isSelf });
  // undefined = loading, null = unreadable, object = { house, bamboo }
  const [data, setData] = useState(allowed ? undefined : null);
  const [focus, setFocus] = useState({ type: 'home' });
  // Their one bamboo this week (lib/bamboo): drops received, shown at its foot.
  const care = useBamboos(allowed ? [uid] : [])[uid] || null;

  useEffect(() => {
    if (!allowed) return undefined;
    let alive = true;
    loadHouse(uid)
      .then(d => { if (alive) setData(d); })
      .catch(() => { if (alive) setData(null); });
    return () => { alive = false; };
  }, [uid, allowed]);

  // Escape steps back out of a room first, then closes.
  useEffect(() => {
    const onKey = e => {
      if (e.key !== 'Escape') return;
      if (focus.type !== 'home') setFocus({ type: 'home' });
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focus, onClose]);

  const denial = visitDenialReason({ visibility, isFriend, isSelf });
  const house = data?.house;
  const room = house && focus.type === 'room' ? moduleById(house, focus.id) : null;
  const ownerName = pseudo || t('stats.anon');

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      role="dialog" aria-modal="true" aria-label={t('house.title', { name: ownerName })}
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 2100, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(12px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div initial={{ y: 16, scale: .97 }} animate={{ y: 0, scale: 1 }} transition={{ duration: .22, ease: 'easeOut' }}
        style={{ width: 860, maxWidth: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 12,
          background: 'var(--bg-modal)', borderRadius: 22, padding: '1rem', boxShadow: 'var(--card-shadow)' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {room ? (
            <button type="button" onClick={() => setFocus({ type: 'home' })}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 40, padding: '0 13px 0 9px', borderRadius: 20,
                border: 'none', background: 'var(--bg-card)', color: 'var(--text-secondary)', cursor: 'pointer',
                fontSize: '.75rem', fontWeight: 600 }}>
              <ChevronLeft size={15} strokeWidth={2.4} aria-hidden="true" /> {t('house.allRooms')}
            </button>
          ) : (
            <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
              <Home size={18} aria-hidden="true" />
            </span>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t('house.title', { name: ownerName })}
            </div>
            {house && (
              <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>
                {room
                  ? t('house.itemsHere', { count: countDrawn(room.placedItems) })
                  : t('house.summary', { rooms: house.modules.length, items: houseSize(house) })}
                {/* the drops their bamboo got this week */}
                {care && <> · <BambooDropsTag care={care} /></>}
              </div>
            )}
          </div>
          {/* One of my drops for their bamboo */}
          {!isSelf && <HelpBambooButton targetUid={uid} name={ownerName} shrink />}
          <button type="button" onClick={onClose} aria-label={t('common.close')}
            style={{ width: 44, height: 44, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        {!allowed ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '2rem 1rem', textAlign: 'center' }}>
            <span style={{ width: 44, height: 44, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--bg-card)', color: 'var(--text-muted)' }}>
              {denial === 'friendsOnly' ? <Lock size={20} /> : <DoorClosed size={20} />}
            </span>
            <div style={{ fontSize: '.8rem', color: 'var(--text-secondary)', maxWidth: 320, lineHeight: 1.6 }}>
              {t(denial === 'friendsOnly' ? 'house.friendsOnly' : 'house.closed', { name: pseudo || '' })}
            </div>
          </div>
        ) : data === undefined ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '.8rem', padding: '2rem' }}>{t('common.loading')}</div>
        ) : data === null ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '.8rem', padding: '2rem', lineHeight: 1.6 }}>
            {t('house.unavailable')}
          </div>
        ) : (
          <div style={{ position: 'relative', height: 'min(68vh, 600px)', minHeight: 320, borderRadius: 18, overflow: 'hidden' }}>
            <HouseScene house={house} bamboo={data.bamboo} readOnly
              focus={room ? { type: 'room', id: room.id } : focus.type === 'garden' ? focus : { type: 'home' }}
              insets={{ top: 10, bottom: 10 }}
              onTapRoom={id => setFocus({ type: 'room', id })}
              onTapGarden={() => setFocus({ type: 'garden' })}
              onBack={() => setFocus({ type: 'home' })}
              zoomControls={focus.type === 'home'}
              ariaLabel={t('house.title', { name: ownerName })} />
            {focus.type === 'garden' && (
              <button type="button" onClick={() => setFocus({ type: 'home' })} className="hv-round"
                aria-label={t('homeScene.backHouse')}
                style={{ position: 'absolute', left: 10, top: 10, zIndex: 8 }}>
                <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
