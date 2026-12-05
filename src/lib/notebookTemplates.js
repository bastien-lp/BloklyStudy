/**
 * notebookTemplates — ready-made pages and stamps.
 * --------------------------------------------------------------------------
 * Templates: pages that start with a layout drawn on them — Cornell notes, a
 * mind map, a table, a circuit diagram (with its symbols to copy), a timeline.
 * The layout is ordinary page content (shape strokes and text boxes), so it
 * can be written over, moved and changed like anything else; the lines that
 * frame the page are locked (see inkSelection) so they stay put while the
 * user writes. `buildTemplate(id, t)` → { paper, content }.
 *
 * Built-in stamps, by group: units, electrical symbols, study marks, boxes to
 * write in (definition, example…), labels (to review, for the exam…), maths
 * and sciences figures, chemistry and biology drawings. Same shape as the
 * stamps the user saves (notebookStore: { id, name, w, h, strokes, items }),
 * laid out from (0, 0) — every coordinate positive. `builtInStamps(t)` lists
 * them by group. Stamps are placed with `placeStamp()`: new ids, moved to a
 * point.
 *
 * Labels come from the i18n function `t` (notebooks namespace).
 */

import { newId } from './notebookStore';
import { shapePoints } from './shapes';
import { TEXT_LINE } from './notebookItems';

const INK = '#2B2F36';
const FRAME = '#A8957F';        // the locked lines of a template: a quiet bark tone
const HINT = '#8C7B6B';         // placeholder text
const ACCENT = '#B5532C';
const BRANCH_COLORS = ['#B5532C', '#5F87B0', '#7E9F65', '#C9822A', '#8E78B0', '#3E8E8A'];

// ── Building blocks ─────────────────────────────────────────────────────────

/** A shape stroke from corner `a` to corner `b` (shapes.js), or along `points` (type 'path'). */
function shape(type, a, b, { color = INK, size = 3, fill = null, locked = false, points = null } = {}) {
  const s = { id: newId(), tool: 'shape', shape: type, color, size, pen: false, points: points || shapePoints(type, a, b, size) };
  if (fill) s.fill = fill;
  if (locked) s.locked = true;
  return s;
}
const path = (points, opts) => shape('path', null, null, { ...opts, points });
const circle = ([cx, cy], r, opts) => shape('circle', [cx - r, cy - r], [cx + r, cy + r], opts);

/** Points along an arc of a circle (angles in radians, y down). */
function arcPoints(cx, cy, r, from, to, steps = 24) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
}

/** Points around an ellipse turned by `turn` radians. */
function ellipsePoints(cx, cy, rx, ry, turn = 0, steps = 48) {
  const c = Math.cos(turn), s = Math.sin(turn);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    const x = rx * Math.cos(a), y = ry * Math.sin(a);
    return [cx + x * c - y * s, cy + x * s + y * c];
  });
}

/** Points along a cubic Bézier curve. */
function bezierPoints([x0, y0], [x1, y1], [x2, y2], [x3, y3], steps = 12) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps, v = 1 - u;
    return [v ** 3 * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * x3,
      v ** 3 * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * y3];
  });
}

/** A rectangle with rounded corners, as one closed path of points. */
function roundRectPoints(x0, y0, x1, y1, r) {
  const q = Math.PI / 2;
  return [
    ...arcPoints(x1 - r, y0 + r, r, -q, 0, 6), ...arcPoints(x1 - r, y1 - r, r, 0, q, 6),
    ...arcPoints(x0 + r, y1 - r, r, q, 2 * q, 6), ...arcPoints(x0 + r, y0 + r, r, 2 * q, 3 * q, 6),
    [x1 - r, y0],
  ];
}

/** A text centred on a point (one line). */
const centred = (value, cx, cy, w, opts) => text(value, cx - w / 2, cy - ((opts?.size ?? 22) * TEXT_LINE) / 2, w, { align: 'center', ...opts });

/** A text box at (x, y), `w` wide (its height follows its lines). */
function text(value, x, y, w, { size = 22, color = HINT, bold = false, align = 'left', locked = false } = {}) {
  const lines = String(value).split('\n').length;
  const it = {
    id: newId(), type: 'text', x, y, w, h: lines * size * TEXT_LINE, text: value, size, color,
    font: 'system', bold, italic: false, underline: false, align, highlight: null,
  };
  if (locked) it.locked = true;
  return it;
}

