/**
 * SkyLayer — the sky and the horizon behind the house and the garden.
 * --------------------------------------------------------------------------
 * An SVG group in world units (see lib/house/houseLayout.js), drawn first in
 * the scene, behind the house's open cut and the garden.
 *
 * Draws: the sky gradient of the moment (lib/house/dayLight.js), the stars at
 * night, the sun or the moon on its arc, and the horizon chosen by the
 * student — drawn in code (forest, hills, city, sea), whose colours fade into
 * the sky with distance and sink into the night blue after dusk, or painted
 * (valley: a transparent picture placed by HORIZON_IMAGES in
 * lib/house/materials.js, darkened at night through a mask of its own shape,
 * so the sky behind it keeps its colours).
 *
 * Props: { uid, world, bandTop, sky, tint, horizon }
 * Static apart from the time of day: memoised, the camera never re-renders it.
 */

import { memo, useMemo } from 'react';
import { mixHex, NIGHT_INK, NIGHT_MIX } from '../../lib/house/dayLight';
import { HORIZON_IMAGES } from '../../lib/house/materials';

/** A repeatable pseudo-random value in [0, 1) for an index: no Math.random in render. */
const rand = i => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

const SPAN_PAD = 600;   // the sky and horizon run past the world on both sides

/* ── Horizon builders: each returns a closed path standing on `base` ───── */

function treeLine(x0, x1, base, step, minH, maxH, seed, pines) {
  let d = `M${x0} ${base + 4}`;
  let x = x0;
  let i = 0;
  while (x < x1) {
    const w = step * (0.75 + rand(seed + i) * 0.5);
    const h = minH + rand(seed + i * 3.1) * (maxH - minH);
    if (pines && rand(seed + i * 7.7) > 0.35) {
      // a pine: two tiers of needles
      d += ` L${x} ${base - h * 0.18} L${x + w * 0.3} ${base - h * 0.55} L${x + w * 0.22} ${base - h * 0.55}`
        + ` L${x + w * 0.5} ${base - h} L${x + w * 0.78} ${base - h * 0.55} L${x + w * 0.7} ${base - h * 0.55}`
        + ` L${x + w} ${base - h * 0.18}`;
    } else {
      // a round crown
      d += ` L${x} ${base - h * 0.35} Q${x} ${base - h} ${x + w / 2} ${base - h}`
        + ` Q${x + w} ${base - h} ${x + w} ${base - h * 0.35}`;
    }
    x += w;
    i += 1;
  }
  return `${d} L${x} ${base + 4} Z`;
}

function hillLine(x0, x1, base, amp, wave, seed) {
  let d = `M${x0} ${base + 4} L${x0} ${base - amp * 0.5}`;
  let x = x0;
  let i = 0;
  while (x < x1) {
    const w = wave * (0.7 + rand(seed + i) * 0.6);
    const peak = amp * (0.45 + rand(seed + i * 2.3) * 0.55);
    d += ` Q${x + w / 2} ${base - peak * 1.6} ${x + w} ${base - amp * (0.3 + rand(seed + i * 5.1) * 0.3)}`;
    x += w;
    i += 1;
  }
  return `${d} L${x} ${base + 4} Z`;
}

function skyline(x0, x1, base, minH, maxH, seed) {
  const blocks = [];
  let x = x0;
  let i = 0;
  while (x < x1) {
    const w = 34 + rand(seed + i) * 46;
    const h = minH + rand(seed + i * 4.3) * (maxH - minH);
    blocks.push({ x, w, h, roof: rand(seed + i * 9.1) });
    x += w + (rand(seed + i * 2.7) > 0.7 ? 10 : 2);
    i += 1;
  }
  return blocks;
}

