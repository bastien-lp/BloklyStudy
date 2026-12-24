/**
 * PageReserve — the Réserve: the home scene and the shop.
 * ----------------------------------------------------------------------------
 * Two tabs over one Firestore document, `users/{uid}/data/reserve`:
 *   - Home (components/home/HomeView): the modular house drawn in code and
 *     its garden with the single bamboo, in one scene — decorate the rooms,
 *     arrange them, build more, cut the bamboo for coins;
 *   - Shop (components/shop/ShopTab): the Bamboutique, where coins buy
 *     furniture (`purchasedCounts`), previewed in a room; a copy bought waits
 *     in the student's stash until it is placed from a room.
 *
 * This page owns the data and every write to it; the components only present
 * it and call back. Its data model and migrations are in docs/house-system.md:
 *   - `house` is read through readHouse (lib/house/houseModel.js): an account
 *     that still has the old `rooms` gets them as modules, once;
 *   - `bamboo` is read through readGarden (lib/bambooGarden.js): the old
 *     three-plot grove becomes one bamboo, the plots bought are refunded once
 *     and a short note (`gardenNote`) explains it.
 *   - the furniture taken out of the shop (RETIRED_PRICES) is paid back
 *     once, at the price it cost (retiredRefundCoins); `retiredRefund`
 *     ({ v, coins, seen }) records it and shows a short note;
 *   - the garden options taken out of the toolbars or made free
 *     (REFUNDED_LOOKS: the two grounds drawn in code, the valley horizon)
 *     are paid back once: their keys leave
 *     `house.unlocks` in the same write, so nothing else needs storing; the
 *     device that wrote it shows a note (`lookRefund`, this visit only);
 *   - every house is reset once to the smallest one (houseModel.js RESET,
 *     2026-12-12): `relaunch.reset` records it.
 * These conversions are written by one transaction (migrateReserve), so they
 * happen exactly once even with several devices open; the old fields stay
 * in place as history.
 *
 * A cut is played by the red panda (HarvestPanda): it walks in, strikes —
 * then the bamboo falls (BambooStalk) and coins fly to the counter
 * (CoinFlight), which counts up — and leaves with its basket. Until the
 * strike, the stalk is drawn as it was before the cut. Cuts made by the
 * auto-harvest during a session (`bamboo.autoCut`) are played the same way
 * the next time the home scene is shown, then cleared. With reduced motion
 * there is no panda: the bamboo falls at once.
 *
 * The relaunch of the house (2026-12-12) adds two one-time things, recorded
 * in `relaunch` ({ v, reset, gift, seen }, each written by itself with a
 * merge): the welcome message shown the first time the Home tab opens
 * (HouseWelcome, `seen`; its contact button leads to the About page's
 * contact form), and the developer's gift of RELAUNCH_GIFT coins, claimed at
 * the top of the shop (`gift`, paid by a transaction, so once).
 * Presents an administrator sends to one account wait in front of the house
 * (`gifts`, lib/houseGifts, components/home/HouseGift), and so do the
 * season gifts left for everyone for a few days (`seasonGifts`,
 * lib/seasonGifts), shown first.
 *
 * The shop sells the garden's objects and trees too: a copy bought goes to
 * the garden's shed (`house.garden.stock`, as before), every other item to
 * `purchasedCounts`. The auto-harvest is sold at the top of the shop.
 *
 * "Panda rachète" (lib/resale): the shop also buys back a copy that is not
 * placed. One transaction lowers the copies and pays the coins, judged on the
 * document as it stands on the server, so a double click or a second device
 * can never sell a copy twice nor make a count negative. For UNDO_MS the
 * sale can be taken back (`sale`, this visit only): the copy returns and
 * exactly the coins paid leave, unless they were spent. Any other purchase or
 * sale closes that chance. No new field: only `coins` and the copies move.
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from 'motion/react';
import { Home, Store } from 'lucide-react';
import { doc, onSnapshot, setDoc, updateDoc, runTransaction } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError } from '../lib/notify';
import { clearPageIntent, peekPageIntent } from '../lib/pageIntent';
import { isOnSale } from '../lib/seasons';
import { dynamicPrice, retiredRefundCoins } from '../lib/houseCatalog';
import { SCENE } from '../lib/gardenPalette';
import { CoinIcon } from '../components/GardenScene';
import HomeView from '../components/home/HomeView';
import { CoinCounter, CoinFlight } from '../components/home/CoinFlight';
import ShopTab from '../components/shop/ShopTab';
import {
  readGarden, writeGarden, settleGardenMigration, afterCut, cutValue, gardenState, contributions,
  gardenRules, hasHarvester, HARVESTER_ID, SEGMENTS,
} from '../lib/bambooGarden';
import { readHouse, writeHouse, addToShed, ownedCopies } from '../lib/house/houseModel';
import { refundedLookCoins, RELAUNCH_GIFT } from '../lib/house/housePrices';
import { readGifts } from '../lib/houseGifts';
import { waitingSeasonGifts, useSeasonGiftClock } from '../lib/seasonGifts';
import HouseGift from '../components/home/HouseGift';
import HouseWelcome from '../components/home/HouseWelcome';
import { openAboutContact } from '../lib/aboutIntent';
import { requestTodoPanel } from '../lib/todoPanel';
import { questState, openDay, claimQuest, openGift, swapQuest } from '../lib/dailyQuests';
import DailyQuests from '../components/DailyQuests';
import { useAppConfig } from '../lib/appConfig';
import { isEnabled } from '../lib/features';
import { PAGE_MAX_W } from '../components/ui/scale';
import { syncMyBamboo, useMyBamboo } from '../lib/bamboo';
import { planSale, planUndo, resalePrice, wishAisle, UNDO_MS } from '../lib/resale';
// the scene's chrome and this page's header share one stylesheet
import '../components/home/home.css';

/** The top segment's growth (0…1), as the bamboo draws it. */
function topFraction(state) {
  if (state.segments <= 0) return 0;
  return Math.max(0, Math.min(1, state.pct * SEGMENTS - (state.segments - 1)));
}

