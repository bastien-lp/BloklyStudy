/**
 * notebookSettings — the notebook tools as the user left them.
 * --------------------------------------------------------------------------
 * Pen style and stabilisation, shape (type, fill, dashes), colour and size of each tool, eraser
 * and selection modes, text formatting, the writing gestures (scribble to
 * erase, hold for a perfect shape), the quick bar, the last colours used (one
 * tap away in the toolbar) and the user's own colours, picked from the full
 * spectrum with the system colour picker. Remembered in this browser only
 * (localStorage) — preferences, not notes. Every field is checked on load, so
 * settings saved by an older version still load.
 */

import { PEN_STYLE_IDS, SIZE_RANGE } from './ink';
import { SHAPE_TYPES } from './shapes';
import { TEXT_FONTS } from './notebookItems';

const KEY = 'blokly-notebook-settings';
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

/** Stabilisation 0..1 → how far the line trails the pen (perfect-freehand's streamline). */
export const streamlineOf = stabilization => 0.05 + 0.75 * stabilization;

const DEFAULTS = {
  penStyle: 'fountain',
  shapeType: 'rect',
  shapeFill: false,           // new shapes filled with their colour (translucent)
  shapeDash: false,           // new shapes dashed
  color: { pen: COLOR_PRESETS.pen[0], highlighter: COLOR_PRESETS.highlighter[0] },
  size: { pen: 3.5, highlighter: 24, eraser: 14, text: 22 },
  eraserPrecise: true,
  selectRect: false,          // lasso: free loop (false) or rectangle (true)
  stabilization: 0.4,         // 0 = raw, 1 = very smooth
  scribbleErase: true,
  holdToShape: true,
  quickBar: true,
  text: { font: 'system', bold: false, italic: false, underline: false, align: 'left', highlight: null },
  custom: [],
};

const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const colors = (list, fallback) => (Array.isArray(list) ? list.filter(isColor) : fallback);
const inRange = (v, [lo, hi], fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);

/** A tool's recent colours, topped up with its presets to RECENT_MAX. */
function recentOf(saved, tool) {
  const list = colors(saved, []).slice(0, RECENT_MAX);
  for (const c of COLOR_PRESETS[tool]) {
    if (list.length >= RECENT_MAX) break;
    if (!list.some(x => x.toLowerCase() === c.toLowerCase())) list.push(c);
  }
  return list;
}

/** The saved settings, checked field by field (anything odd falls back to the default). */
export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* unavailable or corrupt */ }
  const t = s.text || {};
  return {
    penStyle: PEN_STYLE_IDS.includes(s.penStyle) ? s.penStyle : DEFAULTS.penStyle,
    shapeType: SHAPE_TYPES.includes(s.shapeType) ? s.shapeType : DEFAULTS.shapeType,
    shapeFill: bool(s.shapeFill, DEFAULTS.shapeFill),
    shapeDash: bool(s.shapeDash, DEFAULTS.shapeDash),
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
    eraserPrecise: bool(s.eraserPrecise, DEFAULTS.eraserPrecise),
    selectRect: bool(s.selectRect, DEFAULTS.selectRect),
    stabilization: inRange(s.stabilization, [0, 1], DEFAULTS.stabilization),
    scribbleErase: bool(s.scribbleErase, DEFAULTS.scribbleErase),
    holdToShape: bool(s.holdToShape, DEFAULTS.holdToShape),
    quickBar: bool(s.quickBar, DEFAULTS.quickBar),
    text: {
      font: TEXT_FONTS[t.font] ? t.font : DEFAULTS.text.font,
      bold: bool(t.bold, false), italic: bool(t.italic, false), underline: bool(t.underline, false),
      align: ['left', 'center', 'right'].includes(t.align) ? t.align : 'left',
      highlight: isColor(t.highlight) ? t.highlight : null,
    },
    recent: { pen: recentOf(s.recent?.pen, 'pen'), highlighter: recentOf(s.recent?.highlighter, 'highlighter') },
    custom: colors(s.custom, []).slice(0, CUSTOM_MAX),
  };
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode: this visit only */ }
}

const upFront = (list, c, max) => [c, ...list.filter(x => x.toLowerCase() !== c.toLowerCase())].slice(0, max);

/** Selects a colour for a tool, and keeps it among that tool's recent colours. */
export function pickColor(settings, tool, color) {
  return {
    ...settings,
    color: { ...settings.color, [tool]: color },
    recent: { ...settings.recent, [tool]: upFront(settings.recent[tool], color, RECENT_MAX) },
  };
}

/** Adds a colour from the system picker to the user's own colours. */
export function addCustomColor(settings, color) {
  return { ...settings, custom: upFront(settings.custom, color, CUSTOM_MAX) };
}
