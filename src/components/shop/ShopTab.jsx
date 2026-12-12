/**
 * ShopTab — the Bamboutique, the Réserve's furniture shop.
 * ----------------------------------------------------------------------------
 * Drawn as a place rather than a grid of cards (styles in ./shop.css):
 *   - the storefront: the shopkeeper behind her counter, whose speech bubble
 *     welcomes, reacts to a purchase and says so when a search finds nothing;
 *   - right under it, while it waits, the developer's gift for the new
 *     house (2026-12-12): a card with one button that pays it, once;
 *   - then the shop's one service: the auto-harvest (the red
 *     panda who cuts the bamboo), bought once, in two steps;
 *   - the pet corner: the animals for sale, alive (PetSprite) on a strip of
 *     meadow, each with its paper tag; a tap opens its sheet. They have no
 *     shelf of their own while the shop is browsed unfiltered (their aisle,
 *     a search or a sort still lists them like the rest);
 *   - a compact toolbar: accent-insensitive search on the item names of the
 *     current language and a "Refine" button (with the number of refinements
 *     in use), then the aisles on one line that scrolls sideways. "Refine"
 *     unfolds the rest in one panel: the sort (by aisle, price up / down, new
 *     first, not owned first), the suggested kind of room, and combinable
 *     refinements (new, affordable, floor / wall / on furniture / ceiling);
 *   - wooden bookcases, one per aisle when sorted by aisle (a single one
 *     otherwise), each item standing on a plank with a paper price tag that
 *     shows the price actually paid (dynamicPrice), plus badges for "new",
 *     copies owned and copies still waiting to be placed;
 *   - the colours of one object (a catalogue `group`) share one spot on the
 *     shelf, under the group's name, with a dot per colour; the first colour
 *     the filters keep stands for the others;
 *   - tapping an item opens ShopItemSheet: preview in a room, choice of
 *     colour, buy (the copy goes to the student's stash of items; a garden
 *     object or tree to the garden's shed: aisle 'garden');
 *   - once the storefront has scrolled out of sight, a round button above
 *     the app's dock goes back to the top.
 *
 * Data stays in the page: `onBuy` (PageReserve) writes the account; this
 * component holds only view state (filters, sheet, keeper line).
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  Search, X, ArrowUpDown, Sparkles, Wallet, Home, Check, Package,
  TrendingUp, Store, PackageOpen, RotateCcw, SlidersHorizontal, PawPrint, ArrowUp, Gift,
} from 'lucide-react';
import { HARVESTER_ATLAS, PET_ATLASES } from '../../lib/house/pets';
import PetSprite from '../home/PetSprite';
import { useTranslation } from '../../i18n';
import { asset } from '../../lib/assets';
import {
  SHOP_CATALOG, SHOP_CATEGORIES, PLACEMENTS, HINT_KINDS,
  dynamicPrice, isNewItem, suitsRoom, variantsOf,
} from '../../lib/houseCatalog';
import { placedCounts, ownedCopies } from '../../lib/house/houseModel';
import { CoinIcon } from '../GardenScene';
import { Button, EmptyState } from '../ui';
import ShopItemSheet from './ShopItemSheet';
import { AISLE_ICONS, fold } from './aisles';
import './shop.css';

const SORTS = ['shelf', 'priceAsc', 'priceDesc', 'new', 'notOwned'];
const KEEPER_LINE_MS = 3500;
const POP_MS = 800;
/** The animals for sale, in the catalogue's order (the pet corner). */
const PETS = SHOP_CATALOG.filter(item => item.pet && PET_ATLASES[item.pet]);
/** How far an animal of the pet corner wanders either side, atlas pixels. */
const PET_ROAM = 30;

/** The nearest ancestor that scrolls (the app's main column), or the page. */
function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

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
 * @param {{owned: boolean, price: number, minutes: number, onBuy: () => 'bought'|'poor'}} [props.harvester]
 *   the auto-harvest, sold at the top of the shop
 * @param {{amount: number, busy: boolean, onClaim: () => Promise<boolean>}} [props.gift]
 *   the developer's gift, while it waits to be claimed (null once claimed)
 */
