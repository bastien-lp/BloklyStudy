/**
 * DecorToolbar — the "Décorer" toolbar of a room, and of the garden.
 * --------------------------------------------------------------------------
 * The furniture itself is moved, turned and resized in the scene (drag, then
 * the handles of components/RoomSelection.jsx). This toolbar adds the rest:
 * how many objects the room holds, "Add an object" (a row of the owned
 * copies not placed yet, each with how many are left), and the way to the
 * shop. The catalogue is lib/houseCatalog.js, names are `shopItems.<id>`.
 * The garden uses it the same way, with its own wording.
 *
 * Props:
 *   count               objects in this room (or outdoors)
 *   available           [{ item, left }] owned copies not placed anywhere
 *   onAdd(itemId)       place one in the room (HomeView picks the spot)
 *   onShop()            open the Bamboutique
 *   emptyText, hint     optional: what an empty place says, the line under
 *                       the count (defaults: a room's)
 */

import { useState } from 'react';
import { Plus, Store, X } from 'lucide-react';
import { useTranslation } from '../../i18n';

export default function DecorToolbar({ count, available, onAdd, onShop, emptyText, hint }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);

  if (picking) {
    return (
      <>
        <div className="hv-row">
          <span className="hv-grow hv-strong">{t('house.addTitle')}</span>
          <button type="button" className="hv-round" onClick={() => setPicking(false)} aria-label={t('common.close')}
            style={{ width: 40, height: 40, boxShadow: 'none', background: 'var(--bg-card)' }}>
            <X size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
        {available.length === 0 ? (
          <div className="hv-row hv-row-wrap">
            <span className="hv-grow hv-text">{t('house.addEmpty')}</span>
            <button type="button" className="hv-btn" onClick={onShop}>
              <Store size={15} strokeWidth={2.4} aria-hidden="true" /> {t('house.goShop')}
            </button>
          </div>
        ) : (
          <div className="hv-opts" role="group" aria-label={t('house.addTitle')}>
            {available.map(({ item, left }) => (
              <button key={item.id} type="button" className="hv-opt"
                onClick={() => { onAdd(item.id); setPicking(false); }}>
                <span className="hv-opt-swatch" style={{ background: 'var(--bg-card)', boxShadow: 'none' }}>
                  <img src={item.image} alt="" draggable={false} decoding="async"
                    style={{ width: '100%', height: '100%', objectFit: 'contain', padding: 4, boxSizing: 'border-box' }} />
                </span>
                <span className="hv-opt-name">{t(`shopItems.${item.id}`)}</span>
                <span className="hv-label" style={{ fontSize: '.6rem' }}>×{left}</span>
              </button>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="hv-row hv-row-wrap">
      <span className="hv-grow hv-text">
        {count === 0 ? (emptyText || t('homeScene.roomEmpty')) : t('house.itemsHere', { count })}
        <span style={{ display: 'block', fontSize: '.68rem', color: 'var(--text-muted)' }}>{hint || t('house.editHint')}</span>
      </span>
      <button type="button" className="hv-btn hv-btn-quiet" onClick={onShop}>
        <Store size={15} strokeWidth={2.4} aria-hidden="true" /> {t('house.tabShop')}
      </button>
      <button type="button" className="hv-btn" onClick={() => setPicking(true)}>
        <Plus size={16} strokeWidth={2.6} aria-hidden="true" /> {t('house.addTitle')}
      </button>
    </div>
  );
}
