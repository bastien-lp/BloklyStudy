/**
 * HouseScene — the home scene: a house and its garden on one stage.
 * --------------------------------------------------------------------------
 * Used by the Réserve (HomeView, editable) and by the visit screen
 * (HouseVisit, readOnly). It owns the camera and the gestures; what may be
 * edited and what happens on a tap is decided by its parent.
 *
 * LAYERS (world units, one transformed element; docs/house-system.md §4):
 *   0. sky SVG — the sky, its stars, the sun and the moon (SkyLayer), then
 *      the painted horizon, by day and by night (Backdrop, HTML);
 *   1. ground SVG — the ground and the garden's fixed decor (HomeGarden);
 *      then the garden objects sent behind the house (GardenObjects, and
 *      their lights' glows), seen through its windows;
 *   2. house SVG — the rooms (RoomBack), the shell (HouseStructure);
 *   2b. the furniture of each room (FurnitureLayer, HTML); a pet wanders
 *      along its whole floor (`spanLo` / `spanHi`), through the other rooms
 *      — the rooms with a pet are drawn last, so a pet walking into another
 *      room stays in front of its furniture;
 *   3. the garden objects standing on terraces (GardenObjects, HTML, its own
 *      stacking context);
 *   4. front SVG — terrace railings and the rooms' night lighting
 *      (LightingLayer): the glass railing stays in front of what stands on
 *      the terrace;
 *   5. the garden objects on the ground and on the flat roofs, the bamboo
 *      and the harvesting red panda (GardenObjects, HarvestPanda): in front
 *      of the house, so one on the front strip covers it;
 *   6. the glows of the garden's lights on the ground (GardenGlows);
 *   7. `worldOverlay`: parent's elements in world units (build slots, the
 *      ready cue), which can keep a constant screen size with
 *      `transform: scale(var(--inv-k))`.
 * Then `renderOverlay(camera, layout, stage)` in screen pixels (selection
 * handles; `stage` is the stage's { w, h }).
 *
 * GESTURES: in the whole-house view, drag to pan, pinch or wheel to zoom,
 * always within the scene (boundCam: the view never leaves the world).
 * Everywhere, a tap on the bamboo calls onTapBamboo, on a room onTapRoom,
 * on the rest of the garden onTapGarden. In a focused view (a room, the
 * garden), a swipe right or down, a pinch out, or Escape calls onBack —
 * unless `freeCamera` (the garden in Décorer, where an object can be
 * carried anywhere): the view then pans and zooms like the whole house.
 * Objects being edited stop their own pointer events, so dragging a chair
 * never pans the scene.
 *
 * PERFORMANCE: the layers are memoised on what they draw, and the props they
 * get are kept stable (the layout's own boxes, callbacks that never change),
 * so the sky's readings re-render the sky and little else. What moves for
 * long (the bamboo's sway and glow, the horizon's dusk) is a transform or an
 * opacity on an HTML box, which the compositor plays without repainting the
 * scene under it; the night's veils use as few SVG masks, over as little
 * area, as they can (HomeGarden).
 *
 * Props: see the destructuring below.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { Plus, Minus, Maximize2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { layoutHouse } from '../../lib/house/houseLayout';
import { GROUND_IMAGES, OPTION_GROUPS } from '../../lib/house/materials';
import { gardenLayer } from '../../lib/house/gardenPlace';
import { itemById } from '../../lib/houseCatalog';
import useDayPhase from './useDayPhase';
import useCamera, { fitRect } from './useCamera';
import SkyLayer, { SKY_PAD } from './SkyLayer';
import Backdrop from './Backdrop';
import HomeGarden from './HomeGarden';
import HouseStructure from './HouseStructure';
import GardenObjects from './GardenObjects';
import HarvestPanda from './HarvestPanda';
import FurnitureLayer from './FurnitureLayer';
import LightingLayer, { GardenGlows } from './LightingLayer';
import BambooStalk from './BambooStalk';
import { SceneDefs, RoomBack } from './RoomModule';
import './home.css';

const TAP_PX = 8;
const TAP_MS = 450;
/** How far past its left and right sides the world may show: the sky
 *  (SkyLayer SKY_PAD, Backdrop) and the ground (HomeGarden PAD) are drawn 600 world
 *  units further, so the stage's plain background never shows beside them. */
