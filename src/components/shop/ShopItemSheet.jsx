/**
 * ShopItemSheet — one item of the Bamboutique, up close.
 * ----------------------------------------------------------------------------
 * Opens when an item is tapped on the shelves: a bottom sheet on a phone, a
 * dialog on a tablet or computer. It shows:
 *   - the item previewed in one of the student's rooms (RoomPreview, drawn
 *     by the home scene's renderer): one that suits it, chosen by the shop;
 *   - for an object sold in several colours, a dot per colour: picking one
 *     shows that colour (its own price, copies and preview) without closing
 *     the sheet;
 *   - the price actually paid (dynamicPrice), the base price when it rose,
 *     how many the student owns, how many are placed and how many wait in
 *     their stash;
 *   - Buy. A copy bought goes to the student's stash of items (owned, not
 *     placed): it is placed from a room, Décorer > "Add an item". No room is
 *     chosen here.
 *
 * Buying is done by the page (PageReserve) through `onBuy`: this component
 * only presents it.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Sparkles, TrendingUp, Check, Package, CalendarClock } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PRICE_STEP, dynamicPrice, isNewItem, defaultSpot } from '../../lib/houseCatalog';
import { moduleById } from '../../lib/house/houseModel';
import { SEASONS, lastDay } from '../../lib/seasons';
import { CoinIcon } from '../GardenScene';
import { Button } from '../ui';
import RoomPreview from './RoomPreview';
import { AISLE_ICONS } from './aisles';

/**
 * @param {object}   props
 * @param {object}   props.item           the catalogue item
 * @param {number}   props.coins          the student's coins
 * @param {number}   props.owned          copies bought
 * @param {number}   props.placed         copies placed, all rooms together
 * @param {object}   props.house          the student's house (lib/house/houseModel)
 * @param {string}   props.previewRoom    id of the room the preview shows
 * @param {object[]} [props.colours]      every colour of the object (variantsOf); one = no choice
 * @param {(itemId:string) => void} [props.onPickColour]  shows another colour
 * @param {(item:object) => boolean} props.onBuy   buys one copy; false if refused
 * @param {() => void} props.onClose
 */
