/**
 * Spiral — the wire binding of the Cours notebooks, drawn in SVG.
 * --------------------------------------------------------------------------
 *   - SpiralBinding: the rings between the two pages of an opened notebook
 *     (ChapterBook). Each ring leaves a punched hole on the left page, arches
 *     over the spine and goes into a hole on the right page, with its shadow
 *     on the paper and a glint on the metal.
 *   - CoverCoil: the coil on the left edge of a closed notebook (ChapterCover):
 *     a hole in the cover, the wire wrapping round the edge.
 * Both repeat one ring as an SVG pattern down their whole height, so they fit
 * any size. The metal is a warm silver (the same on every theme, like a real
 * wire); the holes are shadows, so they read on any paper.
 *
 * Props: { className }
 */

import { useId } from 'react';

/** The warm silver of the wire: light on top, darker underneath. */
function WireGradient({ id }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#FFFDF8" />
      <stop offset=".42" stopColor="#CFC7BA" />
      <stop offset="1" stopColor="#7A7164" />
    </linearGradient>
  );
}

export function SpiralBinding({ className }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={className} aria-hidden="true" focusable="false">
      <defs>
        <WireGradient id={`${id}w`} />
        <pattern id={`${id}r`} width="48" height="22" patternUnits="userSpaceOnUse">
          <ellipse cx="10" cy="13.5" rx="3.3" ry="2.7" fill="rgba(38,26,14,.45)" />
          <ellipse cx="38" cy="13.5" rx="3.3" ry="2.7" fill="rgba(38,26,14,.45)" />
          <path d="M10 15.5 C 10 6, 38 6, 38 15.5" fill="none" stroke="rgba(0,0,0,.16)" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M10 13 C 10 2.6, 38 2.6, 38 13" fill="none" stroke={`url(#${id}w)`} strokeWidth="3" strokeLinecap="round" />
          <path d="M16.5 7 C 20.5 5.2, 27.5 5.2, 31.5 7" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="1" strokeLinecap="round" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}r)`} />
    </svg>
  );
}

export function CoverCoil({ className }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={className} aria-hidden="true" focusable="false">
      <defs>
        <WireGradient id={`${id}w`} />
        <pattern id={`${id}r`} width="20" height="13" patternUnits="userSpaceOnUse">
          <ellipse cx="12.5" cy="7.5" rx="2.3" ry="1.9" fill="rgba(20,12,6,.55)" />
          <path d="M12.5 8.4 C 7 4.2, 1.6 5.4, 2.4 10.2" fill="none" stroke="rgba(0,0,0,.2)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M12.5 7 C 7 2.6, 1.4 3.6, 2 8.6" fill="none" stroke={`url(#${id}w)`} strokeWidth="2.1" strokeLinecap="round" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}r)`} />
    </svg>
  );
}
