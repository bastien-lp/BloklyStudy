/**
 * notebookSettings — the notebook tools as the user left them.
 * --------------------------------------------------------------------------
 * Pen style and dashes, shape (type, fill, dashes), the dash spacing, colour
 * and size of each tool, three quick sizes per tool (`sizeSlots`, the one in
 * use: `sizeSlot`; moving the slider changes the slot in use), eraser and
 * selection modes, whether a captured zone
 * keeps the page's background, the colour of new masks and the kind of new
 * pinned notes, text formatting, the
 * writing gestures (scribble to erase, hold for a perfect shape), the colours
 * of the toolbar (15 per tool, which the user can change or remove) and the
 * user's own colours, mixed from the full spectrum in the app's colour mixer.
 * Remembered in this browser only (localStorage) — preferences, not notes.
 * Every field is checked on load, so settings saved by an older version still
 * load (fields no longer used, like the old stabilisation, are dropped).
 */

import { PEN_STYLE_IDS, SIZE_RANGE } from './ink';
import { SHAPE_TYPES } from './shapes';
import { TEXT_FONTS, TEXT_SPACINGS, TEXT_LINE } from './notebookItems';
import { MASK_COLORS } from './notebookObjects';

const KEY = 'blokly-notebook-settings';
const PALETTE_VERSION = 2; // 2: the toolbar colours are the user's to arrange (no more topping up)
export const RECENT_MAX = 15;
const CUSTOM_MAX = 24;

export const COLOR_PRESETS = {
  pen: ['#1F2328', '#5B6470', '#1F4FA3', '#2E86DE', '#16A2A2', '#1E7A4C', '#6AB04C', '#B8860B',
    '#F0B429', '#E67E22', '#C0392B', '#E84393', '#7B3FA0', '#8D5A3B', '#FFFFFF'],
  highlighter: ['#FFD84D', '#FFB347', '#7CF29C', '#7CC8FF', '#FF9ED2', '#C3A6FF', '#B0F2E6', '#FF8A80',
    '#D4F06A', '#FFC9A3', '#A9E5FF', '#E3C4FF'],
};

/** Background colours a text box can be highlighted with. */
export const TEXT_HIGHLIGHTS = ['#FFD84D', '#7CF29C', '#7CC8FF', '#FF9ED2', '#FFB347'];

/** Dash and gap lengths, in multiples of the line's thickness (see ink.dashPattern). */
export const DASH_RANGE = { dash: [0.5, 10], gap: [0.5, 10] };

const DEFAULTS = {
  penStyle: 'fountain',
  shapeType: 'rect',
  shapeFill: false,           // new shapes filled with their colour (translucent)
  shapeDash: false,           // new shapes dashed
  penDash: false,             // new pen strokes dashed
  dashPattern: [3, 2],        // [dash, gap] of new dashed strokes, × thickness
  color: { pen: COLOR_PRESETS.pen[0], highlighter: COLOR_PRESETS.highlighter[0] },
  size: { pen: 3.5, highlighter: 24, eraser: 14, text: 22 },
  sizeSlots: { pen: [1.5, 3.5, 7], highlighter: [12, 24, 40], eraser: [6, 14, 36], text: [16, 22, 40] },
  sizeSlot: { pen: 1, highlighter: 1, eraser: 1, text: 1 },
  eraserPrecise: true,
  selectRect: false,          // lasso: free loop (false) or rectangle (true)
  capturePaper: false,        // capture tool: the page's paper (lines, grid…) is part of the picture
                              // (off: the zone blends into the page it is pasted on)
  maskColor: MASK_COLORS[0],  // mask tool: the colour of new masks
  noteKind: 'question',       // note tool: 'question' or 'comment'
  scribbleErase: true,
  holdToShape: true,
  text: { font: 'system', bold: false, italic: false, underline: false, strike: false, caps: false, lines: TEXT_LINE, align: 'left', highlight: null },
  custom: [],
};