function Horizon({ kind, x0, x1, base, sky, tint }) {
  // Distance haze: far layers take the colour of the low sky.
  const far = c => tint(mixHex(c, sky.low, 0.55));
  const mid = c => tint(mixHex(c, sky.low, 0.28));
  const near = c => tint(mixHex(c, sky.low, 0.1));

  const shapes = useMemo(() => {
    if (kind === 'hills') {
      return {
        far: hillLine(x0, x1, base, 120, 520, 11),
        mid: hillLine(x0, x1, base, 80, 380, 23),
        near: hillLine(x0, x1, base, 46, 300, 37),
      };
    }
    if (kind === 'city') {
      return { far: skyline(x0, x1, base, 70, 210, 5), near: skyline(x0, x1, base, 40, 130, 17) };
    }
    if (kind === 'sea') {
      return { headland: hillLine(x0, x0 + (x1 - x0) * 0.32, base - 70, 64, 260, 41) };
    }
    return {
      far: treeLine(x0, x1, base, 34, 70, 125, 3, false),
      mid: treeLine(x0, x1, base, 46, 96, 170, 13, true),
      near: treeLine(x0, x1, base, 60, 70, 128, 29, true),
    };
  }, [kind, x0, x1, base]);

  if (kind === 'city') {
    const lit = sky.night;
    return (
      <g>
        {shapes.far.map((b, i) => (
          <rect key={`f${i}`} x={b.x} y={base - b.h} width={b.w} height={b.h + 4} fill={far('#8A93A6')} />
        ))}
        {shapes.near.map((b, i) => (
          <g key={`n${i}`}>
            <rect x={b.x} y={base - b.h} width={b.w} height={b.h + 4} fill={near('#5B6475')} />
            {b.roof > 0.75 && <rect x={b.x + b.w * 0.3} y={base - b.h - 14} width={4} height={14} fill={near('#5B6475')} />}
            {lit > 0.2 && Array.from({ length: Math.floor(b.h / 22) }, (_, r) => (
              Array.from({ length: Math.floor(b.w / 14) }, (__, c) => (
                rand(i * 97 + r * 13 + c) > 0.55 ? (
                  <rect key={`${r}-${c}`} x={b.x + 5 + c * 14} y={base - b.h + 8 + r * 22} width={5} height={8}
                    fill="#FFD98E" opacity={lit * 0.85} />
                ) : null
              ))
            ))}
          </g>
        ))}
      </g>
    );
  }

  if (kind === 'sea') {
    const line = base - 70;
    return (
      <g>
        <path d={shapes.headland} fill={far('#6F8B78')} />
        <rect x={x0} y={line} width={x1 - x0} height={base - line + 4} fill={tint(mixHex('#4F86A8', sky.low, 0.35))} />
        <rect x={x0} y={line} width={x1 - x0} height={10} fill={tint(mixHex('#9CC3D6', sky.low, 0.5))} opacity=".7" />
        {[0, 1, 2, 3, 4, 5].map(i => (
          <rect key={i} x={x0 + (x1 - x0) * (0.15 + rand(i) * 0.7)} y={line + 14 + i * 9} width={30 + rand(i + 9) * 60} height={2}
            fill="#FFFFFF" opacity={0.25 - sky.night * 0.15} rx="1" />
        ))}
        {/* a sail far away */}
        <path d={`M${x0 + (x1 - x0) * 0.62} ${line + 6} l0 -26 l14 24 Z`} fill={tint('#F3EEE4')} opacity=".85" />
      </g>
    );
  }

  return (
    <g>
      <path d={shapes.far} fill={far(kind === 'hills' ? '#9DB089' : '#86A487')} />
      <path d={shapes.mid} fill={mid(kind === 'hills' ? '#7F9B68' : '#5F8463')} />
      <path d={shapes.near} fill={near(kind === 'hills' ? '#6B8A55' : '#4A6B4F')} />
    </g>
  );
}

/**
 * A painted horizon (HORIZON_IMAGES): the picture, anchored on the scene's
 * right edge with its horizon row above the grass, and a mirrored copy on
 * each side — the view can reach past the scene's edges on a wide screen,
 * and a mirror joins its neighbour without a seam. At night the same pictures
 * are used as an alpha mask for a night-blue veil, so only the landscape
 * darkens (no filter: cheap on a tablet).
 */
function ImageHorizon({ image, world, base, night, maskId }) {
  const k = image.worldW / image.w;
  const w = image.worldW;
  const h = image.h * k;
  const x = world.w - w;
  const y = base - image.horizonLift - image.horizonRow * k;
  const veil = night * NIGHT_MIX;
  const pictures = [-1, 0, 1].map(i => {
    const left = x + i * w;
    return (
      <image key={i} href={image.src} x={left} y={y} width={w} height={h} preserveAspectRatio="none"
        transform={i ? `translate(${2 * left + w} 0) scale(-1 1)` : undefined} />
    );
  });
  return (
    <g>
      {pictures}
      {veil > 0 && (
        <>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={x - w} y={y} width={w * 3} height={h} style={{ maskType: 'alpha' }}>
            {pictures}
          </mask>
          <rect x={x - w} y={y} width={w * 3} height={h} fill={NIGHT_INK} opacity={veil} mask={`url(#${maskId})`} />
        </>
      )}
    </g>
  );
}

function SkyLayer({ uid, world, bandTop, sky, tint, horizon }) {
  const x0 = -SPAN_PAD;
  const x1 = world.w + SPAN_PAD;
  const top = -SPAN_PAD;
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

      {HORIZON_IMAGES[horizon]
        ? <ImageHorizon image={HORIZON_IMAGES[horizon]} world={world} base={bandTop} night={sky.night} maskId={`${uid}-hz`} />
        : <Horizon kind={horizon} x0={x0} x1={x1} base={bandTop} sky={sky} tint={tint} />}
    </g>
  );
}

export default memo(SkyLayer);