// ── Electrical symbols (120 × 60, wires on the middle line) ─────────────────

const WIRE = (x0, x1) => shape('line', [x0, 30], [x1, 30]);
const metre = letter => () => ({
  strokes: [WIRE(0, 35), circle([60, 30], 25), WIRE(85, 120)],
  items: [text(letter, 35, 30 - (24 * TEXT_LINE) / 2, 50, { size: 24, color: INK, bold: true, align: 'center' })],
});

const CIRCUIT = {
  resistor: () => ({ strokes: [WIRE(0, 30), shape('rect', [30, 16], [90, 44]), WIRE(90, 120)], items: [] }),
  cell: () => ({
    strokes: [WIRE(0, 52), shape('line', [52, 6], [52, 54]), shape('line', [68, 18], [68, 42], { size: 6 }), WIRE(68, 120)],
    items: [],
  }),
  lamp: () => ({
    strokes: [WIRE(0, 35), circle([60, 30], 25), shape('line', [42.3, 12.3], [77.7, 47.7]), shape('line', [77.7, 12.3], [42.3, 47.7]), WIRE(85, 120)],
    items: [],
  }),
  switch: () => ({ strokes: [WIRE(0, 35), shape('line', [35, 30], [80, 8]), WIRE(85, 120)], items: [] }),
  ammeter: metre('A'),
  voltmeter: metre('V'),
  motor: metre('M'),
  diode: () => ({
    strokes: [WIRE(0, 42), path([[42, 12], [78, 30], [42, 48], [42, 12]]), shape('line', [78, 12], [78, 48]), WIRE(78, 120)],
    items: [],
  }),
  capacitor: () => ({
    strokes: [WIRE(0, 54), shape('line', [54, 8], [54, 52]), shape('line', [66, 8], [66, 52]), WIRE(66, 120)],
    items: [],
  }),
  led: () => ({
    strokes: [
      shape('line', [0, 40], [42, 40]), path([[42, 22], [78, 40], [42, 58], [42, 22]]), shape('line', [78, 22], [78, 58]),
      shape('line', [78, 40], [120, 40]),
      shape('arrow', [62, 18], [78, 2], { size: 2.5 }), shape('arrow', [76, 24], [92, 8], { size: 2.5 }),
    ],
    items: [],
  }),
  rheostat: () => ({
    strokes: [WIRE(0, 30), shape('rect', [30, 16], [90, 44]), WIRE(90, 120), shape('arrow', [36, 58], [86, 2], { size: 2.5 })],
    items: [],
  }),
  fuse: () => ({ strokes: [WIRE(0, 30), shape('rect', [30, 20], [90, 40]), shape('line', [30, 30], [90, 30]), WIRE(90, 120)], items: [] }),
  generator: () => ({
    strokes: [
      WIRE(0, 35), circle([60, 30], 25),
      path(Array.from({ length: 25 }, (_, i) => [46 + (28 * i) / 24, 30 - 8 * Math.sin((i / 24) * Math.PI * 2)])),
      WIRE(85, 120),
    ],
    items: [],
  }),
  coil: () => ({
    strokes: [
      WIRE(0, 24),
      path([0, 1, 2, 3].flatMap(k => arcPoints(33 + k * 18, 30, 9, Math.PI, 2 * Math.PI, 10))),
      WIRE(96, 120),
    ],
    items: [],
  }),
  ground: () => ({
    strokes: [
      shape('line', [60, 0], [60, 30]), shape('line', [32, 30], [88, 30]), shape('line', [42, 42], [78, 42]), shape('line', [52, 54], [68, 54]),
    ],
    items: [],
  }),
};
const CIRCUIT_KEYS = {
  resistor: 'notebooks.symResistor', cell: 'notebooks.symCell', lamp: 'notebooks.symLamp', switch: 'notebooks.symSwitch',
  ammeter: 'notebooks.symAmmeter', voltmeter: 'notebooks.symVoltmeter', motor: 'notebooks.symMotor',
  diode: 'notebooks.symDiode', capacitor: 'notebooks.symCapacitor', led: 'notebooks.symLed',
  rheostat: 'notebooks.symRheostat', fuse: 'notebooks.symFuse', generator: 'notebooks.symGenerator',
  coil: 'notebooks.symCoil', ground: 'notebooks.symGround',
};

