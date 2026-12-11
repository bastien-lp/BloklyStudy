/**
 * HouseScene — the home scene: a house and its garden on one stage.
 * --------------------------------------------------------------------------
 * Used by the Réserve (HomeView, editable) and by the visit screen
 * (HouseVisit, readOnly). It owns the camera and the gestures; what may be
 * edited and what happens on a tap is decided by its parent.
 *
 * LAYERS (world units, one transformed element; docs/house-system.md §4):
 *   1. main SVG — sky and horizon (SkyLayer), the ground and the garden's
 *      fixed decor (HomeGarden), the rooms (RoomBack), the shell
 *      (HouseStructure);
 *   2. garden objects and the bamboo (GardenObjects, HTML);
 *   3. the furniture of each room (FurnitureLayer, HTML);
 *   4. front SVG — terrace railings and night lighting (LightingLayer);
 *   5. `worldOverlay`: parent's elements in world units (build slots, the
 *      ready cue), which can keep a constant screen size with
 *      `transform: scale(var(--inv-k))`.
 * Then `renderOverlay(camera, layout)` in screen pixels (selection handles).
 *
 * GESTURES: in the whole-house view, drag to pan, pinch or wheel to zoom,
 * always within the scene (boundCam: the view never leaves the world).
 * Everywhere, a tap on a room calls onTapRoom, on the garden onTapGarden.
 * In a focused view (a room, the garden), a swipe right or down, a pinch
 * out, or Escape calls onBack. Objects being edited stop their own pointer
 * events, so dragging a chair never pans the scene.
 *
 * Props: see the destructuring below.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { Plus, Minus, Maximize2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { layoutHouse } from '../../lib/house/houseLayout';
import { GROUNDS, GROUND_IMAGES } from '../../lib/house/materials';
import useDayPhase from './useDayPhase';
import useCamera, { fitRect } from './useCamera';
import SkyLayer from './SkyLayer';
import HomeGarden from './HomeGarden';
import HouseStructure from './HouseStructure';
import GardenObjects from './GardenObjects';
import FurnitureLayer from './FurnitureLayer';
import LightingLayer from './LightingLayer';
import BambooStalk from './BambooStalk';
import { SceneDefs, RoomBack } from './RoomModule';
import './home.css';

const TAP_PX = 8;
const TAP_MS = 450;

/** The colour of the ground at the bottom of the scene (the stage shows it under the world). */
const groundBottom = id => GROUND_IMAGES[id]?.bottom || (GROUNDS[id] || GROUNDS.lawn).deep;