export default function ShopItemSheet({
  item, coins, owned, placed, house, previewRoom, colours = [], onPickColour, onBuy, onClose,
}) {
  const { t, formatDate } = useTranslation();
  const titleId = useId();
  const closeRef = useRef(null);
  // The colour just bought: the success line belongs to it, not to the others.
  const [boughtId, setBoughtId] = useState(null);
  const justBought = boughtId === item.id;

  // The latest onClose, for the Escape key below (which is bound only once).
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  // Focus goes into the sheet when it opens and back to the item when it
  // closes; Escape closes it. Bound once, so a re-render never steals focus.
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = e => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener && opener.isConnected) opener.focus?.();
    };
  }, []);

  const name = t(`shopItems.${item.id}`);
  const price = dynamicPrice(item, owned);
  const raised = price > item.price;
  const canAfford = coins >= price;
  const waiting = Math.max(0, owned - placed);
  const room = moduleById(house, previewRoom) || house.modules[0];
  const spot = defaultSpot(item);
  const AisleIcon = AISLE_ICONS[item.cat];
  // a garden object or tree: outdoors only, its copies in the garden's shed
  const outdoor = !!item.outdoor;
  // a limited-time object: the last day it is sold
  const season = SEASONS.find(s => s.id === item.season);
  const suits = outdoor ? t('shop.outdoorOnly')
    : item.rooms
      ? t('shop.suits', { rooms: item.rooms.map(k => t(`homeScene.kind.${k}`)).join(', ') })
      : t('shop.suitsAnywhere');

  function buy() {
    if (onBuy(item)) setBoughtId(item.id);
  }

  return (
    <motion.div className="bshop-overlay"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: .18 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div className="bshop-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId}
        initial={{ y: 36, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 36, opacity: 0 }}
        transition={{ duration: .24, ease: [.22, .8, .36, 1] }}>
        <span className="bshop-grabber" aria-hidden="true" />

        <div className="bshop-sheet-head">
          <div>
            <h2 id={titleId} className="bshop-sheet-title">{name}</h2>
            <div className="bshop-meta">
              {isNewItem(item) && (
                <span className="is-new">
                  <Sparkles size={11} strokeWidth={2.4} aria-hidden="true" />{t('shop.newBadge')}
                </span>
              )}
              {season && (
                <span className="is-new">
                  <CalendarClock size={11} strokeWidth={2.4} aria-hidden="true" />
                  {t('shopSeason.onlyUntil', { date: formatDate(lastDay(season), { day: 'numeric', month: 'long' }) })}
                </span>
              )}
              <span>
                {AisleIcon && <AisleIcon size={12} strokeWidth={2.2} aria-hidden="true" />}
                {t(`shopCats.${item.cat}`)}
              </span>
              <span>{t(`shop.place_${item.type}`)}</span>
            </div>
          </div>
          <button ref={closeRef} type="button" className="bshop-close" onClick={onClose}
            aria-label={t('common.close')}>
            <X size={20} strokeWidth={2.2} />
          </button>
        </div>

        {outdoor ? (
          <div className="bshop-preview is-outdoor" role="img" aria-label={`${t('shop.preview')} : ${name}`}>
            <img src={item.image} alt="" draggable={false} />
            <span className="bshop-preview-label" aria-hidden="true">{t('shop.preview')}</span>
          </div>
        ) : (
          <RoomPreview module={room} item={item} spot={spot}
            label={t('shop.preview')} alt={`${t('shop.preview')} : ${name}`} />
        )}

        {colours.length > 1 && (
          <div className="bshop-colours" role="group" aria-label={t('shop.colours')}>
            <span className="bshop-colours-label" aria-hidden="true">{t('shop.colours')}</span>
            {colours.map(v => (
              <button key={v.id} type="button" className="bshop-colour" aria-pressed={v.id === item.id}
                aria-label={t(`shopItems.${v.id}`)} title={t(`shopItems.${v.id}`)}
                onClick={() => onPickColour?.(v.id)}>
                <span style={{ background: v.swatch }} />
              </button>
            ))}
          </div>
        )}

        {!outdoor && <p className="bshop-hint">{t('shop.previewHint')}</p>}

        <div className="bshop-facts">
          <span className="bshop-price">
            <span aria-hidden="true">{price}</span>
            <CoinIcon size={22} />
            <span className="bshop-sr">{t('shop.coins', { count: price })}</span>
          </span>
          <div className="bshop-fact-lines">
            {raised && (
              <span>
                <TrendingUp size={13} strokeWidth={2.4} aria-hidden="true" />
                {t('shop.basePrice', { price: item.price })} · {t('shop.priceRule', { pct: Math.round(PRICE_STEP * 100) })}
              </span>
            )}
            <span>
              <Package size={13} strokeWidth={2.2} aria-hidden="true" />
              {owned > 0 ? t(outdoor ? 'shop.inGarden' : 'shop.inRooms', { placed, owned }) : t('shop.notOwned')}
              {waiting > 0 && <> · {t(outdoor ? 'homeScene.inShed' : 'shop.inStash', { count: waiting })}</>}
            </span>
            <span className="is-muted">{suits}</span>
          </div>
        </div>

        {justBought ? (
          <>
            <p className="bshop-success" role="status">
              <Check size={17} strokeWidth={2.6} aria-hidden="true" />
              <span>{t('shop.bought')}<span className="bshop-success-hint">{t(outdoor ? 'shop.boughtHintGarden' : 'shop.boughtHint')}</span></span>
            </p>
            <div className="bshop-actions">
              <Button variant="secondary" size="lg" onClick={onClose} style={{ minHeight: 48 }}>
                {t('shop.keepShopping')}
              </Button>
            </div>
          </>
        ) : (
          <div className="bshop-actions">
            <button type="button" className="bshop-cta" onClick={buy} disabled={!canAfford}>
              {canAfford ? (
                <>
                  {t('shop.buy')} · <span aria-hidden="true">{price}</span>
                  <CoinIcon size={18} />
                  <span className="bshop-sr">{t('shop.coins', { count: price })}</span>
                </>
              ) : t('garden.needCoins', { count: price - coins })}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
