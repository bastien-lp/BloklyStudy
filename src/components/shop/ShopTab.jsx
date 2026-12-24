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
 *   - before all of these, while one is open, the window of the limited-time
 *     collection (SeasonShelf, lib/seasons.js). Its items are not repeated on
 *     the bookcases while the shop is browsed unfiltered; a search, a sort or
 *     an aisle still lists them. Once it is over they leave the shop;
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
 *     the app's dock goes back to the top;
 *   - two signs on the counter switch between buying and selling: in the
 *     sell mode ("Panda rachète", ResaleCounter, lib/resale) the keeper says
 *     which aisle she wants today, and everything under the storefront is
 *     the student's own things, for sale. After a sale, a bar above the dock
 *     offers to undo it for a few seconds (in either mode).
 *
 * Data stays in the page: `onBuy` and `resale.onSell` (PageReserve) write
 * the account; this component holds only view state (mode, filters, sheet,
 * keeper line).
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  Search, X, ArrowUpDown, Sparkles, Wallet, Home, Check,
  Store, PackageOpen, RotateCcw, SlidersHorizontal, PawPrint, ArrowUp, Gift, HandCoins, ShoppingBag,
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
import { useSeason } from '../../lib/useSeason';
import { resaleStock, UNDO_MS } from '../../lib/resale';
import { useResaleWish } from '../../lib/useResaleWish';
import { CoinIcon } from '../GardenScene';
import { Button, EmptyState } from '../ui';
import ResaleCounter from './ResaleCounter';
import SeasonShelf from './SeasonShelf';
import ShelfItem from './ShelfItem';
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

/** The pets' corner's painted meadow (1920 x 400; its lawn starts at 47 % of its height). */
const MEADOW_SRC = asset('reserve/pets/meadow.webp');

/** The nearest ancestor that scrolls (the app's main column), or the page. */
function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

/**
 * @param {object}   props
 * @param {number}   props.coins
 * @param {object}   props.purchasedCounts  { [itemId]: copies bought }
 * @param {object}   props.house            the student's house (lib/house/houseModel)
 * @param {(item:object) => 'bought'|'poor'|'over'} props.onBuy  'over': its collection has closed
 * @param {{owned: boolean, price: number, minutes: number, onBuy: () => 'bought'|'poor'}} [props.harvester]
 *   the auto-harvest, sold at the top of the shop
 * @param {{amount: number, busy: boolean, onClaim: () => Promise<boolean>}} [props.gift]
 *   the developer's gift, while it waits to be claimed (null once claimed)
 * @param {{onSell: (item: object, el: Element) => Promise<{outcome: string, price?: number, wished?: boolean}>,
 *   sale: {key: number, itemId: string, price: number}|null, onUndo: () => Promise<string>}} [props.resale]
 *   "Panda rachète": sells one copy, the last sale while it can be undone, and its undo
 */
