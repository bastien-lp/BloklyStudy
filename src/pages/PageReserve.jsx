import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sprout, Store, Home, Check, TrendingUp,
  ChevronLeft, ChevronRight, Lock, Plus, X,
} from 'lucide-react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError } from '../lib/notify';
import { asset } from '../lib/assets';
import { ROOMS, SHOP_CATALOG, itemById, dynamicPrice } from '../lib/houseCatalog';
import { SCENE } from '../lib/gardenPalette';
import { CoinIcon } from '../components/GardenScene';
import GardenTab from '../components/GardenTab';
import RoomSelection from '../components/RoomSelection';
import {
  readGarden, writeGarden, afterCut, cutValue, nextSlotPrice, MAX_SLOTS,
  gardenRules, hasHarvester, HARVESTER_ID,
} from '../lib/bambooGarden';
import { questState, claimQuest } from '../lib/dailyQuests';
import DailyQuests from '../components/DailyQuests';
import { useFeature } from '../lib/appConfig';
import { PAGE_MAX_W } from '../components/ui/scale';

// Affiche soit l'image de l'objet, soit son emoji en repli
function ItemVisual({ item, size }) {
  if (item.image) {
    return <img src={item.image} alt={item.name}
      style={{ width: size, height: size, objectFit: 'contain', display: 'block' }} />;
  }
  return <span style={{ fontSize: size, lineHeight: 1 }}>{item.emoji}</span>;
}

// Emplacements de la pièce (v1 : une seule pièce)
// Plus d'emplacements fixes : placement libre.
// Chaque objet placé = { uid, itemId, x, y } en % de la pièce.
// La profondeur (qui passe devant) est déterminée par y : plus bas = devant.



