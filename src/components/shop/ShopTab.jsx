/**
 * ShopTab — the Bamboutique, the Réserve's furniture shop.
 * ----------------------------------------------------------------------------
 * Drawn as a place rather than a grid of cards (styles in ./shop.css):
 *   - the storefront: the shopkeeper behind her counter, whose speech bubble
 *     welcomes, reacts to a purchase and says so when a search finds nothing;
 *   - a toolbar: accent-insensitive search on the item names of the current
 *     language, a sort (by aisle, price up / down, new first, not owned
 *     first), the aisles, and combinable refinements (new, affordable, floor /
 *     wall / on furniture, suggested kind of room);
 *   - wooden bookcases, one per aisle when sorted by aisle (a single one
 *     otherwise), each item standing on a plank with a paper price tag that
 *     shows the price actually paid (dynamicPrice), plus badges for "new",
 *     copies owned and copies still waiting to be placed;
 *   - the colours of one object (a catalogue `group`) share one spot on the
 *     shelf, under the group's name, with a dot per colour; the first colour
 *     the filters keep stands for the others;
 *   - tapping an item opens ShopItemSheet: preview in a room, choice of
 *     colour, buy, place now.
 *
 * Data stays in the page: `onBuy` and `onPlace` (PageReserve) write the
 * account; this component holds only view state (filters, sheet, keeper line).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Search, X, ArrowUpDown, Sparkles, Wallet, Home, Check, Package, Lock,
  TrendingUp, Store, PackageOpen, RotateCcw,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { asset } from '../../lib/assets';
import {
  SHOP_CATALOG, SHOP_CATEGORIES, PLACEMENTS, HINT_KINDS,
  dynamicPrice, isNewItem, suitsRoom, variantsOf,
} from '../../lib/houseCatalog';
import { placedCounts } from '../../lib/house/houseModel';
import { moduleLabels } from '../home/labels';
import { CoinIcon } from '../GardenScene';
import { Button, EmptyState } from '../ui';
import ShopItemSheet from './ShopItemSheet';
import { AISLE_ICONS, fold } from './aisles';
import './shop.css';

const SORTS = ['shelf', 'priceAsc', 'priceDesc', 'new', 'notOwned'];
const KEEPER_LINE_MS = 3500;
const POP_MS = 800;

/**
 * How tall an item stands on its shelf (share of the shelf's height), from its
 * real height: a mug half the shelf, a fridge almost all of it (log scale, so
 * a small thing is still seen).
 */
const standHeight = item => {
  const t = Math.log((item.h || 80) / 10) / Math.log(20);
  return .5 + .42 * Math.min(1, Math.max(0, t));
};

/**
 * @param {object}   props
 * @param {number}   props.coins
 * @param {object}   props.purchasedCounts  { [itemId]: copies bought }
 * @param {object}   props.house            the student's house (lib/house/houseModel)
 * @param {(item:object) => 'bought'|'poor'} props.onBuy
 * @param {(itemId:string, moduleId:string, spot:object) => void} props.onPlace
 */
