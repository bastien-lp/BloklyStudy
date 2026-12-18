/**
 * HomeView — the Réserve's home tab: the house, its garden, the edit modes.
 * --------------------------------------------------------------------------
 * Owns the VIEW state only — what is focused (the whole house, a room, the
 * garden, the bamboo), the edit mode, what is selected, what is previewed —
 * and composes the scene (HouseScene) with the toolbar of the moment:
 *
 *   whole house  Décorer / Aménager: tap a room or the garden to open it in
 *                that mode, the bamboo to open its panel. Construire: "+"
 *                slots in the scene (or one button per floor in the
 *                toolbar), BuildToolbar docked below. The bamboo's pill
 *                shows here.
 *   room         Décorer: furniture moved in the scene, handles of the
 *                selected object (RoomSelection), DecorToolbar.
 *                Aménager: ArrangeToolbar (paint, wallpaper, floor…).
 *   garden       like a room. Décorer: the student's things set down
 *                outdoors (DecorToolbar: garden objects and trees from the
 *                shed, any other shop item not placed yet), carried
 *                anywhere — the ground, a terrace, a flat roof — the view
 *                panning freely; the selected one's handles turn and resize
 *                it, its bubble takes it out of the garden (RoomSelection
 *                over the whole stage). Aménager: GardenToolbar (ground,
 *                fence, path, horizon).
 *   bamboo       the bamboo's panel (GardenTab): growth, cut, auto-harvest;
 *                the view frames the bamboo and the red panda's way in.
 *
 * Every change is a new house (pure operations of lib/house/houseModel.js)
 * handed to `onSaveHouse(next, price)`, which the page writes; it answers
 * false when the coins fall short. A paid option is previewed in the scene
 * before it is bought (`stylePreview`), and nothing is saved until then.
 *
 * FULL SCREEN: the button at the end of the top bar mounts the same view on
 * document.body over the whole screen (above the app's chrome and its dock),
 * with the coin count in the top bar, and asks the browser for its full
 * screen as well (best effort: lib/fullscreen). The button again, Escape at
 * the whole-house level, or leaving the browser's full screen brings it back.
 * See docs/house-system.md §5.
 *
 * Props:
 *   house, coins, purchasedCounts
 *   bamboo           { pool, by, autoCut } (the garden, version 3)
 *   bambooView       { pct, segments, ripe } what the stalk shows now
 *   bambooCare       my one bamboo's drops this week (lib/bamboo bambooState), or null
 *   rules, subjects, species, harvester, tints
 *   cutFx, cutting   the cut being animated (page state)
 *   harvest          { id } the red panda's harvest being played, or null
 *   note             the one-time garden note ({ refund, seen }) or null
 *   refund           the one-time refund of retired objects ({ coins, seen }) or null
 *   lookRefund       coins just paid back for retired garden options (0: none)
 *   onSaveHouse(next, price) → boolean
 *   onCut(), onGoShop(), onDismissNote(), onDismissRefund(), onDismissLookRefund(),
 *   onHarvestStrike(id), onHarvestDone(id)
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, Hammer, Paintbrush, Sofa, Scissors, X, Sprout, Fullscreen, Minimize, Coins } from 'lucide-react';
import BambooDropsTag from './BambooDropsTag';
import { useTranslation } from '../../i18n';
import { SHOP_CATALOG, itemById, defaultSpot, countDrawn } from '../../lib/houseCatalog';
import {
  moduleById, placedCounts, setPlaced, setModuleStyle, setExterior, setGardenLook,
  withUnlock, addModule, addFloor, enlargeModule, nextWidth, placeGardenItem, moveGardenItem,
  setGardenItem, storeGardenItem, removeModule, isShedKind, TERRACE_KIND,
} from '../../lib/house/houseModel';
import { HOUSE_PRICES, optionPrice, enlargePrice } from '../../lib/house/housePrices';
import { furnitureRect, newPlaced } from '../../lib/house/furniture';
import { gardenItemPlace, gardenRestack } from '../../lib/house/gardenPlace';
import { outdoorSpec } from '../../lib/house/outdoor';
import { CoinIcon } from '../GardenScene';
import { enterFullscreen, exitFullscreen, isFullscreen } from '../../lib/fullscreen';
import RoomSelection from '../RoomSelection';
import GardenTab from '../GardenTab';
import HouseScene from './HouseScene';
import BuildToolbar from './BuildToolbar';
import ArrangeToolbar from './ArrangeToolbar';
import DecorToolbar from './DecorToolbar';
import GardenToolbar from './GardenToolbar';
import { moduleLabels } from './labels';

const MODES = [
  { id: 'decorate', Icon: Sofa },
  { id: 'arrange', Icon: Paintbrush },
  { id: 'build', Icon: Hammer },
];
const TOP_INSET = 64;
/** Where new garden objects are set down (x % of the plot), clear of the bamboo. */
const GARDEN_SPOTS = [16, 36, 52, 88, 26, 44, 8, 60];