/** How long a harvest may wait for the scene before it is let go (the tab was left, say). */
const HARVEST_MAX_MS = 15000;

/** A second tap on "sell" this soon after the first is a double click, not a second sale. */
const SALE_GAP_MS = 700;

/** The reserve as it stands once a sale or its undo is written (see lib/resale planSale). */
function withResale(r, itemId, plan) {
  if (!plan.shed) return { ...r, coins: plan.coins, purchasedCounts: { ...r.purchasedCounts, [itemId]: plan.copies } };
  const garden = { ...r.house.garden, stock: { ...r.house.garden.stock, [itemId]: plan.copies } };
  return { ...r, coins: plan.coins, house: { ...r.house, garden } };
}

/** The refund of retired furniture this document still has to receive, or null (see the header). */
function pendingRefund(d) {
  if (d.retiredRefund) return null;
  const coins = retiredRefundCoins(d.purchasedCounts || {});
  return coins > 0 ? { v: 1, coins, seen: false } : null;
}

/** The option keys stored in the document, as they are (retired ones included). */
const storedUnlocks = d => (Array.isArray(d.house?.unlocks) ? d.house.unlocks : []);

/** Everything the page shows, from the document (or an empty account). */
function readReserve(d = {}, rules) {
  const garden = readGarden(d, rules);
  const { house } = readHouse(d);
  return {
    coins: d.coins || 0,
    bamboo: writeGarden(garden),
    house,
    gardenNote: d.gardenNote || null,
    retiredRefund: d.retiredRefund || null,
    relaunch: d.relaunch || null,
    gifts: readGifts(d),
    seasonGifts: d.seasonGifts || {},
    purchasedCounts: d.purchasedCounts || {},
    quests: d.quests || null,
    studyTime: d.studyTime || {},
    harvested: d.harvested || {},
  };
}

