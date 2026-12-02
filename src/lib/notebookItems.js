/**
 * notebookItems — text boxes and images placed on notebook pages.
 * --------------------------------------------------------------------------
 *   text : { id, type: 'text', x, y, w, h, text, size, color,
 *            font?, bold?, italic?, underline?, align?, highlight? }
 *          `size` is the font size; `h` is measured whenever the text is edited;
 *          `font` is a TEXT_FONTS key, `highlight` a background colour.
 *   image: { id, type: 'image', assetId, x, y, w, h, rot }
 *          the picture itself is in notebookStore's assets; `rot` turns it
 *          (degrees, around its centre).
 * Coordinates are page units (pages are 1000 units wide), like strokes.
 */

import { apply, scaleOf, turnOf } from './affine';
import { newId } from './notebookStore';

export const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const TEXT_LINE = 1.3;      // line height, × font size
const TEXT_W = 420;                // a new text box's width
const IMAGE_MAX_PX = 2000;         // longest side kept when an image is imported

/**
 * The fonts a text box can use. All but the system one are among the Google
 * fonts the app already loads (themes/ThemeProvider), so nothing extra loads.
 */
export const TEXT_FONTS = {
  system: TEXT_FONT,
  inter: "'Inter', sans-serif",
  serif: "'Cormorant Garamond', Georgia, serif",
  mono: "'Space Mono', ui-monospace, monospace",
  hand: "'Caveat', cursive",
  round: "'Comfortaa', sans-serif",
};

/** A text box's format when a field is missing (boxes made before formatting existed). */
export const TEXT_DEFAULTS = { font: 'system', bold: false, italic: false, underline: false, align: 'left', highlight: null };
export const TEXT_FORMAT_KEYS = Object.keys(TEXT_DEFAULTS);

/** A text box's format (font, bold, italic, underline, align, highlight), every field filled in. */
export const textFormatOf = it => Object.fromEntries(TEXT_FORMAT_KEYS.map(k => [k, it[k] ?? TEXT_DEFAULTS[k]]));

/** How a text box's text looks (CSS), shared by the page and the exports. */
export function textCss(it) {
  return {
    fontFamily: TEXT_FONTS[it.font] || TEXT_FONT,
    fontWeight: it.bold ? 700 : 400,
    fontStyle: it.italic ? 'italic' : 'normal',
    textDecoration: it.underline ? 'underline' : 'none',
    textAlign: it.align || 'left',
    background: it.highlight ? `${it.highlight}66` : 'transparent',
  };
}

/** The CSS of a text box drawn at `k` px per page unit (pages, thumbnails, measuring). */
export function textBoxStyle(it, k) {
  return {
    position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, margin: 0, padding: 0,
    fontSize: it.size * k, lineHeight: TEXT_LINE, color: it.color,
    whiteSpace: 'pre-wrap', overflowWrap: 'break-word', borderRadius: 3 * k,
    ...textCss(it),
  };
}

/** A text box's height (page units) once laid out — after its size or font changed outside the editor. */
export function measureTextHeight(it) {
  const el = document.createElement('p');
  Object.assign(el.style, textBoxStyle({ ...it, x: 0, y: 0 }, 1), { visibility: 'hidden', fontSize: `${it.size}px`, width: `${it.w}px` });
  el.textContent = it.text || ' ';
  document.body.appendChild(el);
  const h = el.getBoundingClientRect().height;
  el.remove();
  return Math.max(h, it.size * TEXT_LINE);
}

/** A new text box; `format` carries the font, bold, italic, underline, align and highlight. */
export function newTextItem(x, y, { size, color, ...format }) {
  return { id: newId(), type: 'text', x, y, w: TEXT_W, h: size * TEXT_LINE, text: '', size, color, ...format };
}

export function newImageItem(assetId, { x, y, w, h }) {
  return { id: newId(), type: 'image', assetId, x, y, w, h, rot: 0 };
}

export const itemCenter = it => [it.x + it.w / 2, it.y + it.h / 2];

/** Box [x0, y0, x1, y1] of an item (a turned image counts its turned corners). */
export function itemBounds(it) {
  if (it.type !== 'image' || !it.rot) return [it.x, it.y, it.x + it.w, it.y + it.h];
  const [cx, cy] = itemCenter(it);
  const a = (it.rot * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  const hw = (it.w * cos + it.h * sin) / 2, hh = (it.w * sin + it.h * cos) / 2;
  return [cx - hw, cy - hh, cx + hw, cy + hh];
}

/**
 * Items transformed by `m`: an image's centre moves and the image scales and
 * turns; a text box's corner moves and it scales but stays level, so it reads.
 */
export function bakeItems(items, ids, m) {
  const set = new Set(ids);
  const k = scaleOf(m);
  const turn = turnOf(m);
  return items.map(it => {
    if (!set.has(it.id)) return it;
    if (it.type === 'image') {
      const [cx, cy] = apply(m, itemCenter(it));
      const w = it.w * k, h = it.h * k;
      return { ...it, x: cx - w / 2, y: cy - h / 2, w, h, rot: (((it.rot || 0) + turn) % 360 + 360) % 360 };
    }
    const [x, y] = apply(m, [it.x, it.y]);
    return { ...it, x, y, w: it.w * k, h: it.h * k, size: it.size * k };
  });
}

async function decodeImage(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file); } catch { /* a format the bitmap decoder refuses: try an <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * An imported image, downscaled to IMAGE_MAX_PX on its longest side (a phone
 * photo is 12 MP: kept whole it would weigh on storage and memory for nothing).
 * PNG / WebP / GIF stay PNG (they may be transparent); photos become JPEG.
 * Resolves to { blob, width, height }.
 */
export async function prepareImage(file) {
  const source = await decodeImage(file);
  const sw = source.naturalWidth || source.width;
  const sh = source.naturalHeight || source.height;
  const scale = Math.min(1, IMAGE_MAX_PX / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(source, 0, 0, width, height);
  source.close?.();
  const keepsAlpha = /png|webp|gif/.test(file.type);
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    b => (b ? resolve(b) : reject(new Error('image-encode'))), keepsAlpha ? 'image/png' : 'image/jpeg', 0.88));
  return { blob, width, height };
}