export default function ShopTab({ coins = 0, purchasedCounts = {}, house, onBuy, harvester = null, gift = null }) {
  const { t, lang } = useTranslation();
  const [query, setQuery] = useState('');
  const [aisle, setAisle] = useState('all');
  const [onlyNew, setOnlyNew] = useState(false);
  const [affordable, setAffordable] = useState(false);
  const [placement, setPlacement] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [sort, setSort] = useState('shelf');
  const [refineOpen, setRefineOpen] = useState(false);
  const refineId = useId();
  const aislesRef = useRef(null);
  const [openId, setOpenId] = useState(null);
  const [keeperLine, setKeeperLine] = useState(null);
  // An item bought in the sheet: it hops on its shelf when the sheet closes.
  const [pendingPop, setPendingPop] = useState(null);
  const [poppingId, setPoppingId] = useState(null);
  const lineTimer = useRef(null);
  const popTimer = useRef(null);
  useEffect(() => () => { clearTimeout(lineTimer.current); clearTimeout(popTimer.current); }, []);

  // Back to the top: offered once the storefront has scrolled away above.
  const reduced = !!useReducedMotion();
  const frontRef = useRef(null);
  const [farDown, setFarDown] = useState(false);
  useEffect(() => {
    const el = frontRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setFarDown(!e.isIntersecting && e.boundingClientRect.bottom < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  function backToTop() {
    scrollParent(frontRef.current)?.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  // The aisles are one line: with a mouse wheel, it scrolls sideways.
  useEffect(() => {
    const el = aislesRef.current;
    if (!el) return undefined;
    const onWheel = e => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Copies placed per item, every room together.
  const placedById = useMemo(() => placedCounts(house), [house]);

  // copies owned: a garden object counts its shed and the garden (ownedCopies)
  const ownedOf = id => ownedCopies(house, purchasedCounts, id);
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
    const line = price >= 300 ? t('garden.shopSayFancy')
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
  const filtered = !!(words.length || aisle !== 'all' || onlyNew || affordable || placement || roomFilter || sort !== 'shelf');
  // Unfiltered, the animals stand in their own corner, not on a shelf.
  const sorted = matches.filter(item => filtered || !item.pet).sort(compare);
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

  // What the "Refine" button holds that is not at its default.
  const refineCount = [sort !== 'shelf', !!roomFilter, onlyNew, affordable, !!placement].filter(Boolean).length;
  function resetFilters() {
    setQuery(''); setAisle('all'); setOnlyNew(false); setAffordable(false);
    setPlacement(''); setRoomFilter(''); setSort('shelf');
  }

  const hasNew = SHOP_CATALOG.some(isNewItem);
  const idleLine = matches.length === 0 ? t('shop.sayEmpty')
    : hasNew ? t('shop.welcomeNew') : t('shop.welcome');
  const line = keeperLine || idleLine;

  /** The room the sheet previews: one of the filtered kind, else of the item's kinds, else the first room. */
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
        <div ref={frontRef} className="bshop-front">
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

        {gift && (
          <GiftOffer {...gift} onClaimed={() => say(t('shop.giftThanks'))} />
        )}

        {harvester && (
          <HarvesterOffer {...harvester} coins={coins}
            onBought={() => say(t('shop.harvesterBought'))} onPoor={() => say(t('garden.shopSayPoor'))} />
        )}

        {PETS.length > 0 && (
          <PetCorner coins={coins} ownedOf={ownedOf} priceOf={priceOf} placedById={placedById}
            poppingId={poppingId} onOpen={setOpenId} />
        )}

        {/* Search and "Refine", the aisles, then the refinements when unfolded */}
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
            <button type="button" className="bshop-refine" aria-expanded={refineOpen} aria-controls={refineId}
              onClick={() => setRefineOpen(v => !v)}>
              <SlidersHorizontal size={16} strokeWidth={2.2} aria-hidden="true" />
              <span className="bshop-refine-label">{t('shop.filtersLabel')}</span>
              {refineCount > 0 && (
                <span className="bshop-refine-count">
                  <span aria-hidden="true">{refineCount}</span>
                  <span className="bshop-sr">{t('shop.refineActive', { count: refineCount })}</span>
                </span>
              )}
            </button>
          </div>

          <div ref={aislesRef} className="bshop-chips is-line" role="group" aria-label={t('shop.aislesLabel')}>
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

          {refineOpen && (
            <div id={refineId} className="bshop-panel" role="group" aria-label={t('shop.filtersLabel')}>
              <div className="bshop-panel-row">
                <label className="bshop-select is-sort">
                  <ArrowUpDown size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span className="bshop-sr">{t('shop.sortLabel')}</span>
                  <select value={sort} onChange={e => setSort(e.target.value)}>
                    {SORTS.map(s => <option key={s} value={s}>{t(`shop.sort_${s}`)}</option>)}
                  </select>
                </label>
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
              </div>
              <div className="bshop-panel-row">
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
          )}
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
                          price={priceOf(item)} coins={coins}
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
              house={house} previewRoom={firstRoomFor(openItem)}
              colours={variantsOf(openItem)} onPickColour={setOpenId}
              onBuy={handleBuy}
              onClose={closeSheet} />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {farDown && !openItem && (
            <motion.button key="top" type="button" className="bshop-top" onClick={backToTop}
              aria-label={t('shop.backToTop')} title={t('shop.backToTop')}
              initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .8 }}
              transition={{ duration: .16 }}>
              <ArrowUp size={20} strokeWidth={2.4} aria-hidden="true" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

/**
 * The pet corner: the animals for sale, alive on a strip of meadow (each
 * wanders a little, sits, naps — PetSprite), each with its paper tag, its
 * price and how many live at home. A tap opens its sheet. Sizes follow the
 * animals' real heights (a red panda stands taller than a cat).
 */
function PetCorner({ coins, ownedOf, priceOf, placedById, poppingId, onOpen }) {
  const { t, formatNumber } = useTranslation();
  const atHome = PETS.reduce((n, item) => n + ownedOf(item.id), 0);
  const titleId = useId();
  return (
    <section className="bshop-pets" aria-labelledby={titleId}>
      <div className="bshop-pets-head">
        <span className="bshop-service-kicker">
          <PawPrint size={12} strokeWidth={2.4} aria-hidden="true" /> {t('shop.petsKicker')}
        </span>
        <h3 id={titleId} className="bshop-pets-title">{t('shop.petsTitle')}</h3>
        <p className="bshop-pets-text">
          {t('shop.petsText')}
          {atHome > 0 && <> {t('shop.petsAtHome', { count: atHome })}</>}
        </p>
      </div>
      <ul className="bshop-meadow">
        {PETS.map(item => {
          const atlas = PET_ATLASES[item.pet];
          // a red panda (55 cm) at the corner's full height, the others a little smaller
          const size = .62 + .38 * Math.min(1, (item.h || 40) / 55);
          const owned = ownedOf(item.id);
          const price = priceOf(item);
          const name = t(`shopItems.${item.id}`);
          return (
            <li key={item.id}>
              <button type="button" className={`bshop-pet${poppingId === item.id ? ' is-bought' : ''}`}
                data-afford={String(coins >= price)} aria-haspopup="dialog" onClick={() => onOpen(item.id)}>
                <span className="bshop-pet-stage">
                  <span className="bshop-pet-feet">
                    <PetSprite pet={item.pet} k={`calc(var(--bshop-pet-px) * ${size / atlas.stand})`}
                      roam={[-PET_ROAM, PET_ROAM]} />
                  </span>
                  {owned > 0 && (
                    <span className="bshop-pill bshop-pet-owned" aria-hidden="true">
                      <Check size={10} strokeWidth={3} />{owned}
                    </span>
                  )}
                </span>
                <span className="bshop-tag bshop-pet-tag">
                  <span className="bshop-tag-name">{name}</span>
                  <span className="bshop-tag-price">
                    <span aria-hidden="true">{formatNumber(price)}</span>
                    <CoinIcon size={13} />
                    <span className="bshop-sr">{t('shop.coins', { count: price })}</span>
                  </span>
                  {owned > 0 && (
                    <span className="bshop-sr">{t('shop.ownedBadge', { owned, placed: placedById[item.id] || 0 })}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The developer's gift for the new house: what it is and one button that
 * claims it (PageReserve pays it once, by a transaction). The card leaves the
 * shop once it is claimed.
 */
function GiftOffer({ amount, busy, onClaim, onClaimed }) {
  const { t, formatNumber } = useTranslation();
  async function claim() {
    if (busy) return;
    if (await onClaim()) onClaimed();
  }
  return (
    <section className="bshop-service bshop-gift" aria-label={t('shop.giftKicker')}>
      <span className="bshop-gift-art" aria-hidden="true">
        <Gift size={28} strokeWidth={2} />
      </span>
      <div className="bshop-service-text">
        <span className="bshop-service-kicker">{t('shop.giftKicker')}</span>
        <h3 className="bshop-service-title">{t('shop.giftTitle', { coins: formatNumber(amount) })}</h3>
        <p className="bshop-service-body">{t('shop.giftText')}</p>
      </div>
      <div className="bshop-service-act">
        <button type="button" className="bshop-cta" onClick={claim} disabled={busy} aria-busy={busy}>
          {t('shop.giftClaim')} · <span aria-hidden="true">{formatNumber(amount)}</span>
          <CoinIcon size={16} />
          <span className="bshop-sr">{t('shop.coins', { count: amount })}</span>
        </button>
      </div>
    </section>
  );
}

/**
 * The auto-harvest: the red panda with its axe and its basket, what it does,
 * and its price — bought once, in two steps (the first tap arms the second).
 * Once bought, it says it is on.
 */
function HarvesterOffer({ owned, price, minutes, coins, onBuy, onBought, onPoor }) {
  const { t, formatNumber } = useTranslation();
  const [armed, setArmed] = useState(false);
  const canAfford = coins >= price;
  // frame 11 of the harvest sheet: basket on its back, axe in hand
  const frame = 11;
  const col = frame % HARVESTER_ATLAS.cols;
  const row = Math.floor(frame / HARVESTER_ATLAS.cols);
  function buy() {
    setArmed(false);
    if (onBuy() === 'poor') onPoor();
    else onBought();
  }
  return (
    <section className="bshop-service" aria-label={t('garden.harvesterName')}>
      <span className="bshop-service-art" role="img" aria-label={t('shop.harvesterAlt')}
        style={{
          backgroundImage: `url("${HARVESTER_ATLAS.src}")`,
          backgroundSize: `${HARVESTER_ATLAS.cols * 100}% ${HARVESTER_ATLAS.rows * 100}%`,
          backgroundPosition: `${(col / (HARVESTER_ATLAS.cols - 1)) * 100}% ${(row / (HARVESTER_ATLAS.rows - 1)) * 100}%`,
          aspectRatio: `${HARVESTER_ATLAS.cell[0]} / ${HARVESTER_ATLAS.cell[1]}`,
        }} />
      <div className="bshop-service-text">
        <span className="bshop-service-kicker">{t('shop.harvesterKicker')}</span>
        <h3 className="bshop-service-title">{t('garden.harvesterName')}</h3>
        <p className="bshop-service-body">{t('garden.harvesterText', { minutes })}</p>
      </div>
      <div className="bshop-service-act">
        {owned ? (
          <span className="bshop-service-on">
            <Check size={15} strokeWidth={2.6} aria-hidden="true" /> {t('garden.harvesterOn')}
          </span>
        ) : armed ? (
          <span className="bshop-service-confirm">
            <button type="button" className="bshop-service-cancel" onClick={() => setArmed(false)} aria-label={t('common.cancel')}>
              <X size={16} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <button type="button" className="bshop-cta" onClick={buy} disabled={!canAfford}>
              <Check size={16} strokeWidth={2.6} aria-hidden="true" />
              {t('homeScene.buyFor')} · <span aria-hidden="true">{formatNumber(price)}</span>
              <CoinIcon size={16} />
              <span className="bshop-sr">{t('shop.coins', { count: price })}</span>
            </button>
          </span>
        ) : (
          <button type="button" className="bshop-service-buy" onClick={() => setArmed(true)}
            title={canAfford ? undefined : t('garden.needCoins', { count: price - coins })}>
            <span aria-hidden="true">{formatNumber(price)}</span>
            <CoinIcon size={15} />
            <span className="bshop-sr">{t('garden.harvesterBuy')} · {t('shop.coins', { count: price })}</span>
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * One item standing on its shelf, with its price tag. The whole spot is the
 * button. `colours`: every colour of the object when it comes in several
 * (a dot each), else null.
 */
function ShelfItem({ item, name, colours, owned, placed, price, coins, popping, onOpen }) {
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
