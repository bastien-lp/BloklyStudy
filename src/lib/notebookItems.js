/**
 * notebookItems — text boxes and images placed on notebook pages.
 * --------------------------------------------------------------------------
 *   text : { id, type: 'text', x, y, w, h, text, size, color,
 *            font?, bold?, italic?, underline?, strike?, caps?, lines?, align?, highlight? }
 *          `size` is the font size; `h` is measured whenever the text is edited;
 *          `font` is a TEXT_FONTS key, `highlight` a background colour,
 *          `strike` crosses the text out, `caps` shows it in capitals, `lines`
 *          is the line spacing (× size; TEXT_LINE when missing).
 *          TEXT_STYLES are ready-made formats (title, heading, quote…): they
 *          only set these fields, nothing of their own is stored.
 *   image: { id, type: 'image', assetId, x, y, w, h, rot }
 *          the picture itself is in notebookStore's assets; `rot` turns it
 *          (degrees, around its centre).
 * Masks, pinned notes and links to pages are items too (notebookObjects).
 * Coordinates are page units (pages are 1000 units wide), like strokes.
 */

import { apply, scaleOf, turnOf } from './affine';
import { newId } from './notebookStore';

export const TEXT_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const TEXT_LINE = 1.3;      // line height, × font size
const TEXT_W = 420;                // a new text box's width
const IMAGE_MAX_PX = 2000;         // longest side kept when an image is imported

/**
 * The fonts a text box can use. Besides the system ones (system, arial,
 * georgia), all are among the Google fonts the app already loads
 * (themes.GOOGLE_FONTS_URL), so nothing extra loads.
 */
export const TEXT_FONTS = {
  system: TEXT_FONT,
  inter: "'Inter', sans-serif",
  arial: 'Arial, Helvetica, sans-serif',
  georgia: "Georgia, 'Times New Roman', serif",
  serif: "'Cormorant Garamond', Georgia, serif",
  mono: "'Space Mono', ui-monospace, monospace",
  round: "'Comfortaa', sans-serif",
  fredoka: "'Fredoka', sans-serif",
  patua: "'Patua One', Georgia, serif",
  bebas: "'Bebas Neue', Impact, sans-serif",
  righteous: "'Righteous', sans-serif",
  hand: "'Caveat', cursive",
  school: "'Playwrite IT Moderna', cursive",
  shadows: "'Shadows Into Light', cursive",
  amatic: "'Amatic SC', cursive",
  pacifico: "'Pacifico', cursive",
  crafty: "'Crafty Girls', cursive",
};

/** The fonts by kind, as the font menu lists them. */
export const TEXT_FONT_GROUPS = [
  { id: 'standard', fonts: ['system', 'inter', 'arial', 'georgia', 'serif', 'mono'] },
  { id: 'display', fonts: ['round', 'fredoka', 'patua', 'bebas', 'righteous'] },
  { id: 'hand', fonts: ['hand', 'school', 'shadows', 'amatic', 'pacifico', 'crafty'] },
];

/** Line spacings a text box can use (× font size). */
export const TEXT_SPACINGS = [1.1, TEXT_LINE, 1.6, 2];

/**
 * Ready-made formats, from the largest title to the smallest note: each sets
 * the size and some of the format; what it leaves out (often the font) stays.
 */
export const TEXT_STYLES = {
  title:      { size: 46, bold: true, italic: false, caps: false },
  heading:    { size: 34, bold: true, italic: false, caps: false },
  subheading: { size: 27, bold: true, italic: false, caps: false },
  body:       { size: 22, bold: false, italic: false, caps: false },
  quote:      { size: 23, bold: false, italic: true, caps: false, font: 'serif' },
  caption:    { size: 16, bold: false, italic: true, caps: false },
  label:      { size: 15, bold: true, italic: false, caps: true },
  code:       { size: 19, bold: false, italic: false, caps: false, font: 'mono' },
};

/** The ready-made format a text box matches, or null. */
export function textStyleOf(it) {
  return Object.keys(TEXT_STYLES).find(id => Object.entries(TEXT_STYLES[id])
    .every(([k, v]) => (k === 'size' ? Math.abs(it.size - v) < 0.5 : (it[k] ?? TEXT_DEFAULTS[k]) === v))) || null;
}

/** A text box's format when a field is missing (boxes made before formatting existed). */
export const TEXT_DEFAULTS = {
  font: 'system', bold: false, italic: false, underline: false, strike: false, caps: false, lines: TEXT_LINE, align: 'left', highlight: null,
};
export const TEXT_FORMAT_KEYS = Object.keys(TEXT_DEFAULTS);

/** A text box's format (font, bold, italic, underline, align, highlight), every field filled in. */
export const textFormatOf = it => Object.fromEntries(TEXT_FORMAT_KEYS.map(k => [k, it[k] ?? TEXT_DEFAULTS[k]]));

/** How a text box's text looks (CSS), shared by the page and the exports. */
export function textCss(it) {
  const lines = [it.underline && 'underline', it.strike && 'line-through'].filter(Boolean);
  return {
    fontFamily: TEXT_FONTS[it.font] || TEXT_FONT,
    fontWeight: it.bold ? 700 : 400,
    fontStyle: it.italic ? 'italic' : 'normal',
    textDecoration: lines.length ? lines.join(' ') : 'none',
    textTransform: it.caps ? 'uppercase' : 'none',
    textAlign: it.align || 'left',
    background: it.highlight ? `${it.highlight}66` : 'transparent',
  };
}

/** A text box's line height (× its size). */
export const lineHeightOf = it => it.lines || TEXT_LINE;

/** The CSS of a text box drawn at `k` px per page unit (pages, thumbnails, measuring). */
export function textBoxStyle(it, k) {
  return {
    position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, margin: 0, padding: 0,
    fontSize: it.size * k, lineHeight: lineHeightOf(it), color: it.color,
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
  return Math.max(h, it.size * lineHeightOf(it));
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
 * turns; a text box's corner moves and it scales but stays level, so it reads;
 * a mask's corner moves and it scales, level; a pinned note or a link only
 * moves (by its centre), keeping its size.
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
    if (it.type === 'note' || it.type === 'link') {
      const [cx, cy] = apply(m, itemCenter(it));
      return { ...it, x: cx - it.w / 2, y: cy - it.h / 2 };
    }
    const [x, y] = apply(m, [it.x, it.y]);
    if (it.type === 'mask') return { ...it, x, y, w: it.w * k, h: it.h * k };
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

/**
 * The typed text of some pages — titles, text boxes and pinned notes, page
 * after page (handwriting is not text) — for the AI and the search.
 */
export function typedText(pages, contents) {
  const parts = [];
  for (const page of pages) {
    if (page.title?.trim()) parts.push(page.title.trim());
    for (const it of contents[page.id]?.items || []) {
      if ((it.type === 'text' || it.type === 'note') && it.text?.trim()) parts.push(it.text.trim());
    }
  }
  return parts.join('\n\n');
}