/** Content moved by (dx, dy) and scaled by k around (0, 0), with new ids. */
function shifted({ strokes, items }, dx, dy, k = 1) {
  return {
    strokes: strokes.map(s => ({
      ...s, id: newId(), size: s.size * k,
      points: s.points.map(p => (p.length > 2 ? [p[0] * k + dx, p[1] * k + dy, p[2]] : [p[0] * k + dx, p[1] * k + dy])),
    })),
    items: items.map(it => ({
      ...it, id: newId(), x: it.x * k + dx, y: it.y * k + dy, w: it.w * k, h: it.h * k, ...(it.size ? { size: it.size * k } : null),
    })),
  };
}

// ── Templates ───────────────────────────────────────────────────────────────

export const TEMPLATE_IDS = ['cornell', 'mindmap', 'table', 'circuit', 'timeline'];

const BUILDERS = {
  cornell: t => ({
    paper: 'lined',
    strokes: [
      shape('line', [50, 150], [950, 150], { color: FRAME, size: 2.5, locked: true }),
      shape('line', [310, 150], [310, 1150], { color: FRAME, size: 2.5, locked: true }),
      shape('line', [50, 1150], [950, 1150], { color: FRAME, size: 2.5, locked: true }),
    ],
    items: [
      text(t('notebooks.tplCornellTitle'), 60, 92, 600, { size: 24 }),
      text(t('notebooks.tplCornellCues'), 60, 166, 236, { size: 19, bold: true }),
      text(t('notebooks.tplCornellNotes'), 330, 166, 400, { size: 19, bold: true }),
      text(t('notebooks.tplCornellSummary'), 60, 1166, 400, { size: 19, bold: true }),
    ],
  }),

  mindmap: t => {
    const c = [500, 700], rx = 165, ry = 82;
    const nodes = [[190, 330], [810, 330], [120, 700], [880, 700], [190, 1070], [810, 1070]];
    const strokes = [shape('ellipse', [c[0] - rx, c[1] - ry], [c[0] + rx, c[1] + ry], { color: ACCENT, size: 4 })];
    const items = [text(t('notebooks.tplMindCenter'), c[0] - 140, c[1] - (30 * TEXT_LINE) / 2, 280, { size: 30, color: INK, bold: true, align: 'center' })];
    nodes.forEach(([nx, ny], i) => {
      const color = BRANCH_COLORS[i % BRANCH_COLORS.length];
      const dx = nx - c[0], dy = ny - c[1];
      // From the edge of the centre ellipse to the edge of the idea's box.
      const a = Math.atan2(dy / ry, dx / rx);
      const from = [c[0] + rx * Math.cos(a), c[1] + ry * Math.sin(a)];
      const tBox = Math.min(110 / Math.abs(dx || 1e-6), 42 / Math.abs(dy || 1e-6));
      const to = [nx - dx * tBox, ny - dy * tBox];
      strokes.push(shape('line', from, to, { color, size: 3 }));
      strokes.push(shape('rect', [nx - 110, ny - 42], [nx + 110, ny + 42], { color, size: 3 }));
      items.push(text(t('notebooks.tplMindIdea'), nx - 100, ny - (24 * TEXT_LINE) / 2, 200, { size: 24, align: 'center' }));
    });
    return { paper: 'blank', strokes, items };
  },

  table: t => {
    const x0 = 60, x1 = 940, y0 = 170, head = 80, y1 = 1320, cols = 4, rows = 12;
    const line = (a, b) => shape('line', a, b, { color: FRAME, size: 2.5, locked: true });
    const strokes = [shape('rect', [x0, y0], [x1, y0 + head], { color: FRAME, size: 2.5, fill: '#D9C2A3', locked: true }),
      shape('rect', [x0, y0], [x1, y1], { color: FRAME, size: 2.5, locked: true })];
    const colW = (x1 - x0) / cols, rowH = (y1 - y0 - head) / rows;
    for (let k = 1; k < cols; k++) strokes.push(line([x0 + k * colW, y0], [x0 + k * colW, y1]));
    for (let k = 1; k < rows; k++) strokes.push(line([x0, y0 + head + k * rowH], [x1, y0 + head + k * rowH]));
    const items = [text(t('notebooks.tplTable'), x0, 80, 600, { size: 34, color: INK, bold: true })];
    for (let k = 0; k < cols; k++) {
      items.push(text(t('notebooks.tplTableColumn', { n: k + 1 }), x0 + k * colW + 12, y0 + (head - 22 * TEXT_LINE) / 2, colW - 24, { size: 22, color: INK, bold: true }));
    }
    return { paper: 'blank', strokes, items };
  },

  circuit: t => {
    const strokes = [shape('line', [50, 1100], [950, 1100], { color: FRAME, size: 2.5, locked: true })];
    const items = [
      text(t('notebooks.tplCircuit'), 60, 70, 700, { size: 32, color: INK, bold: true }),
      text(t('notebooks.tplCircuitPalette'), 60, 1112, 700, { size: 18 }),
    ];
    const ids = ['resistor', 'cell', 'lamp', 'switch', 'ammeter', 'voltmeter', 'diode', 'capacitor'];
    ids.forEach((id, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = 85 + col * 225, y = 1160 + row * 125;
      const sym = shifted(CIRCUIT[id](), x, y, 1.2);
      strokes.push(...sym.strokes);
      items.push(...sym.items, text(t(CIRCUIT_KEYS[id]), x - 20, y + 76, 184, { size: 16, align: 'center' }));
    });
    return { paper: 'grid', strokes, items };
  },

  timeline: t => {
    const x = 250, top = 170, bottom = 1340, n = 9;
    const strokes = [shape('arrow', [x, top], [x, bottom], { color: ACCENT, size: 4, locked: true })];
    const items = [text(t('notebooks.tplTimeline'), 60, 70, 700, { size: 32, color: INK, bold: true })];
    const step = (bottom - top - 100) / (n - 1);
    for (let k = 0; k < n; k++) {
      const y = top + 50 + k * step;
      strokes.push(circle([x, y], 9, { color: ACCENT, size: 3, fill: ACCENT, locked: true }));
      items.push(text(t('notebooks.tplTimelineDate'), 40, y - (22 * TEXT_LINE) / 2, 180, { size: 22, align: 'right' }));
      items.push(text(t('notebooks.tplTimelineEvent'), x + 34, y - (22 * TEXT_LINE) / 2, 640, { size: 22 }));
    }
    return { paper: 'blank', strokes, items };
  },
};

