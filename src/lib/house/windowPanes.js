/**
 * Window panes — where a room's back wall opens behind a window.
 * --------------------------------------------------------------------------
 * The shop's windows (catalogue aisle 'windows') are drawn with transparent
 * panes. So that what lies behind the house (sky, horizon, garden) shows
 * through them, the room's back wall (components/home/RoomModule.jsx) is cut
 * out where the panes are.
 *
 * The panes are found once per picture, in the browser, from the picture
 * itself: the transparent areas the picture's outside cannot reach (holes in
 * the frame), grown by HOLE_GROW pixels so the cut hides under the frame's
 * soft inner edge. The result is a mask picture of the window's own size —
 * opaque black where the wall opens, transparent elsewhere — kept as a data
 * URL. A picture without panes (or unreadable) gets '' and cuts nothing.
 *
 * Loading a window here also teaches furniture.js its outline (learnPicture),
 * so the cut lands exactly where FurnitureLayer draws the window.
 *
 * A small store: `loadPanes(src)` starts the work, `paneMask(src)` reads the
 * result (null while loading), and `subscribePanes` / `panesVersion` let a
 * component re-render when a mask is ready (useSyncExternalStore).
 * See docs/house-system.md §4.2.
 */

import { learnPicture } from './furniture';

/** Under this alpha, a pixel of the picture lets the view through. */
const OPEN = 128;
/** How far the cut reaches under the frame, in picture pixels. */
const HOLE_GROW = 2;

/** src → mask data URL ('' = nothing to cut); absent until the picture is read. */
const masks = new Map();
const loading = new Set();
const listeners = new Set();
let version = 0;

export function subscribePanes(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Changes each time a mask becomes ready. */
export const panesVersion = () => version;

/** The mask of a window picture: a data URL, '' when it has no pane, null while loading. */
export const paneMask = src => masks.get(src) ?? null;

/** Starts reading a window picture (once; later calls do nothing). */
export function loadPanes(src) {
  if (!src || masks.has(src) || loading.has(src) || typeof Image === 'undefined') return;
  loading.add(src);
  const img = new Image();
  img.onload = () => settle(src, img);
  img.onerror = () => settle(src, null);
  img.src = src;
}

function settle(src, img) {
  loading.delete(src);
  let url = '';
  if (img) {
    learnPicture(src, img);
    try {
      url = buildMask(img);
    } catch {
      url = ''; // unreadable: the wall stays whole
    }
  }
  masks.set(src, url);
  version += 1;
  listeners.forEach(listener => listener());
}

/** The mask picture of one window (see the header). */
function buildMask(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!(w > 0 && h > 0)) return '';
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  const open = i => px[i * 4 + 3] < OPEN;

  // The outside: open pixels reachable from the border, 4-connected so a pane
  // does not leak out through a corner of its frame.
  const outside = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x += 1) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += 1) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const i = stack.pop();
    if (outside[i] || !open(i)) continue;
    outside[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }

  // The panes, grown under the frame (never into the outside).
  const hole = new Uint8Array(w * h);
  let any = false;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (outside[i] || !open(i)) continue;
      any = true;
      for (let dy = -HOLE_GROW; dy <= HOLE_GROW; dy += 1) {
        for (let dx = -HOLE_GROW; dx <= HOLE_GROW; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && !outside[ny * w + nx]) hole[ny * w + nx] = 1;
        }
      }
    }
  }
  if (!any) return '';

  for (let i = 0; i < w * h; i += 1) {
    px[i * 4] = 0;
    px[i * 4 + 1] = 0;
    px[i * 4 + 2] = 0;
    px[i * 4 + 3] = hole[i] ? 255 : 0;
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