/** The world rectangle a focus shows. */
function focusRect(layout, focus) {
  if (focus?.type === 'room') {
    const m = layout.modules.find(b => b.id === focus.id);
    if (m) return { x: m.x - 14, y: m.y - 14, w: m.w + 28, h: m.h + 28 };
  }
  if (focus?.type === 'garden') return layout.boxes.garden;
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
 * the toolbars' insets); zoomed out, the world stays whole inside it. Used
 * for every gesture and every framing, so the student can never drag the
 * view out of the scene.
 */
function boundCam(c, world, stage, insets = {}) {
  const top = insets.top || 0;
  const bottom = insets.bottom || 0;
  const axis = (v, start, view, size) => {
    const free = view - size * c.k;
    return Math.min(start + Math.max(0, free), Math.max(start + Math.min(0, free), v));
  };
  return { k: c.k, x: axis(c.x, 0, stage.w, world.w), y: axis(c.y, top, stage.h - top - bottom, world.h) };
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
  preview = null,         // { uid, patch } previewed on a piece of furniture
  onFurnitureSelect, onFurnitureMove, onFurnitureDrag,
  gardenEditable = false, gardenSelectedUid = null, onGardenSelect, onGardenMove,
  cutFx = null,
  onTapRoom, onTapGarden, onTapEmpty, onBack,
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
  const { mv, settled, api } = useCamera();
  // the piece of furniture being moved: a window's cut in the wall waits for it
  const [lifted, setLifted] = useState(null);
  const layout = useMemo(() => layoutHouse(house), [house]);
  const rect = focusRect(layout, focus);
  const homeFit = stage ? fitRect(layout.boxes.home, stage, insets) : null;
  // Pan and zoom freely in the whole-house views; a room or the garden is framed.
  const canZoom = focus?.type !== 'room' && focus?.type !== 'garden';

  // Everything the gesture handlers read, kept current after each render.
  const live = useRef({ layout, stage, insets, canZoom, minK: 0.1, maxK: 3 });
  useEffect(() => {
    live.current = {
      layout, stage, insets, canZoom, onTapRoom, onTapGarden, onTapEmpty, onBack,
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
  const focusKey = `${focus?.type}:${focus?.id || ''}`;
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
    const { layout: L, onTapRoom: room, onTapGarden: garden, onTapEmpty: empty } = live.current;
    const cam = api.current();
    const wx = (sx - cam.x) / cam.k;
    const wy = (sy - cam.y) / cam.k;
    const hit = L.modules.find(m => wx >= m.x && wx <= m.x + m.w && wy >= m.y && wy <= m.y + m.h);
    if (hit) { room?.(hit.id); return; }
    const g = L.garden;
    if (wx >= g.x && wx <= g.x + g.w && wy >= g.groundY - 470 && wy <= g.groundY + 60) { garden?.(); return; }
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
  const plant = (
    <BambooStalk pct={bamboo?.pct || 0} segments={bamboo?.segments || 0} ripe={!!bamboo?.ripe}
      tints={tints} cutFx={cutFx} reduced={reduced} tint={tint} species={species} />
  );

  return (
    <MotionConfig reducedMotion="user">
      <div ref={stageRef} className="hs-stage" role="application" aria-label={ariaLabel} tabIndex={0}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        style={{ background: `linear-gradient(${sky.top}, ${sky.low} 62%, ${tint(groundBottom(house.garden.ground))} 62%)`, ...style }}>
        {stage && (
          <motion.div className="hs-world"
            style={{ width: world.w, height: world.h, x: mv.x, y: mv.y, scale: mv.k, originX: 0, originY: 0, '--inv-k': mv.invK }}>
            <svg className="hs-layer" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <SceneDefs uid={uid} />
              <SkyLayer uid={uid} world={world} bandTop={garden.bandTop} sky={sky} tint={tint} horizon={house.garden.horizon} />
              <HomeGarden layout={layout} look={house.garden} tint={tint} night={sky.night} uid={uid} />
              {layout.modules.map(box => (
                <RoomBack key={box.id} box={{ x: box.x, y: box.y, w: box.w, h: box.h }} module={box.module} uid={uid}
                  preview={editRoomId === box.id ? preview : null} lifted={editRoomId === box.id ? lifted : null} />
              ))}
              <HouseStructure layout={layout} exterior={house.exterior} uid={uid} tint={tint} />
            </svg>

            <GardenObjects band={garden.band} bamboo={garden.bamboo} items={house.garden.items} fence={house.garden.fence}
              editable={gardenEditable && !readOnly} selectedUid={gardenSelectedUid} night={sky.night}
              onSelect={onGardenSelect} onMove={onGardenMove} plant={plant} />

            {layout.modules.map(box => (
              <FurnitureLayer key={box.id} box={{ x: box.x, y: box.y, w: box.w, h: box.h }} items={box.module.placedItems}
                editable={!readOnly && editRoomId === box.id}
                preview={editRoomId === box.id ? preview : null}
                onSelect={onFurnitureSelect} onMove={onFurnitureMove}
                onDragChange={dragUid => { setLifted(dragUid); onFurnitureDrag?.(dragUid); }} />
            ))}

            <svg className="hs-layer hs-front" width={world.w} height={world.h} viewBox={`0 0 ${world.w} ${world.h}`} aria-hidden="true">
              <SceneDefs uid={`${uid}f`} />
              <LightingLayer layout={layout} house={house} night={sky.night} glowId={`${uid}f-glow`} band={garden.band} />
            </svg>

            {worldOverlay && (
              <div className="hs-world-overlay" onPointerDown={e => e.stopPropagation()}>
                {typeof worldOverlay === 'function' ? worldOverlay(layout) : worldOverlay}
              </div>
            )}
          </motion.div>
        )}

        {renderOverlay && settled && stage && (
          <div className="hs-overlay" onPointerDown={e => e.stopPropagation()}>
            {renderOverlay(settled, layout)}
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
            <button type="button" onClick={() => stage && api.fly(boundCam(fitRect(layout.boxes.home, stage, insets), layout.world, stage, insets), stage, reduced)}
              aria-label={t('homeScene.recenter')} title={t('homeScene.recenter')}>
              <Maximize2 size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
