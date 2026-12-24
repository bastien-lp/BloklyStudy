/**
 * resale — "Panda rachète": what the shop pays back for a piece of furniture.
 * --------------------------------------------------------------------------
 * Pure: no React, no Firestore. PageReserve applies the plans below inside a
 * transaction, ShopTab (components/shop/ResaleCounter) shows the prices.
 *
 * PRICE. Half the item's base catalogue price (`item.price`), rounded down;
 * never the price that rises with each copy owned (dynamicPrice). The aisle
 * Panda wants today (the "wish") is paid three quarters. Either way the
 * price stays strictly below the lowest price the shop could ask for the
 * item now (lowestBuyPrice), so buying and selling back can never make coins.
 *
 * THE WISH. One aisle a day, the same for every player: it comes from the date
 * in Europe/Brussels only (no server, no read). The aisles take turns in a
 * shuffled order, each once per round, and never twice in a row, even from
 * one round to the next. Only aisles holding something sellable take part.
 *
 * WHAT CAN BE SOLD. Copies owned and not placed: the student's stash
 * (`purchasedCounts` minus the copies placed in a room or outdoors), or, for
 * a garden object or tree, the garden's shed (`house.garden.stock`). Never:
 *   - the animals (`pet`): they live in the house, they are not furniture;
 *   - an item that costs nothing (`price` 0) or is marked `resale: false`
 *     (none today: presents and rewards give coins, never furniture; an item
 *     given away or earned by a feat must carry `resale: false`);
 *   - the furniture retired from the shop (RETIRED_PRICES): it was refunded
 *     once already and the catalogue no longer knows it;
 *   - the auto-harvest: a service, not an item of the catalogue.
 *
 * COINS. A sale writes only the balance (`coins`) and the copies, in one
 * transaction. Nothing counts coins earned, so a sale gives no XP and moves no
 * ranking, quest or badge.
 */

import { SHOP_CATALOG, SHOP_CATEGORIES, dynamicPrice } from './houseCatalog';
import { isShedKind, placedCounts, readHouse } from './house/houseModel';

/** Share of the base price Panda pays. */
export const RESALE_SHARE = 0.5;
/** Share paid for the aisle Panda wants today. */
export const WISH_SHARE = 0.75;
/** The wish follows the day in this time zone, the same for every player. */
export const RESALE_TIME_ZONE = 'Europe/Brussels';
/** How long a sale can be taken back. */
export const UNDO_MS = 6000;

/** Whether Panda buys this catalogue item back at all (see the header). */
export function isSellable(item) {
  return !!item && !item.pet && item.price > 0 && item.resale !== false;
}

/**
 * The lowest price the shop could ask for the item now: its price with no copy
 * owned. The shop has no sales or discounts; if one is ever added, it must be
 * taken into account here, so the resale stays below it.
 */
export const lowestBuyPrice = item => dynamicPrice(item, 0);

/** Coins Panda pays for one copy: half the base price, three quarters when wished. */
export function resalePrice(item, wished = false) {
  const share = wished ? WISH_SHARE : RESALE_SHARE;
  return Math.max(0, Math.min(Math.floor(item.price * share), lowestBuyPrice(item) - 1));
}

/* ── The wish of the day ─────────────────────────────────────────────────── */

/** The aisles that can be wished: each holds at least one sellable item. */
export const WISH_AISLES = SHOP_CATEGORIES.filter(cat => SHOP_CATALOG.some(i => i.cat === cat && isSellable(i)));

const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: RESALE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