/** A template's page: { paper, content: { strokes, items } }. */
export function buildTemplate(id, t) {
  const { paper, strokes, items } = BUILDERS[id](t);
  return { paper, content: { strokes, items } };
}

/** The label of a template. */
export const templateLabel = (id, t) => t(`notebooks.tpl${id[0].toUpperCase()}${id.slice(1)}`);

// ── Stamps ──────────────────────────────────────────────────────────────────

const UNITS = ['m·s⁻¹', 'm·s⁻²', 'km·h⁻¹', 'N', 'J', 'W', 'Pa', 'V', 'A', 'Ω', 'Hz', 'mol', 'mol·L⁻¹', 'g·mol⁻¹', '°C', 'K',
  'm', 'cm', 'km', 's', 'min', 'h', 'kg', 'g', 'L', 'mL', 'm²', 'm³', 'C', 'F', 'T', 'eV', 'kWh', 'dB', 'rad', 'g·L⁻¹'];

const MARKS = {
  check: () => ({ strokes: [path([[8, 34], [26, 52], [60, 12]], { color: '#3F8F5B', size: 6 })], items: [] }),
  cross: () => ({ strokes: [shape('line', [12, 12], [52, 52], { color: '#C2453A', size: 6 }), shape('line', [52, 12], [12, 52], { color: '#C2453A', size: 6 })], items: [] }),
  star: () => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const r = i % 2 ? 13 : 30, a = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push([32 + r * Math.cos(a), 33 + r * Math.sin(a)]);
    }
    return { strokes: [path(pts, { color: '#D9A12B', size: 3, fill: '#D9A12B' })], items: [] };
  },
  warning: () => ({
    strokes: [path([[32, 6], [60, 56], [4, 56], [32, 6]], { color: '#C9822A', size: 4 })],
    items: [text('!', 17, 18, 30, { size: 30, color: '#C9822A', bold: true, align: 'center' })],
  }),
  question: () => ({
    strokes: [circle([32, 32], 27, { color: '#4F7FB0', size: 4 })],
    items: [text('?', 17, 32 - (32 * TEXT_LINE) / 2, 30, { size: 32, color: '#4F7FB0', bold: true, align: 'center' })],
  }),
  arrow: () => ({ strokes: [shape('arrow', [4, 30], [116, 30], { color: INK, size: 4 })], items: [] }),
  important: () => ({
    strokes: [circle([32, 32], 27, { color: '#C2453A', size: 4, fill: '#C2453A' })],
    items: [centred('!', 32, 32, 30, { size: 34, color: '#C2453A', bold: true })],
  }),
  heart: () => {
    const pts = Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      return [32 + 1.8 * 16 * Math.sin(a) ** 3,
        30 - 1.8 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
    });
    return { strokes: [path(pts, { color: '#D2556B', size: 3, fill: '#D2556B' })], items: [] };
  },
  checkbox: () => ({ strokes: [path(roundRectPoints(8, 8, 56, 56, 7), { color: INK, size: 4 })], items: [] }),
  checkboxDone: () => ({
    strokes: [path(roundRectPoints(8, 8, 56, 56, 7), { color: INK, size: 4 }), path([[18, 32], [29, 44], [48, 20]], { color: '#3F8F5B', size: 6 })],
    items: [],
  }),
  review: () => {
    const loop = arcPoints(32, 32, 24, -Math.PI * 0.35, Math.PI * 1.45, 30);
    const [a, b] = [loop[loop.length - 2], loop[loop.length - 1]];
    const end = [b[0] + (b[0] - a[0]) * 0.5, b[1] + (b[1] - a[1]) * 0.5];
    return { strokes: [path(loop, { color: '#C9822A', size: 4.5 }), shape('arrow', a, end, { color: '#C9822A', size: 4.5 })], items: [] };
  },
  flag: () => ({
    strokes: [shape('line', [14, 4], [14, 62], { color: INK, size: 4 }), path([[14, 6], [58, 16], [14, 32], [14, 6]], { color: '#C2453A', size: 3, fill: '#C2453A' })],
    items: [],
  }),
  brace: () => ({
    strokes: [path([
      ...bezierPoints([4, 4], [18, 4], [18, 10], [18, 30]), ...bezierPoints([18, 30], [18, 50], [20, 58], [32, 60]).slice(1),
      ...bezierPoints([32, 60], [20, 62], [18, 70], [18, 90]).slice(1), ...bezierPoints([18, 90], [18, 110], [18, 116], [4, 116]).slice(1),
    ], { color: INK, size: 3.5 })],
    items: [],
  }),
};
const MARK_KEYS = {
  check: 'notebooks.markCheck', cross: 'notebooks.markCross', star: 'notebooks.markStar',
  warning: 'notebooks.markWarning', question: 'notebooks.markQuestion', arrow: 'notebooks.markArrow',
  important: 'notebooks.markImportant', heart: 'notebooks.markHeart', checkbox: 'notebooks.markCheckbox',
  checkboxDone: 'notebooks.markCheckboxDone', review: 'notebooks.markReview', flag: 'notebooks.markFlag',
  brace: 'notebooks.markBrace',
};

