/**
 * graphDraw — draws the grapher's view on a canvas.
 * --------------------------------------------------------------------------
 * The same drawing on screen and for the picture inserted into a page: a
 * paper background, the grid (with numbered axes), shaded regions, curves,
 * points (with their names), the remarkable points of the functions, and
 * the point the user tapped with its coordinates.
 *
 * drawGraph(ctx, w, h, { view, items, rows, showPoints, mark, separator }) draws in CSS
 * pixels (scale the context first for a sharper bitmap) and returns the
 * remarkable points it found, in world coordinates (for taps).
 */

import {
  viewBounds, niceStep, sampleFunction, sampleCurve, contour, chainSegments, regionCells, functionPoints, crossings, PARAM_RANGE,
} from './graphMath';
import { PAPER_COLOR } from './notebookPaper';

const GRID = 'rgba(70, 90, 120, .10)';
const GRID_MAJOR = 'rgba(70, 90, 120, .22)';
const AXIS = '#3E4A55';
const LABEL = '#5B6470';
const INK = '#1F2328';
const FONT = '500 11px system-ui, -apple-system, "Segoe UI", sans-serif';
const CURVE_PX = 2.5;
const SPECIAL_COLOR = '#5B6470';

/** A tick label: as many decimals as the step needs, a true minus sign. */
function tickLabel(v, step) {
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const s = Math.abs(v) < step / 1e6 ? '0' : v.toFixed(decimals);
  return s.replace('-', '−');
}

/**
 * A coordinate for a label: no finer than a hundredth of a pixel at the
 * current zoom (`scale` px per unit), so numerical noise reads 0, and 4
 * significant digits at most.
 */
export function coordLabel(v, scale = 1) {
  const decimals = Math.max(0, Math.ceil(Math.log10(scale)) + 2);
  v = Number(v.toFixed(Math.min(decimals, 15)));
  if (Math.abs(v) < 1e-12) return '0';
  const s = Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3 ? v.toExponential(2) : String(Number(v.toPrecision(4)));
  return s.replace('-', '−');
}