const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const colors = (list, fallback) => (Array.isArray(list) ? list.filter(isColor) : fallback);
const inRange = (v, [lo, hi], fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/**
 * A tool's toolbar colours. Lists saved before the user could arrange them
 * are topped up with the presets; since then they are kept exactly as left.
 */
function barColors(saved, tool) {
  const list = saved.recent?.[tool];
  if (saved.palette === PALETTE_VERSION && Array.isArray(list)) return colors(list, []).slice(0, RECENT_MAX);
  return recentOf(list, tool);
}

/** A tool's recent colours, topped up with its presets to RECENT_MAX. */
function recentOf(saved, tool) {
  const list = colors(saved, []).slice(0, RECENT_MAX);
  for (const c of COLOR_PRESETS[tool]) {
    if (list.length >= RECENT_MAX) break;
    if (!list.some(x => x.toLowerCase() === c.toLowerCase())) list.push(c);
  }
  return list;
}

const SIZE_TOOLS = ['pen', 'highlighter', 'eraser', 'text'];
export const SIZE_SLOTS = 3;

/** A tool's quick sizes, checked (each in its tool's range). */
function slotsOf(saved, tool) {
  const list = saved?.[tool];
  return DEFAULTS.sizeSlots[tool].map((d, i) => inRange(Array.isArray(list) ? list[i] : undefined, SIZE_RANGE[tool], d));
}

/** The saved settings, checked field by field (anything odd falls back to the default). */
export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* unavailable or corrupt */ }
  const t = s.text || {};
  const slot = tool => (Number.isInteger(s.sizeSlot?.[tool]) && s.sizeSlot[tool] >= 0 && s.sizeSlot[tool] < SIZE_SLOTS
    ? s.sizeSlot[tool] : DEFAULTS.sizeSlot[tool]);
  return {
    penStyle: PEN_STYLE_IDS.includes(s.penStyle) ? s.penStyle : DEFAULTS.penStyle,
    shapeType: SHAPE_TYPES.includes(s.shapeType) ? s.shapeType : DEFAULTS.shapeType,
    shapeFill: bool(s.shapeFill, DEFAULTS.shapeFill),
    shapeDash: bool(s.shapeDash, DEFAULTS.shapeDash),
    penDash: bool(s.penDash, DEFAULTS.penDash),
    dashPattern: Array.isArray(s.dashPattern) && s.dashPattern.length === 2
      ? [inRange(s.dashPattern[0], DASH_RANGE.dash, DEFAULTS.dashPattern[0]), inRange(s.dashPattern[1], DASH_RANGE.gap, DEFAULTS.dashPattern[1])]
      : DEFAULTS.dashPattern,
    color: {
      pen: isColor(s.color?.pen) ? s.color.pen : DEFAULTS.color.pen,
      highlighter: isColor(s.color?.highlighter) ? s.color.highlighter : DEFAULTS.color.highlighter,
    },
    size: {
      pen: inRange(s.size?.pen, SIZE_RANGE.pen, DEFAULTS.size.pen),
      highlighter: inRange(s.size?.highlighter, SIZE_RANGE.highlighter, DEFAULTS.size.highlighter),
      eraser: inRange(s.size?.eraser, SIZE_RANGE.eraser, DEFAULTS.size.eraser),
      text: inRange(s.size?.text, SIZE_RANGE.text, DEFAULTS.size.text),
    },
    sizeSlots: Object.fromEntries(SIZE_TOOLS.map(tool => [tool, slotsOf(s.sizeSlots, tool)])),
    sizeSlot: Object.fromEntries(SIZE_TOOLS.map(tool => [tool, slot(tool)])),
    eraserPrecise: bool(s.eraserPrecise, DEFAULTS.eraserPrecise),
    selectRect: bool(s.selectRect, DEFAULTS.selectRect),
    capturePaper: bool(s.capturePaper, DEFAULTS.capturePaper),
    maskColor: MASK_COLORS.includes(s.maskColor) ? s.maskColor : DEFAULTS.maskColor,
    noteKind: s.noteKind === 'comment' ? 'comment' : DEFAULTS.noteKind,
    scribbleErase: bool(s.scribbleErase, DEFAULTS.scribbleErase),
    holdToShape: bool(s.holdToShape, DEFAULTS.holdToShape),
    text: {
      font: TEXT_FONTS[t.font] ? t.font : DEFAULTS.text.font,
      bold: bool(t.bold, false), italic: bool(t.italic, false), underline: bool(t.underline, false),
      strike: bool(t.strike, false), caps: bool(t.caps, false),
      lines: TEXT_SPACINGS.includes(t.lines) ? t.lines : TEXT_LINE,
      align: ['left', 'center', 'right'].includes(t.align) ? t.align : 'left',
      highlight: isColor(t.highlight) ? t.highlight : null,
    },
    palette: PALETTE_VERSION,
    recent: {
      pen: barColors(s, 'pen'),
      highlighter: barColors(s, 'highlighter'),
    },
    custom: colors(s.custom, []).slice(0, CUSTOM_MAX),
  };
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: this visit only */ }
}