export default function PageReserve({ user, prefs }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('home');
  const [subjects, setSubjects] = useState([]);
  const [main, setMain] = useState(null);      // the whole main document (quests)
  const [claiming, setClaiming] = useState(null);
  // The day of the quests is frozen when the page opens, so the list shown and
  // the claim that pays it always agree (a render must not read the clock).
  const [questDay] = useState(() => new Date());
  const questsOpen = useFeature('dailyQuests');
  const [reserve, setReserve] = useState({
    studyTime: {}, harvested: {}, coins: 0,
    bamboo: { v: 2, pool: 0, slots: 1, by: {} },
    quests: null,
    purchasedCounts: {}, placedItems: [],
    // These two were missing: they only appeared once data/reserve existed, so
    // an account that had never written it read `rooms[id]` off undefined and
    // the House tab crashed into the error boundary.
    rooms: {}, unlockedRooms: ['piece'],
  });
  const [tab, setTab] = useState('garden');
  const [activeRoomId, setActiveRoomId] = useState(null); // null = vue plan
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  // The selected object of the room (a tap selects it): framed with its
  // handles and its bubble (components/RoomSelection).
  const [selectedUid, setSelectedUid] = useState(null);
  // While a handle is dragged: { uid, patch } previewed on that object, saved at the end.
  const [preview, setPreview] = useState(null);
  // The object being dragged across the room: its handles step aside meanwhile.
  const [draggingUid, setDraggingUid] = useState(null);
  const [userXp, setUserXp] = useState(0);
  const roomRef = useRef(null);
  // The old garden is converted once; without this a second snapshot
  // arriving before the write lands would convert it all over again.
  const migratedRef = useRef(false);

  function handleTap(uid) {
    setSelectedUid(uid);
  }
  const [roomSize, setRoomSize] = useState({ w: 0, h: 0 });

  // Mesure la pièce et la remesure dès qu'elle change de taille (resize, rotation…)
  useEffect(() => {
    if (!roomRef.current) return;
    const el = roomRef.current;
    function measure() {
      const r = el.getBoundingClientRect();
      if (r.width) setRoomSize({ w: r.width, h: r.height });
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
    // The room only exists once one is opened: measure it then too, so a
    // rotation (which may resize it) is followed.
  }, [tab, activeRoomId]);
  const [loading, setLoading] = useState(true);
  const [shopCat, setShopCat] = useState('Tout');
  const [buyFx, setBuyFx] = useState(null);
  const [shopMsg, setShopMsg] = useState(null); // bulle de dialogue de la marchande
 

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setMain(d);
        setSubjects(d.subjects || []);
        setUserXp(d.xp || 0);
      }
    });
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'reserve'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        // The grove is read through the migration helper: an account that
        // still carries the old per-subject pots gets its standing minutes
        // planted in the new one, once, without losing anything.
        const garden = readGarden(d);
        setReserve({
          studyTime: d.studyTime || {},
          harvested: d.harvested || {},
          coins: d.coins || 0,
          bamboo: writeGarden(garden),
          purchasedCounts: d.purchasedCounts || {},
          quests: d.quests || null,
          rooms: d.rooms || {},
          unlockedRooms: d.unlockedRooms || ['piece'],
        });
        if (garden.migrated && !migratedRef.current) {
          migratedRef.current = true;
          setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
            { bamboo: writeGarden(garden) }, { merge: true }).catch(e => reportSaveError(e));
        }
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);


  // Inventaire disponible = acheté - placé
  function availableCount(itemId) {
    const owned = reserve.purchasedCounts[itemId] || 0;
    // compte dans toutes les pièces
    const placedTotal = Object.values(reserve.rooms || {})
      .flatMap(r => r.placedItems || [])
      .filter(p => p.itemId === itemId).length;
    return owned - placedTotal;
  }

  // This account's garden rules (lib/bambooGarden: the test accounts differ).
  const rules = gardenRules(user?.uid);

  /** Cuts the whole grove: coins for the time banked, bonus for ripe bamboos. */
  async function cutGarden() {
    const garden = reserve.bamboo;
    if (!garden || garden.pool <= 0) return;
    const gain = cutValue(garden.pool, garden.slots, rules).coins;
    const next = writeGarden(afterCut(garden));
    const newCoins = (reserve.coins || 0) + gain;

    setReserve(r => ({ ...r, coins: newCoins, bamboo: next }));
    try {
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, bamboo: next }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  /** Buys the next bamboo, so more time can be banked before cutting. */
  async function buyPlot() {
    const garden = reserve.bamboo;
    const price = nextSlotPrice(garden.slots, rules);
    if (price == null || garden.slots >= MAX_SLOTS || (reserve.coins || 0) < price) return;
    const next = writeGarden({ ...garden, slots: garden.slots + 1 });
    const newCoins = reserve.coins - price;

    setReserve(r => ({ ...r, coins: newCoins, bamboo: next }));
    try {
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, bamboo: next }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  /**
   * Buys the auto-harvester, once: from then on a grove that fills up during a
   * session is cut by itself (lib/focusBank). Recorded in the shop's own
   * `purchasedCounts` map; it is not furniture, so the house never lists it.
   */
  async function buyHarvester() {
    const price = rules.harvesterPrice;
    if (hasHarvester(reserve.purchasedCounts) || (reserve.coins || 0) < price) return;
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [HARVESTER_ID]: 1 };

    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    try {
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, purchasedCounts: newCounts }, { merge: true });
    } catch (e) { reportSaveError(e); }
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
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, quests: claim.quests }, { merge: true });
    } catch (e) { reportSaveError(e); }
    setClaiming(null);
  }

  // Répliques de la marchande selon le contexte
  function shopSay(text) {
    setShopMsg(text);
    clearTimeout(shopSay._t);
    shopSay._t = setTimeout(() => setShopMsg(null), 3500);
  }

  async function buy(item) {
    const owned = reserve.purchasedCounts[item.id] || 0;
    const price = dynamicPrice(item, owned);
    if ((reserve.coins || 0) < price) {
      shopSay(t('garden.shopSayPoor'));
      return;
    }
    if (price >= 120) shopSay(t('garden.shopSayFancy'));
    else if (owned >= 2) shopSay(t('garden.shopSayAgain'));
    else shopSay(t('garden.shopSayDone'));
    const newCoins = reserve.coins - price;
    const newCounts = { ...reserve.purchasedCounts, [item.id]: owned + 1 };
    setReserve(r => ({ ...r, coins: newCoins, purchasedCounts: newCounts }));
    setBuyFx(item.id);
    setTimeout(() => setBuyFx(null), 800);
    try {
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, purchasedCounts: newCounts }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  // Retourne les objets placés dans la pièce active
  function getPlacedItems() {
    if (!activeRoomId) return [];
    return (reserve.rooms || {})[activeRoomId]?.placedItems || [];
  }

  /** A placed object with the value of a handle being dragged on it, if any. */
  function withPreview(p) {
    return preview?.uid === p.uid ? { ...p, ...preview.patch } : p;
  }

  /** The object's square in the room, px: its side and its top-left corner. */
  function objectBox(p, item) {
    // Le sol commence vers 68% de la hauteur. Au-dessus (mur) = taille fixe.
    // En dessous (sol) = agrandissement selon la profondeur.
    const FLOOR_START = 68;
    const sizePct = p.y <= FLOOR_START
      ? 16  // sur le mur : taille constante
      : 16 + ((p.y - FLOOR_START) / (100 - FLOOR_START)) * 10; // sur le sol : 16 → 26
    const userScale = p.scale ?? 1;
    const baseSize = item.size ?? 1;  // taille propre à l'objet
    const sizePx = (sizePct / 100) * roomSize.w * userScale * baseSize;  // en pixels
    // position en pixels (coin haut-gauche, l'objet étant centré sur x / y)
    return { sizePx, px: (p.x / 100) * roomSize.w - sizePx / 2, py: (p.y / 100) * roomSize.h - sizePx / 2 };
  }

  function persistPlaced(list) {
    if (!activeRoomId) return;
    const newRooms = { ...reserve.rooms, [activeRoomId]: { placedItems: list } };
    setReserve(r => ({ ...r, rooms: newRooms }));
    setDoc(doc(db, 'users', user.uid, 'data', 'reserve'), { rooms: newRooms }, { merge: true })
      .catch(e => reportSaveError(e));
  }

  function addObject(itemId) {
    const uid = Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const placed = getPlacedItems();
    const maxZ = Math.max(0, ...placed.map(p => p.z || 0));
    const list = [...placed, { uid, itemId, x: 50, y: 75, rot: 0, scale: 1, z: maxZ + 1 }];
    persistPlaced(list);
    setAddPickerOpen(false);
    setSelectedUid(uid);
  }

  function moveObject(uid, x, y) {
    const list = getPlacedItems().map(p => p.uid === uid ? { ...p, x, y } : p);
    persistPlaced(list);
  }

  function removeObject(uid) {
    persistPlaced(getPlacedItems().filter(p => p.uid !== uid));
  }

  // Modifie une propriété d'un objet placé (rotation, échelle, ordre…)
  function updateObject(uid, changes) {
    const list = getPlacedItems().map(p => p.uid === uid ? { ...p, ...changes } : p);
    persistPlaced(list);
  }

  function bringFront(uid) {
    const placed = getPlacedItems();
    const maxZ = Math.max(0, ...placed.map(p => p.z || 0));
    updateObject(uid, { z: maxZ + 1 });
  }
  function sendBack(uid) {
    const placed = getPlacedItems();
    const minZ = Math.min(0, ...placed.map(p => p.z || 0));
    updateObject(uid, { z: minZ - 1 });
  }

  // Déverrouille une pièce
  async function unlockRoom(roomId, cost) {
    if (reserve.coins < cost) return;
    const newCoins = reserve.coins - cost;
    const newUnlocked = [...(reserve.unlockedRooms || ['piece']), roomId];
    setReserve(r => ({ ...r, coins: newCoins, unlockedRooms: newUnlocked }));
    try {
      await setDoc(doc(db, 'users', user.uid, 'data', 'reserve'),
        { coins: newCoins, unlockedRooms: newUnlocked }, { merge: true });
    } catch (e) { reportSaveError(e); }
  }

  



  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-muted)' }}>Chargement…</motion.div>
    </div>
  );

  const cats = ['Tout', ...new Set(SHOP_CATALOG.map(i => i.cat))];
  const shopItems = shopCat === 'Tout' ? SHOP_CATALOG : SHOP_CATALOG.filter(i => i.cat === shopCat);

  // Objets disponibles compatibles avec l'emplacement en cours
  const addPickerOptions = SHOP_CATALOG.filter(i => availableCount(i.id) > 0);

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <style>{`
        @media (max-width: 600px) {
          .garden-grid { grid-template-columns: repeat(2, 1fr) !important; gap: 22px 10px !important; }
          .shop-grid { grid-template-columns: repeat(2, 1fr) !important; }
          .rooms-grid { gap: 10px !important; }
          .reserve-tabs button { padding: 7px 11px !important; font-size: .76rem !important; }
        }
        /* A room being furnished, on a wide landscape screen (a tablet turned
           sideways, a computer): sized to the screen's height, so the whole
           room stays in view while an object is adjusted. 170px: the app's
           top bars, the room's own top bar and a margin. */
        @media (orientation: landscape) and (min-width: 900px) {
          .room-canvas {
            width: min(100%, clamp(320px, calc((100dvh - var(--dock-h) - 170px) * 4 / 3), 760px)) !important;
          }
        }
      `}</style>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: '1.4rem', fontWeight: 800,
          color: 'var(--text-primary)', margin: 0 }}>
          <Sprout size={22} strokeWidth={2.2} color={SCENE.leaf} />
          Home
        </h1>
        <div data-tour="tour-home-coins" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 15px', borderRadius: 22,
          background: 'rgba(233,180,76,.14)' }}>
          <CoinIcon size={17} />
          <span style={{ fontSize: '1rem', fontWeight: 800, color: '#D8A23C' }}>{reserve.coins}</span>
        </div>
      </div>

      {/* Onglets */}
      <TourButton onClick={tour.start} label={t('common.guidedTour')} />

      <div data-tour="tour-home-tabs" className="reserve-tabs" style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 4,
        borderRadius: 22, alignSelf: 'center', flexWrap: 'nowrap' }}>
        {[{ v: 'garden', l: 'Jardin', I: Sprout },
          { v: 'shop', l: 'Boutique', I: Store },
          { v: 'room', l: 'Ma maison', I: Home }].map(t => {
          const active = tab === t.v;
          return (
            <button key={t.v} onClick={() => setTab(t.v)}
              style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '8px 17px', borderRadius: 18, border: 'none', cursor: 'pointer',
                background: 'transparent', fontSize: '.82rem', fontWeight: active ? 700 : 500,
                color: active ? '#fff' : 'var(--text-muted)', transition: 'color .2s' }}>
              {active && (
                <motion.span layoutId="reserveTabPill" transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  style={{ position: 'absolute', inset: 0, borderRadius: 18, background: 'var(--accent)',
                    boxShadow: '0 3px 10px -4px var(--accent-glow)' }} />
              )}
              <t.I size={15} strokeWidth={2.2} style={{ position: 'relative', flexShrink: 0 }} />
              <span style={{ position: 'relative' }}>{t.l}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">

        {/* ── JARDIN ── */}
        {tab === 'garden' && (
          <motion.div key="garden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {questsOpen && (
              <DailyQuests state={questState(main || {}, reserve, user.uid, questDay)}
                onClaim={claimDailyQuest} busyId={claiming} />
            )}
            <GardenTab garden={reserve.bamboo} rules={rules} subjects={subjects} coins={reserve.coins}
              species={prefs?.plantId} harvester={hasHarvester(reserve.purchasedCounts)}
              onCut={cutGarden} onBuyPlot={buyPlot} onBuyHarvester={buyHarvester} />
          </motion.div>
        )}

        {/* ── BOUTIQUE ── */}
        {tab === 'shop' && (
          <motion.div key="shop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* L'étal de la Bamboutique — sur le fond du thème, réchauffé par
                la lanterne et posé sur une planche : le bois reste un accent,
                jamais un aplat qui jure avec le thème choisi. */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 12,
              padding: '14px 18px 18px 12px', borderRadius: 20, overflow: 'hidden',
              background: 'var(--bg-card)' }}>
              {/* lanterne chaude au-dessus de l'étal */}
              <div aria-hidden="true" style={{ position: 'absolute', top: -56, right: 4, width: 190, height: 190,
                pointerEvents: 'none', borderRadius: '50%', filter: 'blur(36px)', background: 'rgba(255,196,104,.26)' }} />
              {/* la planche de l'étal */}
              <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 5,
                pointerEvents: 'none', background: `linear-gradient(180deg, ${SCENE.barkLight}, ${SCENE.bark})` }} />

              <img src={asset('soso/bamboutiqueSF.png')} alt="La marchande de la Bamboutique"
                style={{ position: 'relative', width: 92, height: 92, objectFit: 'contain', flexShrink: 0,
                  filter: 'drop-shadow(0 6px 10px rgba(38,25,14,.4))' }} />

              <div style={{ position: 'relative', flex: 1, minWidth: 0, paddingBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <Store size={15} strokeWidth={2.2} color="var(--text-muted)" />
                  <span style={{ fontSize: '.92rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '.01em' }}>
                    La Bamboutique
                  </span>
                </div>
                <AnimatePresence mode="wait">
                  <motion.div key={shopMsg || 'idle'}
                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                    style={{ position: 'relative', display: 'inline-block', maxWidth: '100%',
                      background: 'var(--bg-card-hover)', borderRadius: 13, padding: '8px 13px',
                      fontSize: '.76rem', lineHeight: 1.45, color: 'var(--text-secondary)' }}>
                    {/* pointe de la bulle, orientée vers la marchande */}
                    <span aria-hidden="true" style={{ position: 'absolute', left: -4, bottom: 11, width: 12, height: 12,
                      background: 'var(--bg-card-hover)', transform: 'rotate(45deg)', borderRadius: 2 }} />
                    <span style={{ position: 'relative' }}>
                      {shopMsg || 'Bienvenue. Récolte du bambou et offre-toi de quoi habiller ta pièce.'}
                    </span>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Rayons de la boutique */}
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              {cats.map(c => {
                const active = shopCat === c;
                return (
                  <button key={c} onClick={() => setShopCat(c)}
                    style={{ padding: '6px 15px', borderRadius: 20, cursor: 'pointer', fontSize: '.75rem',
                      fontWeight: active ? 700 : 500, border: 'none', transition: 'background .15s, color .15s',
                      background: active ? 'var(--accent-subtle)' : 'var(--bg-card)',
                      color: active ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {c}
                  </button>
                );
              })}
            </div>

            <div className="shop-grid" style={{ display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill,minmax(164px,1fr))', gap: 14 }}>
              {shopItems.map(item => {
                const owned = reserve.purchasedCounts[item.id] || 0;
                const price = dynamicPrice(item, owned);
                const canAfford = (reserve.coins || 0) >= price;
                const raised = price > item.price;
                return (
                  <motion.div key={item.id}
                    animate={buyFx === item.id ? { scale: [1, 1.05, 1] } : {}}
                    whileHover={{ y: -3 }} transition={{ duration: .25, ease: 'easeOut' }}
                    style={{ position: 'relative', display: 'flex', flexDirection: 'column',
                      borderRadius: 18, overflow: 'hidden', background: 'var(--bg-card)' }}>

                    {/* Vitrine : l'objet posé sur une étagère, éclairé par le haut */}
                    <div style={{ position: 'relative', height: 104, display: 'flex', alignItems: 'flex-end',
                      justifyContent: 'center', paddingBottom: 14,
                      background: 'radial-gradient(120% 85% at 50% -10%, rgba(255,214,140,.22) 0%, transparent 62%)' }}>
                      {/* ombre de l'objet sur la planche */}
                      <div aria-hidden="true" style={{ position: 'absolute', bottom: 12, width: 56, height: 9,
                        borderRadius: '50%', background: 'rgba(62,42,26,.3)', filter: 'blur(4px)' }} />
                      <div style={{ position: 'relative', opacity: canAfford ? 1 : .45,
                        filter: canAfford ? 'drop-shadow(0 3px 4px rgba(38,25,14,.3))' : 'grayscale(.7)',
                        transition: 'opacity .2s, filter .2s' }}>
                        <ItemVisual item={item} size={56} />
                      </div>
                      {/* la planche */}
                      <div aria-hidden="true" style={{ position: 'absolute', left: 12, right: 12, bottom: 8, height: 4,
                        borderRadius: 3, background: `linear-gradient(180deg, ${SCENE.barkLight}, ${SCENE.bark})`,
                        boxShadow: '0 2px 5px rgba(62,42,26,.3)' }} />
                    </div>

                    {/* Compteur d'exemplaires déjà possédés */}
                    {owned > 0 && (
                      <div style={{ position: 'absolute', top: 9, right: 9, display: 'inline-flex', alignItems: 'center',
                        gap: 3, padding: '2px 8px', borderRadius: 20, background: 'rgba(79,122,56,.18)',
                        color: SCENE.leaf, fontSize: '.62rem', fontWeight: 800 }}>
                        <Check size={10} strokeWidth={3} />{owned}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '2px 12px 12px' }}>
                      <div>
                        <div style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)',
                          textAlign: 'center', lineHeight: 1.25 }}>{item.name}</div>
                        <div style={{ height: 15, marginTop: 2, fontSize: '.62rem', textAlign: 'center' }}>
                          {raised ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3,
                              color: SCENE.amber, fontWeight: 700 }}>
                              <TrendingUp size={10} strokeWidth={2.5} /> prix de base {item.price}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>{item.cat}</span>
                          )}
                        </div>
                      </div>
                      <motion.button whileHover={canAfford ? { scale: 1.03 } : {}} whileTap={canAfford ? { scale: .96 } : {}}
                        onClick={() => buy(item)} disabled={!canAfford}
                        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                          width: '100%', padding: '9px', borderRadius: 12, border: 'none',
                          fontSize: '.78rem', fontWeight: 700,
                          cursor: canAfford ? 'pointer' : 'not-allowed',
                          background: canAfford ? 'var(--accent)' : 'transparent',
                          color: canAfford ? '#fff' : 'var(--text-muted)',
                          boxShadow: canAfford ? '0 4px 12px -6px var(--accent-glow)' : 'inset 0 0 0 1px var(--border)' }}>
                        {price} <CoinIcon size={14} />
                      </motion.button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* ── MA MAISON ── */}
        {tab === 'room' && (
          <motion.div key="room" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* VUE MAISON — si aucune pièce sélectionnée */}
          {!activeRoomId && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p style={{ fontSize: '.78rem', color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
                Choisis une pièce à aménager. Les suivantes s'ouvrent avec ton XP et tes pièces.
              </p>
              <div className="rooms-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14,
                maxWidth: 620, margin: '0 auto', width: '100%' }}>
                {ROOMS.map(room => {
                  const isUnlocked = (reserve.unlockedRooms || ['piece']).includes(room.id);
                  const canUnlock = userXp >= room.unlockXp && reserve.coins >= room.unlockCoins && !isUnlocked;
                  const xpOk = userXp >= room.unlockXp;
                  const coinsOk = reserve.coins >= room.unlockCoins;
                  const roomItems = (reserve.rooms || {})[room.id]?.placedItems || [];
                  /** Une condition de déverrouillage, remplie ou non. */
                  const requirement = (ok, label) => (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px',
                      borderRadius: 20, fontSize: '.63rem', fontWeight: 700, whiteSpace: 'nowrap',
                      background: ok ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.34)',
                      color: ok ? '#EAF6E4' : 'rgba(255,255,255,.62)' }}>
                      {ok ? <Check size={10} strokeWidth={3} /> : <X size={10} strokeWidth={3} />}
                      {label}
                    </span>
                  );
                  return (
                    <motion.div key={room.id}
                      whileHover={isUnlocked ? { y: -3 } : {}} transition={{ duration: .22, ease: 'easeOut' }}
                      onClick={() => isUnlocked && setActiveRoomId(room.id)}
                      style={{ position: 'relative', borderRadius: 18, overflow: 'hidden',
                        background: 'var(--bg-card)', cursor: isUnlocked ? 'pointer' : 'default',
                        boxShadow: isUnlocked ? '0 8px 22px -14px rgba(0,0,0,.65)' : 'none' }}>
                      <div style={{ position: 'relative', width: '100%', aspectRatio: '4/3', containerType: 'inline-size' }}>
                        <img src={room.image} alt="" draggable={false}
                          style={{ width: '100%', height: '100%', objectFit: 'cover',
                            filter: isUnlocked ? 'none' : 'brightness(.3) saturate(.35)' }} />
                        {/* Miniatures des objets placés */}
                        {isUnlocked && [...roomItems].sort((a, b) => a.y - b.y).map(p => {
                          const it = itemById(p.itemId);
                          if (!it) return null;
                          const FLOOR_START = 68;
                          const sizePct = p.y <= FLOOR_START ? 16 : 16 + ((p.y - FLOOR_START) / (100 - FLOOR_START)) * 10;
                          const sz = sizePct * (p.scale ?? 1) * (it.size ?? 1);
                          return (
                            <div key={p.uid} style={{ position: 'absolute',
                              left: `${p.x}%`, top: `${p.y}%`,
                              width: `${sz}cqw`, height: `${sz}cqw`,
                              transform: `translate(-50%, -50%) rotate(${p.rot || 0}deg)`,
                              zIndex: p.z != null ? 200 + p.z : Math.round(p.y) }}>
                              {it.image
                                ? <img src={it.image} alt="" draggable={false}
                                    style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                                : <span style={{ fontSize: `${sz * 0.8}cqw` }}>{it.emoji}</span>}
                            </div>
                          );
                        })}
                      </div>

                      {isUnlocked ? (
                        /* Bandeau du bas : nom de la pièce + nombre d'objets */
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 400,
                          display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8,
                          padding: '30px 12px 11px', pointerEvents: 'none',
                          background: 'linear-gradient(transparent, rgba(18,12,6,.82))' }}>
                          <div style={{ minWidth: 0, fontSize: '.74rem', fontWeight: 700, color: '#fff',
                            textShadow: '0 1px 3px rgba(0,0,0,.5)' }}>
                            {roomItems.length === 0 ? 'Vide pour l\'instant'
                              : `${roomItems.length} objet${roomItems.length > 1 ? 's' : ''}`}
                          </div>
                          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                            background: 'rgba(255,255,255,.9)', color: SCENE.ink }}>
                            <ChevronRight size={15} strokeWidth={2.6} />
                          </span>
                        </div>
                      ) : (
                        /* Voile de verrouillage : conditions + action */
                        <div style={{ position: 'absolute', inset: 0, zIndex: 400, display: 'flex',
                          flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,255,255,.14)',
                            color: 'rgba(255,255,255,.82)' }}>
                            <Lock size={16} strokeWidth={2.2} />
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'center' }}>
                            {requirement(xpOk, `${room.unlockXp} XP`)}
                            {requirement(coinsOk, `${room.unlockCoins} pièces`)}
                          </div>
                          {/* Progression vers le palier d'XP, tant qu'il n'est pas atteint */}
                          {!xpOk && (
                            <div style={{ width: '70%', maxWidth: 130, height: 4, borderRadius: 10, overflow: 'hidden',
                              background: 'rgba(255,255,255,.16)' }}>
                              <div style={{ width: `${Math.min(100, (userXp / room.unlockXp) * 100)}%`, height: '100%',
                                borderRadius: 10, background: 'rgba(255,255,255,.75)' }} />
                            </div>
                          )}
                          {canUnlock && (
                            <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: .95 }}
                              onClick={e => { e.stopPropagation(); unlockRoom(room.id, room.unlockCoins); }}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 2,
                                padding: '7px 14px', borderRadius: 20, border: 'none', cursor: 'pointer',
                                background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.72rem', fontWeight: 800 }}>
                              Débloquer · {room.unlockCoins} <CoinIcon size={13} />
                            </motion.button>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VUE PIÈCE — si une pièce est sélectionnée */}
          {activeRoomId && (() => {
            const roomDef = ROOMS.find(r => r.id === activeRoomId);
            const placedItems = getPlacedItems();
            return (<>
            {/* Barre supérieure : retour + nom de la pièce + compteur */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <motion.button whileTap={{ scale: .95 }}
                onClick={() => { setActiveRoomId(null); setSelectedUid(null); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '7px 13px 7px 9px',
                  borderRadius: 20, border: 'none', background: 'var(--bg-card)', color: 'var(--text-secondary)',
                  fontSize: '.75rem', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                <ChevronLeft size={15} strokeWidth={2.4} />
                Ma maison
              </motion.button>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: '.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                {placedItems.length} objet{placedItems.length > 1 ? 's' : ''}
              </span>
            </div>

            {/* La pièce */}
            <div className="room-canvas" ref={el => {
                roomRef.current = el;
                if (el) {
                  const r = el.getBoundingClientRect();
                  if (r.width && (r.width !== roomSize.w || r.height !== roomSize.h)) {
                    setRoomSize({ w: r.width, h: r.height });
                  }
                }
              }}
              onPointerDown={e => { if (e.target === e.currentTarget) setSelectedUid(null); }}
              style={{ position: 'relative', width: '100%', aspectRatio: '1024 / 768',
              maxWidth: 760, margin: '0 auto', borderRadius: 20, overflow: 'hidden',
              containerType: 'inline-size', isolation: 'isolate', zIndex: 0,
              background: 'var(--bg-card)',
              backgroundImage: `url(${roomDef?.image})`, backgroundSize: 'contain',
              backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
              boxShadow: '0 14px 34px -22px rgba(0,0,0,.75), inset 0 0 0 1px rgba(255,255,255,.05)',
              userSelect: 'none', WebkitUserSelect: 'none' }}>

              {/* Objets placés — positionnés 100% par Motion (x/y en pixels) */}
              {roomSize.w > 0 && [...placedItems].sort((a, b) => a.y - b.y).map(placed => {
                const p = withPreview(placed);
                const item = itemById(p.itemId);
                if (!item) return null;
                const { sizePx, px, py } = objectBox(p, item);
                // ordre : manuel (z) si défini, sinon automatique par la hauteur
                const zOrder = p.z != null ? 200 + p.z : Math.round(p.y);
                return (
                  <motion.div key={p.uid}
                    drag={!p.locked} dragMomentum={false} dragElastic={0}
                    dragConstraints={roomRef}
                    initial={false}
                    animate={{ x: px, y: py }}
                    transition={{ type: false }}
                    onTap={() => handleTap(p.uid)}
                    onDragStart={() => { setSelectedUid(p.uid); setDraggingUid(p.uid); }}
                    onDragEnd={(e, info) => {
                      setDraggingUid(null);
                      const finalPx = px + info.offset.x + sizePx / 2;
                      const finalPy = py + info.offset.y + sizePx / 2;
                      const nx = (finalPx / roomSize.w) * 100;
                      const ny = (finalPy / roomSize.h) * 100;
                      moveObject(p.uid, Math.max(3, Math.min(97, nx)), Math.max(3, Math.min(97, ny)));
                    }}
                    whileDrag={{ scale: 1.08 }}
                    style={{ position: 'absolute', left: 0, top: 0,
                      width: sizePx, height: sizePx,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      cursor: p.locked ? 'default' : 'grab', touchAction: 'none', zIndex: zOrder,
                      borderRadius: 12,
                      filter: 'drop-shadow(0 3px 3px rgba(0,0,0,.28))' }}>
                    <div style={{ pointerEvents: 'none', width: '100%', height: '100%',
                      transform: `rotate(${p.rot || 0}deg)`,
                      display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {item.image
                        ? <img src={item.image} alt={item.name} draggable={false}
                            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block',
                              userSelect: 'none', WebkitUserSelect: 'none', pointerEvents: 'none' }} />
                        : <span style={{ fontSize: sizePx * 0.8, lineHeight: 1, userSelect: 'none' }}>{item.emoji}</span>}
                    </div>
                  </motion.div>
                );
              })}

              {/* Pièce vide : une invitation discrète, jamais un cadre */}
              {placedItems.length === 0 && (
                <div style={{ position: 'absolute', inset: 0, zIndex: 500, display: 'flex',
                  alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
                  <span style={{ padding: '8px 16px', borderRadius: 20, fontSize: '.76rem', fontWeight: 600,
                    background: 'rgba(18,12,6,.6)', color: 'rgba(255,255,255,.9)', backdropFilter: 'blur(6px)' }}>
                    Cette pièce attend ses premiers meubles
                  </span>
                </div>
              )}

              {/* The selected object: its frame, its handles and its bubble (out of the way while it is dragged) */}
              {roomSize.w > 0 && draggingUid !== selectedUid && (() => {
                const placed = placedItems.find(o => o.uid === selectedUid);
                const item = placed && itemById(placed.itemId);
                if (!item) return null;
                const p = withPreview(placed);
                const { sizePx, px, py } = objectBox(p, item);
                // A handle being dragged previews its value; its last one is saved.
                const change = key => (value, done) => {
                  if (done) { setPreview(null); updateObject(p.uid, { [key]: value }); }
                  else setPreview({ uid: p.uid, patch: { [key]: value } });
                };
                return (
                  <RoomSelection key={p.uid} box={{ x: px, y: py, size: sizePx }}
                    roomW={roomSize.w} roomH={roomSize.h} roomRef={roomRef}
                    rot={p.rot || 0} scale={p.scale ?? 1} locked={!!p.locked}
                    onRotate={change('rot')} onScale={change('scale')}
                    onFront={() => bringFront(p.uid)} onBack={() => sendBack(p.uid)}
                    onToggleLock={() => updateObject(p.uid, { locked: !p.locked })}
                    onRemove={() => { removeObject(p.uid); setSelectedUid(null); }} />
                );
              })()}
            </div>

            {/* Ajouter un objet */}
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .96 }}
              onClick={() => setAddPickerOpen(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, alignSelf: 'center',
                padding: '10px 20px', borderRadius: 22, border: 'none', cursor: 'pointer',
                background: 'var(--accent)', color: 'var(--bg-base)', fontWeight: 700, fontSize: '.82rem',
                boxShadow: '0 6px 16px -8px var(--accent-glow)' }}>
              <Plus size={16} strokeWidth={2.6} />
              Ajouter un objet
            </motion.button>
            <p style={{ margin: 0, textAlign: 'center', fontSize: '.7rem', color: 'var(--text-muted)' }}>
              {t('house.editHint')}
            </p>
            </>);
          })()}
          </motion.div>
        )}

      </AnimatePresence>

      {/* Sélecteur d'objet à ajouter */}
      <AnimatePresence>
        {addPickerOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => e.target === e.currentTarget && setAddPickerOpen(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', backdropFilter: 'blur(10px)',
              zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
            <motion.div initial={{ scale: .92, y: 20 }} animate={{ scale: 1, y: 0 }}
              style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18,
                padding: '1.4rem', width: 400, maxWidth: '100%', maxHeight: '80vh', overflowY: 'auto',
                display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h3 style={{ margin: 0, fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Ajouter un objet
                </h3>
                <button onClick={() => setAddPickerOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}>×</button>
              </div>
              {addPickerOptions.length === 0 ? (
                <p style={{ fontSize: '.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1rem 0' }}>
                  Aucun objet disponible.<br />Achètes-en dans la boutique !
                </p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
                  {addPickerOptions.map(item => (
                    <motion.button key={item.id} whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }}
                      onClick={() => addObject(item.id)}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                        padding: '10px 6px', borderRadius: 12, border: '1px solid var(--border)',
                        background: 'var(--bg-card)', cursor: 'pointer' }}>
                      <ItemVisual item={item} size={32} />
                      <span style={{ fontSize: '.62rem', color: 'var(--text-secondary)', textAlign: 'center' }}>{item.name}</span>
                      <span style={{ fontSize: '.58rem', color: 'var(--text-muted)' }}>×{availableCount(item.id)}</span>
                    </motion.button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}