/**
 * GardenToolbar — the toolbar of the garden view.
 * --------------------------------------------------------------------------
 * Two tabs:
 *   - Bamboo: the bamboo panel (components/GardenTab.jsx): growth, cut,
 *     auto-harvester, who fed it;
 *   - Decor: the garden's ground, fence, path and horizon (OptionRow, bought
 *     once), and its objects and its trees (two chips) — each shown as a
 *     picture in a scrolling row; the one picked says how many the garden
 *     holds and offers to buy one (two steps) or to place one from the shed.
 *     Bought one by one up to a limit, dragged in the scene, put away in the
 *     shed and placed again for free.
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
import { OPTION_GROUPS, GARDEN_ITEMS, GARDEN_ITEM_LIMITS, GARDEN_ITEM_SPECS } from '../../lib/house/materials';
import { ownsOption, canBuyGardenItem } from '../../lib/house/houseModel';
import { HOUSE_PRICES } from '../../lib/house/housePrices';
import { CoinIcon } from '../GardenScene';
import GardenTab from '../GardenTab';
import OptionRow from './OptionRow';
import Swatch from './Swatches';

const LOOKS = ['ground', 'fence', 'path', 'horizon'];
/** The garden's objects and its trees, each behind its own chip. */
const ITEM_CHIPS = {
  items: GARDEN_ITEMS.filter(k => !GARDEN_ITEM_SPECS[k].tree),
  trees: GARDEN_ITEMS.filter(k => GARDEN_ITEM_SPECS[k].tree),
};

/**
 * A row of garden objects (or trees) as pictures; the one picked shows its
 * count and what can be done: place one from the shed, buy one (two steps).
 */
function GardenItems({ kinds, label, house, coins, onBuyItem, onPlaceItem }) {
  const { t, formatNumber } = useTranslation();
  const [picked, setPicked] = useState(null);
  const [armed, setArmed] = useState(false);
  const kind = kinds.includes(picked) ? picked : null;
  const name = k => t(`homeScene.opt.gardenItem.${k}`);
  const stockOf = k => house.garden.stock[k] || 0;

  let detail = null;
  if (kind) {
    const stock = stockOf(kind);
    const placed = house.garden.items.filter(it => it.kind === kind).length;
    const price = HOUSE_PRICES.gardenItem[kind];
    const canBuy = canBuyGardenItem(house, kind);
    detail = (
      <div className="hv-row hv-row-wrap" role="status">
        <span className="hv-grow">
          <span className="hv-strong" style={{ display: 'block', fontSize: '.78rem' }}>{name(kind)}</span>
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
        {canBuy && (armed ? (
          <span className="hv-row">
            <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(false)} aria-label={t('common.cancel')}>
              <X size={15} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <button type="button" className="hv-btn" disabled={coins < price}
              title={coins < price ? t('homeScene.missing', { count: price - coins }) : undefined}
              onClick={() => { setArmed(false); onBuyItem(kind); }}>
              <Check size={15} strokeWidth={2.6} aria-hidden="true" />
              {t('homeScene.buyFor')} · {formatNumber(price)} <CoinIcon size={13} />
            </button>
          </span>
        ) : stock === 0 && (
          <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(true)}>
            {formatNumber(price)} <CoinIcon size={13} />
          </button>
        ))}
        {!canBuy && stock === 0 && <span className="hv-text">{t('homeScene.itemMax')}</span>}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="hv-opts" role="group" aria-label={label}>
        {kinds.map(k => {
          const stock = stockOf(k);
          const canBuy = canBuyGardenItem(house, k);
          return (
            <button key={k} type="button" className="hv-opt" aria-pressed={kind === k}
              onClick={() => { setPicked(k); setArmed(false); }}>
              <span className="hv-opt-swatch">
                <Swatch group="gardenItem" id={k} />
              </span>
              <span className="hv-opt-name">{name(k)}</span>
              {stock > 0 ? (
                <span className="hv-opt-price">{t('homeScene.inShed', { count: stock })}</span>
              ) : canBuy && (
                <span className="hv-opt-price" aria-hidden="true">
                  {formatNumber(HOUSE_PRICES.gardenItem[k])} <CoinIcon size={10} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {detail}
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
            {[...Object.keys(ITEM_CHIPS), ...LOOKS].map(id => (
              <button key={id} type="button" className="hv-chip" aria-pressed={decorTab === id}
                onClick={() => { onPreviewLook(null); setDecorTab(id); }}>
                {t(`homeScene.group.${id}`)}
              </button>
            ))}
          </div>
          {ITEM_CHIPS[decorTab] ? (
            <>
              <GardenItems key={decorTab} kinds={ITEM_CHIPS[decorTab]} label={t(`homeScene.group.${decorTab}`)}
                house={house} coins={coins} onBuyItem={onBuyItem} onPlaceItem={onPlaceItem} />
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
