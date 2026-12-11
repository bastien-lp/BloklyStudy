/**
 * BuildToolbar — the "Construire" toolbar of the whole-house view.
 * --------------------------------------------------------------------------
 * Four tabs:
 *   - Rooms: the room tapped in the scene (its name, enlarge it one size,
 *     change its kind, take it down), or the "+" slot tapped (buy a new room
 *     there). With
 *     nothing tapped, one button per floor that has room for another room
 *     arms the same purchase as its "+" — easier than a small target on a
 *     phone, and reachable from the keyboard;
 *   - Floors: add a floor on top, add a terrace at the end of an upper floor;
 *   - Roof: its shape and its colour;
 *   - Facade: its material.
 * Every purchase is two-step ("Buy · price", then confirm), and so is taking
 * a room down (its furniture goes back to the student's things, nothing is
 * refunded; when the house's rules forbid it, the reason is shown instead).
 * The slots themselves are drawn in the scene by HomeView.
 *
 * Presentation only. Props:
 *   house, labels (id → name), coins
 *   selectedId        the room selected in the scene, or null
 *   slot              the "+" slot armed in the scene { type, floor } or null
 *   onPickSlot(slot), onCancelSlot()
 *   onAddRoom(floor), onAddFloor(), onAddTerrace(floor)
 *   onEnlarge(id), onKind(id, kind), onRemove(id)
 *   onExterior(patch), onBuyExterior(group, id), onPreviewExterior(patch | null)
 */

import { useState } from 'react';
import { Check, X, Maximize2, Layers, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import {
  OPTION_GROUPS, KINDS,
} from '../../lib/house/materials';
import {
  ownsOption, moduleById, canEnlarge, nextWidth, canAddFloor, canAddModule, floorsOf, terraceFloors, MAX_FLOORS,
  removeBlock,
} from '../../lib/house/houseModel';
import { HOUSE_PRICES, enlargePrice } from '../../lib/house/housePrices';
import { CoinIcon } from '../GardenScene';
import OptionRow from './OptionRow';
import { floorLabel } from './labels';

/** A purchase button: first tap asks, second tap buys. */
function BuyStep({ label, price, coins, onBuy, icon: Icon = Plus, armed: armedProp, onCancel }) {
  const { t, formatNumber } = useTranslation();
  const [armedState, setArmed] = useState(false);
  const armed = armedProp ?? armedState;
  const short = price - coins;
  if (!armed) {
    return (
      <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(true)}>
        <Icon size={15} strokeWidth={2.4} aria-hidden="true" />
        {label} · {formatNumber(price)} <CoinIcon size={13} />
      </button>
    );
  }
  return (
    <span className="hv-row hv-row-wrap" role="status">
      <span className="hv-text">{short > 0 ? t('homeScene.missing', { count: short }) : label}</span>
      <button type="button" className="hv-btn hv-btn-quiet" aria-label={t('common.cancel')}
        onClick={() => { setArmed(false); onCancel?.(); }}>
        <X size={15} strokeWidth={2.4} aria-hidden="true" />
      </button>
      <button type="button" className="hv-btn" disabled={short > 0}
        onClick={() => { setArmed(false); onBuy(); }}>
        <Check size={15} strokeWidth={2.6} aria-hidden="true" />
        {t('homeScene.buyFor')} · {formatNumber(price)} <CoinIcon size={13} />
      </button>
    </span>
  );
}

/**
 * Taking a room down: first tap asks (and says what happens to its furniture),
 * second tap removes. When the house's rules forbid it, says why instead.
 */
function RemoveStep({ house, id, name, onRemove }) {
  const { t } = useTranslation();
  const [armed, setArmed] = useState(false);
  const block = removeBlock(house, id);
  if (block) return <span className="hv-text">{t(`homeScene.removeBlock.${block}`)}</span>;
  if (!armed) {
    return (
      <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setArmed(true)}>
        <Trash2 size={15} strokeWidth={2.4} aria-hidden="true" />
        {t('homeScene.removeRoom')}
      </button>
    );
  }
  return (
    <span className="hv-row hv-row-wrap" role="status">
      <span className="hv-text hv-grow">{t('homeScene.removeAsk', { name })}</span>
      <button type="button" className="hv-btn hv-btn-quiet" aria-label={t('common.cancel')} onClick={() => setArmed(false)}>
        <X size={15} strokeWidth={2.4} aria-hidden="true" />
      </button>
      <button type="button" className="hv-btn hv-btn-danger" onClick={() => { setArmed(false); onRemove(); }}>
        <Trash2 size={15} strokeWidth={2.4} aria-hidden="true" />
        {t('homeScene.removeYes')}
      </button>
    </span>
  );
}

const TABS = ['rooms', 'floors', 'roof', 'facade'];

