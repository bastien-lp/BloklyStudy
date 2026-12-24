/**
 * ShelfItem — one item of the Bamboutique on its plank, with its price tag.
 * ----------------------------------------------------------------------------
 * Used by the bookcases (ShopTab) and by the window of the limited-time
 * collection (SeasonShelf). Styles in ./shop.css (.bshop-item, .bshop-tag).
 */

import { Check, Package, Sparkles, TrendingUp } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { isNewItem } from '../../lib/houseCatalog';
import { CoinIcon } from '../GardenScene';
import { standHeight } from './aisles';

/**
 * One item standing on its shelf, with its price tag. The whole spot is the
 * button. `colours`: every colour of the object when it comes in several
 * (a dot each), else null.
 */
export default function ShelfItem({ item, name, colours, owned, placed, price, coins, popping, onOpen }) {
  const { t } = useTranslation();
  const canAfford = coins >= price;
  const raised = price > item.price;
  const waiting = Math.max(0, owned - placed);

  return (
    <li>
      <button type="button" className={`bshop-item${popping ? ' is-bought' : ''}`}
        data-afford={String(canAfford)} aria-haspopup="dialog" onClick={onOpen}>
        <span className="bshop-stage">
          {isNewItem(item) && (
            <span className="bshop-new">
              <Sparkles size={10} strokeWidth={2.6} aria-hidden="true" />{t('shop.newBadge')}
            </span>
          )}
          {owned > 0 && (
            <span className="bshop-owned" title={t('shop.ownedBadge', { owned, placed })}>
              <span className="bshop-pill" aria-hidden="true">
                <Check size={10} strokeWidth={3} />{owned}
              </span>
              {waiting > 0 && (
                <span className="bshop-pill is-waiting" aria-hidden="true">
                  <Package size={10} strokeWidth={2.6} />{waiting}
                </span>
              )}
              <span className="bshop-sr">
                {t('shop.ownedBadge', { owned, placed })}
                {waiting > 0 ? ` · ${t('shop.waiting', { count: waiting })}` : ''}
              </span>
            </span>
          )}
          <img className="bshop-img" src={item.image} alt="" draggable={false} loading="lazy" decoding="async"
            style={{ '--k': standHeight(item) }} />
          {colours && (
            <span className="bshop-dots" aria-hidden="true">
              {colours.map(v => <span key={v.id} style={{ background: v.swatch }} />)}
            </span>
          )}
        </span>
        <span className="bshop-tag">
          <span className="bshop-tag-name">
            {name}
            {colours && <span className="bshop-sr"> · {t('shop.colourCount', { count: colours.length })}</span>}
          </span>
          <span className={`bshop-tag-price${raised ? ' is-raised' : ''}`}>
            {raised && <TrendingUp size={10} strokeWidth={2.6} aria-hidden="true" />}
            <span aria-hidden="true">{price}</span>
            <CoinIcon size={13} />
            <span className="bshop-sr">{t('shop.coins', { count: price })}</span>
          </span>
        </span>
      </button>
    </li>
  );
}
