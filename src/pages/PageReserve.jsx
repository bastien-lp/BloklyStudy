/**
 * PageReserve — the Réserve: the home scene and the shop.
 * ----------------------------------------------------------------------------
 * Two tabs over one Firestore document, `users/{uid}/data/reserve`:
 *   - Home (components/home/HomeView): the modular house drawn in code and
 *     its garden with the single bamboo, in one scene — decorate the rooms,
 *     arrange them, build more, cut the bamboo for coins;
 *   - Shop (components/shop/ShopTab): the Bamboutique, where coins buy
 *     furniture (`purchasedCounts`), previewed in a room and placed straight
 *     away if wanted.
 *
 * This page owns the data and every write to it; the components only present
 * it and call back. Its data model and migrations are in docs/house-system.md:
 *   - `house` is read through readHouse (lib/house/houseModel.js): an account
 *     that still has the old `rooms` gets them as modules, once;
 *   - `bamboo` is read through readGarden (lib/bambooGarden.js): the old
 *     three-plot grove becomes one bamboo, the plots bought are refunded once
 *     and a short note (`gardenNote`) explains it.
 * Both conversions are written by one transaction (migrateReserve), so they
 * happen exactly once even with several devices open; the old fields stay
 * in place as history.
 *
 * A cut plays the bamboo's fall (BambooStalk) and coins fly to the counter
 * (CoinFlight), which then counts up. Cuts made by the auto-harvester during
 * a session (`bamboo.autoCut`) are played the same way the next time the
 * home scene is shown, then cleared.
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from 'motion/react';
import { Home, Store } from 'lucide-react';
import { doc, onSnapshot, setDoc, updateDoc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError } from '../lib/notify';
import { itemById, dynamicPrice } from '../lib/houseCatalog';
import { SCENE } from '../lib/gardenPalette';
import { CoinIcon } from '../components/GardenScene';
import HomeView from '../components/home/HomeView';
import { CoinCounter, CoinFlight } from '../components/home/CoinFlight';
import ShopTab from '../components/shop/ShopTab';
import {
  readGarden, writeGarden, settleGardenMigration, afterCut, cutValue, gardenState, contributions,
  gardenRules, hasHarvester, HARVESTER_ID, SEGMENTS,
} from '../lib/bambooGarden';
import { readHouse, writeHouse, setPlaced, moduleById, placedCounts } from '../lib/house/houseModel';
import { newPlaced } from '../lib/house/furniture';
import { questState, claimQuest } from '../lib/dailyQuests';
import DailyQuests from '../components/DailyQuests';
import { useFeature } from '../lib/appConfig';
import { PAGE_MAX_W } from '../components/ui/scale';
// the scene's chrome and this page's header share one stylesheet
import '../components/home/home.css';

/** A unique id for a placed object (only ever called from event handlers). */
function newPlacedUid() {
  return Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

/** The top segment's growth (0…1), as the bamboo draws it. */
function topFraction(state) {
  if (state.segments <= 0) return 0;
  return Math.max(0, Math.min(1, state.pct * SEGMENTS - (state.segments - 1)));
}

/** Everything the page shows, from the document (or an empty account). */
function readReserve(d = {}, rules) {
  const garden = readGarden(d, rules);
  const { house } = readHouse(d);
  return {
    coins: d.coins || 0,
    bamboo: writeGarden(garden),
    house,
    gardenNote: d.gardenNote || null,
    purchasedCounts: d.purchasedCounts || {},
    quests: d.quests || null,
    studyTime: d.studyTime || {},
    harvested: d.harvested || {},
  };
}

export default function PageReserve({ user, prefs }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('home');
  const reduced = !!useReducedMotion();
  const [subjects, setSubjects] = useState([]);
  const [main, setMain] = useState(null);      // the whole main document (quests)
  const [claiming, setClaiming] = useState(null);
  // The day of the quests is frozen when the page opens, so the list shown and
  // the claim that pays it always agree (a render must not read the clock).
  const [questDay] = useState(() => new Date());
  const questsOpen = useFeature('dailyQuests');
  // This account's garden rules (lib/bambooGarden: the test accounts differ).
  const rules = gardenRules(user?.uid);
  const [reserve, setReserve] = useState(() => readReserve({}, rules));
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('home');
  // Where the home tab opens (the shop's "place it now" opens the room).
  const [homeEntry, setHomeEntry] = useState(null);
  // The cut being played: { id, segments, frac, done }.
  const [cutFx, setCutFx] = useState(null);
  const [flight, setFlight] = useState(null);
  // Coins already counted in `reserve.coins` but still flying to the counter.
  const [pendingCoins, setPendingCoins] = useState(0);
  // An auto-harvester cut that is waiting to be shown.
  const [autoReplay, setAutoReplay] = useState(null);
  const coinRef = useRef(null);
  const migratedRef = useRef(false);
  const replayedRef = useRef(false);
  const reserveRef = () => doc(db, 'users', user.uid, 'data', 'reserve');

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setMain(d);
        setSubjects(d.subjects || []);
      }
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
        if (house.migrated) patch.house = writeHouse(house.house);
        if (Object.keys(patch).length) tx.set(ref, patch, { merge: true });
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
        const needsMigration = readGarden(d, rulesNow).migrated || readHouse(d).migrated;
        if (needsMigration && !migratedRef.current) {
          migratedRef.current = true;
          migrateReserve().catch(e => reportSaveError(e));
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
      playCut({ segments: SEGMENTS, frac: 1 }, coins);
      updateDoc(doc(db, 'users', user.uid, 'data', 'reserve'), { 'bamboo.autoCut': null })
        .catch(e => reportSaveError(e));
    }, 700);
    return () => clearTimeout(timer);
    // playCut reads the latest state through its setters
  }, [autoReplay, tab, loading, user]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── The cut: bamboo falls, coins fly, counter ticks ──────────────────── */

  /** Plays a cut of the stalk `fx` paying `coins` (already in the balance). */
  function playCut(fx, coins) {
    const id = Date.now();
    setCutFx({ id, ...fx, done: false });
    setTimeout(() => setCutFx(c => (c && c.id === id ? { ...c, done: true } : c)), 1900);
    if (reduced || coins <= 0) return;
    setPendingCoins(p => p + coins);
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

  /** Cuts the bamboo: every minute banked is paid, at any time. */
  async function cutGarden() {
    const garden = reserve.bamboo;
    if (!garden || garden.pool <= 0 || (cutFx && !cutFx.done)) return;
    const state = gardenState(garden.pool, rules);
    const gain = cutValue(garden.pool);
    const next = writeGarden(afterCut(garden));
    const newCoins = (reserve.coins || 0) + gain;

    playCut({ segments: state.segments, frac: topFraction(state) }, gain);
    setReserve(r => ({ ...r, coins: newCoins, bamboo: next }));
    try {
      await setDoc(reserveRef(), { coins: newCoins, bamboo: next }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  /**
   * Buys the auto-harvester, once: from then on a bamboo that fills up during
   * a session is cut by itself (lib/focusBank). Recorded in the shop's own
   * `purchasedCounts` map; it is not furniture, so the house never lists it.
   */
  async function buyHarvester() {
    const price = rules.harvesterPrice;
    if (hasHarvester(reserve.purchasedCounts) || (reserve.coins || 0) < price) return;
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [HARVESTER_ID]: 1 };

    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    try {
      await setDoc(reserveRef(), { coins: newCoins, purchasedCounts: newCounts }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  /** The one-time garden note was read. */
  function dismissNote() {
    setReserve(r => ({ ...r, gardenNote: r.gardenNote ? { ...r.gardenNote, seen: true } : null }));
    updateDoc(reserveRef(), { 'gardenNote.seen': true }).catch(e => reportSaveError(e));
  }

  /**
   * Pays one finished quest. The reward and the new claim list both come from
   * lib/dailyQuests.js, which refuses a quest that is not finished or that was
   * already collected today — so a double click cannot pay twice.
   */
  async function claimDailyQuest(questId) {
    if (claiming) return;
    const claim = claimQuest(main || {}, reserve, user.uid, questId, questDay);
    if (!claim) return;
    setClaiming(questId);
    const newCoins = (reserve.coins || 0) + claim.coins;

    setReserve(r => ({ ...r, coins: newCoins, quests: claim.quests }));
    try {
      await setDoc(reserveRef(), { coins: newCoins, quests: claim.quests }, { merge: true });
    } catch (e) { reportSaveError(e); }
    setClaiming(null);
  }

  /* ── The house ────────────────────────────────────────────────────────── */

  /**
   * Saves a new version of the house, paying `price` coins. Answers at once:
   * false (nothing written) when the coins fall short.
   */
  function saveHouse(next, price = 0) {
    const coins = reserve.coins || 0;
    if (!next || price > coins) return false;
    const patch = { house: writeHouse(next) };
    if (price > 0) patch.coins = coins - price;
    setReserve(r => ({ ...r, ...patch }));
    setDoc(reserveRef(), patch, { merge: true }).catch(e => reportSaveError(e));
    return true;
  }

  /**
   * Buys one copy of a shop item at its dynamic price. Answers at once, before
   * the save lands, so the shop can react: 'poor' when the coins fall short
   * (nothing is written), 'bought' otherwise. The shopkeeper's lines are the
   * shop's business (components/shop/ShopTab).
   */
  function buy(item) {
    const owned = reserve.purchasedCounts[item.id] || 0;
    const price = dynamicPrice(item, owned);
    if ((reserve.coins || 0) < price) return 'poor';
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [item.id]: owned + 1 };
    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    setDoc(reserveRef(), { coins: newCoins, purchasedCounts: newCounts }, { merge: true })
      .catch(e => reportSaveError(e));
    return 'bought';
  }

  /**
   * The shop's "place it now": puts one owned, unplaced copy in that room at
   * the spot the shop previewed, then opens the room with the object selected
   * so it can be moved, turned or resized right away.
   */
  function placeInRoom(itemId, moduleId, spot) {
    const house = reserve.house;
    const module = moduleById(house, moduleId);
    const left = (reserve.purchasedCounts[itemId] || 0) - (placedCounts(house)[itemId] || 0);
    if (!module || left <= 0 || !itemById(itemId)) return;
    const obj = newPlaced(newPlacedUid(), itemId, module.placedItems, spot.x, spot.y);
    if (!saveHouse(setPlaced(house, moduleId, [...module.placedItems, obj]))) return;
    setHomeEntry({ view: { type: 'room', id: moduleId }, selectUid: obj.uid });
    setTab('home');
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  const garden = reserve.bamboo;
  const state = gardenState(garden.pool, rules);
  // While an auto-harvester cut waits to be shown, the stalk is still full.
  const bambooView = autoReplay
    ? { pct: 1, segments: SEGMENTS, ripe: true }
    : { pct: state.pct, segments: state.segments, ripe: state.ripe };
  const tints = contributions(garden.by, subjects).map(c => c.color).filter(Boolean);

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
                  onClick={() => { setTab(opt.v); setHomeEntry(null); }}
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
              <HomeView key={homeEntry ? `${homeEntry.view.id}-${homeEntry.selectUid}` : 'home'}
                house={reserve.house} coins={reserve.coins || 0} purchasedCounts={reserve.purchasedCounts}
                bamboo={garden} bambooView={bambooView} rules={rules} subjects={subjects}
                species={prefs?.plantId || 'bamboo'} harvester={hasHarvester(reserve.purchasedCounts)} tints={tints}
                cutFx={cutFx} cutting={!!cutFx && !cutFx.done} entry={homeEntry} note={reserve.gardenNote}
                onSaveHouse={saveHouse} onCut={cutGarden} onBuyHarvester={buyHarvester}
                onGoShop={() => { setHomeEntry(null); setTab('shop'); }} onDismissNote={dismissNote} />
              {questsOpen && (
                <DailyQuests state={questState(main || {}, reserve, user.uid, questDay)}
                  onClaim={claimDailyQuest} busyId={claiming} />
              )}
            </motion.div>
          )}

          {tab === 'shop' && (
            <motion.div key="shop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <ShopTab coins={reserve.coins || 0} purchasedCounts={reserve.purchasedCounts}
                house={reserve.house} onBuy={buy} onPlace={placeInRoom} />
            </motion.div>
          )}
        </AnimatePresence>

        <CoinFlight flight={flight}
          onLand={() => setPendingCoins(0)}
          onDone={() => setFlight(null)} />

        <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
          onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
      </div>
    </MotionConfig>
  );
}