const SIDE_PAD = 560;
/** The bamboo as a tap target: half its width, and the height of one segment (BambooStalk). */
const BAMBOO_HALF_W = 60;
const BAMBOO_SEG_H = 44;

/** The colour of the ground at the bottom of the scene (the stage shows it under the world). */
const groundBottom = id => (GROUND_IMAGES[id] || GROUND_IMAGES[OPTION_GROUPS.ground.fallback]).bottom;

/** The world rectangle a focus shows. */
function focusRect(layout, focus) {
  if (focus?.type === 'room') {
    const m = layout.modules.find(b => b.id === focus.id);
    if (m) return { x: m.x - 14, y: m.y - 14, w: m.w + 28, h: m.h + 28 };
  }
  if (focus?.type === 'garden') return focus.id === 'bamboo' ? layout.boxes.bamboo : layout.boxes.garden;
  if (focus?.type === 'build' && layout.slots.length) {
    // the whole house and every "+" slot of the Build mode
    const b = layout.boxes.home;
    const xs = [b.x, b.x + b.w, ...layout.slots.flatMap(s => [s.cx - 50, s.cx + 50])];
    const ys = [b.y, b.y + b.h, ...layout.slots.flatMap(s => [s.cy - 50, s.cy + 50])];
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  return layout.boxes.home;
}

/**
 * The camera moved just enough for the scene to stay on the stage: zoomed
 * in, the world's edges never come inside the visible area (the stage minus
 * the toolbars' insets); zoomed out, the world stays whole inside it, and
 * sideways no more than SIDE_PAD of the drawn margin shows beside it (wider
 * still, the world is centred). Used for every gesture and every framing, so
 * the student can never drag the view out of the scene.
 */
function boundCam(c, world, stage, insets = {}) {
  const top = insets.top || 0;
  const bottom = insets.bottom || 0;
  const axis = (v, start, view, size, pad = 0) => {
    const free = view - size * c.k;          // < 0: the world is wider than the view
    const margin = pad * c.k;
    if (free > 2 * margin) return start + free / 2;
    const lo = free <= 0 ? start + free : start + Math.max(0, free - margin);
    const hi = free <= 0 ? start : start + Math.min(free, margin);
    return Math.min(hi, Math.max(lo, v));
  };
  return { k: c.k, x: axis(c.x, 0, stage.w, world.w, SIDE_PAD), y: axis(c.y, top, stage.h - top - bottom, world.h) };
}

export default function HouseScene({
  house,
  bamboo,                 // { pct, segments, ripe } — gardenState of the pool
  species = 'bamboo',
  tints = [],
  focus = { type: 'home' },
  insets = { top: 0, bottom: 0 },
  readOnly = false,
  editRoomId = null,      // the room whose furniture can be moved
  selectedUid = null,     // the piece of furniture selected in that room (a pet stands still)
  preview = null,         // { uid, patch } previewed on a piece of furniture
  onFurnitureSelect, onFurnitureMove, onFurnitureDrag,
  gardenEditable = false, gardenSelectedUid = null, gardenPreview = null,
  onGardenSelect, onGardenMove, onGardenDrag,
  freeCamera = false,     // a focused view that still pans and zooms (the garden in Décorer)
  cutFx = null,
  harvest = null,         // { id } a harvest the red panda plays (HarvestPanda), or null
  onHarvestStrike, onHarvestDone,
  onTapBamboo, onTapRoom, onTapGarden, onTapEmpty, onBack,
  worldOverlay = null,
  renderOverlay = null,
  zoomControls = false,
  ariaLabel,
  style,
}) {
  const { t } = useTranslation();
  const uid = `hs${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const reduced = !!useReducedMotion();
  const stageRef = useRef(null);
  const [stage, setStage] = useState(null);
  const { sky, tint } = useDayPhase();
  const { mv, settled, api, layerRef } = useCamera();
  // the piece of furniture being moved: a window's cut in the wall waits for it
  const [lifted, setLifted] = useState(null);
  const layout = useMemo(() => layoutHouse(house), [house]);
  const rect = focusRect(layout, focus);
  const homeFit = stage ? fitRect(layout.boxes.home, stage, insets) : null;
  // Pan and zoom freely in the whole-house views; a room or the garden is framed.
  const canZoom = freeCamera || (focus?.type !== 'room' && focus?.type !== 'garden');

  // Everything the gesture handlers read, kept current after each render.
  const live = useRef({ layout, stage, insets, canZoom, minK: 0.1, maxK: 3 });
  useEffect(() => {
    live.current = {
      layout, stage, insets, canZoom, onTapBamboo, onTapRoom, onTapGarden, onTapEmpty, onBack, onFurnitureDrag, onGardenDrag,
      segments: bamboo?.segments || 0,
      minK: homeFit ? homeFit.k * 0.8 : 0.1,
      maxK: homeFit ? Math.max(homeFit.k * 5, 2.4) : 3,
    };
  });

  /* ── Stage size ──────────────────────────────────────────────────────── */
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setStage(s => (s && s.w === width && s.h === height ? s : { w: width, h: height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ── Fly to the focus whenever it (or the stage) changes ─────────────── */
  // leaving the garden's Decor tab frames the garden again
  const focusKey = `${focus?.type}:${focus?.id || ''}:${freeCamera}`;
  const firstFit = useRef(true);
  const rectKey = `${Math.round(rect.x)},${Math.round(rect.y)},${Math.round(rect.w)},${Math.round(rect.h)}`;
  const stageKey = stage ? `${Math.round(stage.w)}x${Math.round(stage.h)}` : '';
  const insetKey = `${insets.top || 0},${insets.bottom || 0}`;
  useEffect(() => {
    if (!stage) return;
    const target = boundCam(fitRect(rect, stage, insets), layout.world, stage, insets);
    if (firstFit.current) { firstFit.current = false; api.jump(target); return; }
    api.fly(target, stage, reduced);
    // rect / insets are summarised by their keys
  }, [focusKey, rectKey, stageKey, insetKey, api, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Gestures ────────────────────────────────────────────────────────── */
  const pointers = useRef(new Map());
  const gesture = useRef(null);

  function clampCam(c) {
    const { layout: L, stage: S, insets: I, minK, maxK } = live.current;
    return boundCam({ ...c, k: Math.min(maxK, Math.max(minK, c.k)) }, L.world, S, I);
  }

  function tapAt(sx, sy) {
    const { layout: L, onTapBamboo: plant, onTapRoom: room, onTapGarden: garden, onTapEmpty: empty, segments } = live.current;
    const cam = api.current();
    const wx = (sx - cam.x) / cam.k;
    const wy = (sy - cam.y) / cam.k;
    // the bamboo, drawn in front of the house: its stalk, as tall as it has grown
    const b = L.garden.bamboo;
    if (plant && Math.abs(wx - b.x) <= BAMBOO_HALF_W
      && wy <= b.y + 24 && wy >= b.y - (Math.max(2, segments) * BAMBOO_SEG_H + 90)) { plant(); return; }
    const hit = L.modules.find(m => wx >= m.x && wx <= m.x + m.w && wy >= m.y && wy <= m.y + m.h);
    if (hit) { room?.(hit.id); return; }
    const g = L.boxes.garden;
    if (wx >= g.x && wx <= g.x + g.w && wy >= g.y && wy <= g.y + g.h) { garden?.(); return; }
    empty?.();
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!stage) return;
    stageRef.current.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    api.stop();
    const box = stageRef.current.getBoundingClientRect();
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      gesture.current = { type: 'pan', start: pts[0], t: performance.now(), cam: api.current(), moved: false, box };
    } else if (pts.length === 2) {
      const [a, b] = pts;
      gesture.current = {
        type: 'pinch', box, cam: api.current(), backed: false,
        d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
        m0: { x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top },
      };
    }
  }

  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.type === 'pan') {
      const dx = e.clientX - g.start.x;
      const dy = e.clientY - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < TAP_PX) return;
      g.moved = true;
      if (live.current.canZoom) api.set(clampCam({ ...g.cam, x: g.cam.x + dx, y: g.cam.y + dy }));
      return;
    }
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    const [a, b] = pts;
    const ratio = Math.hypot(a.x - b.x, a.y - b.y) / g.d0;
    if (!live.current.canZoom) {
      if (ratio < 0.72 && !g.backed) { g.backed = true; live.current.onBack?.(); }
      return;
    }
    const m = { x: (a.x + b.x) / 2 - g.box.left, y: (a.y + b.y) / 2 - g.box.top };
    const wx = (g.m0.x - g.cam.x) / g.cam.k;
    const wy = (g.m0.y - g.cam.y) / g.cam.k;
    const k = g.cam.k * ratio;
    api.set(clampCam({ k, x: m.x - wx * k, y: m.y - wy * k }));
  }

  function onPointerUp(e) {
    const g = gesture.current;
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.delete(e.pointerId);
    if (!g) return;
    if (g.type === 'pan') {
      if (pointers.current.size > 0) return;
      gesture.current = null;
      const dx = e.clientX - g.start.x;
      const dy = e.clientY - g.start.y;
      const dt = performance.now() - g.t;
      if (!g.moved && dt < TAP_MS) {
        tapAt(e.clientX - g.box.left, e.clientY - g.box.top);
      } else if (!live.current.canZoom && dt < 800
        && ((dx > 70 && Math.abs(dy) < dx * 0.75) || (dy > 90 && Math.abs(dx) < dy * 0.75))) {
        live.current.onBack?.();
      } else if (g.moved) {
        api.settle();
      }
      return;
    }
    // end of a pinch: carry on as a pan with the finger left, or settle
    const rest = [...pointers.current.values()];
    if (rest.length === 1) {
      gesture.current = { type: 'pan', start: rest[0], t: performance.now(), cam: api.current(), moved: true, box: g.box };
    } else if (rest.length === 0) {
      gesture.current = null;
      api.settle();
    }
  }

  // Wheel: zoom around the pointer in the whole view; in a focused view a
  // trackpad pinch out goes back, a plain wheel scrolls the page as usual.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    let settleTimer = null;
    let lastBack = 0;
    const onWheel = e => {
      const L = live.current;
      if (!L.stage) return;
      if (!L.canZoom) {
        if (e.ctrlKey && e.deltaY > 0) {
          e.preventDefault();
          if (performance.now() - lastBack > 900) { lastBack = performance.now(); L.onBack?.(); }
        }
        return;
      }
      e.preventDefault();
      api.stop();
      const box = el.getBoundingClientRect();
      const cam = api.current();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0018));
      const sx = e.clientX - box.left;
      const sy = e.clientY - box.top;
      const wx = (sx - cam.x) / cam.k;
      const wy = (sy - cam.y) / cam.k;
      const k = cam.k * factor;
      api.set(clampCam({ k, x: sx - wx * k, y: sy - wy * k }));
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => api.settle(), 160);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); clearTimeout(settleTimer); };
  }, [api]);

  function onKeyDown(e) {
    if (e.key === 'Escape' && focus?.type !== 'home') { e.stopPropagation(); onBack?.(); }
  }

  // Stable for the memoised layers (the parent's handler is read when called).
  const onDragChange = useCallback(dragUid => { setLifted(dragUid); live.current.onFurnitureDrag?.(dragUid); }, []);
  const onGardenDragChange = useCallback(dragUid => live.current.onGardenDrag?.(dragUid), []);

  function zoomBy(factor) {
    if (!stage) return;
    const cam = api.current();
    const k = cam.k * factor;
    const wx = (stage.w / 2 - cam.x) / cam.k;
    const wy = (stage.h / 2 - cam.y) / cam.k;
    api.fly(clampCam({ k, x: stage.w / 2 - wx * k, y: stage.h / 2 - wy * k }), stage, reduced);
  }

  /* ── Drawing ─────────────────────────────────────────────────────────── */
  const { world, garden } = layout;
  const pct = bamboo?.pct || 0;
  const segments = bamboo?.segments || 0;
  const ripe = !!bamboo?.ripe;
  const plant = useMemo(() => (
    <BambooStalk pct={pct} segments={segments} ripe={ripe}
      tints={tints} cutFx={cutFx} reduced={reduced} tint={tint} species={species} />
  ), [pct, segments, ripe, tints, cutFx, reduced, tint, species]);
  // Garden objects in three layers (gardenPlace.js gardenLayer): behind the
  // house, on its terraces, and in front of it.
  const [behindItems, terraceItems, groundItems] = useMemo(() => {
    const layers = { behind: [], terrace: [], front: [] };
    house.garden.items.forEach(it => layers[gardenLayer(it, layout)].push(it));
    return [layers.behind, layers.terrace, layers.front];
  }, [house.garden.items, layout]);
  const gardenEditing = gardenEditable && !readOnly;
  // The rooms with a pet come last: a pet walking into the next room stays in front of its furniture.
  const roomsInOrder = useMemo(() => {
    const hasPet = box => box.module.placedItems.some(p => itemById(p.itemId)?.pet);
    return [...layout.modules].sort((a, b) => hasPet(a) - hasPet(b));
  }, [layout]);
  // Each floor from end to end (world units): where its pets may wander.
  const floorSpans = useMemo(() => {
    const spans = new Map();
    layout.modules.forEach(m => {
      const s = spans.get(m.floor);
      spans.set(m.floor, s ? [Math.min(s[0], m.x), Math.max(s[1], m.x + m.w)] : [m.x, m.x + m.w]);
    });
    return spans;
  }, [layout]);

  return (
    <MotionConfig reducedMotion="user">
      <div ref={stageRef} className="hs-stage" role="application" aria-label={ariaLabel} tabIndex={0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        style={{ background: `linear-gradient(${sky.top}, ${sky.low} 62%, ${tint(groundBottom(house.garden.ground))} 62%)`, ...style }}>
        {stage && (
          <motion.div ref={layerRef} className="hs-world"
            style={{ width: world.w, height: world.h, x: mv.x, y: mv.y, scale: mv.k, originX: 0, originY: 0, '--inv-k': mv.invK }}>
            <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <SkyLayer uid={uid} world={world} bandTop={garden.bandTop} sky={sky} />
            </svg>
            <Backdrop horizon={house.garden.horizon} world={world} bandTop={garden.bandTop} night={sky.night} pad={SKY_PAD} />
            <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <HomeGarden layout={layout} look={house.garden} tint={tint} night={sky.night} uid={uid} />
            </svg>

            {behindItems.length > 0 && (
              <GardenObjects layout={layout} items={behindItems} fence={house.garden.fence}
                editable={gardenEditing} selectedUid={gardenSelectedUid} preview={gardenPreview} night={sky.night}
                onSelect={onGardenSelect} onMove={onGardenMove} onDragChange={onGardenDragChange} />
            )}
            {behindItems.length > 0 && sky.night > 0.02 && (
              <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
                <SceneDefs uid={`${uid}b`} />
                <GardenGlows layout={layout} items={behindItems} fence={house.garden.fence} night={sky.night} glowId={`${uid}b-glow`} />
              </svg>
            )}

            <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <SceneDefs uid={uid} />
              {layout.modules.map(box => (
                <RoomBack key={box.id} box={{ x: box.x, y: box.y, w: box.w, h: box.h }} module={box.module} uid={uid}
                  preview={editRoomId === box.id ? preview : null} lifted={editRoomId === box.id ? lifted : null} />
              ))}
              <HouseStructure layout={layout} exterior={house.exterior} uid={uid} tint={tint} />
            </svg>

            {roomsInOrder.map(box => {
              const editing = !readOnly && editRoomId === box.id;
              const span = floorSpans.get(box.floor);
              return (
                <FurnitureLayer key={box.id} box={box} items={box.module.placedItems}
                  editable={editing} selectedUid={editing ? selectedUid : null}
                  preview={editing ? preview : null}
                  spanLo={span[0] - box.x} spanHi={span[1] - box.x}
                  night={box.module.terrace ? sky.night : 0}
                  onSelect={onFurnitureSelect} onMove={onFurnitureMove}
                  onDragChange={onDragChange} />
              );
            })}

            {terraceItems.length > 0 && (
              <GardenObjects layout={layout} items={terraceItems} fence={house.garden.fence}
                editable={gardenEditing} selectedUid={gardenSelectedUid} preview={gardenPreview} night={sky.night}
                onSelect={onGardenSelect} onMove={onGardenMove} onDragChange={onGardenDragChange} />
            )}

            <svg className="hs-layer hs-front" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <SceneDefs uid={`${uid}f`} />
              <LightingLayer layout={layout} house={house} night={sky.night} glowId={`${uid}f-glow`} />
            </svg>

            <GardenObjects layout={layout} items={groundItems} fence={house.garden.fence}
              editable={gardenEditing} selectedUid={gardenSelectedUid} preview={gardenPreview} night={sky.night}
              onSelect={onGardenSelect} onMove={onGardenMove} onDragChange={onGardenDragChange} plant={plant}>
              {harvest && (
                <HarvestPanda layout={layout} run={harvest} night={sky.night}
                  onStrike={onHarvestStrike} onDone={onHarvestDone} />
              )}
            </GardenObjects>

            {sky.night > 0.02 && (
              <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
                <SceneDefs uid={`${uid}g`} />
                <GardenGlows layout={layout} items={groundItems} fence={house.garden.fence} night={sky.night} glowId={`${uid}g-glow`} />
              </svg>
            )}

            {worldOverlay && (
              <div className="hs-world-overlay" onPointerDown={e => e.stopPropagation()}>
                {typeof worldOverlay === 'function' ? worldOverlay(layout) : worldOverlay}
              </div>
            )}
          </motion.div>
        )}

        {renderOverlay && settled && stage && (
          <div className="hs-overlay" onPointerDown={e => e.stopPropagation()}>
            {renderOverlay(settled, layout, stage)}
          </div>
        )}

        {zoomControls && canZoom && (
          <div className="hs-zoom" onPointerDown={e => e.stopPropagation()}
            style={{ bottom: (insets.bottom || 0) + 10 }}>
            <button type="button" onClick={() => zoomBy(1.4)} aria-label={t('homeScene.zoomIn')} title={t('homeScene.zoomIn')}>
              <Plus size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => zoomBy(1 / 1.4)} aria-label={t('homeScene.zoomOut')} title={t('homeScene.zoomOut')}>
              <Minus size={18} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => stage && api.fly(boundCam(fitRect(rect, stage, insets), layout.world, stage, insets), stage, reduced)}
              aria-label={t('homeScene.recenter')} title={t('homeScene.recenter')}>
              <Maximize2 size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