/** A numbered disc (steps of a method, the parts of an answer). */
const numberDisc = n => ({
  strokes: [circle([26, 26], 22, { color: ACCENT, size: 3.5, fill: ACCENT })],
  items: [centred(String(n), 26, 26, 36, { size: 26, color: ACCENT, bold: true })],
});

// Boxes to write in: a coloured frame with its heading.
const BOXES = {
  definition: '#4F7FB0', property: '#7B5EA7', example: '#3F8F5B', formula: '#B8861B',
  method: '#2F7F86', caution: '#C2453A', summary: '#8C6B4A',
};
const BOX_KEYS = {
  definition: 'notebooks.boxDefinition', property: 'notebooks.boxProperty', example: 'notebooks.boxExample',
  formula: 'notebooks.boxFormula', method: 'notebooks.boxMethod', caution: 'notebooks.boxCaution', summary: 'notebooks.boxSummary',
};
function headedBox(title, color) {
  return {
    strokes: [
      path(roundRectPoints(0, 0, 440, 170, 14), { color, size: 3.5 }),
      path(roundRectPoints(14, 12, 30 + title.length * 12.5, 46, 10), { color, size: 2, fill: color }),
    ],
    items: [text(title, 26, 29 - (22 * TEXT_LINE) / 2, title.length * 12.5 + 10, { size: 22, color, bold: true })],
  };
}