/** The date in Brussels, as "YYYY-MM-DD". */
export function resaleDay(now = new Date()) {
  const p = Object.fromEntries(DAY_FORMAT.formatToParts(now).map(part => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Days since 1970-01-01 of a "YYYY-MM-DD" date. */
function dayNumber(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** A small seeded random generator (mulberry32): the same seed, the same draws. */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Round `round` shuffled: every aisle once, in an order that depends on the round only. */
function shuffled(round) {
  const order = WISH_AISLES.map((_, i) => i);
  const random = seededRandom(Math.imul(round + 1, 0x9E3779B1) ^ 0x5EED);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * The order of the aisles during round `round`. A round never starts with the
 * aisle the previous one ended on: its first two days are swapped then, which
 * leaves its own last day as shuffled, so the next round can check it alone.
 */
function roundOrder(round) {
  const order = shuffled(round);
  const previousLast = shuffled(round - 1).at(-1);
  if (order.length > 2 && order[0] === previousLast) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

/** The aisle Panda wants on a "YYYY-MM-DD" day (Brussels). */
export function wishOn(day) {
  const n = dayNumber(day);
  const size = WISH_AISLES.length;
  const round = Math.floor(n / size);
  return WISH_AISLES[roundOrder(round)[n - round * size]];
}

/** The aisle Panda wants today. */
export const wishAisle = (now = new Date()) => wishOn(resaleDay(now));

/* ── What a student can sell ─────────────────────────────────────────────── */

/** Copies of an item that can be sold now: the stash's, or the shed's for a garden object. */
export function sellableCopies(house, purchasedCounts, item, placed = placedCounts(house)) {
  if (isShedKind(item.id)) return Math.max(0, house.garden.stock[item.id] || 0);
  return Math.max(0, (Math.round(Number(purchasedCounts?.[item.id]) || 0)) - (placed[item.id] || 0));
}

/**
 * Everything a student owns that Panda could buy, in catalogue order:
 * { item, sellable, owned } (owned: every copy, placed ones included).
 */
export function resaleStock(house, purchasedCounts) {
  const placed = placedCounts(house);
  const owned = item => (isShedKind(item.id)
    ? (house.garden.stock[item.id] || 0) + (placed[item.id] || 0)
    : Math.max(0, Math.round(Number(purchasedCounts?.[item.id]) || 0)));
  return SHOP_CATALOG
    .filter(isSellable)
    .map(item => ({ item, owned: owned(item), sellable: sellableCopies(house, purchasedCounts, item, placed) }))
    .filter(entry => entry.owned > 0);
}

/* ── The writes (applied by a transaction in PageReserve) ────────────────── */

/**
 * The update that sells one copy of `item` for `price`, judged on the reserve
 * document as it stands: { patch, shed, coins, copies } (the balance and the
 * copies left in the stash or the shed once written) or { error } —
 *   'unsellable'  Panda does not buy this item;
 *   'placed'      every copy is placed (put one away first);
 *   'none'        no copy left.
 * The patch only lowers a count that is at least 1, so it can never go negative.
 */
export function planSale(data, item, price) {
  if (!isSellable(item)) return { error: 'unsellable' };
  const { house } = readHouse(data);
  const coins = (Number(data.coins) || 0) + price;
  if (isShedKind(item.id)) {
    const stock = house.garden.stock[item.id] || 0;
    if (stock < 1 || !data.house) {
      return { error: house.garden.items.some(it => it.kind === item.id) ? 'placed' : 'none' };
    }
    return { shed: true, coins, copies: stock - 1, patch: { coins, [`house.garden.stock.${item.id}`]: stock - 1 } };
  }
  const bought = Math.max(0, Math.round(Number(data.purchasedCounts?.[item.id]) || 0));
  if (bought < 1) return { error: 'none' };
  if (bought - (placedCounts(house)[item.id] || 0) < 1) return { error: 'placed' };
  return { shed: false, coins, copies: bought - 1, patch: { coins, [`purchasedCounts.${item.id}`]: bought - 1 } };
}

/**
 * The update that takes a sale back: the copy returns, exactly the coins paid
 * leave. { patch, coins, copies } (as planSale) or { error: 'spent' } when the
 * balance no longer holds them.
 * @param {{ itemId: string, price: number, shed: boolean }} sale
 */
export function planUndo(data, sale) {
  const balance = Number(data.coins) || 0;
  if (balance < sale.price) return { error: 'spent' };
  const coins = balance - sale.price;
  if (sale.shed) {
    const copies = (readHouse(data).house.garden.stock[sale.itemId] || 0) + 1;
    return { shed: true, coins, copies, patch: { coins, [`house.garden.stock.${sale.itemId}`]: copies } };
  }
  const copies = Math.max(0, Math.round(Number(data.purchasedCounts?.[sale.itemId]) || 0)) + 1;
  return { shed: false, coins, copies, patch: { coins, [`purchasedCounts.${sale.itemId}`]: copies } };
}
