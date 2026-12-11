/**
 * useCamera — the home scene's camera: where it looks and how close.
 * --------------------------------------------------------------------------
 * The camera is three motion values (x, y in screen pixels, k the zoom):
 * screen = world × k + (x, y). The world layer is transformed by them
 * directly, so panning, pinching and flying never re-render React. `settled`
 * is the camera at rest (null while it flies), for the overlays that sit in
 * screen space (a selected object's handles).
 *
 * `fly` moves along the natural path of a zoom: the point at the centre of
 * the stage glides in world space while the zoom changes in log space, eased
 * like a critically damped spring (no bounce). With reduced motion it jumps.
 *
 * The flight runs on its own requestAnimationFrame loop. Every fly, jump or
 * stop takes a new token, and a frame or an announcement carrying an older
 * token does nothing: two flights started a few frames apart (the toolbar
 * mounting changes the framing) can never leave a frozen camera or a stale
 * `settled` behind.
 *
 * SHARPNESS: while the camera moves, the world layer (`layerRef`) carries
 * the class `is-moving` (will-change: transform in home.css), so the
 * browser slides one picture of it instead of repainting the scene at every
 * frame; REST_MS after the last move the class goes, and the browser paints
 * the scene again at the zoom it stopped on. Kept on, will-change would keep
 * the picture taken at the first zoom, and a room seen up close would be a
 * blurred enlargement of the whole-house view.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue, useTransform } from 'motion/react';

const FLY_MS = 850;
/** How long the camera stays still before the scene is painted again at its zoom. */
const REST_MS = 220;
/** Critically damped spring from 0 to 1, reaching 0.995 at t = 1, exactly 1 after. */
const SPRING_W = 7.43;
const springEase = t => (t >= 1 ? 1 : 1 - (1 + SPRING_W * t) * Math.exp(-SPRING_W * t));

/**
 * The camera that shows `rect` (world units) as large as possible in the
 * stage, leaving `insets` (px) free for the toolbars.
 */
export function fitRect(rect, stage, insets = {}) {
  const top = insets.top || 0;
  const bottom = insets.bottom || 0;
  const side = insets.side ?? 10;
  const vw = Math.max(1, stage.w - side * 2);
  const vh = Math.max(1, stage.h - top - bottom);
  const k = Math.min(vw / rect.w, vh / rect.h);
  return {
    k,
    x: side + (vw - rect.w * k) / 2 - rect.x * k,
    y: top + (vh - rect.h * k) / 2 - rect.y * k,
  };
}

export default function useCamera() {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const k = useMotionValue(1);
  const invK = useTransform(k, v => 1 / v);
  const [settled, setSettled] = useState(null);
  const token = useRef(0);
  const layerRef = useRef(null);
  const restTimer = useRef(null);
  useEffect(() => () => clearTimeout(restTimer.current), []);

  const api = useMemo(() => {
    const current = () => ({ x: x.get(), y: y.get(), k: k.get() });
    const stop = () => { token.current += 1; };
    // The layer slides as one picture while it moves (see SHARPNESS above).
    const moving = () => {
      layerRef.current?.classList.add('is-moving');
      clearTimeout(restTimer.current);
      restTimer.current = setTimeout(() => layerRef.current?.classList.remove('is-moving'), REST_MS);
    };
    const set = c => { moving(); x.set(c.x); y.set(c.y); k.set(c.k); };
    // Settling is announced on the next frame (never synchronously from an
    // effect), and only if nothing moved the camera in between.
    const announce = (c, id) => requestAnimationFrame(() => { if (token.current === id) setSettled(c); });
    return {
      current,
      stop,
      set,
      /** The camera stopped moving after a gesture. */
      settle: () => setSettled(current()),
      /** Goes there at once. */
      jump(c) { stop(); set(c); announce(c, token.current); },
      /** Flies there (see the header). */
      fly(c, stage, reduced = false) {
        stop();
        const id = token.current;
        if (reduced) { set(c); announce(c, id); return; }
        const from = current();
        const cx0 = (stage.w / 2 - from.x) / from.k;
        const cy0 = (stage.h / 2 - from.y) / from.k;
        const cx1 = (stage.w / 2 - c.x) / c.k;
        const cy1 = (stage.h / 2 - c.y) / c.k;
        const l0 = Math.log(from.k);
        const l1 = Math.log(c.k);
        let start = null;
        const frame = now => {
          if (token.current !== id) return;
          if (start == null) { start = now; setSettled(null); }
          const t = (now - start) / FLY_MS;
          if (t >= 1) { set(c); setSettled(c); return; }
          const p = springEase(t);
          const kk = Math.exp(l0 + (l1 - l0) * p);
          set({ k: kk, x: stage.w / 2 - (cx0 + (cx1 - cx0) * p) * kk, y: stage.h / 2 - (cy0 + (cy1 - cy0) * p) * kk });
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      },
    };
  }, [x, y, k]);

  return { mv: { x, y, k, invK }, settled, api, layerRef };
}