// Labels: a word in a coloured pill.
const LABELS = {
  toReview: '#C9822A', important: '#C2453A', exam: '#7B5EA7', understood: '#3F8F5B',
  askTeacher: '#4F7FB0', byHeart: ACCENT, todo: '#5B6470', done: '#3F8F5B',
};
const LABEL_KEYS = {
  toReview: 'notebooks.labelToReview', important: 'notebooks.labelImportant', exam: 'notebooks.labelExam',
  understood: 'notebooks.labelUnderstood', askTeacher: 'notebooks.labelAskTeacher', byHeart: 'notebooks.labelByHeart',
  todo: 'notebooks.labelTodo', done: 'notebooks.labelDone',
};
function pill(word, color) {
  const w = word.length * 12 + 36;
  return {
    strokes: [path(roundRectPoints(2, 2, w, 46, 22), { color, size: 3, fill: color })],
    items: [centred(word, w / 2 + 1, 24, w - 12, { size: 21, color, bold: true })],
  };
}

// Maths and sciences figures.
const MATH = {
  axes: () => ({
    strokes: [shape('arrow', [10, 150], [236, 150], { size: 3 }), shape('arrow', [40, 176], [40, 8], { size: 3 })],
    items: [text('x', 222, 156, 20, { size: 20, color: INK, bold: true }), text('y', 50, 4, 20, { size: 20, color: INK, bold: true }),
      text('O', 18, 154, 20, { size: 18, color: INK })],
  }),
  numberLine: () => ({
    strokes: [shape('arrow', [0, 24], [320, 24], { size: 3 }),
      ...[-2, -1, 0, 1, 2, 3, 4].map((n, i) => shape('line', [24 + i * 42, 15], [24 + i * 42, 33], { size: n === 0 ? 4 : 2.5 }))],
    items: [-2, -1, 0, 1, 2, 3, 4].map((n, i) => centred(String(n), 24 + i * 42, 50, 30, { size: 17, color: INK, bold: n === 0 })),
  }),
  rightTriangle: () => ({
    strokes: [path([[30, 170], [230, 170], [30, 30], [30, 170]], { size: 3 }), path([[30, 150], [50, 150], [50, 170]], { size: 2 })],
    items: [text('A', 8, 158, 20, { size: 20, color: INK, bold: true }), text('B', 236, 158, 20, { size: 20, color: INK, bold: true }),
      text('C', 8, 12, 20, { size: 20, color: INK, bold: true })],
  }),
  unitCircle: () => ({
    strokes: [shape('arrow', [0, 110], [222, 110], { size: 2.5 }), shape('arrow', [110, 222], [110, 0], { size: 2.5 }),
      circle([110, 110], 80, { color: ACCENT, size: 3 })],
    items: [text('O', 90, 112, 20, { size: 16, color: INK }), text('1', 194, 112, 20, { size: 16, color: INK }), text('1', 114, 14, 20, { size: 16, color: INK })],
  }),
  venn: () => ({
    strokes: [circle([80, 80], 70, { color: '#4F7FB0', size: 3, fill: '#4F7FB0' }), circle([170, 80], 70, { color: '#C9822A', size: 3, fill: '#C9822A' })],
    items: [centred('A', 50, 80, 30, { size: 24, color: '#4F7FB0', bold: true }), centred('B', 200, 80, 30, { size: 24, color: '#C9822A', bold: true })],
  }),
  angle: () => ({
    strokes: [shape('line', [10, 130], [230, 130], { size: 3 }), shape('line', [10, 130], [190, 20], { size: 3 }),
      path(arcPoints(10, 130, 60, -0.548, 0, 14), { color: ACCENT, size: 2.5 })],
    items: [text('α', 76, 96, 24, { size: 22, color: ACCENT, bold: true })],
  }),
};
const MATH_KEYS = {
  axes: 'notebooks.mathAxes', numberLine: 'notebooks.mathNumberLine', rightTriangle: 'notebooks.mathRightTriangle',
  unitCircle: 'notebooks.mathUnitCircle', venn: 'notebooks.mathVenn', angle: 'notebooks.mathAngle',
};