export default function PageReserve({ user, prefs, onNavigate }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('home');
  const reduced = !!useReducedMotion();
  const [subjects, setSubjects] = useState([]);
  const [main, setMain] = useState(null);      // the whole main document (quests)
  const [questBusy, setQuestBusy] = useState(false);
  // The day of the quests is frozen when the page opens, so the list shown and
  // the claim that pays it always agree (a render must not read the clock).
  const [questDay] = useState(() => new Date());
  const giftClock = useSeasonGiftClock();
  const { features, loaded: configLoaded } = useAppConfig();
  const questsOpen = isEnabled(features, 'dailyQuests');
  const questCtx = { uid: user?.uid || '', guest: !!user?.isGuest, isOpen: id => isEnabled(features, id) };
  // The garden rules (lib/bambooGarden: the same for every account).
  const rules = gardenRules(user?.uid);
  const [reserve, setReserve] = useState(() => readReserve({}, rules));
  const [loading, setLoading] = useState(true);
  // The alert of a limited-time collection asks for the shop (lib/pageIntent).
  const [tab, setTab] = useState(() => (peekPageIntent('reserve')?.section === 'shop' ? 'shop' : 'home'));
  useEffect(() => { clearPageIntent('reserve'); }, []);
  // The cut being played: { id, segments, frac, done }.
  const [cutFx, setCutFx] = useState(null);
  const [flight, setFlight] = useState(null);
  // Coins already counted in `reserve.coins` but still flying to the counter.
  const [pendingCoins, setPendingCoins] = useState(0);
  // An auto-harvester cut that is waiting to be shown.
  const [autoReplay, setAutoReplay] = useState(null);
  // Coins just paid back for retired garden options, for a note (see the header).
  const [lookRefund, setLookRefund] = useState(0);
  // The welcome message, closed during this visit (before its write lands).
  const [welcomeShut, setWelcomeShut] = useState(false);
  // The developer's gift: being claimed, or claimed during this visit.
  const [gift, setGift] = useState('idle');   // idle | busy | taken
  // The last sale to Panda, while it can be taken back: { key, itemId, price, shed }.
  const [sale, setSale] = useState(null);
  const saleBusy = useRef(false);
  const lastSaleAt = useRef(-Infinity);
  useEffect(() => {
    if (!sale) return undefined;
    const timer = setTimeout(() => setSale(s => (s?.key === sale.key ? null : s)), UNDO_MS);
    return () => clearTimeout(timer);
  }, [sale]);
  // The red panda's harvest being played: { id, fx, coins, view, struck }.
  const [harvest, setHarvest] = useState(null);
  const harvestRef = useRef(null);
  const coinRef = useRef(null);
  const migratedRef = useRef(false);
  const replayedRef = useRef(false);
  const reserveRef = () => doc(db, 'users', user.uid, 'data', 'reserve');
  // My one bamboo's drops this week (lib/bamboo), on its pill in the house.
  const bambooCare = useMyBamboo(user && !user.isGuest ? user.uid : null) || null;

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setMain(d);
        setSubjects(d.subjects || []);
      } else setMain({}); // an account that has saved nothing yet
    });
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const ref = doc(db, 'users', user.uid, 'data', 'reserve');
    const rulesNow = gardenRules(user.uid);

    /** Writes the converted house and bamboo once (see the header). */
    function migrateReserve() {
      return runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return;
        const d = snap.data();
        const patch = {};
        const garden = readGarden(d, rulesNow);
        if (garden.migrated) {
          patch.bamboo = writeGarden(garden);
          Object.assign(patch, settleGardenMigration(d, garden));
        }
        const house = readHouse(d);
        // the house as read has already lost the retired keys (writeHouse)
        const looks = refundedLookCoins(storedUnlocks(d));
        if (house.migrated || looks > 0) patch.house = writeHouse(house.house);
        if (house.reset) patch.relaunch = { v: 1, reset: true };
        if (looks > 0) patch.coins = (patch.coins ?? d.coins ?? 0) + looks;
        const refund = pendingRefund(d);
        if (refund) {
          patch.coins = (patch.coins ?? d.coins ?? 0) + refund.coins;
          patch.retiredRefund = refund;
        }
        if (Object.keys(patch).length) tx.set(ref, patch, { merge: true });
        return looks;
      });
    }

    const unsub = onSnapshot(ref, snap => {
      if (snap.exists()) {
        const d = snap.data();
        const next = readReserve(d, rulesNow);
        setReserve(next);
        // An auto-harvester cut to show, once per visit.
        if (next.bamboo.autoCut && !replayedRef.current) {
          replayedRef.current = true;
          setAutoReplay(next.bamboo.autoCut);
        }
        const needsMigration = readGarden(d, rulesNow).migrated || readHouse(d).migrated || !!pendingRefund(d)
          || refundedLookCoins(storedUnlocks(d)) > 0;
        if (needsMigration && !migratedRef.current) {
          migratedRef.current = true;
          migrateReserve()
            .then(looks => { if (looks > 0) setLookRefund(looks); })
            .catch(e => reportSaveError(e));
        }
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  // Play a waiting auto-harvester cut a moment after the scene appears.
  useEffect(() => {
    if (!autoReplay || tab !== 'home' || loading) return undefined;
    const timer = setTimeout(() => {
      const coins = autoReplay.coins || 0;
      setAutoReplay(null);
      startHarvest({ segments: SEGMENTS, frac: 1 }, coins, { pct: 1, segments: SEGMENTS, ripe: true });
      updateDoc(doc(db, 'users', user.uid, 'data', 'reserve'), { 'bamboo.autoCut': null })
        .catch(e => reportSaveError(e));
    }, 700);
    return () => clearTimeout(timer);
    // startHarvest reads the latest state through its setters
  }, [autoReplay, tab, loading, user]); // eslint-disable-line react-hooks/exhaustive-deps

  // A harvest the scene never finishes (the tab was left) is let go: the
  // coins are in the balance already.
  useEffect(() => {
    if (!harvest) return undefined;
    const id = harvest.id;
    const timer = setTimeout(() => finishHarvest(id), HARVEST_MAX_MS);
    return () => clearTimeout(timer);
  }, [harvest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── The cut: bamboo falls, coins fly, counter ticks ──────────────────── */

  /**
   * Plays a cut of the stalk `fx` paying `coins` (already in the balance).
   * `held`: the coins are already held back from the counter (a harvest
   * holds them from its start, so the counter does not run ahead of the panda).
   */
  function playCut(fx, coins, held = false) {
    const id = Date.now();
    setCutFx({ id, ...fx, done: false });
    setTimeout(() => setCutFx(c => (c && c.id === id ? { ...c, done: true } : c)), 1900);
    if (reduced || coins <= 0) return;
    if (!held) setPendingCoins(p => p + coins);
    // The coins leave once the stalk is slashed.
    setTimeout(() => {
      const from = document.querySelector('[data-bamboo-anchor]')?.getBoundingClientRect();
      const to = coinRef.current?.getBoundingClientRect();
      if (!from || !to || from.width === 0) { setPendingCoins(0); return; }
      setFlight({
        id, amount: coins,
        from: { x: from.left + from.width / 2, y: from.bottom - from.height * 0.3 },
        to: { x: to.left + 16, y: to.top + to.height / 2 },
      });
    }, 380);
  }

  /**
   * Plays a cut through the red panda: `fx` and `coins` as for playCut,
   * `view` the stalk as it stood before the cut (drawn until the strike).
   */
  function startHarvest(fx, coins, view) {
    if (reduced) { playCut(fx, coins); return; }
    harvestRef.current = { id: Date.now(), fx, coins, view, struck: false };
    setHarvest(harvestRef.current);
    // the counter waits for the coins' flight
    if (coins > 0) setPendingCoins(p => p + coins);
  }
  /** The panda strikes: the bamboo falls, the coins fly. */
  function strikeHarvest(id) {
    const h = harvestRef.current;
    if (!h || h.id !== id || h.struck) return;
    harvestRef.current = { ...h, struck: true };
    setHarvest(harvestRef.current);
    playCut(h.fx, h.coins, true);
  }
  /** The panda is gone (or the harvest was let go: the coins it held go to the counter). */
  function finishHarvest(id) {
    const h = harvestRef.current;
    if (h?.id !== id) return;
    if (!h.struck && h.coins > 0) setPendingCoins(p => Math.max(0, p - h.coins));
    harvestRef.current = null;
    setHarvest(null);
  }

  /** Cuts the bamboo: every minute banked is paid, at any time. */
  async function cutGarden() {
    const garden = reserve.bamboo;
    if (!garden || garden.pool <= 0 || harvestRef.current || (cutFx && !cutFx.done)) return;
    const state = gardenState(garden.pool, rules);
    const gain = cutValue(garden.pool);
    const next = writeGarden(afterCut(garden));
    const newCoins = (reserve.coins || 0) + gain;

    startHarvest({ segments: state.segments, frac: topFraction(state) }, gain,
      { pct: state.pct, segments: state.segments, ripe: state.ripe });
    setReserve(r => ({ ...r, coins: newCoins, bamboo: next }));
    try {
      await setDoc(reserveRef(), { coins: newCoins, bamboo: next }, { merge: true });
      // The same bamboo stands in every grove (lib/bamboo): cut there too.
      if (!user.isGuest) syncMyBamboo(user.uid, { pool: next.pool });
    } catch (e) { reportSaveError(e); }
  }

  /**
   * Buys the auto-harvest, once (at the top of the shop): from then on a
   * bamboo that fills up during a session is cut by itself (lib/focusBank).
   * Recorded in the shop's own `purchasedCounts` map; it is not furniture,
   * so the house never lists it. Answers like `buy`.
   */
  function buyHarvester() {
    const price = rules.harvesterPrice;
    if (hasHarvester(reserve.purchasedCounts)) return 'bought';
    if ((reserve.coins || 0) < price) return 'poor';
    setSale(null);
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [HARVESTER_ID]: 1 };

    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    setDoc(reserveRef(), { coins: newCoins, purchasedCounts: newCounts }, { merge: true })
      .catch(e => reportSaveError(e));
    return 'bought';
  }

  /** The one-time garden note was read. */
  function dismissNote() {
    setReserve(r => ({ ...r, gardenNote: r.gardenNote ? { ...r.gardenNote, seen: true } : null }));
    updateDoc(reserveRef(), { 'gardenNote.seen': true }).catch(e => reportSaveError(e));
  }

  /** The welcome message of the new house was read: never shown again on this account. */
  function closeWelcome() {
    setWelcomeShut(true);
    setDoc(reserveRef(), { relaunch: { v: 1, seen: true } }, { merge: true }).catch(e => reportSaveError(e));
  }

  /** From the welcome message to the About page's contact form. */
  function contactFromWelcome() {
    closeWelcome();
    openAboutContact();
    onNavigate?.('whoarewe');
  }

  /**
   * Pays the developer's gift, once per account: a transaction reads
   * `relaunch.gift` first, so two taps or two devices never pay it twice.
   */
  async function claimGift() {
    if (gift !== 'idle') return false;
    setGift('busy');
    try {
      await runTransaction(db, async tx => {
        const ref = reserveRef();
        const snap = await tx.get(ref);
        const d = snap.exists() ? snap.data() : {};
        if (d.relaunch?.gift === true) return;
        tx.set(ref, { coins: (d.coins || 0) + RELAUNCH_GIFT, relaunch: { v: 1, gift: true } }, { merge: true });
      });
      setGift('taken');
      return true;
    } catch (e) {
      reportSaveError(e);
      setGift('idle');
      return false;
    }
  }

  /** The one-time refund note was read. */
  function dismissRefund() {
    setReserve(r => ({ ...r, retiredRefund: r.retiredRefund ? { ...r.retiredRefund, seen: true } : null }));
    updateDoc(reserveRef(), { 'retiredRefund.seen': true }).catch(e => reportSaveError(e));
  }

  /**
   * Plays one move of the quests (lib/dailyQuests: `move` is given the reserve
   * document and answers what to store, or null). The transaction judges the
   * document as it stands on the server, so two devices or a double click can
   * never be paid twice. `button`: where the coins fly from.
   */
  async function playQuest(move, button) {
    if (questBusy || !main) return;
    const from = button?.getBoundingClientRect();
    setQuestBusy(true);
    try {
      const paid = await runTransaction(db, async tx => {
        const snap = await tx.get(reserveRef());
        const d = snap.exists() ? snap.data() : {};
        const next = move(d);
        if (!next) return 0;
        const patch = { quests: next.quests };
        if (next.coins) patch.coins = (d.coins || 0) + next.coins;
        tx.set(reserveRef(), patch, { merge: true });
        return next.coins || 0;
      });
      const to = coinRef.current?.getBoundingClientRect();
      if (paid > 0 && !reduced && from && to) {
        setPendingCoins(p => p + paid);
        setFlight({
          id: Date.now(), amount: paid,
          from: { x: from.left + from.width / 2, y: from.top + from.height / 2 },
          to: { x: to.left + 16, y: to.top + to.height / 2 },
        });
      }
    } catch (e) { reportSaveError(e); }
    setQuestBusy(false);
  }

  // Today's quests, kept in the document the first time they are seen: what
  // can be done moves during the day, the three quests must not.
  const questsLoaded = !loading && main !== null && configLoaded && questsOpen;
  const questsDrawn = questsLoaded && questState(main, reserve, questCtx, questDay).drawn;
  useEffect(() => {
    if (!questsLoaded || questsDrawn) return;
    runTransaction(db, async tx => {
      const snap = await tx.get(reserveRef());
      const next = openDay(main, snap.exists() ? snap.data() : {}, questCtx, questDay);
      if (next) tx.set(reserveRef(), next, { merge: true });
    }).catch(() => {}); // not kept this time: drawn again, the same, at the next visit
  }, [questsLoaded, questsDrawn]); // eslint-disable-line react-hooks/exhaustive-deps -- once a day

  /* ── The house ────────────────────────────────────────────────────────── */

  /**
   * Saves a new version of the house, paying `price` coins. Answers at once:
   * false (nothing written) when the coins fall short.
   */
  function saveHouse(next, price = 0) {
    const coins = reserve.coins || 0;
    if (!next || price > coins) return false;
    const patch = { house: writeHouse(next) };
    if (price > 0) { patch.coins = coins - price; setSale(null); }
    setReserve(r => ({ ...r, ...patch }));
    setDoc(reserveRef(), patch, { merge: true }).catch(e => reportSaveError(e));
    return true;
  }

  /**
   * Buys one copy of a shop item at its dynamic price. Answers at once, before
   * the save lands, so the shop can react: 'poor' when the coins fall short
   * (nothing is written), 'over' when its limited-time collection has just
   * closed, 'bought' otherwise. The shopkeeper's lines are the
   * shop's business (components/shop/ShopTab).
   */
  function buy(item) {
    if (!isOnSale(item)) return 'over';
    const owned = ownedCopies(reserve.house, reserve.purchasedCounts, item.id);
    const price = dynamicPrice(item, owned);
    if ((reserve.coins || 0) < price) return 'poor';
    setSale(null);
    // a garden object or tree: one more copy in the shed
    if (item.outdoor) return saveHouse(addToShed(reserve.house, item.id), price) ? 'bought' : 'poor';
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [item.id]: owned + 1 };
    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    setDoc(reserveRef(), { coins: newCoins, purchasedCounts: newCounts }, { merge: true })
      .catch(e => reportSaveError(e));
    return 'bought';
  }

  /* ── Panda rachète ────────────────────────────────────────────────────── */

  /**
   * Sells one copy of `item` to Panda (see the header). `from`: the element
   * the coins fly from. Resolves to { outcome, price, wished }: outcome is
   * 'sold', 'placed' (every copy is placed), 'none' (no copy left),
   * 'unsellable', 'busy' (a sale is already on its way) or 'failed'.
   */
  async function sell(item, from) {
    const now = performance.now();
    if (saleBusy.current || now - lastSaleAt.current < SALE_GAP_MS) return { outcome: 'busy' };
    saleBusy.current = true;
    lastSaleAt.current = now;
    setSale(null);
    const wished = item.cat === wishAisle();
    const price = resalePrice(item, wished);
    const start = from?.getBoundingClientRect();
    try {
      const plan = await runTransaction(db, async tx => {
        const snap = await tx.get(reserveRef());
        const next = planSale(snap.exists() ? snap.data() : {}, item, price);
        if (!next.error) tx.update(reserveRef(), next.patch);
        return next;
      });
      if (plan.error) return { outcome: plan.error, price, wished };
      setReserve(r => withResale(r, item.id, plan));
      setSale({ key: Date.now(), itemId: item.id, price, shed: plan.shed });
      const to = coinRef.current?.getBoundingClientRect();
      if (price > 0 && !reduced && start && to) {
        setPendingCoins(p => p + price);
        setFlight({
          id: Date.now(), amount: price,
          from: { x: start.left + start.width / 2, y: start.top + start.height / 2 },
          to: { x: to.left + 16, y: to.top + to.height / 2 },
        });
      }
      return { outcome: 'sold', price, wished };
    } catch (e) {
      reportSaveError(e);
      return { outcome: 'failed', price, wished };
    } finally {
      saleBusy.current = false;
    }
  }

  /** Takes the last sale back. Resolves to 'undone', 'spent', 'gone' or 'failed'. */
  async function undoSale() {
    const last = sale;
    if (!last || saleBusy.current) return 'gone';
    saleBusy.current = true;
    setSale(null);
    try {
      const plan = await runTransaction(db, async tx => {
        const snap = await tx.get(reserveRef());
        const next = planUndo(snap.exists() ? snap.data() : {}, last);
        if (!next.error) tx.update(reserveRef(), next.patch);
        return next;
      });
      if (plan.error) return plan.error;
      setPendingCoins(0);
      setReserve(r => withResale(r, last.itemId, plan));
      return 'undone';
    } catch (e) {
      reportSaveError(e);
      return 'failed';
    } finally {
      saleBusy.current = false;
    }
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  const garden = reserve.bamboo;
  const state = gardenState(garden.pool, rules);
  // While an auto-harvester cut waits to be shown, the stalk is still full;
  // while the panda walks to it, it stands as it was before the cut.
  const bambooView = harvest && !harvest.struck ? harvest.view
    : autoReplay ? { pct: 1, segments: SEGMENTS, ripe: true }
    : { pct: state.pct, segments: state.segments, ripe: state.ripe };
  const tints = contributions(garden.by, subjects).map(c => c.color).filter(Boolean);
  const giftOpen = reserve.relaunch?.gift !== true && gift !== 'taken';
  const welcomeOpen = tab === 'home' && !reserve.relaunch?.seen && !welcomeShut;

  return (
    <MotionConfig reducedMotion="user">
      <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14 }}>

        {/* Header: the title, the tabs, the coins */}
        <div className="rv-head">
          <h1 className="rv-title" style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: '1.4rem', fontWeight: 800,
            color: 'var(--text-primary)', margin: 0 }}>
            <Home size={22} strokeWidth={2.2} color={SCENE.leaf} aria-hidden="true" />
            {t('homeScene.pageTitle')}
          </h1>

          <div className="rv-tabs" data-tour="tour-home-tabs" role="tablist" aria-label={t('homeScene.pageTitle')}
            style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 4, borderRadius: 22 }}>
            {[{ v: 'home', l: t('house.tabHouse'), I: Home },
              { v: 'shop', l: t('house.tabShop'), I: Store }].map(opt => {
              const active = tab === opt.v;
              return (
                <button key={opt.v} type="button" role="tab" aria-selected={active}
                  onClick={() => setTab(opt.v)}
                  style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6,
                    minHeight: 40, padding: '0 16px', borderRadius: 18, border: 'none', cursor: 'pointer',
                    background: 'transparent', fontSize: '.8rem', fontWeight: active ? 800 : 600,
                    color: active ? 'var(--bg-base)' : 'var(--text-muted)', transition: 'color .2s' }}>
                  {active && (
                    <motion.span layoutId="reserveTabPill" transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      style={{ position: 'absolute', inset: 0, borderRadius: 18, background: 'var(--accent)' }} />
                  )}
                  <opt.I size={15} strokeWidth={2.2} style={{ position: 'relative', flexShrink: 0 }} aria-hidden="true" />
                  <span style={{ position: 'relative' }}>{opt.l}</span>
                </button>
              );
            })}
          </div>

          <div ref={coinRef} className="rv-coins" data-tour="tour-home-coins" aria-label={t('homeScene.coinsA11y', { count: reserve.coins })}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 15px', borderRadius: 22,
              background: 'rgba(233,180,76,.14)' }}>
            <CoinIcon size={17} />
            <span style={{ fontSize: '1rem', fontWeight: 800, color: '#D8A23C', fontVariantNumeric: 'tabular-nums' }}>
              <CoinCounter value={(reserve.coins || 0) - pendingCoins} />
            </span>
          </div>
        </div>

        <TourButton onClick={tour.start} label={t('common.guidedTour')} />

        <AnimatePresence mode="wait" initial={false}>
          {tab === 'home' && (
            <motion.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <HomeView
                house={reserve.house} coins={reserve.coins || 0} purchasedCounts={reserve.purchasedCounts}
                bamboo={garden} bambooView={bambooView} rules={rules} subjects={subjects}
                species={prefs?.plantId || 'bamboo'} harvester={hasHarvester(reserve.purchasedCounts)} tints={tints}
                cutFx={cutFx} cutting={!!harvest || (!!cutFx && !cutFx.done)}
                harvest={harvest} onHarvestStrike={strikeHarvest} onHarvestDone={finishHarvest}
                note={reserve.gardenNote} refund={reserve.retiredRefund} lookRefund={lookRefund}
                onSaveHouse={saveHouse} onCut={cutGarden}
                onGoShop={() => setTab('shop')} onDismissNote={dismissNote} onDismissRefund={dismissRefund}
                onDismissLookRefund={() => setLookRefund(0)}
                gift={welcomeOpen || !user ? null : <HouseGift user={user} gifts={[...waitingSeasonGifts(reserve, giftClock), ...reserve.gifts]} />}
                bambooCare={bambooCare} />
              {questsLoaded && (
                <DailyQuests state={questState(main, reserve, questCtx, questDay)} busy={questBusy}
                  onClaim={(id, button) => playQuest(d => claimQuest(main, d, questCtx, id, questDay), button)}
                  onGift={button => playQuest(d => openGift(main, d, questCtx, questDay), button)}
                  onSwap={id => playQuest(d => swapQuest(main, d, questCtx, id, questDay))}
                  onGo={tabId => {
                    if (tabId === 'todo') requestTodoPanel();
                    onNavigate?.(tabId);
                  }} />
              )}
            </motion.div>
          )}

          {tab === 'shop' && (
            <motion.div key="shop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ShopTab coins={reserve.coins || 0} purchasedCounts={reserve.purchasedCounts}
                house={reserve.house} onBuy={buy}
                resale={{ onSell: sell, sale, onUndo: undoSale }}
                harvester={{ owned: hasHarvester(reserve.purchasedCounts), price: rules.harvesterPrice,
                  minutes: rules.minutesPerBamboo, onBuy: buyHarvester }}
                gift={giftOpen ? { amount: RELAUNCH_GIFT, busy: gift === 'busy', onClaim: claimGift } : null} />
            </motion.div>
          )}
        </AnimatePresence>

        <HouseWelcome open={welcomeOpen} gift={giftOpen ? RELAUNCH_GIFT : 0}
          onClose={closeWelcome} onContact={contactFromWelcome} />

        <CoinFlight flight={flight}
          onLand={() => setPendingCoins(0)}
          onDone={() => setFlight(null)} />

        <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
          onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
      </div>
    </MotionConfig>
  );
}