export default function ShopTab({ coins = 0, purchasedCounts = {}, house, onBuy, onPlace }) {
  const { t, lang } = useTranslation();
  const [query, setQuery] = useState('');
  const [aisle, setAisle] = useState('all');
  const [onlyNew, setOnlyNew] = useState(false);
  const [affordable, setAffordable] = useState(false);
  const [placement, setPlacement] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [sort, setSort] = useState('shelf');
  const [openId, setOpenId] = useState(null);
  const [keeperLine, setKeeperLine] = useState(null);
  // An item bought in the sheet: it hops on its shelf when the sheet closes.
  const [pendingPop, setPendingPop] = useState(null);
  const [poppingId, setPoppingId] = useState(null);
  const lineTimer = useRef(null);
  const popTimer = useRef(null);
  useEffect(() => () => { clearTimeout(lineTimer.current); clearTimeout(popTimer.current); }, []);

  // The kinds of room the house has, for the "made for a room you don't have yet" hint.
  const kinds = useMemo(() => new Set(house.modules.map(m => m.kind)), [house]);
  const labels = useMemo(() => moduleLabels(house, t), [house, t]);
  // Copies placed per item, every room together.
  const placedById = useMemo(() => placedCounts(house), [house]);

  const ownedOf = id => purchasedCounts[id] || 0;
  const priceOf = item => dynamicPrice(item, ownedOf(item.id));
  const nameOf = item => t(`shopItems.${item.id}`);
  /** A shelf spot's name: the group's for an object sold in several colours. */
  const shelfNameOf = item => (item.group ? t(`shopGroups.${item.group}`) : nameOf(item));

  function say(line) {
    setKeeperLine(line);
    clearTimeout(lineTimer.current);
    lineTimer.current = setTimeout(() => setKeeperLine(null), KEEPER_LINE_MS);
  }

  /** Buys one copy through the page; picks the keeper's line. True when bought. */
  function handleBuy(item) {
    const owned = ownedOf(item.id);
    const price = priceOf(item);
    if (onBuy(item) === 'poor') {
      say(t('garden.shopSayPoor'));
      return false;
    }
    const line = price >= 120 ? t('garden.shopSayFancy')
      : owned >= 2 ? t('garden.shopSayAgain')
      : t('garden.shopSayDone');
    setPendingPop({ id: item.id, line });
    return true;
  }

  function closeSheet() {
    setOpenId(null);
    if (pendingPop) {
      say(pendingPop.line);
      setPoppingId(pendingPop.id);
      clearTimeout(popTimer.current);
      popTimer.current = setTimeout(() => setPoppingId(null), POP_MS);
      setPendingPop(null);
    }
  }

  // ── Filtering and sorting ────────────────────────────────────────────────
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = SHOP_CATALOG.filter(item => {
    if (aisle !== 'all' && item.cat !== aisle) return false;
    if (onlyNew && !isNewItem(item)) return false;
    if (affordable && priceOf(item) > coins) return false;
    if (placement && item.type !== placement) return false;
    if (roomFilter && !suitsRoom(item, roomFilter)) return false;
    if (!words.length) return true;
    const haystack = fold(`${nameOf(item)} ${shelfNameOf(item)} ${t(`shopCats.${item.cat}`)}`);
    return words.every(w => haystack.includes(w));
  });

  const byPrice = (a, b) => priceOf(a) - priceOf(b);
  const newFirst = (a, b) => Number(isNewItem(b)) - Number(isNewItem(a));
  const compare = {
    shelf: (a, b) => newFirst(a, b) || byPrice(a, b),
    priceAsc: byPrice,
    priceDesc: (a, b) => byPrice(b, a),
    new: (a, b) => newFirst(a, b) || byPrice(a, b),
    notOwned: (a, b) => Number(ownedOf(a.id) > 0) - Number(ownedOf(b.id) > 0) || byPrice(a, b),
  }[sort];
  const sorted = [...matches].sort(compare);
  // One shelf spot per object: its first colour kept by the filters stands for the others.
  const taken = new Set();
  const entries = sorted.filter(item => {
    if (!item.group) return true;
    if (taken.has(item.group)) return false;
    taken.add(item.group);
    return true;
  });
  const groups = sort === 'shelf'
    ? SHOP_CATEGORIES.map(cat => ({ cat, items: entries.filter(i => i.cat === cat) })).filter(g => g.items.length)
    : [{ cat: null, items: entries }];

  const filtered = !!(words.length || aisle !== 'all' || onlyNew || affordable || placement || roomFilter);
  function resetFilters() {
    setQuery(''); setAisle('all'); setOnlyNew(false); setAffordable(false);
    setPlacement(''); setRoomFilter('');
  }

  const hasNew = SHOP_CATALOG.some(isNewItem);
  const idleLine = matches.length === 0 ? t('shop.sayEmpty')
    : hasNew ? t('shop.welcomeNew') : t('shop.welcome');
  const line = keeperLine || idleLine;

  /** The room the sheet previews first: one of the filtered kind, else of the item's kinds, else the first room. */
  function firstRoomFor(item) {
    const closed = house.modules.filter(m => !m.terrace);
    const ofKind = kind => closed.find(m => m.kind === kind);
    const wanted = (roomFilter && ofKind(roomFilter)) || item.rooms?.map(ofKind).find(Boolean);
    return (wanted || closed[0] || house.modules[0]).id;
  }

  const openItem = openId ? SHOP_CATALOG.find(i => i.id === openId) : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="bshop" lang={lang}>

        {/* The storefront */}
        <div className="bshop-front">
          <div className="bshop-keeper">
            <img src={asset('soso/bamboutiqueSF.png')} alt={t('shop.keeperAlt')} />
          </div>
          <div className="bshop-front-text">
            <h2 className="bshop-title">
              <Store size={17} strokeWidth={2.2} color="var(--text-muted)" aria-hidden="true" />
              {t('shop.title')}
            </h2>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={line} className="bshop-bubble" aria-live="polite"
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                transition={{ duration: .2 }}>
                <span>{line}</span>
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* Search, sort, aisles, refinements */}
        <div className="bshop-tools">
          <div className="bshop-row">
            <div className="bshop-search">
              <Search size={17} strokeWidth={2.2} aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                placeholder={t('shop.searchPlaceholder')} aria-label={t('shop.searchLabel')}
                enterKeyHint="search" autoComplete="off" />
              {query && (
                <button type="button" className="bshop-clear" onClick={() => setQuery('')}
                  aria-label={t('shop.clearSearch')}>
                  <X size={17} strokeWidth={2.4} />
                </button>
              )}
            </div>
            <label className="bshop-select is-sort">
              <ArrowUpDown size={15} strokeWidth={2.2} aria-hidden="true" />
              <span className="bshop-sr">{t('shop.sortLabel')}</span>
              <select value={sort} onChange={e => setSort(e.target.value)}>
                {SORTS.map(s => <option key={s} value={s}>{t(`shop.sort_${s}`)}</option>)}
              </select>
            </label>
          </div>

          <div className="bshop-chips" role="group" aria-label={t('shop.aislesLabel')}>
            {['all', ...SHOP_CATEGORIES].map(cat => {
              const Icon = AISLE_ICONS[cat];
              return (
                <button key={cat} type="button" className="bshop-chip" aria-pressed={aisle === cat}
                  onClick={() => setAisle(cat)}>
                  <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                  {t(`shopCats.${cat}`)}
                </button>
              );
            })}
          </div>

          <div className="bshop-chips" role="group" aria-label={t('shop.filtersLabel')}>
            <label className="bshop-select">
              <Home size={15} strokeWidth={2.2} aria-hidden="true" />
              <span className="bshop-sr">{t('shop.roomFilterLabel')}</span>
              <select value={roomFilter} onChange={e => setRoomFilter(e.target.value)}>
                <option value="">{t('shop.roomAny')}</option>
                {HINT_KINDS.map(k => (
                  <option key={k} value={k}>{t(`homeScene.kind.${k}`)}</option>
                ))}
              </select>
            </label>
            {hasNew && (
              <button type="button" className="bshop-chip" aria-pressed={onlyNew} onClick={() => setOnlyNew(v => !v)}>
                <Sparkles size={15} strokeWidth={2.2} aria-hidden="true" />{t('shop.onlyNew')}
              </button>
            )}
            <button type="button" className="bshop-chip" aria-pressed={affordable} onClick={() => setAffordable(v => !v)}>
              <Wallet size={15} strokeWidth={2.2} aria-hidden="true" />{t('shop.affordable')}
            </button>
            <span className="bshop-sep" aria-hidden="true" />
            {PLACEMENTS.map(p => (
              <button key={p} type="button" className="bshop-chip" aria-pressed={placement === p}
                onClick={() => setPlacement(v => (v === p ? '' : p))}>
                {t(`shop.place_${p}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="bshop-results">
          <span aria-live="polite">{t('shop.results', { count: entries.length })}</span>
          {filtered && (
            <button type="button" className="bshop-link" onClick={resetFilters}>{t('shop.reset')}</button>
          )}
        </div>

        {/* The bookcases */}
        {matches.length === 0 ? (
          <EmptyState icon={PackageOpen}
            action={<Button variant="secondary" icon={RotateCcw} onClick={resetFilters}
              style={{ minHeight: 44 }}>{t('shop.reset')}</Button>} />
        ) : (
          <div className="bshop-aisles">
            {groups.map(group => {
              const Icon = group.cat ? AISLE_ICONS[group.cat] : ArrowUpDown;
              return (
                <section key={group.cat || 'results'} className="bshop-case"
                  aria-label={group.cat ? t(`shopCats.${group.cat}`) : t('shop.resultsTitle')}>
                  <h3 className="bshop-sign">
                    <Icon size={13} strokeWidth={2.4} aria-hidden="true" />
                    {group.cat ? t(`shopCats.${group.cat}`) : t('shop.resultsTitle')}
                    <span className="bshop-sign-count">{group.items.length}</span>
                  </h3>
                  <ul className="bshop-shelf">
                    {group.items.map(item => {
                      // Copies owned and placed count every colour of the object.
                      const colours = variantsOf(item);
                      const sum = count => colours.reduce((n, v) => n + count(v.id), 0);
                      return (
                        <ShelfItem key={item.group || item.id} item={item} name={shelfNameOf(item)}
                          colours={colours.length > 1 ? colours : null}
                          owned={sum(ownedOf)} placed={sum(id => placedById[id] || 0)}
                          price={priceOf(item)} coins={coins} kinds={kinds}
                          popping={colours.some(v => v.id === poppingId)} onOpen={() => setOpenId(item.id)} />
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        <AnimatePresence>
          {openItem && (
            <ShopItemSheet key={openItem.group || openItem.id} item={openItem} coins={coins}
              owned={ownedOf(openItem.id)} placed={placedById[openItem.id] || 0}
              house={house} labels={labels} initialRoom={firstRoomFor(openItem)}
              colours={variantsOf(openItem)} onPickColour={setOpenId}
              onBuy={handleBuy}
              onPlace={(moduleId, spot) => onPlace(openItem.id, moduleId, spot)}
              onClose={closeSheet} />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/**
 * One item standing on its shelf, with its price tag. The whole spot is the
 * button. `colours`: every colour of the object when it comes in several
 * (a dot each), else null.
 */
function ShelfItem({ item, name, colours, owned, placed, price, coins, kinds, popping, onOpen }) {
  const { t } = useTranslation();
  const canAfford = coins >= price;
  const raised = price > item.price;
  const waiting = Math.max(0, owned - placed);
  // Made for kinds of room the house does not have yet (the bathtub before a bathroom).
  const lockedRoom = !!item.rooms && !item.rooms.some(k => kinds.has(k));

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
          <img className="bshop-img" src={item.image} alt="" draggable={false} loading="lazy"
            style={{ '--k': standHeight(item) }} />
          {colours && (
            <span className="bshop-dots" aria-hidden="true">
              {colours.map(v => <span key={v.id} style={{ background: v.swatch }} />)}
            </span>
          )}
        </span>
        <span className="bshop-tag">
          <span className="bshop-tag-name">
            {lockedRoom && <Lock size={9} strokeWidth={2.8} aria-hidden="true" />}
            {name}
            {colours && <span className="bshop-sr"> · {t('shop.colourCount', { count: colours.length })}</span>}
            {lockedRoom && <span className="bshop-sr"> · {t('shop.lockedHint')}</span>}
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
