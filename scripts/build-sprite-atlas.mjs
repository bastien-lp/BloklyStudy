/**
 * build-sprite-atlas — turns animation sheets into one evenly gridded atlas
 * --------------------------------------------------------------------------
 * For the Réserve's animated characters (public/reserve/pets/): the pets a
 * student can buy and the red panda who harvests the bamboo. A generated
 * sheet is a 4x4 grid of poses drawn on a TRANSPARENT background, but each
 * pose sits anywhere in its cell, so playing the cells in turn would make the
 * character jump around. This script:
 *   1. finds each pose (the alpha blobs whose centre falls in a cell, like
 *      scripts/extract-sprites.mjs; specks under --min-area are dropped);
 *   2. finds where the pose stands: its lowest row, and the alpha-weighted
 *      middle of its lowest quarter (the feet, not the box, so a tail or an
 *      axe held out does not shift the body);
 *   3. copies every pose into a cell of ONE size, its feet on the cell's
 *      bottom centre — the character stands still from frame to frame;
 *   4. shrinks the atlas by --scale (an exact 2x2 or 4x4 average, alpha
 *      premultiplied, so the edges stay clean) and writes it;
 *   5. prints what the code needs: the cell size, the baseline (pixels from
 *      the cell's top to the feet) and each frame's visible top and height.
 *
 * Usage (no dependency, like the other scripts):
 *   node scripts/build-sprite-atlas.mjs <out.png> --sheets a.png,b.png --grid 4x4 \
 *     [--scale 0.5] [--alpha 24] [--min-area 200] [--margin 6]
 * Frames are numbered row by row, sheet after sheet (16 per 4x4 sheet).
 *
 * The atlases of the Réserve (sheets in assets-src/, not committed):
 *   node scripts/build-sprite-atlas.mjs public/reserve/pets/panda-sprites.png \
 *     --sheets assets-src/pets-01-panda-walk.png,assets-src/pets-01-panda-play.png --grid 4x4 --scale 0.5
 *   node scripts/build-sprite-atlas.mjs public/reserve/pets/shiba-sprites.png \
 *     --sheets assets-src/pets-01-shiba-walk.png,assets-src/pets-01-shiba-play.png --grid 4x4 --scale 0.5
 *   node scripts/build-sprite-atlas.mjs public/reserve/pets/cat-sprites.png \
 *     --sheets assets-src/pets-01-cat-walk.png,assets-src/pets-01-cat-play.png --grid 4x4 --scale 0.5
 *   node scripts/build-sprite-atlas.mjs public/reserve/pets/harvester-sprites.png \
 *     --sheets assets-src/harvest-01-panda.png --grid 4x4 --scale 0.5
 * Their printed numbers live in src/lib/house/pets.js (PET_ATLASES). The still
 * picture of each pet in the shop (pandaRoux.png, shiba.png, chatTigre.png)
 * is the first cell of its walk sheet, cut by scripts/extract-sprites.mjs
 * (--grid 4x4 --alpha 24 --min-area 200 --margin 4 --names <id>,-,-,…).
 */

import { writeFileSync } from 'node:fs';
import { readPng, writePng } from './extract-sprites.mjs';

function parseArgs(argv) {
  const opts = { out: argv[0], sheets: [], cols: 4, rows: 4, scale: 0.5, alpha: 24, minArea: 200, margin: 6 };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === '--sheets') { opts.sheets = v.split(','); i++; }
    else if (a === '--grid') { [opts.cols, opts.rows] = v.split('x').map(Number); i++; }
    else if (a === '--scale') { opts.scale = Number(v); i++; }
    else if (a === '--alpha') { opts.alpha = Number(v); i++; }
    else if (a === '--min-area') { opts.minArea = Number(v); i++; }
    else if (a === '--margin') { opts.margin = Number(v); i++; }
    else throw new Error(`unknown option ${a}`);
  }
  if (!opts.out || !opts.sheets.length) throw new Error('usage: <out.png> --sheets a.png,b.png');
  const step = Math.round(1 / opts.scale);
  if (step < 1 || Math.abs(1 / step - opts.scale) > 1e-9) throw new Error('--scale must be 1, 0.5, 0.25…');
  return { ...opts, step };
}

/** 8-connected blobs of alpha >= minAlpha: a label per pixel and each blob's stats. */
function blobs({ width, height, rgba }, minAlpha) {
  const labels = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  const found = [];
  for (let start = 0; start < width * height; start++) {
    if (labels[start] || rgba[start * 4 + 3] < minAlpha) continue;
    const blob = { id: found.length + 1, area: 0, weight: 0, sx: 0, sy: 0, x0: width, y0: height, x1: -1, y1: -1 };
    let top = 0;
    stack[top++] = start;
    labels[start] = blob.id;
    while (top) {
      const i = stack[--top];
      const x = i % width;
      const y = (i - x) / width;
      const a = rgba[i * 4 + 3];
      blob.area++;
      blob.weight += a; blob.sx += x * a; blob.sy += y * a;
      if (x < blob.x0) blob.x0 = x;
      if (x > blob.x1) blob.x1 = x;
      if (y < blob.y0) blob.y0 = y;
      if (y > blob.y1) blob.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (!labels[j] && rgba[j * 4 + 3] >= minAlpha) { labels[j] = blob.id; stack[top++] = j; }
        }
      }
    }
    found.push(blob);
  }
  return { labels, found };
}