// Chemistry and biology drawings.
const SCIENCE = {
  benzene: () => ({
    strokes: [path(Array.from({ length: 7 }, (_, i) => [60 + 52 * Math.cos(Math.PI / 6 + (i * Math.PI) / 3), 60 + 52 * Math.sin(Math.PI / 6 + (i * Math.PI) / 3)]), { size: 3 }),
      circle([60, 60], 30, { size: 2.5 })],
    items: [],
  }),
  flask: () => ({
    strokes: [path([[44, 4], [44, 56], [4, 136], [116, 136], [76, 56], [76, 4]], { size: 3.5 }), shape('line', [36, 4], [84, 4], { size: 3.5 }),
      path([[25, 96], [95, 96], [116, 136], [4, 136], [25, 96]], { color: '#4F9FD0', size: 2, fill: '#4F9FD0' })],
    items: [],
  }),
  beaker: () => ({
    strokes: [path([[2, 2], [10, 10], [10, 130], [100, 130], [100, 10], [108, 2]], { size: 3.5 }),
      ...[40, 65, 90].map(y => shape('line', [76, y], [96, y], { size: 2 })),
      shape('rect', [12, 70], [98, 128], { color: '#4F9FD0', size: 1, fill: '#4F9FD0' })],
    items: [],
  }),
  testTube: () => ({
    strokes: [path([[4, 2], [4, 120], ...arcPoints(20, 120, 16, Math.PI, 0, 14).slice(1), [36, 2]], { size: 3.5 }),
      shape('line', [0, 2], [40, 2], { size: 3.5 })],
    items: [],
  }),
  equilibrium: () => ({
    strokes: [path([[2, 18], [126, 18], [108, 6]], { size: 3 }), path([[126, 36], [2, 36], [20, 48]], { size: 3 })],
    items: [],
  }),
  atom: () => ({
    strokes: [0, Math.PI / 3, (2 * Math.PI) / 3].map(turn => path(ellipsePoints(70, 70, 64, 22, turn), { color: '#4F7FB0', size: 2.5 }))
      .concat(circle([70, 70], 9, { color: ACCENT, size: 3, fill: ACCENT })),
    items: [],
  }),
  cell: () => ({
    strokes: [shape('ellipse', [4, 4], [204, 134], { color: '#3F8F5B', size: 3.5, fill: '#7E9F65' }),
      circle([120, 66], 26, { color: '#7B5EA7', size: 3, fill: '#7B5EA7' }), circle([120, 66], 7, { color: '#7B5EA7', size: 3, fill: '#7B5EA7' })],
    items: [],
  }),
  dna: () => {
    const strand = phase => Array.from({ length: 49 }, (_, i) => [6 + i * 5, 40 + 30 * Math.sin((i / 48) * Math.PI * 4 + phase)]);
    const rungs = Array.from({ length: 12 }, (_, k) => {
      const i = 2 + k * 4, x = 6 + i * 5;
      return shape('line', [x, 40 + 30 * Math.sin((i / 48) * Math.PI * 4)], [x, 40 + 30 * Math.sin((i / 48) * Math.PI * 4 + Math.PI)], { color: '#8C7B6B', size: 2 });
    });
    return { strokes: [...rungs, path(strand(0), { color: '#4F7FB0', size: 3.5 }), path(strand(Math.PI), { color: ACCENT, size: 3.5 })], items: [] };
  },
};
const SCIENCE_KEYS = {
  benzene: 'notebooks.chemBenzene', flask: 'notebooks.chemFlask', beaker: 'notebooks.chemBeaker', testTube: 'notebooks.chemTestTube',
  equilibrium: 'notebooks.chemEquilibrium', atom: 'notebooks.chemAtom', cell: 'notebooks.bioCell', dna: 'notebooks.bioDna',
};

/** A box with a heading ("Remember"), to write a key idea in. */
function rememberBox(t) {
  return {
    strokes: [shape('rect', [0, 0], [420, 150], { color: ACCENT, size: 3.5, fill: '#F2D7C4' })],
    items: [text(t('notebooks.markRemember'), 16, 12, 380, { size: 22, color: ACCENT, bold: true })],
  };
}