/** Takes the quick size `index` of a tool: it becomes the tool's size. */
export function pickSizeSlot(settings, tool, index) {
  return {
    ...settings,
    sizeSlot: { ...settings.sizeSlot, [tool]: index },
    size: { ...settings.size, [tool]: settings.sizeSlots[tool][index] },
  };
}

/** Sets a tool's size; the quick size in use follows (so each slot keeps what was last set on it). */
export function setToolSize(settings, tool, value) {
  const index = settings.sizeSlot[tool];
  return {
    ...settings,
    size: { ...settings.size, [tool]: value },
    sizeSlots: { ...settings.sizeSlots, [tool]: settings.sizeSlots[tool].map((v, i) => (i === index ? value : v)) },
  };
}

const upFront = (list, c, max) => [c, ...list.filter(x => x.toLowerCase() !== c.toLowerCase())].slice(0, max);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * Selects a colour for a tool. A colour already in the toolbar stays where it
 * is; a new one takes the first place (the last one makes room).
 */
export function pickColor(settings, tool, color) {
  const bar = settings.recent[tool];
  return {
    ...settings,
    color: { ...settings.color, [tool]: color },
    recent: { ...settings.recent, [tool]: bar.some(c => same(c, color)) ? bar : upFront(bar, color, RECENT_MAX) },
  };
}

/** The colours of a list: a tool's toolbar ('bar') or the user's own ('custom'). */
const listOf = (settings, tool, list) => (list === 'bar' ? settings.recent[tool] : settings.custom);
const withList = (settings, tool, list, next) => (list === 'bar'
  ? { ...settings, recent: { ...settings.recent, [tool]: next } }
  : { ...settings, custom: next });

/** Replaces the colour at `index` of a list; the tool's colour follows if it was that one. */
export function replaceColor(settings, tool, list, index, color) {
  const old = listOf(settings, tool, list)[index];
  const next = listOf(settings, tool, list).map((c, i) => (i === index ? color : c));
  const updated = withList(settings, tool, list, next);
  return old && same(old, settings.color[tool]) ? { ...updated, color: { ...updated.color, [tool]: color } } : updated;
}

/** Removes the colour at `index` of a list. */
export function removeColor(settings, tool, list, index) {
  return withList(settings, tool, list, listOf(settings, tool, list).filter((_, i) => i !== index));
}

/** Adds a colour at the end of a list (when there is room and it is not there yet). */
export function appendColor(settings, tool, list, color) {
  const current = listOf(settings, tool, list);
  const max = list === 'bar' ? RECENT_MAX : CUSTOM_MAX;
  if (current.length >= max || current.some(c => same(c, color))) return settings;
  return withList(settings, tool, list, [...current, color]);
}

/** Adds a colour from the system picker to the user's own colours. */
export function addCustomColor(settings, color) {
  return { ...settings, custom: upFront(settings.custom, color, CUSTOM_MAX) };
}