/**
 * A one-time note about coins paid back: a title, a line ending with the
 * amount and a coin, and a close button.
 */
function CoinNote({ title, text, onClose }) {
  const { t } = useTranslation();
  return (
    <motion.div className="hv-note" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
      <Coins size={18} strokeWidth={2.2} aria-hidden="true" style={{ color: '#D8A23C', flexShrink: 0, marginTop: 2 }} />
      <div className="hv-grow">
        <div className="hv-strong" style={{ marginBottom: 3 }}>{title}</div>
        <div className="hv-text">
          {/* the coin (a block svg) sits inline, held to its amount by a no-break space */}
          {text}{'\u00A0'}
          <span style={{ display: 'inline-block', verticalAlign: '-2px' }}><CoinIcon size={12} /></span>
        </div>
      </div>
      <button type="button" className="hv-round" onClick={onClose} aria-label={t('common.close')}
        style={{ width: 40, height: 40, boxShadow: 'none', background: 'var(--bg-card)' }}>
        <X size={17} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </motion.div>
  );
}

/** World units between the bamboo's foot and the top of its pill (the pill hangs under it). */
const BAMBOO_PILL_GAP = 10;

/** A unique id (only ever called from event handlers). */
const uniqueId = prefix => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function HomeView({
  house, coins = 0, purchasedCounts = {}, bamboo, bambooView, rules, subjects, species, harvester, tints,
  cutFx, cutting, harvest = null, note, refund = null, lookRefund = 0,
  onSaveHouse, onCut, onGoShop, onDismissNote, onDismissRefund, onDismissLookRefund, onHarvestStrike, onHarvestDone,
  gift = null, // what waits in front of the house (HouseGift), seen from outside only
  bambooCare = null, // my bamboo's drops this week (lib/bamboo), on its pill and in its panel
}) {
  const { t, formatNumber } = useTranslation();
  const [view, setView] = useState({ type: 'home' });
  const [mode, setMode] = useState('decorate');
  const [selectedUid, setSelectedUid] = useState(null);
  const [draggingUid, setDraggingUid] = useState(null);
  const [handlePreview, setHandlePreview] = useState(null);     // { uid, patch } while a handle moves
  const [stylePreview, setStylePreview] = useState(null);       // { scope, patch } an option tried on
  const [buildSel, setBuildSel] = useState(null);               // room selected in Construire
  const [slot, setSlot] = useState(null);                       // "+" slot armed in Construire
  const [gardenSel, setGardenSel] = useState(null);             // garden object selected
  const [gardenDragging, setGardenDragging] = useState(null);   // garden object being carried
  const [gardenPreview, setGardenPreview] = useState(null);     // { uid, patch } while its handle moves
  const [dockH, setDockH] = useState(0);
  const [full, setFull] = useState(false);                      // the house over the whole screen
  const dockRef = useRef(null);
  const roomRef = useRef(null);

  const labels = useMemo(() => moduleLabels(house, t), [house, t]);
  const room = view.type === 'room' ? moduleById(house, view.id) : null;
  // A room that disappeared (another device) sends the view back home.
  const current = useMemo(() => (view.type === 'room' && !room ? { type: 'home' } : view), [view, room]);
  const building = current.type === 'home' && mode === 'build';
  // a room and the garden are in Décorer or Aménager (Construire is the whole house's)
  const roomMode = mode === 'arrange' ? 'arrange' : 'decorate';
  const editsLike = current.type === 'room' || current.type === 'garden';

  // What the scene draws: the house, with an option being tried on.
  const shown = useMemo(() => {
    if (!stylePreview) return house;
    const { scope, patch } = stylePreview;
    if (scope === 'room' && current.type === 'room') return setModuleStyle(house, current.id, patch);
    if (scope === 'exterior') return setExterior(house, patch);
    if (scope === 'garden') return setGardenLook(house, patch);
    return house;
  }, [house, stylePreview, current]);

  // The docked toolbar's height, so the camera frames what stays visible.
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setDockH(Math.round(e.contentRect.height / 24) * 24));
    ro.observe(el);
    return () => ro.disconnect();
  }, [current.type, building, full]);

  /* ── Full screen ──────────────────────────────────────────────────────── */
  // The view leaves the page for document.body (no app chrome, no dock) and
  // asks the browser for its full screen too — best effort: an iPhone has
  // none, and the view covers the viewport by itself.
  function toggleFull() {
    if (full) { setFull(false); exitFullscreen(); return; }
    setFull(true);
    enterFullscreen();
  }
  useEffect(() => {
    if (!full) return undefined;
    let wasFull = isFullscreen();
    // Leaving the browser's full screen (Esc, a back gesture) leaves ours.
    const onChange = () => {
      const now = isFullscreen();
      if (wasFull && !now) setFull(false);
      wasFull = now;
    };
    // Escape not taken by the scene (it backs out of a room first).
    const onKey = e => { if (e.key === 'Escape' && !e.defaultPrevented) { setFull(false); exitFullscreen(); } };
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => {
      root.style.overflow = overflow;
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [full]);
  // Leaving the tab or the page leaves the browser's full screen as well.
  useEffect(() => () => exitFullscreen(), []);

  /* ── Saving ───────────────────────────────────────────────────────────── */
  const save = (next, price = 0) => (next ? onSaveHouse(next, price) : false);

  /* ── Navigation ───────────────────────────────────────────────────────── */
  function clearSelections() {
    setSelectedUid(null);
    setHandlePreview(null);
    setStylePreview(null);
    setGardenSel(null);
    setGardenPreview(null);
    setSlot(null);
  }
  function openRoom(id) {
    clearSelections();
    if (mode === 'build') setMode('decorate');
    setView({ type: 'room', id });
  }
  function openGarden() {
    clearSelections();
    if (mode === 'build') setMode('decorate');
    setView({ type: 'garden' });
  }
  function openBamboo() {
    clearSelections();
    setView({ type: 'bamboo' });
  }
  function goHome() {
    clearSelections();
    setView({ type: 'home' });
  }
  function pickMode(id) {
    setStylePreview(null);
    setSlot(null);
    if (id === 'build' && current.type === 'room') {
      setBuildSel(current.id);
      clearSelections();
      setView({ type: 'home' });
    }
    if (id !== 'build') setBuildSel(null);
    setSelectedUid(null);
    setGardenSel(null);
    setGardenPreview(null);
    setMode(id);
  }

  function onTapRoom(id) {
    if (building) { setBuildSel(id); setSlot(null); return; }
    if (current.type === 'room' && current.id === id) { setSelectedUid(null); return; }
    openRoom(id);
  }
  function onTapGarden() {
    if (building) { setBuildSel(null); setSlot(null); return; }
    if (current.type === 'garden') { setGardenSel(null); return; }
    openGarden();
  }
  function onTapBamboo() {
    if (building) { setBuildSel(null); setSlot(null); return; }
    if (current.type !== 'bamboo') openBamboo();
  }
  function onTapEmpty() {
    setBuildSel(null);
    setSlot(null);
    setSelectedUid(null);
    setGardenSel(null);
  }
  function onBack() {
    if (current.type === 'home') {
      if (mode === 'build') { setMode('decorate'); setBuildSel(null); setSlot(null); setStylePreview(null); }
      return;
    }
    goHome();
  }

  /* ── Furniture (room, Décorer) ────────────────────────────────────────── */
  const placed = room?.placedItems || [];
  const updatePlaced = list => save(setPlaced(house, room.id, list));
  const updateObject = (uid, changes) => updatePlaced(placed.map(p => (p.uid === uid ? { ...p, ...changes } : p)));
  const inHouse = useMemo(() => placedCounts(house), [house]);
  // what can go in a room: every shop item but the garden's own (outdoors only)
  const available = useMemo(() => SHOP_CATALOG
    .filter(item => !item.outdoor)
    .map(item => ({ item, left: (purchasedCounts[item.id] || 0) - (inHouse[item.id] || 0) }))
    .filter(a => a.left > 0), [purchasedCounts, inHouse]);

  function addObject(itemId) {
    // Set down where that kind of object goes: hanging, on the wall, on the floor.
    const item = itemById(itemId);
    if (!item) return;
    const spot = defaultSpot(item);
    const obj = newPlaced(uniqueId(''), itemId, placed, spot.x, spot.y);
    if (updatePlaced([...placed, obj])) setSelectedUid(obj.uid);
  }

  /* ── Building ─────────────────────────────────────────────────────────── */
  function buyRoom(floor) {
    const id = uniqueId('m_');
    if (save(addModule(house, { id, floor, kind: 'living' }), HOUSE_PRICES.module)) { setBuildSel(id); setSlot(null); }
  }
  function buyFloor() {
    const id = uniqueId('m_');
    if (save(addFloor(house, { id, kind: 'bedroom' }), HOUSE_PRICES.floor)) { setBuildSel(id); setSlot(null); }
  }
  function buyTerrace(floor) {
    const id = uniqueId('m_');
    if (save(addModule(house, { id, floor, kind: TERRACE_KIND, terrace: true }), HOUSE_PRICES.terrace)) setBuildSel(id);
  }
  function enlarge(id) {
    const m = moduleById(house, id);
    const to = m && nextWidth(m.width);
    if (to) save(enlargeModule(house, id), enlargePrice(to));
  }
  function removeRoom(id) {
    // its furniture is back among the student's things: placed nowhere any more
    if (save(removeModule(house, id))) setBuildSel(null);
  }

  /* ── Garden objects (garden, Décorer) ─────────────────────────────────── */
  // What can go outdoors: the shed's garden objects and trees first, then
  // every other shop item owned and placed nowhere.
  const outdoorAvailable = useMemo(() => {
    const left = item => (item.outdoor
      ? house.garden.stock[item.id] || 0
      : (purchasedCounts[item.id] || 0) - (inHouse[item.id] || 0));
    const all = SHOP_CATALOG.map(item => ({ item, left: left(item) })).filter(a => a.left > 0);
    return [...all.filter(a => a.item.outdoor), ...all.filter(a => !a.item.outdoor)];
  }, [house.garden.stock, purchasedCounts, inHouse]);

  function newGardenSpot() {
    return { x: GARDEN_SPOTS[house.garden.items.length % GARDEN_SPOTS.length], y: 58 };
  }
  /** Sets one of the student's things down outdoors: from the shed, or one not placed yet. */
  function placeOutdoors(kind) {
    if (!isShedKind(kind) && (purchasedCounts[kind] || 0) - (inHouse[kind] || 0) <= 0) return;
    const uid = uniqueId('g_');
    if (save(placeGardenItem(house, { uid, kind, ...newGardenSpot() }))) setGardenSel(uid);
  }

  /* ── Scene ────────────────────────────────────────────────────────────── */
  // The garden in Décorer: its objects go anywhere, so the view pans and zooms.
  const gardenDecor = current.type === 'garden' && roomMode === 'decorate';
  const focus = building ? { type: 'build' }
    : current.type === 'home' ? { type: 'home' }
    : current.type === 'garden' ? { type: 'garden', id: '' }
    : current.type === 'bamboo' ? { type: 'garden', id: 'bamboo' }
    : current;
  const bottomInset = (current.type === 'home' && !building) ? 64 : dockH + 20;
  const insets = { top: TOP_INSET, bottom: bottomInset };

  const worldOverlay = layout => (
    <>
      {/* the bamboo's state under its foot, in the whole-house view (its
          panel, opened by a tap on it or on this pill, says the same) */}
      {current.type === 'home' && !building && (() => {
        const b = layout.garden.bamboo;
        const ripe = bambooView.ripe;
        const label = ripe
          ? <><Scissors size={14} strokeWidth={2.4} aria-hidden="true" /> {t('homeScene.ready')}</>
          : <><Sprout size={14} strokeWidth={2.4} aria-hidden="true" /> {t('garden.minutesOf', { mins: Math.min(bamboo.pool, rules.minutesPerBamboo), total: rules.minutesPerBamboo })}</>;
        return (
          <div className="hs-pin hs-pin-end hs-pin-below" style={{ left: b.x, top: b.y + BAMBOO_PILL_GAP }}>
            <button type="button" className="hv-ready" data-tour="tour-home-slots"
              onClick={openBamboo}
              style={ripe ? undefined : { background: 'rgba(251,244,231,.9)', fontWeight: 700 }}>
              {label}
              {/* the drops my one bamboo got this week (lib/bamboo), and mine to give */}
              <BambooDropsTag care={bambooCare} own />
            </button>
          </div>
        );
      })()}

      {/* Construire: the "+" slots and the selected room */}
      {building && layout.slots.map(s => {
        const armed = slot?.type === s.type && slot?.floor === s.floor;
        return (
          <div key={`${s.type}${s.floor}`} className="hs-pin hs-pin-fit" style={{ left: s.cx, top: s.cy }}>
            <button type="button" className="hv-slot" aria-pressed={armed}
              aria-label={s.type === 'floor' ? t('homeScene.addFloor') : t('homeScene.addRoom')}
              onClick={() => { setBuildSel(null); setSlot(armed ? null : { type: s.type, floor: s.floor }); }}>
              <span style={{ fontSize: 26, lineHeight: 1, fontWeight: 300 }} aria-hidden="true">+</span>
            </button>
          </div>
        );
      })}
      {building && buildSel && (() => {
        const b = layout.modules.find(m => m.id === buildSel);
        return b ? (
          <div aria-hidden="true" style={{ position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, pointerEvents: 'none',
            boxShadow: 'inset 0 0 0 calc(3px * var(--inv-k, 1)) var(--accent)' }} />
        ) : null;
      })()}
    </>
  );

  // The selected garden object's handles and bubble, over the whole stage.
  const gardenOverlay = (cam, layout, stageSize) => {
    if (!gardenDecor || !gardenSel || gardenDragging === gardenSel || !stageSize) return null;
    const raw = house.garden.items.find(it => it.uid === gardenSel);
    const spec = raw && outdoorSpec(raw.kind);
    if (!spec) return null;
    const it = gardenPreview?.uid === raw.uid ? { ...raw, ...gardenPreview.patch } : raw;
    // where it is drawn (gardenPlace), in screen pixels: a square around it
    const at = gardenItemPlace(it, layout, house.garden.fence);
    const size = Math.max(at.w, at.h) * cam.k;
    const cx = at.x * cam.k + cam.x;
    const cy = (at.y - at.lift - at.h / 2) * cam.k + cam.y;
    const box = { x: cx - size / 2, y: cy - size / 2, size };
    const change = key => (value, done) => {
      if (done) { setGardenPreview(null); save(setGardenItem(house, it.uid, { [key]: value })); }
      else setGardenPreview({ uid: it.uid, patch: { [key]: value } });
    };
    // the arrows: in front of or behind the other objects, and behind the house
    const restack = dir => {
      const changes = gardenRestack(house.garden.items, it.uid, dir, layout, house.garden.fence);
      if (changes) save(setGardenItem(house, it.uid, changes));
    };
    return (
      <div ref={roomRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <RoomSelection key={it.uid} box={box} roomW={stageSize.w} roomH={stageSize.h} roomRef={roomRef}
          rot={it.rot || 0} scale={it.scale ?? 1} canRotate={!spec.pet}
          onRotate={change('rot')} onScale={change('scale')}
          onFront={() => restack('front')} onBack={() => restack('back')}
          onRemove={() => { save(storeGardenItem(house, it.uid)); setGardenSel(null); }}
          removeLabel={t('house.removeOutdoors')} />
      </div>
    );
  };

  // The selected object's handles and bubble, in screen pixels.
  const renderOverlay = (cam, layout, stageSize) => {
    if (current.type === 'garden') return gardenOverlay(cam, layout, stageSize);
    if (current.type !== 'room' || roomMode !== 'decorate' || !selectedUid || draggingUid === selectedUid) return null;
    const b = layout.modules.find(m => m.id === current.id);
    const raw = placed.find(p => p.uid === selectedUid);
    const item = raw && itemById(raw.itemId);
    if (!b || !item) return null;
    const p = handlePreview?.uid === raw.uid ? { ...raw, ...handlePreview.patch } : raw;
    const rw = b.w * cam.k;
    const rh = b.h * cam.k;
    // where the object is drawn (kept inside the room), in screen pixels
    const at = furnitureRect(p, item, b.w, b.h);
    const side = at.side * cam.k;
    const box = { x: (at.x / 100) * rw - side / 2, y: (at.y / 100) * rh - side / 2, size: side };
    const change = key => (value, done) => {
      if (done) { setHandlePreview(null); updateObject(p.uid, { [key]: value }); }
      else setHandlePreview({ uid: p.uid, patch: { [key]: value } });
    };
    return (
      <div ref={roomRef} style={{ position: 'absolute', left: b.x * cam.k + cam.x, top: b.y * cam.k + cam.y,
        width: rw, height: rh, pointerEvents: 'none' }}>
        <RoomSelection key={p.uid} box={box} roomW={rw} roomH={rh} roomRef={roomRef}
          rot={p.rot || 0} scale={p.scale ?? 1} locked={!!p.locked} canRotate={!item.pet}
          onRotate={change('rot')} onScale={change('scale')}
          onFront={() => updateObject(p.uid, { z: Math.max(0, ...placed.map(o => o.z || 0)) + 1 })}
          onBack={() => updateObject(p.uid, { z: Math.min(0, ...placed.map(o => o.z || 0)) - 1 })}
          onToggleLock={() => updateObject(p.uid, { locked: !p.locked })}
          onRemove={() => { updatePlaced(placed.filter(o => o.uid !== p.uid)); setSelectedUid(null); }} />
      </div>
    );
  };

  /* ── Chrome ───────────────────────────────────────────────────────────── */
  const modeSwitch = (
    <div className={`hv-seg${editsLike ? ' hv-seg-compact' : ''}`} role="group" aria-label={t('homeScene.modes')}
      data-tour="tour-home-build">
      {/* in a room or the garden: Décorer and Aménager; Construire is a whole-house mode */}
      {MODES.filter(m => !editsLike || m.id !== 'build').map(({ id, Icon }) => {
        const active = (editsLike ? roomMode : mode) === id;
        return (
          <button key={id} type="button" aria-pressed={active} onClick={() => pickMode(id)}>
            {active && <motion.span layoutId="hvModePill" className="hv-seg-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
            <span className="hv-seg-label">{t(`homeScene.mode.${id}`)}</span>
          </button>
        );
      })}
    </div>
  );

  let dock = null;
  if (building) {
    dock = (
      <BuildToolbar house={house} coins={coins} selectedId={buildSel} slot={slot}
        onPickSlot={s => { setBuildSel(null); setSlot(s); }} onCancelSlot={() => setSlot(null)}
        onAddRoom={buyRoom} onAddFloor={buyFloor} onAddTerrace={buyTerrace}
        onEnlarge={enlarge} onRemove={removeRoom}
        onExterior={patch => save(setExterior(house, patch))}
        onBuyExterior={(group, id) => save(withUnlock(setExterior(house, { [group]: id }), group, id), optionPrice(group, id))}
        onPreviewExterior={patch => setStylePreview(patch ? { scope: 'exterior', patch } : null)} />
    );
  } else if (current.type === 'room' && room) {
    dock = roomMode === 'arrange' ? (
      <ArrangeToolbar key={room.id} module={room} house={house} coins={coins}
        onStyle={patch => save(setModuleStyle(house, room.id, patch))}
        onBuy={(group, id) => save(withUnlock(setModuleStyle(house, room.id, { [group]: id }), group, id), optionPrice(group, id))}
        onPreview={patch => setStylePreview(patch ? { scope: 'room', patch } : null)} />
    ) : (
      <DecorToolbar count={countDrawn(placed)} available={available} onAdd={addObject} onShop={onGoShop} />
    );
  } else if (current.type === 'garden') {
    dock = roomMode === 'arrange' ? (
      <GardenToolbar house={house} coins={coins}
        onLook={patch => save(setGardenLook(house, patch))}
        onBuyLook={(group, id) => save(withUnlock(setGardenLook(house, { [group]: id }), group, id), optionPrice(group, id))}
        onPreviewLook={patch => setStylePreview(patch ? { scope: 'garden', patch } : null)} />
    ) : (
      <DecorToolbar count={house.garden.items.length} available={outdoorAvailable} onAdd={placeOutdoors} onShop={onGoShop}
        emptyText={t('homeScene.gardenEmpty')} hint={t('homeScene.itemsHint')} />
    );
  } else if (current.type === 'bamboo') {
    dock = <GardenTab garden={bamboo} rules={rules} subjects={subjects} harvester={harvester}
      cutting={cutting} onCut={onCut} onGoShop={onGoShop} care={bambooCare} />;
  }

  // Rooms carry no name (removed 2026-12-11): only the garden and the bamboo have a title.
  const title = current.type === 'garden' ? t('homeScene.garden')
    : current.type === 'bamboo' ? t('homeScene.gardenTab.bamboo') : null;

  // The one-time notes, one at a time: the bamboo rebalance, then the refunds.
  const noteOpen = !!note && !note.seen;
  const refundOpen = !noteOpen && !!refund && !refund.seen && refund.coins > 0;
  const looksOpen = !noteOpen && !refundOpen && lookRefund > 0;

  const stage = (
    <div className={`hv${full ? ' is-full' : ''}`}>
      <HouseScene house={shown} bamboo={bambooView} species={species} tints={tints}
        focus={focus} insets={insets}
        editRoomId={current.type === 'room' && roomMode === 'decorate' ? current.id : null}
        selectedUid={selectedUid}
        preview={handlePreview}
        onFurnitureSelect={uid => setSelectedUid(uid)}
        onFurnitureMove={(uid, x, y) => updateObject(uid, { x, y })}
        onFurnitureDrag={uid => { setDraggingUid(uid); if (uid) setSelectedUid(uid); }}
        gardenEditable={gardenDecor}
        gardenSelectedUid={gardenSel} gardenPreview={gardenPreview} onGardenSelect={setGardenSel}
        onGardenMove={(uid, spot) => save(moveGardenItem(house, uid, spot))}
        onGardenDrag={uid => { setGardenDragging(uid); if (uid) setGardenSel(uid); }}
        freeCamera={gardenDecor}
        cutFx={cutFx}
        harvest={harvest} onHarvestStrike={onHarvestStrike} onHarvestDone={onHarvestDone}
        onTapBamboo={onTapBamboo} onTapRoom={onTapRoom} onTapGarden={onTapGarden} onTapEmpty={onTapEmpty} onBack={onBack}
        worldOverlay={worldOverlay} renderOverlay={renderOverlay}
        zoomControls={current.type === 'home' || gardenDecor}
        ariaLabel={t('homeScene.sceneLabel')} />

      {/* top bar: back and name in a room or the garden, the modes */}
      <div className="hv-top">
        {current.type !== 'home' && (
          <>
            <button type="button" className="hv-round" onClick={goHome} aria-label={t('homeScene.backHouse')} title={t('homeScene.backHouse')}>
              <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
            </button>
            {/* beside the mode switch, the garden's title makes way on the narrowest phones */}
            {title && <span className={`hv-title${editsLike ? ' hv-title-opt' : ''}`}>{title}</span>}
          </>
        )}
        <span className="hv-grow" />
        {current.type !== 'bamboo' && modeSwitch}
        {current.type === 'home' && <span className="hv-grow" />}
        {/* the page's coin counter is hidden behind the full screen */}
        {full && (
          <span className="hv-title hv-coins" aria-label={t('homeScene.coinsA11y', { count: coins })}>
            <CoinIcon size={15} />
            <span aria-hidden="true">{formatNumber(coins)}</span>
          </span>
        )}
        <button type="button" className="hv-round" onClick={toggleFull} aria-pressed={full}
          aria-label={t(full ? 'homeScene.exitFullscreen' : 'homeScene.fullscreen')}
          title={t(full ? 'homeScene.exitFullscreen' : 'homeScene.fullscreen')}>
          {full
            ? <Minimize size={18} strokeWidth={2.4} aria-hidden="true" />
            : <Fullscreen size={18} strokeWidth={2.4} aria-hidden="true" />}
        </button>
      </div>

      {/* the toolbar of the moment */}
      {dock ? (
        <div ref={dockRef} className="hv-dock" key={`${current.type}-${building}`}>
          {dock}
        </div>
      ) : (
        <div className="hv-top" style={{ top: 'auto', bottom: 12, justifyContent: 'center' }}>
          <span className="hv-title hv-hint">
            {mode === 'arrange' ? t('homeScene.hintArrange') : t('homeScene.hintDecorate')}
          </span>
        </div>
      )}

      {current.type === 'home' && !dock && gift}

      {/* keyboard and screen readers: every room and the garden, as buttons */}
      {current.type === 'home' && (
        <div className="hv-sr" role="group" aria-label={t('homeScene.places')}>
          {house.modules.map(m => (
            <button key={m.id} type="button" className="hv-btn hv-btn-quiet" onClick={() => (building ? setBuildSel(m.id) : openRoom(m.id))}>
              {labels[m.id]}
            </button>
          ))}
          <button type="button" className="hv-btn hv-btn-quiet" onClick={openGarden}>{t('homeScene.garden')}</button>
          <button type="button" className="hv-btn hv-btn-quiet" onClick={openBamboo}>{t('homeScene.gardenTab.bamboo')}</button>
        </div>
      )}

      {/* the one-time notes: the bamboo rebalance first, then the refunds of retired objects and options */}
      <AnimatePresence>
        {refundOpen && (
          <CoinNote key="refund" title={t('homeScene.refundTitle')} onClose={onDismissRefund}
            text={t('homeScene.refundText', { coins: formatNumber(refund.coins) })} />
        )}
        {looksOpen && (
          <CoinNote key="looks" title={t('homeScene.lookRefundTitle')} onClose={onDismissLookRefund}
            text={t('homeScene.lookRefundText', { coins: formatNumber(lookRefund) })} />
        )}
        {noteOpen && (
          <motion.div key="garden" className="hv-note" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Sprout size={18} strokeWidth={2.2} aria-hidden="true" style={{ color: 'var(--success, #4F7A38)', flexShrink: 0, marginTop: 2 }} />
            <div className="hv-grow">
              <div className="hv-strong" style={{ marginBottom: 3 }}>{t('homeScene.noteTitle')}</div>
              <div className="hv-text">
                {t('homeScene.noteText', { minutes: rules.minutesPerBamboo })}
                {note.refund > 0 && (
                  // the coin (a block svg) sits inline, held to its amount by a no-break space
                  <> {t('homeScene.noteRefund', { coins: formatNumber(note.refund) })}{'\u00A0'}
                    <span style={{ display: 'inline-block', verticalAlign: '-2px' }}><CoinIcon size={12} /></span></>
                )}
              </div>
            </div>
            <button type="button" className="hv-round" onClick={onDismissNote} aria-label={t('common.close')}
              style={{ width: 40, height: 40, boxShadow: 'none', background: 'var(--bg-card)' }}>
              <X size={17} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
  // Full screen: the same view, mounted on document.body above the app.
  return full ? createPortal(stage, document.body) : stage;
}
