/**
 * ShopItemSheet — one item of the Bamboutique, up close.
 * ----------------------------------------------------------------------------
 * Opens when an item is tapped on the shelves: a bottom sheet on a phone, a
 * dialog on a tablet or computer. It shows:
 *   - the item previewed in one of the student's rooms (RoomPreview, drawn
 *     by the home scene's renderer), with a picker to try it in another room
 *     of the house;
 *   - for an object sold in several colours, a dot per colour: picking one
 *     shows that colour (its own price, copies and preview) without closing
 *     the sheet;
 *   - the price actually paid (dynamicPrice), the base price when it rose,
 *     how many the student owns and how many are already placed;
 *   - Buy, then "place it now" (in the previewed room, at the previewed spot)
 *     or "keep shopping". "Place it now" is also offered for a copy that was
 *     bought earlier and never placed.
 *
 * Buying and placing are done by the page (PageReserve) through `onBuy` and
 * `onPlace`: this component only presents them.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Sparkles, TrendingUp, Home, Check, Package, MapPin } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PRICE_STEP, dynamicPrice, isNewItem, defaultSpot } from '../../lib/houseCatalog';
import { moduleById } from '../../lib/house/houseModel';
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
 * @param {object}   props.labels         room id → displayed name
 * @param {string}   props.initialRoom    id of the room shown first in the preview
 * @param {object[]} [props.colours]      every colour of the object (variantsOf); one = no choice
 * @param {(itemId:string) => void} [props.onPickColour]  shows another colour
 * @param {(item:object) => boolean} props.onBuy   buys one copy; false if refused
 * @param {(moduleId:string, spot:object) => void} props.onPlace  places one copy
 * @param {() => void} props.onClose
 */
export default function ShopItemSheet({
  item, coins, owned, placed, house, labels, initialRoom, colours = [], onPickColour, onBuy, onPlace, onClose,
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const closeRef = useRef(null);
  const [roomId, setRoomId] = useState(initialRoom);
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
  const room = moduleById(house, roomId) || house.modules[0];
  const roomName = labels[room.id];
  const spot = defaultSpot(item);
  const AisleIcon = AISLE_ICONS[item.cat];
  const suits = item.rooms
    ? t('shop.suits', { rooms: item.rooms.map(k => t(`homeScene.kind.${k}`)).join(', ') })
    : t('shop.suitsAnywhere');

  function buy() {
    if (onBuy(item)) setBoughtId(item.id);
  }

  const placeButton = (
    <button type="button" className="bshop-cta" onClick={() => onPlace(room.id, spot)}>
      <Home size={17} strokeWidth={2.4} aria-hidden="true" />
      {t('shop.placeNow')}
    </button>
  );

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

        <RoomPreview module={room} item={item} spot={spot}
          label={`${t('shop.preview')} · ${roomName}`} alt={`${t('shop.preview')} : ${name}, ${roomName}`} />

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

        <div className="bshop-chips" role="group" aria-label={t('shop.roomPicker')}>
          {house.modules.map(m => (
            <button key={m.id} type="button" className="bshop-chip"
              aria-pressed={m.id === room.id} onClick={() => setRoomId(m.id)}>
              <MapPin size={13} strokeWidth={2.2} aria-hidden="true" />
              {labels[m.id]}
            </button>
          ))}
        </div>
        <p className="bshop-hint">{t('shop.previewHint')}</p>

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
              {owned > 0 ? t('shop.inRooms', { placed, owned }) : t('shop.notOwned')}
            </span>
            <span className="is-muted">{suits}</span>
          </div>
        </div>

        {justBought ? (
          <>
            <p className="bshop-success" role="status">
              <Check size={17} strokeWidth={2.6} aria-hidden="true" />{t('shop.bought')}
            </p>
            <div className="bshop-actions">
              {placeButton}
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
            {waiting > 0 && (
              <Button variant="secondary" size="lg" icon={Home} onClick={() => onPlace(room.id, spot)}
                style={{ minHeight: 48 }}>
                {t('shop.placeNow')}
              </Button>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
