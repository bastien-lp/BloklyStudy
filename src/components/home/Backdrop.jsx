/**
 * Backdrop — the painted horizon behind the garden, by day and by night.
 * --------------------------------------------------------------------------
 * HTML in world units (lib/house/houseLayout.js), between the sky (SkyLayer,
 * its own SVG) and the ground (HomeGarden): the two paintings of the chosen
 * horizon (lib/house/materials.js, HORIZON_IMAGES), the day one under the
 * night one, whose opacity is the darkness (`night`, 0…1). The darkness moves
 * in small steps at dusk and dawn (useDayPhase); each step fades in over one
 * reading of the clock (a CSS transition, run by the compositor), so the
 * light changes smoothly. Outside dusk and dawn only one painting is in the
 * page, and only that one is downloaded.
 *
 * The painting is anchored on the scene's right edge with its `groundRow` on
 * the top of the grass, and copied, mirrored, beside it: the view can reach
 * `pad` past the scene's edges, and a mirror joins its neighbour without a
 * seam. The strip is clipped to what can show — from the painting's top down
 * to just under the grass, which hides the rest — so the fading layer stays
 * small. A painting cut by its top edge fades into the sky over its first
 * `fadeTop` rows.
 *
 * No SVG mask and no filter: the night is painted, which is both cheaper to
 * draw and better looking than a veil over the day.
 *
 * Props: { horizon, world, bandTop, night, pad }
 * Static apart from the darkness: memoised, the camera never re-renders it.
 */

import { memo } from 'react';
import { HORIZON_IMAGES, OPTION_GROUPS } from '../../lib/house/materials';

/** World units kept under the top of the grass (its blades are see-through). */
const UNDER_GRASS = 12;

/** One painting, copied side by side across the strip (see the header). */
function Copies({ src, at }) {
  const copies = [];
  for (let i = at.first; i <= at.last; i += 1) {
    copies.push(
      <img key={i} src={src} alt="" draggable={false} decoding="async"
        style={{
          position: 'absolute', left: at.x + i * at.w - at.left, top: 0, width: at.w, height: at.h,
          // every other copy mirrored, so neighbours meet without a seam
          transform: i % 2 ? 'scaleX(-1)' : undefined,
          maskImage: at.fade, WebkitMaskImage: at.fade,
        }} />,
    );
  }
  return copies;
}

function Backdrop({ horizon, world, bandTop, night = 0, pad = 600 }) {
  const image = HORIZON_IMAGES[horizon] || HORIZON_IMAGES[OPTION_GROUPS.horizon.fallback];
  const k = image.worldW / image.w;
  const w = image.worldW;
  const x = world.w - w;
  const top = bandTop - image.groundRow * k;
  const left = -pad;
  const right = world.w + pad;
  const at = {
    x, w, h: image.h * k, left,
    first: Math.floor((left - x) / w),
    last: Math.ceil((right - x) / w) - 1,
    fade: image.fadeTop > 0
      ? `linear-gradient(to bottom, transparent, #000 ${((image.fadeTop / image.h) * 100).toFixed(2)}%)`
      : undefined,
  };
  const box = { left, top, width: right - left, height: bandTop + UNDER_GRASS - top };
  return (
    <div className="hs-backdrop" aria-hidden="true" style={box}>
      {night < 1 && <Copies src={image.day} at={at} />}
      {night > 0 && (
        <div className="hs-backdrop-night" style={{ opacity: night }}>
          <Copies src={image.night} at={at} />
        </div>
      )}
    </div>
  );
}

export default memo(Backdrop);
