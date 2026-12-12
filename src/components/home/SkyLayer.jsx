/**
 * SkyLayer — the sky behind the house, the garden and the horizon.
 * --------------------------------------------------------------------------
 * An SVG group in world units (see lib/house/houseLayout.js), in the scene's
 * first SVG, behind everything: the horizon (Backdrop, painted) comes next,
 * then the ground, the garden and the house.
 *
 * Draws: the sky gradient of the moment (lib/house/dayLight.js), the stars at
 * night and the sun or the moon on its arc, which sets behind the horizon.
 *
 * Props: { uid, world, bandTop, sky }
 * Static apart from the time of day: memoised, the camera never re-renders it.
 */

import { memo } from 'react';

/** A repeatable pseudo-random value in [0, 1) for an index: no Math.random in render. */
const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** How far the sky runs past the world on every side (the horizon too: Backdrop). */
export const SKY_PAD = 600;

function SkyLayer({ uid, world, bandTop, sky }) {
  const x0 = -SKY_PAD;
  const x1 = world.w + SKY_PAD;
  const top = -SKY_PAD;
  // The arc of the sun and the moon: from the horizon up to near the top of the world.
  const arcLow = bandTop - 30;
  const arcHigh = 70;
  const sunX = sky.sun.x * world.w;
  const sunY = arcLow - sky.sun.y * (arcLow - arcHigh);
  const moonX = sky.moon.x * world.w;
  const moonY = arcLow - sky.moon.y * (arcLow - arcHigh);

  return (
    <g aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-sky`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={bandTop}>
          <stop offset="0" stopColor={sky.top} />
          <stop offset="1" stopColor={sky.low} />
        </linearGradient>
        <radialGradient id={`${uid}-sun`}>
          <stop offset="0" stopColor={sky.glow} stopOpacity=".9" />
          <stop offset=".25" stopColor={sky.glow} stopOpacity=".45" />
          <stop offset="1" stopColor={sky.glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={x0} y={top} width={x1 - x0} height={bandTop - top + 6} fill={`url(#${uid}-sky)`} />

      {sky.night > 0.15 && (
        <g opacity={Math.min(1, (sky.night - 0.15) * 1.4)}>
          {Array.from({ length: 70 }, (_, i) => (
            <circle key={i} cx={x0 + rand(i) * (x1 - x0)} cy={20 + rand(i + 300) * (bandTop - 220)}
              r={rand(i + 600) > 0.85 ? 1.8 : 1.1} fill="#FFF7E2" opacity={0.45 + rand(i + 900) * 0.55} />
          ))}
        </g>
      )}

      {sky.sun.up && (
        <g>
          <circle cx={sunX} cy={sunY} r="150" fill={`url(#${uid}-sun)`} />
          <circle cx={sunX} cy={sunY} r="26" fill="#FFF6DC" />
        </g>
      )}
      {sky.moon.up && (
        <g>
          <circle cx={moonX} cy={moonY} r="60" fill="#DCE4FF" opacity=".08" />
          <circle cx={moonX} cy={moonY} r="20" fill="#F2EFE2" />
          <circle cx={moonX + 8} cy={moonY - 5} r="17" fill={sky.top} opacity=".92" />
        </g>
      )}
    </g>
  );
}

export default memo(SkyLayer);