export default function ShopTab({ coins = 0, purchasedCounts = {}, house, onBuy, harvester = null, gift = null, resale = null }) {
  const { t, lang, formatNumber } = useTranslation();
  const [mode, setMode] = useState('buy');        // buy | sell
  const [busyId, setBusyId] = useState(null);     // the item whose sale is on its way
  const wish = useResaleWish();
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

  // The limited-time collection on sale, if any: { season, left }.
  const onNow = useSeason();
  const season = onNow?.season.id;

  // Copies placed per item, every room together.
  const placedById = useMemo(() => placedCounts(house), [house]);
  // What Panda could buy back (lib/resale), and whether an animal lives at home.
  const stock = useMemo(() => resaleStock(house, purchasedCounts), [house, purchasedCounts]);
  const petsOwned = PETS.some(item => (purchasedCounts[item.id] || 0) > 0);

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
    const outcome = onBuy(item);
    if (outcome !== 'bought') {
      // no longer for sale: its sheet closes on the keeper's explanation
      if (outcome === 'over') setOpenId(null);
      say(t(outcome === 'over' ? 'shopSeason.over' : 'garden.shopSayPoor'));
      return false;
    }
    const line = price >= 300 ? t('garden.shopSayFancy')
      : owned >= 2 ? t('garden.shopSayAgain')
      : t('garden.shopSayDone');
    setPendingPop({ id: item.id, line });
    return true;
  }

  /** Switches between buying and selling; the keeper's last line goes with the old mode. */
  function switchMode(next) {
    if (next === mode) return;
    setMode(next);
    setKeeperLine(null);
  }

  /** Sells one copy through the page; the keeper says how it went. */
  async function handleSell(item, el) {
    if (busyId || !resale) return;
    setBusyId(item.id);
    const { outcome, price, wished } = await resale.onSell(item, el);
    setBusyId(null);
    if (outcome === 'busy') return;
    if (outcome === 'sold') say(t(wished ? 'resale.sayWished' : 'resale.saySold', { count: price }));
    else say(t({ placed: 'resale.sayPlaced', none: 'resale.sayNone', unsellable: 'resale.sayUnsellable' }[outcome] || 'resale.sayFailed'));
  }

  async function handleUndo() {
    if (!resale) return;
    const outcome = await resale.onUndo();
    if (outcome === 'gone') return;
    say(t({ undone: 'resale.sayUndone', spent: 'resale.saySpent' }[outcome] || 'resale.sayFailed'));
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
  const forSale = SHOP_CATALOG.filter(item => !item.season || item.season === season);
  const matches = forSale.filter(item => {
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
  // Unfiltered, the animals stand in their own corner and the collection in
  // its window, not on a shelf.
  const sorted = matches.filter(item => filtered || !(item.pet || item.season)).sort(compare);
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
    : season ? t(`shopSeason.${season}Say`)
    : hasNew ? t('shop.welcomeNew') : t('shop.welcome');
  const sellLine = stock.length === 0 ? t('resale.sayEmpty')
    : stock.every(entry => entry.sellable === 0) ? t('resale.sayAllPlaced')
    : t(`resale.wish.${wish}`);
  const line = keeperLine || (mode === 'sell' ? sellLine : idleLine);
  const soldItem = resale?.sale ? SHOP_CATALOG.find(i => i.id === resale.sale.itemId) : null;

  /** The room the sheet previews: one of the filtered kind, else of the item's kinds, else the first room. */
  function firstRoomFor(item) {
    const closed = house.modules.filter(m => !m.terrace);
    const ofKind = kind => closed.find(m => m.kind === kind);
    const wanted = (roomFilter && ofKind(roomFilter)) || item.rooms?.map(ofKind).find(Boolean);
    return (wanted || closed[0] || house.modules[0]).id;
  }

  const openItem = openId ? SHOP_CATALOG.find(i => i.id === openId) : null;

  /** What a shelf spot shows of an object: copies owned and placed count all its colours. */
  function spotOf(item) {
    const colours = variantsOf(item);
    const sum = count => colours.reduce((n, v) => n + count(v.id), 0);
    return {
      item, name: shelfNameOf(item), colours: colours.length > 1 ? colours : null,
      owned: sum(ownedOf), placed: sum(id => placedById[id] || 0), price: priceOf(item), coins,
      popping: colours.some(v => v.id === poppingId), onOpen: () => setOpenId(item.id),
    };
  }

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
            {resale && (
              <div className="bshop-modes" role="group" aria-label={t('resale.modeLabel')}>
                <button type="button" className="bshop-mode" aria-pressed={mode === 'buy'} onClick={() => switchMode('buy')}>
                  <ShoppingBag size={15} strokeWidth={2.3} aria-hidden="true" />{t('resale.modeBuy')}
                </button>
                <button type="button" className="bshop-mode" aria-pressed={mode === 'sell'} onClick={() => switchMode('sell')}>
                  <HandCoins size={15} strokeWidth={2.3} aria-hidden="true" />{t('resale.modeSell')}
                </button>
              </div>
            )}
          </div>
        </div>

        {mode === 'sell' ? (
          <ResaleCounter stock={stock} wish={wish} petsOwned={petsOwned} busyId={busyId}
            onSell={handleSell} onPlaced={() => say(t('resale.sayPlaced'))} onShop={() => switchMode('buy')} />
        ) : (<>

        {onNow && (
          <SeasonShelf season={onNow.season} left={onNow.left}
            spots={forSale.filter((item, i, all) => item.season
              && (!item.group || all.findIndex(o => o.group === item.group) === i)).map(spotOf)} />
        )}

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
                    {group.items.map(item => <ShelfItem key={item.group || item.id} {...spotOf(item)} />)}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        </>)}

        <AnimatePresence>
          {openItem && mode === 'buy' && (
            <ShopItemSheet key={openItem.group || openItem.id} item={openItem} coins={coins}
              owned={ownedOf(openItem.id)} placed={placedById[openItem.id] || 0}
              house={house} previewRoom={firstRoomFor(openItem)}
              colours={variantsOf(openItem)} onPickColour={setOpenId}
              onBuy={handleBuy}
              onClose={closeSheet} />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {farDown && !openItem && !soldItem && (
            <motion.button key="top" type="button" className="bshop-top" onClick={backToTop}
              aria-label={t('shop.backToTop')} title={t('shop.backToTop')}
              initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .8 }}
              transition={{ duration: .16 }}>
              <ArrowUp size={20} strokeWidth={2.4} aria-hidden="true" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* The last sale, while it can be taken back */}
        <AnimatePresence>
          {soldItem && (
            <motion.div key={resale.sale.key} className="bshop-undo" role="status"
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
              transition={{ duration: .18 }} style={{ '--undo-ms': `${UNDO_MS}ms` }}>
              <img className="bshop-undo-img" src={soldItem.image} alt="" aria-hidden="true" />
              <span className="bshop-undo-text">
                <span className="bshop-undo-name">{t('resale.sold', { name: t(`shopItems.${soldItem.id}`) })}</span>
                <span className="bshop-undo-coins">
                  <span aria-hidden="true">+{formatNumber(resale.sale.price)}</span>
                  <CoinIcon size={13} />
                  <span className="bshop-sr">{t('shop.coins', { count: resale.sale.price })}</span>
                </span>
              </span>
              <button type="button" className="bshop-undo-btn" onClick={handleUndo}>
                <RotateCcw size={15} strokeWidth={2.4} aria-hidden="true" />{t('resale.undo')}
              </button>
              <span className="bshop-undo-time" aria-hidden="true" />
            </motion.div>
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
      <ul className="bshop-meadow" style={{ '--bshop-meadow-img': `url("${MEADOW_SRC}")` }}>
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
