/**
 * key-ground — turns a painted ground on white paper into a transparent PNG
 * --------------------------------------------------------------------------
 * For the home scene's grounds (public/reserve/grounds/). The painting is a
 * band of ground on a white top; the scene wants the ground alone, so the sky
 * and the horizon show between the blades of grass standing on it.
 *
 * In the blades' zone (rows above --zone), every pixel is un-blended from the
 * white paper by one channel (--key):
 *   blue  (default) grass, sand, leaves and kerbs hold little blue and the
 *         paper is all blue: alpha = (255 - blue) / (255 - --ref);
 *   min   the darkest channel, for a pale ground whose blades are bluish
 *         (snow): alpha = (255 - min(r, g, b)) / (255 - --ref).
 * With --edge N, the N rows just above the zone are where the ground's top
 * edge meets the paper: a pixel there that is a mix of the paper and the
 * ground right under it (its column's colour at the zone) is un-blended from
 * that colour instead, so the edge is neither a pale line nor see-through.
 * The colour is then what it was before the paper showed through. Pockets of
 * white between the blades go too. Near-white pixels (darkest channel above
 * --paper) and the faintest ones become fully transparent. Below the zone the
 * ground is solid and left as it is (white flowers in it stay). The empty top
 * is cropped, and colours are stored on 6 bits (invisible on a painted
 * texture, a third lighter to download).
 *
 * Usage (Node only, no dependency):
 *   node scripts/key-ground.mjs <painting.png> <out.png> [--zone 178] [--key blue|min] [--ref 95] [--paper 236] [--edge 0]
 * (--grass-blue is the old name of --ref.) It prints the row of the output
 * where the solid ground starts and the colour of its last row: the scene
 * needs both (materials.js, GROUND_IMAGES.<id>.solidRow and .bottom).
 *
 * The grounds (assets-src/garden-0N-<id>.png, 1408 x 704, RGB):
 *   node scripts/key-ground.mjs assets-src/garden-01-lawn.png public/reserve/grounds/lawn.png
 *   node scripts/key-ground.mjs assets-src/garden-02-sand.png public/reserve/grounds/sand.png --zone 177 --edge 8
 *   node scripts/key-ground.mjs assets-src/garden-02-forest.png public/reserve/grounds/forest.png --zone 173 --edge 8
 *   node scripts/key-ground.mjs assets-src/garden-02-street.png public/reserve/grounds/street.png --zone 177 --edge 8
 *   node scripts/key-ground.mjs assets-src/garden-02-snow.png public/reserve/grounds/snow.png --zone 177 --key min --ref 185 --paper 244
 *   node scripts/key-ground.mjs assets-src/garden-02-leaves.png public/reserve/grounds/leaves.png --zone 174 --edge 8
 */

import { readPng, writePng } from './extract-sprites.mjs';

const FAINT = 0.1;     // an alpha under this is dropped

/**
 * How much of `ground` a pixel holds when it is a mix of the white paper and
 * that colour (each channel as far from white, in proportion), or null when
 * it is something else (a blade, a pebble).
 */
function edgeAlpha(px, ground) {
  const shares = [0, 1, 2].filter(c => ground[c] < 235).map(c => (255 - px[c]) / (255 - ground[c]));
  if (!shares.length) return null;
  const lo = Math.min(...shares);
  const hi = Math.max(...shares);
  if (hi - lo > 0.22) return null;
  return Math.min(1, Math.max(0, (lo + hi) / 2));
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? Number(args[i + 1]) : fallback;
  };
  const [src, out] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  if (!src || !out) throw new Error('usage: key-ground.mjs <painting.png> <out.png> [--zone 178] [--key blue|min] [--ref 95] [--paper 236] [--edge 0]');
  const zone = opt('--zone', 178);
  const ref = opt('--ref', opt('--grass-blue', 95));
  const paper = opt('--paper', 236);   // a pixel whose darkest channel is above this is paper
  const ki = args.indexOf('--key');
  const byMin = ki >= 0 && args[ki + 1] === 'min';
  const edge = opt('--edge', 0);

  const { width: w, height: h, rgba } = readPng(src);
  const zoneRow = Math.min(zone, h - 1);
  let top = h;
  for (let y = 0; y < Math.min(zone, h); y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
      const keyed = byMin ? Math.min(r, g, b) : b;
      let a = Math.min(1, Math.max(0, (255 - keyed) / (255 - ref)));
      if (y >= zone - edge) {
        const a2 = edgeAlpha([r, g, b], rgba.subarray((zoneRow * w + x) * 4, (zoneRow * w + x) * 4 + 3));
        if (a2 != null) a = a2;
      }
      if (a < FAINT || Math.min(r, g, b) > paper) { rgba[i + 3] = 0; continue; }
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.max(0, Math.min(255, Math.round((rgba[i + c] - 255 * (1 - a)) / a)));
      rgba[i + 3] = Math.round(a * 255);
      if (y < top) top = y;
    }
  }

  const y0 = Math.max(0, Math.min(top, zone) - 2);
  const height = h - y0;
  const crop = new Uint8Array(w * height * 4);
  crop.set(rgba.subarray(y0 * w * 4));
  for (let i = 0; i < crop.length; i++) if ((i & 3) !== 3) crop[i] = Math.min(255, (crop[i] & ~3) + 2);
  writePng(out, { width: w, height, rgba: crop });
  // the colour of the last row, for the stage under the scene
  const last = [0, 0, 0];
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) last[c] += crop[((height - 1) * w + x) * 4 + c];
  const hex = '#' + last.map(v => Math.round(v / w).toString(16).padStart(2, '0')).join('').toUpperCase();
  console.log(`${out}: ${w}x${height}, the solid ground starts at row ${zone - y0}, its last row is ${hex}`);
}

main();
