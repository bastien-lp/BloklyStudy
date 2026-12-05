/**
 * notebookCovers — the motifs a cover page can carry, unlocked with the levels.
 * --------------------------------------------------------------------------
 * A cover is a colour (notebookPaper.COVER_COLORS, or the colour of the
 * subject the notebook is linked to) and, once the student has reached the
 * level it asks for, a motif drawn in white over it: leaves, contour lines,
 * bamboo, waves, stars, then the red panda. The level table (data/levels) is
 * only read, never changed.
 *
 * A motif is SVG path data in page units, so the cover page (NotebookCover),
 * its thumbnails and the exports (notebookPaper.drawCover, with Path2D) draw
 * exactly the same thing.
 */

import { levelFromXp } from '../data/levels';

/** The motifs, in the order they unlock. */
export const COVER_MOTIFS = [
  { id: 'leaves', level: 5 },
  { id: 'contours', level: 10 },
  { id: 'bamboo', level: 15 },
  { id: 'waves', level: 20 },
  { id: 'stars', level: 30 },
  { id: 'panda', level: 40 },
];

const INK = 'rgba(255,255,255,0.17)';
const LINE = 3;

/** The account's level, from its main document (the stored level, or the one its XP gives). */
export const accountLevel = main => Math.max(Number(main?.level) || 1, levelFromXp(Number(main?.xp) || 0).level);

/** Whether a motif can be used at `level` (no motif always can). */
export const motifUnlocked = (id, level) => !id || (COVER_MOTIFS.find(m => m.id === id)?.level ?? Infinity) <= level;

const n = v => Math.round(v * 10) / 10;

/** A leaf `len` long and `wide` wide, centred on (cx, cy), turned by `angle` (radians): outline and midrib. */
function leaf(cx, cy, len, wide, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const p = (x, y) => `${n(cx + x * cos - y * sin)} ${n(cy + x * sin + y * cos)}`;
  const base = p(0, len / 2), tip = p(0, -len / 2);
  return `M${base} Q${p(wide, 0)} ${tip} Q${p(-wide, 0)} ${base} Z M${base} L${tip}`;
}

/** A small deterministic random sequence (the same stars on every device). */
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

const GENERATORS = {
  leaves(w, h) {
    const step = 130;
    const parts = [];
    for (let r = 0; r * step < h + step; r++) {
      for (let c = 0; c * step < w + step; c++) {
        const angle = (((r * 7 + c * 3) % 5) - 2) * 0.35 + (c % 2 ? 0.5 : -0.5);
        parts.push(leaf(c * step + (r % 2) * (step / 2), 40 + r * step, 56, 22, angle));
      }
    }
    return [{ d: parts.join(' ') }];
  },
  contours(w, h) {
    const [cx, cy] = [w * 0.78, h * 0.8];
    const parts = [];
    for (let i = 1; i <= 16; i++) {
      const r = 62 * i;
      const pts = [];
      for (let k = 0; k < 96; k++) {
        const a = (2 * Math.PI * k) / 96;
        const rr = r * (1 + 0.07 * Math.sin(3 * a + i * 0.6) + 0.04 * Math.sin(5 * a - i));
        pts.push(`${n(cx + rr * Math.cos(a))} ${n(cy + rr * Math.sin(a))}`);
      }
      parts.push(`M${pts.join(' L')} Z`);
    }
    return [{ d: parts.join(' ') }];
  },
  bamboo(w, h) {
    const parts = [];
    for (let i = 0, x = 90; x < w + 40; i++, x += 170) {
      parts.push(`M${x - 13} 0 L${x - 13} ${h} M${x + 13} 0 L${x + 13} ${h}`);
      const gap = 150 + (i % 3) * 22;
      for (let y = 70 + (i % 2) * 60, k = 0; y < h; y += gap, k++) {
        parts.push(`M${x - 17} ${y} Q${x} ${y + 9} ${x + 17} ${y}`);
        if (k % 2 === i % 2) parts.push(leaf(x + 40, y - 18, 64, 16, 1.05));
      }
    }
    return [{ d: parts.join(' ') }];
  },
  waves(w, h) {
    const parts = [];
    for (let r = 0, y = 50; y < h + 40; r++, y += 70) {
      const x0 = r % 2 ? -30 : 0;
      let d = `M${x0} ${y} Q${x0 + 15} ${y - 14} ${x0 + 30} ${y}`;
      for (let x = x0 + 60; x <= w + 60; x += 30) d += ` T${x} ${y}`;
      parts.push(d);
    }
    return [{ d: parts.join(' ') }];
  },
  stars(w, h) {
    const rnd = seeded(7);
    const sparkles = [];
    const dots = [];
    for (let i = 0; i < 70; i++) {
      const x = n(rnd() * w), y = n(rnd() * h), s = n(6 + rnd() * 12);
      sparkles.push(`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s} Z`);
    }
    for (let i = 0; i < 120; i++) {
      const x = n(rnd() * w), y = n(rnd() * h), r = n(1.5 + rnd() * 2);
      dots.push(`M${x - r} ${y} A${r} ${r} 0 1 0 ${x + r} ${y} A${r} ${r} 0 1 0 ${x - r} ${y} Z`);
    }
    return [{ d: sparkles.join(' '), fill: true }, { d: dots.join(' '), fill: true }];
  },
  panda(w, h) {
    // A red panda's face, low on the cover: head, ears, the white patches
    // round the eyes, the eyes, the nose and the "tear" marks.
    const [cx, cy] = [w / 2, h * 0.76];
    const at = (x, y) => `${n(cx + x)} ${n(cy + y)}`;
    const ellipse = (x, y, rx, ry) => `M${at(x - rx, y)} A${rx} ${ry} 0 1 0 ${at(x + rx, y)} A${rx} ${ry} 0 1 0 ${at(x - rx, y)} Z`;
    const outline = [
      ellipse(0, 0, 150, 112),
      `M${at(-128, -58)} Q${at(-168, -178)} ${at(-58, -104)}`,
      `M${at(128, -58)} Q${at(168, -178)} ${at(58, -104)}`,
      ellipse(-58, -4, 44, 34), ellipse(58, -4, 44, 34),
      `M${at(-58, 30)} Q${at(-66, 64)} ${at(-44, 92)}`,
      `M${at(58, 30)} Q${at(66, 64)} ${at(44, 92)}`,
      `M${at(-22, 70)} Q${at(0, 84)} ${at(22, 70)}`,
    ].join(' ');
    const features = [
      ellipse(-56, 0, 11, 11), ellipse(56, 0, 11, 11),
      `M${at(-16, 42)} Q${at(0, 36)} ${at(16, 42)} Q${at(0, 62)} ${at(-16, 42)} Z`,
    ].join(' ');
    return [{ d: outline, alpha: 0.32 }, { d: features, fill: true, alpha: 0.38 }];
  },
};

const cache = new Map();

/**
 * The shapes of a motif on a w × h cover: [{ d, fill, alpha }] — `fill`:
 * filled (else stroked LINE wide); `alpha`: white's opacity. Empty for no
 * motif or an unknown one.
 */
export function motifShapes(id, w, h) {
  const make = GENERATORS[id];
  if (!make) return [];
  const key = `${id}:${w}:${h}`;
  if (!cache.has(key)) cache.set(key, make(w, h).map(s => ({ fill: false, alpha: null, ...s })));
  return cache.get(key);
}

/** The colour of a motif's shapes (white, translucent). */
export const motifInk = alpha => (alpha == null ? INK : `rgba(255,255,255,${alpha})`);
export const MOTIF_LINE = LINE;
