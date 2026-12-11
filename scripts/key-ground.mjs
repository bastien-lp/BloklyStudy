/**
 * key-ground — turns a painted ground on white paper into a transparent PNG
 * --------------------------------------------------------------------------
 * For the home scene's grounds (public/reserve/grounds/). The painting is a
 * band of grass on a white top; the scene wants the grass alone, so the sky
 * and the horizon show between the blades.
 *
 * In the blades' zone (rows above --zone), every pixel is un-blended from the
 * white paper by its BLUE channel: grass holds little blue, the paper is all
 * blue, so alpha = (255 - blue) / (255 - --grass-blue), and the colour is
 * what it was before the paper showed through. Pockets of white between the
 * blades go too. Near-white pixels and the faintest ones become fully
 * transparent. Below the zone the grass is solid and left as it is (white
 * flowers in it stay). The empty top is cropped, and colours are stored on
 * 6 bits (invisible on a painted texture, a third lighter to download).
 *
 * Usage (Node only, no dependency):
 *   node scripts/key-ground.mjs <painting.png> <out.png> [--zone 178] [--grass-blue 95]
 * It prints the row of the output where the solid grass starts: the scene
 * needs it (materials.js, GROUND_IMAGES.<id>.solidRow).
 *
 * The lawn (assets-src/garden-01-lawn.png, 1408 x 704, RGB):
 *   node scripts/key-ground.mjs assets-src/garden-01-lawn.png public/reserve/grounds/lawn.png
 */

import { readPng, writePng } from './extract-sprites.mjs';

const PAPER = 236;     // a pixel whose darkest channel is above this is paper
const FAINT = 0.1;     // an alpha under this is dropped

function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? Number(args[i + 1]) : fallback;
  };
  const [src, out] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
  if (!src || !out) throw new Error('usage: key-ground.mjs <painting.png> <out.png> [--zone 178] [--grass-blue 95]');
  const zone = opt('--zone', 178);
  const grassBlue = opt('--grass-blue', 95);

  const { width: w, height: h, rgba } = readPng(src);
  let top = h;
  for (let y = 0; y < Math.min(zone, h); y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
      const a = Math.min(1, Math.max(0, (255 - b) / (255 - grassBlue)));
      if (a < FAINT || Math.min(r, g, b) > PAPER) { rgba[i + 3] = 0; continue; }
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
  console.log(`${out}: ${w}x${height}, the solid grass starts at row ${zone - y0}`);
}

main();