/** Bounds of some content, from (0, 0) once it is laid out there: { w, h }. */
function sizeOf({ strokes, items }) {
  let w = 0, h = 0;
  for (const s of strokes) for (const p of s.points) { w = Math.max(w, p[0] + s.size / 2); h = Math.max(h, p[1] + s.size / 2); }
  for (const it of items) { w = Math.max(w, it.x + it.w); h = Math.max(h, it.y + it.h); }
  return { w, h };
}

const stamp = (id, name, content) => ({ id: `builtin:${id}`, name, builtin: true, ...content, ...sizeOf(content) });

/** The built-in stamps, by group: [{ id, label, stamps }]. */
export function builtInStamps(t) {
  return [
    {
      id: 'units', label: t('notebooks.stampsUnits'),
      stamps: UNITS.map(u => {
        const w = Math.max(40, u.length * 15 + 12);
        return stamp(`unit-${u}`, u, { strokes: [], items: [text(u, 0, 0, w, { size: 26, color: INK })] });
      }),
    },
    {
      id: 'circuit', label: t('notebooks.stampsCircuit'),
      stamps: Object.keys(CIRCUIT).map(id => stamp(`circuit-${id}`, t(CIRCUIT_KEYS[id]), CIRCUIT[id]())),
    },
    {
      id: 'marks', label: t('notebooks.stampsMarks'),
      stamps: [
        ...Object.keys(MARKS).map(id => stamp(`mark-${id}`, t(MARK_KEYS[id]), MARKS[id]())),
        ...[1, 2, 3, 4, 5].map(n => stamp(`mark-n${n}`, String(n), numberDisc(n))),
      ],
    },
    {
      id: 'boxes', label: t('notebooks.stampsBoxes'),
      stamps: [
        stamp('mark-remember', t('notebooks.markRemember'), rememberBox(t)),
        ...Object.keys(BOXES).map(id => stamp(`box-${id}`, t(BOX_KEYS[id]), headedBox(t(BOX_KEYS[id]), BOXES[id]))),
      ],
    },
    {
      id: 'labels', label: t('notebooks.stampsLabels'),
      stamps: Object.keys(LABELS).map(id => stamp(`label-${id}`, t(LABEL_KEYS[id]), pill(t(LABEL_KEYS[id]), LABELS[id]))),
    },
    {
      id: 'math', label: t('notebooks.stampsMath'),
      stamps: Object.keys(MATH).map(id => stamp(`math-${id}`, t(MATH_KEYS[id]), MATH[id]())),
    },
    {
      id: 'science', label: t('notebooks.stampsScience'),
      stamps: Object.keys(SCIENCE).map(id => stamp(`science-${id}`, t(SCIENCE_KEYS[id]), SCIENCE[id]())),
    },
  ];
}

/**
 * A stamp's content placed on a page, centred on `at` and fitted inside the
 * page (`pageW` × `pageH`), with new ids; `assetIds` maps the stamp's image
 * assets to the ones saved in this notebook.
 */
export function placeStamp(st, at, pageW, pageH, assetIds = {}) {
  const k = Math.min(1, (pageW * 0.9) / (st.w || 1), (pageH * 0.9) / (st.h || 1));
  const w = st.w * k, h = st.h * k;
  const dx = Math.min(Math.max(at[0] - w / 2, 0), pageW - w);
  const dy = Math.min(Math.max(at[1] - h / 2, 0), pageH - h);
  const placed = shifted({ strokes: st.strokes, items: st.items }, dx, dy, k);
  placed.items = placed.items.map(it => (it.type === 'image' && assetIds[it.assetId] ? { ...it, assetId: assetIds[it.assetId] } : it));
  placed.strokes = placed.strokes.map(s => { const c = { ...s }; delete c.locked; return c; });
  return placed;
}

/**
 * A stamp from selected content: laid out from (0, 0) (`bounds`: the
 * selection's box), unlocked. Images keep their asset ids; the caller adds
 * the pictures themselves (`images`).
 */
export function stampFromSelection(name, { strokes, items }, [x0, y0, x1, y1]) {
  const moved = shifted({ strokes, items }, -x0, -y0);
  moved.strokes = moved.strokes.map(s => { const c = { ...s }; delete c.locked; return c; });
  moved.items = moved.items.map(it => { const c = { ...it }; delete c.locked; return c; });
  return { id: newId(), name, w: x1 - x0, h: y1 - y0, ...moved, createdAt: Date.now() };
}
