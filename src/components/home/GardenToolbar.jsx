/**
 * GardenToolbar — the toolbar of the garden view.
 * --------------------------------------------------------------------------
 * Two tabs:
 *   - Bamboo: the bamboo panel (components/GardenTab.jsx): growth, cut,
 *     auto-harvester, who fed it;
 *   - Decor: the garden's ground, fence, path and horizon (OptionRow, bought
 *     once), and its objects — lanterns, benches, a pond — bought one by one
 *     up to a limit, dragged in the scene, put away in the shed and placed
 *     again for free.
 *
 * Presentation only. Props:
 *   tab, onTab(tab)
 *   bamboo            the props of GardenTab ({ garden, rules, subjects, … })
 *   house, coins
 *   selectedUid       the garden object selected in the scene
 *   onLook(patch), onBuyLook(group, id), onPreviewLook(patch | null)
 *   onBuyItem(kind), onPlaceItem(kind), onStoreItem(uid), onDeselect()
 */

import { useState } from 'react';
import { Archive, Check, X, Plus } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { OPTION_GROUPS, GARDEN_ITEMS, GARDEN_ITEM_LIMITS } from '../../lib/house/materials';
import { ownsOption, canBuyGardenItem } from '../../lib/house/houseModel';
import { HOUSE_PRICES } from '../../lib/house/housePrices';
import { CoinIcon } from '../GardenScene';
import GardenTab from '../GardenTab';
import OptionRow from './OptionRow';
import Swatch from './Swatches';

const LOOKS = ['ground', 'fence', 'path', 'horizon'];

function GardenItems({ house, coins, onBuyItem, onPlaceItem }) {
  const { t, formatNumber } = useTranslation();
  const [armed, setArmed] = useState(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {GARDEN_ITEMS.map(kind => {
        const stock = house.garden.stock[kind] || 0;
        const placed = house.garden.items.filter(it => it.kind === kind).length;
        const price = HOUSE_PRICES.gardenItem[kind];
        const canBuy = canBuyGardenItem(house, kind);
        return (
          <div key={kind} className="hv-row hv-row-wrap">
            <span className="hv-opt-swatch" style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0 }}>
              <Swatch group="gardenItem" id={kind} />
            </span>
            <span className="hv-grow">
              <span className="hv-strong" style={{ display: 'block', fontSize: '.78rem' }}>{t(`homeScene.opt.gardenItem.${kind}`)}</span>
              <span className="hv-text" style={{ fontSize: '.66rem' }}>
                {t('homeScene.itemCount', { placed, max: GARDEN_ITEM_LIMITS[kind] })}
                {stock > 0 && ` · ${t('homeScene.inShed', { count: stock })}`}
              </span>
            </span>
            {stock > 0 && (
              <button type="button" className="hv-btn hv-btn-quiet" onClick={() => onPlaceItem(kind)}>
                <Plus size={15} strokeWidth={2.4} aria-hidden="true" /> {t('homeScene.placeOne')}
              </button>
            )}
            {canBuy && (armed === kind ? (
              <span className="hv-row">
                <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(null)} aria-label={t('common.cancel')}>
                  <X size={15} strokeWidth={2.4} aria-hidden="true" />
                </button>
                <button type="button" className="hv-btn" disabled={coins < price}
                  title={coins < price ? t('homeScene.missing', { count: price - coins }) : undefined}
                  onClick={() => { setArmed(null); onBuyItem(kind); }}>
                  <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                  {t('homeScene.buyFor')} · {formatNumber(price)} <CoinIcon size={13} />
                </button>
              </span>
            ) : stock === 0 && (
              <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(kind)}>
                {formatNumber(price)} <CoinIcon size={13} />
              </button>
            ))}
            {!canBuy && stock === 0 && <span className="hv-text">{t('homeScene.itemMax')}</span>}
          </div>
        );
      })}
    </div>
  );
}

export default function GardenToolbar({
  tab, onTab, bamboo, house, coins, selectedUid,
  onLook, onBuyLook, onPreviewLook, onBuyItem, onPlaceItem, onStoreItem, onDeselect,
}) {
  const { t } = useTranslation();
  const [decorTab, setDecorTab] = useState('items');
  const selected = selectedUid ? house.garden.items.find(it => it.uid === selectedUid) : null;

  return (
    <>
      <div className="hv-tabs" role="tablist" aria-label={t('homeScene.gardenTabs')}>
        {['bamboo', 'decor'].map(id => (
          <button key={id} type="button" role="tab" className="hv-tab" aria-selected={tab === id}
            onClick={() => { onPreviewLook(null); onTab(id); }}>
            {t(`homeScene.gardenTab.${id}`)}
          </button>
        ))}
      </div>

      {tab === 'bamboo' ? <GardenTab {...bamboo} /> : selected ? (
        <div className="hv-row hv-row-wrap">
          <span className="hv-grow hv-strong">{t(`homeScene.opt.gardenItem.${selected.kind}`)}</span>
          <button type="button" className="hv-btn hv-btn-quiet" onClick={() => onStoreItem(selected.uid)}>
            <Archive size={15} strokeWidth={2.4} aria-hidden="true" /> {t('homeScene.store')}
          </button>
          <button type="button" className="hv-btn" onClick={onDeselect}>
            <Check size={15} strokeWidth={2.6} aria-hidden="true" /> {t('homeScene.done')}
          </button>
        </div>
      ) : (
        <>
          <div className="hv-chips" role="group" aria-label={t('homeScene.gardenTab.decor')}>
            {['items', ...LOOKS].map(id => (
              <button key={id} type="button" className="hv-chip" aria-pressed={decorTab === id}
                onClick={() => { onPreviewLook(null); setDecorTab(id); }}>
                {t(`homeScene.group.${id}`)}
              </button>
            ))}
          </div>
          {decorTab === 'items' ? (
            <>
              <GardenItems house={house} coins={coins} onBuyItem={onBuyItem} onPlaceItem={onPlaceItem} />
              <span className="hv-text" style={{ fontSize: '.66rem' }}>{t('homeScene.itemsHint')}</span>
            </>
          ) : (
            <OptionRow key={decorTab} group={decorTab} ids={OPTION_GROUPS[decorTab].ids} value={house.garden[decorTab]}
              coins={coins} label={t(`homeScene.group.${decorTab}`)}
              owns={id => ownsOption(house, decorTab, id)}
              onApply={id => onLook({ [decorTab]: id })}
              onBuy={id => onBuyLook(decorTab, id)}
              onPreview={id => onPreviewLook(id == null ? null : { [decorTab]: id })} />
          )}
        </>
      )}
    </>
  );
}