export default function BuildToolbar({
  house, labels, coins, selectedId, slot, onPickSlot, onCancelSlot,
  onAddRoom, onAddFloor, onAddTerrace, onEnlarge, onKind, onRemove,
  onExterior, onBuyExterior, onPreviewExterior,
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('rooms');
  const selected = selectedId ? moduleById(house, selectedId) : null;
  const shown = slot ? 'rooms' : tab;
  const floors = new Set(house.modules.map(m => m.floor)).size;

  const exteriorRow = group => (
    <OptionRow key={group} group={group} ids={OPTION_GROUPS[group].ids} value={house.exterior[group]}
      coins={coins} label={t(`homeScene.group.${group}`)}
      owns={id => ownsOption(house, group, id)}
      onApply={id => onExterior({ [group]: id })}
      onBuy={id => onBuyExterior(group, id)}
      onPreview={id => onPreviewExterior(id == null ? null : { [group]: id })} />
  );

  let body;
  if (shown === 'rooms') {
    if (slot) {
      const isFloor = slot.type === 'floor';
      body = (
        <div className="hv-row hv-row-wrap">
          <span className="hv-grow hv-strong">
            {isFloor ? t('homeScene.newFloor', { floor: floorLabel(slot.floor, t) })
              : t('homeScene.newRoom', { floor: floorLabel(slot.floor, t) })}
          </span>
          <BuyStep key={`${slot.type}${slot.floor}`} armed label={isFloor ? t('homeScene.addFloor') : t('homeScene.addRoom')}
            price={isFloor ? HOUSE_PRICES.floor : HOUSE_PRICES.module} coins={coins}
            onBuy={() => (isFloor ? onAddFloor() : onAddRoom(slot.floor))} onCancel={onCancelSlot} />
        </div>
      );
    } else if (selected) {
      const to = nextWidth(selected.width);
      body = (
        <>
          <div className="hv-row hv-row-wrap">
            <span className="hv-grow">
              <span className="hv-strong">{labels[selected.id]}</span>
              <span className="hv-text"> · {t(`homeScene.width.${selected.width}`)} · {floorLabel(selected.floor, t)}</span>
            </span>
            {to && canEnlarge(house, selected.id) ? (
              <BuyStep key={selected.id + selected.width} icon={Maximize2}
                label={t('homeScene.enlargeTo', { size: t(`homeScene.width.${to}`) })}
                price={enlargePrice(to)} coins={coins} onBuy={() => onEnlarge(selected.id)} />
            ) : (
              <span className="hv-text">{to ? t('homeScene.noRoomToGrow') : t('homeScene.largest')}</span>
            )}
          </div>
          {!selected.terrace && (
            <div className="hv-chips" role="group" aria-label={t('homeScene.group.kind')}>
              {KINDS.map(k => (
                <button key={k} type="button" className="hv-chip" aria-pressed={selected.kind === k}
                  onClick={() => selected.kind !== k && onKind(selected.id, k)}>
                  {t(`homeScene.kind.${k}`)}
                </button>
              ))}
            </div>
          )}
          <div className="hv-row hv-row-wrap">
            <RemoveStep key={selected.id} house={house} id={selected.id} name={labels[selected.id]}
              onRemove={() => onRemove(selected.id)} />
          </div>
        </>
      );
    } else {
      const roomFloors = floorsOf(house).map((_, f) => f).filter(f => canAddModule(house, f, false));
      body = (
        <>
          <p className="hv-text" style={{ margin: 0 }}>{t('homeScene.buildHint')}</p>
          {roomFloors.length > 0 && (
            <div className="hv-row hv-row-wrap">
              <span className="hv-label">{t('homeScene.addRoom')}</span>
              <div className="hv-chips" role="group" aria-label={t('homeScene.addRoom')}>
                {roomFloors.map(f => (
                  <button key={f} type="button" className="hv-chip" onClick={() => onPickSlot({ type: 'module', floor: f })}>
                    <Plus size={14} strokeWidth={2.4} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    {floorLabel(f, t)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      );
    }
  } else if (shown === 'floors') {
    const terraces = terraceFloors(house);
    body = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="hv-row hv-row-wrap">
          <Layers size={17} strokeWidth={2.2} aria-hidden="true" style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <span className="hv-grow hv-text">{t('homeScene.floorsCount', { count: floors, max: MAX_FLOORS })}</span>
          {canAddFloor(house)
            ? <BuyStep label={t('homeScene.addFloor')} price={HOUSE_PRICES.floor} coins={coins} onBuy={onAddFloor} />
            : <span className="hv-text">{t('homeScene.floorsMax')}</span>}
        </div>
        {terraces.length > 0 ? terraces.map(f => (
          <div key={f} className="hv-row hv-row-wrap">
            <span className="hv-grow hv-text">{t('homeScene.terraceOn', { floor: floorLabel(f, t) })}</span>
            <BuyStep label={t('homeScene.addTerrace')} price={HOUSE_PRICES.terrace} coins={coins} onBuy={() => onAddTerrace(f)} />
          </div>
        )) : (
          <span className="hv-text">{floors > 1 ? t('homeScene.terraceFull') : t('homeScene.terraceNeedsFloor')}</span>
        )}
      </div>
    );
  } else if (shown === 'roof') {
    body = (
      <>
        {exteriorRow('roof')}
        {exteriorRow('roofColor')}
      </>
    );
  } else {
    body = exteriorRow('facade');
  }

  return (
    <>
      <div className="hv-tabs" role="tablist" aria-label={t('homeScene.buildTabs')}>
        {TABS.map(id => (
          <button key={id} type="button" role="tab" className="hv-tab" aria-selected={shown === id}
            onClick={() => { onPreviewExterior(null); if (slot) onCancelSlot(); setTab(id); }}>
            {t(`homeScene.buildTab.${id}`)}
          </button>
        ))}
      </div>
      {body}
    </>
  );
}
