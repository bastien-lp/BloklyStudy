/**
 * HomeView — the Réserve's home tab: the house, its garden, the edit modes.
 * --------------------------------------------------------------------------
 * Owns the VIEW state only — what is focused (the whole house, a room, the
 * garden), the edit mode, what is selected, what is previewed — and composes
 * the scene (HouseScene) with the toolbar of the moment:
 *
 *   whole house  Décorer / Aménager: tap a room to open it in that mode,
 *                tap the garden to open it. Construire: "+" slots in the
 *                scene (or one button per floor in the toolbar),
 *                BuildToolbar docked below. The bamboo's pill shows here.
 *   room         Décorer: furniture moved in the scene, handles of the
 *                selected object (RoomSelection), DecorToolbar.
 *                Aménager: ArrangeToolbar (paint, wallpaper, floor…).
 *   garden       GardenToolbar: the bamboo panel, or the garden's decor.
 *
 * Every change is a new house (pure operations of lib/house/houseModel.js)
 * handed to `onSaveHouse(next, price)`, which the page writes; it answers
 * false when the coins fall short. A paid option is previewed in the scene
 * before it is bought (`stylePreview`), and nothing is saved until then.
 * See docs/house-system.md §5.
 *
 * Props:
 *   house, coins, purchasedCounts
 *   bamboo           { pool, by, autoCut } (the garden, version 3)
 *   bambooView       { pct, segments, ripe } what the stalk shows now
 *   rules, subjects, species, harvester, tints
 *   cutFx, cutting   the cut being animated (page state)
 *   entry            where to open: { view, selectUid } (the shop's "place it now")
 *   note             the one-time garden note ({ refund, seen }) or null
 *   onSaveHouse(next, price) → boolean
 *   onCut(), onBuyHarvester(), onGoShop(), onDismissNote()
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, Hammer, Paintbrush, Sofa, Scissors, X, Sprout } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { SHOP_CATALOG, itemById, defaultSpot, countDrawn } from '../../lib/houseCatalog';
import {
  moduleById, placedCounts, setPlaced, setModuleStyle, setModuleKind, setExterior, setGardenLook,
  withUnlock, addModule, addFloor, enlargeModule, nextWidth, placeGardenItem, moveGardenItem,
  storeGardenItem, removeModule, TERRACE_KIND,
} from '../../lib/house/houseModel';
import { HOUSE_PRICES, optionPrice, enlargePrice } from '../../lib/house/housePrices';
import { furnitureRect, newPlaced } from '../../lib/house/furniture';
import { CoinIcon } from '../GardenScene';
import RoomSelection from '../RoomSelection';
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

/** A unique id (only ever called from event handlers). */
const uniqueId = prefix => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function HomeView({
  house, coins = 0, purchasedCounts = {}, bamboo, bambooView, rules, subjects, species, harvester, tints,
  cutFx, cutting, entry, note,
  onSaveHouse, onCut, onBuyHarvester, onGoShop, onDismissNote,
}) {
  const { t, formatNumber } = useTranslation();
  const [view, setView] = useState(() => entry?.view || { type: 'home' });
  const [mode, setMode] = useState('decorate');
  const [gardenTab, setGardenTab] = useState('bamboo');
  const [selectedUid, setSelectedUid] = useState(() => entry?.selectUid || null);
  const [draggingUid, setDraggingUid] = useState(null);
  const [handlePreview, setHandlePreview] = useState(null);     // { uid, patch } while a handle moves
  const [stylePreview, setStylePreview] = useState(null);       // { scope, patch } an option tried on
  const [buildSel, setBuildSel] = useState(null);               // room selected in Construire
  const [slot, setSlot] = useState(null);                       // "+" slot armed in Construire
  const [gardenSel, setGardenSel] = useState(null);             // garden object selected
  const [dockH, setDockH] = useState(0);
  const dockRef = useRef(null);
  const roomRef = useRef(null);

  const labels = useMemo(() => moduleLabels(house, t), [house, t]);
  const room = view.type === 'room' ? moduleById(house, view.id) : null;
  // A room that disappeared (another device) sends the view back home.
  const current = useMemo(() => (view.type === 'room' && !room ? { type: 'home' } : view), [view, room]);
  const building = current.type === 'home' && mode === 'build';
  const roomMode = mode === 'arrange' ? 'arrange' : 'decorate';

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
  }, [current.type, building]);

  /* ── Saving ───────────────────────────────────────────────────────────── */
  const save = (next, price = 0) => (next ? onSaveHouse(next, price) : false);

  /* ── Navigation ───────────────────────────────────────────────────────── */
  function clearSelections() {
    setSelectedUid(null);
    setHandlePreview(null);
    setStylePreview(null);
    setGardenSel(null);
    setSlot(null);
  }
  function openRoom(id) {
    clearSelections();
    if (mode === 'build') setMode('decorate');
    setView({ type: 'room', id });
  }
  function openGarden(tab) {
    clearSelections();
    if (tab) setGardenTab(tab);
    setView({ type: 'garden' });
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
  const available = useMemo(() => SHOP_CATALOG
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

  /* ── Garden objects ───────────────────────────────────────────────────── */
  function newGardenSpot() {
    return { x: GARDEN_SPOTS[house.garden.items.length % GARDEN_SPOTS.length], y: 58 };
  }
  function buyGardenItem(kind) {
    const uid = uniqueId('g_');
    if (save(placeGardenItem(house, { uid, kind, ...newGardenSpot() }, false), HOUSE_PRICES.gardenItem[kind])) setGardenSel(uid);
  }
  function placeFromShed(kind) {
    const uid = uniqueId('g_');
    if (save(placeGardenItem(house, { uid, kind, ...newGardenSpot() }, true))) setGardenSel(uid);
  }

  /* ── Scene ────────────────────────────────────────────────────────────── */
  const focus = building ? { type: 'build' } : current.type === 'home' ? { type: 'home' } : current;
  const bottomInset = (current.type === 'home' && !building) ? 64 : dockH + 20;
  const insets = { top: TOP_INSET, bottom: bottomInset };

  const worldOverlay = layout => (
    <>
      {/* the bamboo's state above its crown, in the whole-house view (in the
          garden, the Bamboo tab of the dock says the same) */}
      {current.type === 'home' && !building && (() => {
        const b = layout.garden.bamboo;
        const lift = Math.max(90, bambooView.segments * 44 + 80);
        const ripe = bambooView.ripe;
        const label = ripe
          ? <><Scissors size={14} strokeWidth={2.4} aria-hidden="true" /> {t('homeScene.ready')}</>
          : <><Sprout size={14} strokeWidth={2.4} aria-hidden="true" /> {t('garden.minutesOf', { mins: Math.min(bamboo.pool, rules.minutesPerBamboo), total: rules.minutesPerBamboo })}</>;
        return (
          <div className="hs-pin hs-pin-end" style={{ left: b.x, top: b.y - lift }}>
            <button type="button" className="hv-ready" data-tour="tour-home-slots"
              onClick={() => openGarden('bamboo')}
              style={ripe ? undefined : { background: 'rgba(251,244,231,.9)', fontWeight: 700 }}>
              {label}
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

  // The selected object's handles and bubble, in screen pixels.
  const renderOverlay = (cam, layout) => {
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
          rot={p.rot || 0} scale={p.scale ?? 1} locked={!!p.locked}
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
    <div className={`hv-seg${current.type === 'room' ? ' hv-seg-compact' : ''}`} role="group" aria-label={t('homeScene.modes')}
      data-tour="tour-home-build">
      {/* in a room: Décorer and Aménager; Construire is a whole-house mode */}
      {MODES.filter(m => current.type !== 'room' || m.id !== 'build').map(({ id, Icon }) => {
        const active = (current.type === 'room' ? roomMode : mode) === id;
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
      <BuildToolbar house={house} labels={labels} coins={coins} selectedId={buildSel} slot={slot}
        onPickSlot={s => { setBuildSel(null); setSlot(s); }} onCancelSlot={() => setSlot(null)}
        onAddRoom={buyRoom} onAddFloor={buyFloor} onAddTerrace={buyTerrace}
        onEnlarge={enlarge} onKind={(id, k) => save(setModuleKind(house, id, k))} onRemove={removeRoom}
        onExterior={patch => save(setExterior(house, patch))}
        onBuyExterior={(group, id) => save(withUnlock(setExterior(house, { [group]: id }), group, id), optionPrice(group, id))}
        onPreviewExterior={patch => setStylePreview(patch ? { scope: 'exterior', patch } : null)} />
    );
  } else if (current.type === 'room' && room) {
    dock = roomMode === 'arrange' ? (
      <ArrangeToolbar key={room.id} module={room} house={house} coins={coins}
        onStyle={patch => save(setModuleStyle(house, room.id, patch))}
        onBuy={(group, id) => save(withUnlock(setModuleStyle(house, room.id, { [group]: id }), group, id), optionPrice(group, id))}
        onKind={k => save(setModuleKind(house, room.id, k))}
        onPreview={patch => setStylePreview(patch ? { scope: 'room', patch } : null)} />
    ) : (
      <DecorToolbar count={countDrawn(placed)} available={available} onAdd={addObject} onShop={onGoShop} />
    );
  } else if (current.type === 'garden') {
    dock = (
      <GardenToolbar tab={gardenTab} onTab={tab => { setGardenSel(null); setGardenTab(tab); }}
        bamboo={{ garden: bamboo, rules, subjects, coins, harvester, cutting, onCut, onBuyHarvester }}
        house={house} coins={coins} selectedUid={gardenSel}
        onLook={patch => save(setGardenLook(house, patch))}
        onBuyLook={(group, id) => save(withUnlock(setGardenLook(house, { [group]: id }), group, id), optionPrice(group, id))}
        onPreviewLook={patch => setStylePreview(patch ? { scope: 'garden', patch } : null)}
        onBuyItem={buyGardenItem} onPlaceItem={placeFromShed}
        onStoreItem={uid => { save(storeGardenItem(house, uid)); setGardenSel(null); }}
        onDeselect={() => setGardenSel(null)} />
    );
  }

  const title = current.type === 'room' ? labels[current.id]
    : current.type === 'garden' ? t('homeScene.garden') : null;

  return (
    <div className="hv">
      <HouseScene house={shown} bamboo={bambooView} species={species} tints={tints}
        focus={focus} insets={insets}
        editRoomId={current.type === 'room' && roomMode === 'decorate' ? current.id : null}
        preview={handlePreview}
        onFurnitureSelect={uid => setSelectedUid(uid)}
        onFurnitureMove={(uid, x, y) => updateObject(uid, { x, y })}
        onFurnitureDrag={uid => { setDraggingUid(uid); if (uid) setSelectedUid(uid); }}
        gardenEditable={current.type === 'garden' && gardenTab === 'decor'}
        gardenSelectedUid={gardenSel} onGardenSelect={setGardenSel}
        onGardenMove={(uid, x, y) => save(moveGardenItem(house, uid, x, y))}
        cutFx={cutFx}
        onTapRoom={onTapRoom} onTapGarden={onTapGarden} onTapEmpty={onTapEmpty} onBack={onBack}
        worldOverlay={worldOverlay} renderOverlay={renderOverlay}
        zoomControls={current.type === 'home'}
        ariaLabel={t('homeScene.sceneLabel')} />

      {/* top bar: back and name in a room or the garden, the modes */}
      <div className="hv-top">
        {current.type !== 'home' && (
          <>
            <button type="button" className="hv-round" onClick={goHome} aria-label={t('homeScene.backHouse')} title={t('homeScene.backHouse')}>
              <ChevronLeft size={20} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <span className="hv-title">{title}</span>
          </>
        )}
        <span className="hv-grow" />
        {current.type !== 'garden' && modeSwitch}
        {current.type === 'home' && <span className="hv-grow" />}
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

      {/* keyboard and screen readers: every room and the garden, as buttons */}
      {current.type === 'home' && (
        <div className="hv-sr" role="group" aria-label={t('homeScene.places')}>
          {house.modules.map(m => (
            <button key={m.id} type="button" className="hv-btn hv-btn-quiet" onClick={() => (building ? setBuildSel(m.id) : openRoom(m.id))}>
              {labels[m.id]}
            </button>
          ))}
          <button type="button" className="hv-btn hv-btn-quiet" onClick={() => openGarden()}>{t('homeScene.garden')}</button>
        </div>
      )}

      {/* the one-time note after the bamboo rebalance */}
      <AnimatePresence>
        {note && !note.seen && (
          <motion.div className="hv-note" role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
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
}