export function drawGraph(ctx, w, h, { view, items, rows, showPoints = true, mark = null, separator = '; ' }) {
  const [x0, x1, y0, y1] = viewBounds(view, w, h);
  const sx = x => (x - x0) * view.scale;
  const sy = y => (y1 - y) * view.scale;
  const rowOf = id => rows.find(r => r.id === id) || {};
  const visible = items.filter(it => !rowOf(it.id).hidden);

  ctx.save();
  ctx.fillStyle = PAPER_COLOR;
  ctx.fillRect(0, 0, w, h);

  // Grid: minor lines, major lines, axes, numbers.
  const step = niceStep(90 / view.scale);
  const minor = step / 5;
  ctx.lineWidth = 1;
  for (const [s, color] of [[minor, GRID], [step, GRID_MAJOR]]) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (let x = Math.ceil(x0 / s) * s; x <= x1; x += s) { const px = Math.round(sx(x)) + 0.5; ctx.moveTo(px, 0); ctx.lineTo(px, h); }
    for (let y = Math.ceil(y0 / s) * s; y <= y1; y += s) { const py = Math.round(sy(y)) + 0.5; ctx.moveTo(0, py); ctx.lineTo(w, py); }
    ctx.stroke();
  }
  const ax = Math.min(Math.max(sy(0), 0), h), ay = Math.min(Math.max(sx(0), 0), w);
  ctx.strokeStyle = AXIS;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(0, ax); ctx.lineTo(w, ax);
  ctx.moveTo(ay, 0); ctx.lineTo(ay, h);
  ctx.stroke();
  ctx.font = FONT;
  ctx.fillStyle = LABEL;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelY = Math.min(ax + 4, h - 16);
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
    if (Math.abs(x) < step / 2) continue;
    ctx.fillText(tickLabel(x, step), sx(x), labelY);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const labelX = Math.max(ay - 5, 30);
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    if (Math.abs(y) < step / 2) continue;
    ctx.fillText(tickLabel(y, step), labelX, sy(y));
  }
  if (x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0) { ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText('0', sx(0) - 4, sy(0) + 4); }

  const n = Math.max(200, Math.round(w * 1.5));
  const jump = (y1 - y0) * 3;
  const path = lines => {
    ctx.beginPath();
    for (const line of lines) line.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
    ctx.stroke();
  };
  // Contour pieces joined into lines (a dashed border keeps its rhythm).
  const segments = segs => path(chainSegments(segs, (x1 - x0) / w / 20));
  const cols = Math.ceil(w / 5), gridRows = Math.ceil(h / 5);

  // Regions under the curves.
  for (const it of visible) {
    if (it.kind !== 'region') continue;
    const color = rowOf(it.id).color || INK;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.16;
    for (const [x, y, cw, ch] of regionCells(it.F, it.op, [x0, x1, y0, y1], Math.ceil(w / 4), Math.ceil(h / 4))) {
      ctx.fillRect(sx(x), sy(y + ch), cw * view.scale + 0.5, ch * view.scale + 0.5);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(it.op === '<' || it.op === '>' ? [7, 6] : []);
    segments(contour(it.F, [x0, x1, y0, y1], cols, gridRows));
    ctx.setLineDash([]);
  }

  // Curves.
  ctx.lineWidth = CURVE_PX;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const functions = [];
  for (const it of visible) {
    const row = rowOf(it.id);
    ctx.strokeStyle = row.color || INK;
    const [t0, t1] = [Number.isFinite(row.tMin) ? row.tMin : PARAM_RANGE[0], Number.isFinite(row.tMax) ? row.tMax : PARAM_RANGE[1]];
    if (it.kind === 'function') { functions.push(it); path(sampleFunction(it.f, x0, x1, n, jump)); }
    else if (it.kind === 'xfunction') path(sampleFunction(it.f, y0, y1, n, (x1 - x0) * 3).map(l => l.map(([y, x]) => [x, y])));
    else if (it.kind === 'parametric') path(sampleCurve(it.fx, it.fy, t0, t1, 1500, jump / 2));
    else if (it.kind === 'polar') path(sampleCurve(t => it.r(t) * Math.cos(t), t => it.r(t) * Math.sin(t), t0, t1, 1500, jump / 2));
    else if (it.kind === 'implicit') { ctx.lineWidth = CURVE_PX; segments(contour(it.F, [x0, x1, y0, y1], cols, gridRows)); }
  }

  // Remarkable points of the functions, and where they cross.
  const specials = [];
  if (showPoints) {
    const m = Math.round(w / 2);
    functions.forEach((f, i) => {
      for (const p of functionPoints(f.f, x0, x1, m, jump)) specials.push({ ...p, id: f.id });
      for (const g of functions.slice(i + 1)) for (const p of crossings(f.f, g.f, x0, x1, m, jump)) specials.push({ ...p, id: f.id });
    });
    ctx.lineWidth = 1.5;
    for (const p of specials) {
      if (p.y < y0 || p.y > y1) continue;
      ctx.beginPath();
      ctx.arc(sx(p.x), sy(p.y), 4, 0, Math.PI * 2);
      ctx.fillStyle = PAPER_COLOR;
      ctx.fill();
      ctx.strokeStyle = SPECIAL_COLOR;
      ctx.stroke();
    }
  }

  // Points.
  ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  for (const it of visible) {
    if (it.kind !== 'point' || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
    const color = rowOf(it.id).color || INK;
    ctx.beginPath();
    ctx.arc(sx(it.x), sy(it.y), it.draggable ? 6 : 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PAPER_COLOR;
    ctx.stroke();
    if (it.name) { ctx.fillStyle = color; ctx.fillText(it.name, sx(it.x) + 8, sy(it.y) - 4); }
  }

  // The point the user tapped, with its coordinates.
  if (mark && Number.isFinite(mark.x) && Number.isFinite(mark.y)) {
    const px = sx(mark.x), py = sy(mark.y);
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    const text = `${mark.title ? `${mark.title}  ` : ''}(${coordLabel(mark.x, view.scale)}${separator}${coordLabel(mark.y, view.scale)})`;
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", sans-serif';
    const tw = ctx.measureText(text).width + 16;
    const bx = Math.min(Math.max(px + 10, 4), w - tw - 4), by = Math.max(py - 34, 4);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.strokeStyle = 'rgba(31,35,40,.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, 24, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 8, by + 12);
  }
  ctx.restore();
  return specials;
}
