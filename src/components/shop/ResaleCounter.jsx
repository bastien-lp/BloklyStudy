/**
 * ResaleCounter — "Panda rachète", the shop's sell mode (ShopTab).
 * ----------------------------------------------------------------------------
 * The student's own things laid out on the shop's wooden bookcases, as the
 * shop's items are (styles in ./shop.css, "Panda rachète"):
 *   - first the bookcase of today's wish (lib/resale): the aisle Panda pays
 *     three quarters for, lit and signed apart, even when it holds nothing;
 *   - then the rest of the stash, paid half;
 *   - then what is all placed in the house, dimmed: a tap only says to put
 *     a copy away first.
 * Each spot shows the picture, the copies that can be sold and the price paid
 * for one. A tap sells one copy (PageReserve does the writing; the shop's
 * keeper says how it went and offers to undo). The animals are never listed.
 * With nothing to sell at all, a short empty state leads back to the shop.
 */

import { Home, Package, Sparkles, Store, HandCoins, PawPrint } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { resalePrice } from '../../lib/resale';
import { CoinIcon } from '../GardenScene';
import { Button, EmptyState } from '../ui';
import { AISLE_ICONS, standHeight } from './aisles';

/**
 * @param {object}   props
 * @param {Array<{item: object, owned: number, sellable: number}>} props.stock  lib/resale resaleStock
 * @param {string}   props.wish        today's aisle (lib/resale wishAisle)
 * @param {boolean}  props.petsOwned   an animal lives at home (they are not bought back)
 * @param {string|null} props.busyId   the item whose sale is on its way
 * @param {(item: object, el: Element) => void} props.onSell
 * @param {(item: object) => void} props.onPlaced  a tap on an item whose copies are all placed
 * @param {() => void} props.onShop    back to buying
 */
export default function ResaleCounter({ stock, wish, petsOwned, busyId, onSell, onPlaced, onShop }) {
  const { t } = useTranslation();
  const byPrice = (a, b) => b.item.price - a.item.price;
  const wished = stock.filter(e => e.sellable > 0 && e.item.cat === wish).sort(byPrice);
  const rest = stock.filter(e => e.sellable > 0 && e.item.cat !== wish).sort(byPrice);
  const placed = stock.filter(e => e.sellable === 0).sort(byPrice);
  const WishIcon = AISLE_ICONS[wish] || Sparkles;

  const spot = entry => (
    <ResaleSpot key={entry.item.id} {...entry} wished={entry.item.cat === wish}
      busy={busyId === entry.item.id} onSell={onSell} onPlaced={onPlaced} />
  );

  return (
    <div className="bshop-resale">
      <div className="bshop-resale-head">
        <span className="bshop-service-kicker">
          <HandCoins size={12} strokeWidth={2.4} aria-hidden="true" /> {t('resale.kicker')}
        </span>
        <h3 className="bshop-pets-title">{t('resale.title')}</h3>
        <p className="bshop-pets-text">{t('resale.text')}</p>
      </div>

      {stock.length === 0 ? (
        <EmptyState icon={Package} title={t('resale.emptyTitle')} description={t('resale.emptyText')}
          action={<Button variant="secondary" icon={Store} onClick={onShop} style={{ minHeight: 44 }}>
            {t('resale.emptyAction')}
          </Button>} />
      ) : (
        <div className="bshop-aisles">
          <section className="bshop-case is-wish" aria-label={t('resale.wishSign', { aisle: t(`shopCats.${wish}`) })}>
            <h3 className="bshop-sign is-wish">
              <WishIcon size={13} strokeWidth={2.4} aria-hidden="true" />
              {t('resale.wishSign', { aisle: t(`shopCats.${wish}`) })}
              <span className="bshop-sign-share">{t('resale.wishShare')}</span>
            </h3>
            {wished.length > 0 ? (
              <ul className="bshop-shelf">{wished.map(spot)}</ul>
            ) : (
              <p className="bshop-case-empty">{t('resale.wishEmpty')}</p>
            )}
          </section>

          {rest.length > 0 && (
            <section className="bshop-case" aria-label={t('resale.stashSign')}>
              <h3 className="bshop-sign">
                <Package size={13} strokeWidth={2.4} aria-hidden="true" />
                {t('resale.stashSign')}
                <span className="bshop-sign-share">{t('resale.stashShare')}</span>
              </h3>
              <ul className="bshop-shelf">{rest.map(spot)}</ul>
            </section>
          )}

          {placed.length > 0 && (
            <section className="bshop-case is-placed" aria-label={t('resale.placedSign')}>
              <h3 className="bshop-sign">
                <Home size={13} strokeWidth={2.4} aria-hidden="true" />
                {t('resale.placedSign')}
              </h3>
              <p className="bshop-case-note">{t('resale.placedNote')}</p>
              <ul className="bshop-shelf">{placed.map(spot)}</ul>
            </section>
          )}
        </div>
      )}

      {petsOwned && (
        <p className="bshop-resale-note">
          <PawPrint size={14} strokeWidth={2.2} aria-hidden="true" /> {t('resale.petsNote')}
        </p>
      )}
    </div>
  );
}

/**
 * One of the student's things on Panda's shelf: its picture, how many copies
 * can be sold (or are placed) and what one copy is paid. The whole spot is
 * the button.
 */
function ResaleSpot({ item, owned, sellable, wished, busy, onSell, onPlaced }) {
  const { t, formatNumber } = useTranslation();
  const price = resalePrice(item, wished);
  const name = t(`shopItems.${item.id}`);
  const allPlaced = sellable === 0;

  function tap(e) {
    if (busy) return;
    if (allPlaced) onPlaced(item);
    else onSell(item, e.currentTarget);
  }

  return (
    <li>
      <button type="button" className={`bshop-item bshop-sale${wished ? ' is-wished' : ''}${busy ? ' is-busy' : ''}`}
        data-placed={String(allPlaced)} aria-busy={busy} onClick={tap}
        aria-label={allPlaced
          ? `${name} · ${t('resale.placedCopiesA11y', { count: owned })} · ${t('resale.placedNote')}`
          : `${t('resale.sellA11y', { name })} · ${t('shop.coins', { count: price })} · ${t('resale.copiesA11y', { count: sellable })}`}>
        <span className="bshop-stage">
          <span className="bshop-owned" aria-hidden="true">
            {allPlaced ? (
              <span className="bshop-pill"><Home size={10} strokeWidth={2.6} />{owned}</span>
            ) : (
              <span className="bshop-pill is-waiting"><Package size={10} strokeWidth={2.6} />{sellable}</span>
            )}
          </span>
          <img className="bshop-img" src={item.image} alt="" draggable={false} loading="lazy" decoding="async"
            style={{ '--k': standHeight(item) }} />
        </span>
        <span className="bshop-tag" aria-hidden="true">
          <span className="bshop-tag-name">{name}</span>
          <span className="bshop-tag-price is-sale">
            +{formatNumber(price)}
            <CoinIcon size={13} />
          </span>
        </span>
      </button>
    </li>
  );
}
