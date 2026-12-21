/**
 * clear-machine-smoke — takes the painted smoke off the smoke machine's sprite.
 * --------------------------------------------------------------------------
 * In the house the machine blows a living fog (lib/house/objectFx.js): the
 * still cloud painted on the sheet would hang in the middle of it. Everything
 * right of the machine is erased, and the strip of its front panel the jet
 * covered is painted back from the rows just above and below it.
 *
 * Usage (once, right after extract-sprites.mjs has cut season-01-newyear-b):
 *   node scripts/clear-machine-smoke.mjs public/reserve/deco/machineFumee.png
 *
 * The numbers are pixels of that 222x151 sprite; any other size is refused.
 */

import { readPng, writePng } from './extract-sprites.mjs';

const SIZE = [222, 151];
const HANDLE_ROWS = 50, LID_ROWS = 84; // the handle, then the lid (it sticks out a little), then the body
const HANDLE_RIGHT = 110, LID_RIGHT = 145, BODY_RIGHT = 138;
const EDGE = { x0: 137, y0: 84, y1: 118 }; // the body's dark outline there, copied up from row y1
const JET = { x0: 132, x1: 136, y0: 87, y1: 115 }; // the panel hidden by the jet, right of the nozzle
const MARGIN = 4;

const file = process.argv[2];
if (!file) throw new Error('usage: clear-machine-smoke.mjs <machineFumee.png>');
const { width, height, rgba } = readPng(file);
if (width !== SIZE[0] || height !== SIZE[1]) throw new Error(`${file}: ${width}x${height}, expected ${SIZE.join('x')} (already cleared?)`);

for (let x = JET.x0; x <= JET.x1; x++) {
  const above = (JET.y0 * width + x) * 4, below = (JET.y1 * width + x) * 4;
  for (let y = JET.y0 + 1; y < JET.y1; y++) {
    const t = (y - JET.y0) / (JET.y1 - JET.y0);
    for (let c = 0; c < 4; c++) rgba[(y * width + x) * 4 + c] = Math.round(rgba[above + c] * (1 - t) + rgba[below + c] * t);
  }
}

for (let x = EDGE.x0; x <= BODY_RIGHT; x++) {
  const from = (EDGE.y1 * width + x) * 4;
  for (let y = EDGE.y0; y < EDGE.y1; y++) rgba.copyWithin((y * width + x) * 4, from, from + 4);
}

const w = LID_RIGHT + 1 + MARGIN;
const out = new Uint8Array(w * height * 4);
for (let y = 0; y < height; y++) {
  const right = y < HANDLE_ROWS ? HANDLE_RIGHT : y < LID_ROWS ? LID_RIGHT : BODY_RIGHT;
  out.set(rgba.subarray(y * width * 4, (y * width + right + 1) * 4), y * w * 4);
}
writePng(file, { width: w, height, rgba: out });
console.log(`${file}: ${w}x${height}`);