/** The poses of one sheet: their pixels' box, their feet and the blob ids. */
function posesOf(img, opts) {
  const { width, height, rgba } = img;
  const { labels, found } = blobs(img, opts.alpha);
  const cellW = width / opts.cols;
  const cellH = height / opts.rows;
  const cells = Array.from({ length: opts.cols * opts.rows }, () => []);
  for (const b of found) {
    if (b.area < opts.minArea) continue;
    const col = Math.min(opts.cols - 1, Math.floor(b.sx / b.weight / cellW));
    const row = Math.min(opts.rows - 1, Math.floor(b.sy / b.weight / cellH));
    cells[row * opts.cols + col].push(b);
  }
  return cells.map((parts, n) => {
    if (!parts.length) throw new Error(`cell ${n} is empty`);
    const ids = new Set(parts.map(b => b.id));
    const x0 = Math.min(...parts.map(b => b.x0));
    const y0 = Math.min(...parts.map(b => b.y0));
    const x1 = Math.max(...parts.map(b => b.x1));
    const y1 = Math.max(...parts.map(b => b.y1));
    // the feet: the alpha-weighted middle of the lowest quarter of the pose
    const footTop = Math.round(y1 - (y1 - y0) * 0.25);
    let w = 0;
    let sx = 0;
    for (let y = footTop; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * width + x;
        if (!ids.has(labels[i])) continue;
        const a = rgba[i * 4 + 3];
        w += a; sx += x * a;
      }
    }
    return { ids, x0, y0, x1, y1, foot: w ? sx / w : (x0 + x1) / 2, img, labels };
  });
}

/** Box-filter shrink by an integer step, alpha premultiplied. */
function shrink({ width, height, rgba }, step) {
  if (step === 1) return { width, height, rgba };
  const w = width / step;
  const h = height / step;
  const out = new Uint8Array(w * h * 4);
  const n = step * step;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const i = ((y * step + dy) * width + (x * step + dx)) * 4;
          const al = rgba[i + 3];
          r += rgba[i] * al; g += rgba[i + 1] * al; b += rgba[i + 2] * al; a += al;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) {
        out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a);
        out[o + 3] = Math.round(a / n);
      }
    }
  }
  return { width: w, height: h, rgba: out };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const poses = opts.sheets.flatMap(sheet => posesOf(readPng(sheet), opts));
  const round = v => Math.ceil(v / opts.step) * opts.step;
  // One cell for every pose: wide enough for the farthest point on either
  // side of the feet, tall enough for the tallest pose.
  const half = Math.max(...poses.map(p => Math.max(p.foot - p.x0, p.x1 - p.foot))) + opts.margin;
  const cellW = round(2 * Math.ceil(half));
  const cellH = round(Math.max(...poses.map(p => p.y1 - p.y0 + 1)) + 2 * opts.margin);
  const baseline = cellH - opts.margin;
  const cols = opts.cols;
  const rows = Math.ceil(poses.length / cols);
  const width = cols * cellW;
  const height = rows * cellH;
  const rgba = new Uint8Array(width * height * 4);
  const frames = poses.map((p, n) => {
    const ox = (n % cols) * cellW + Math.round(cellW / 2 - p.foot);
    const oy = Math.floor(n / cols) * cellH + baseline - p.y1;
    const { width: sw, rgba: src } = p.img;
    for (let y = p.y0; y <= p.y1; y++) {
      for (let x = p.x0; x <= p.x1; x++) {
        const i = y * sw + x;
        if (!p.ids.has(p.labels[i])) continue;
        rgba.set(src.subarray(i * 4, i * 4 + 4), ((oy + y) * width + (ox + x)) * 4);
      }
    }
    // the visible top and height, in shrunk pixels from the cell's top
    return [Math.round((baseline - (p.y1 - p.y0)) / opts.step), Math.round((p.y1 - p.y0 + 1) / opts.step)];
  });
  const atlas = shrink({ width, height, rgba }, opts.step);
  writePng(opts.out, atlas);
  const meta = {
    src: opts.out.replace(/^public\//, ''), cols, rows,
    cell: [cellW / opts.step, cellH / opts.step], baseline: baseline / opts.step, frames,
  };
  console.log(`${opts.out}: ${atlas.width}x${atlas.height}, ${frames.length} frames`);
  console.log(JSON.stringify(meta));
  if (process.env.ATLAS_META) writeFileSync(process.env.ATLAS_META, JSON.stringify(meta, null, 1));
}

main();
