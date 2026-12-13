/**
 * BloklyLogo — the Blokly logo, drawn in SVG.
 * --------------------------------------------------------------------------
 * Three offset blocks — green, yellow, red — each with a highlight bar. The
 * same drawing as public/icons/icon.svg, public/favicon.svg and the PNG app
 * icons, so the logo is identical everywhere and sharp at every size.
 *
 *   <BloklyMark height={24} />           the blocks alone
 *   <BloklyLogo />                       blocks + the spaced BLOKLY wordmark
 *                                        on one line (headers)
 *   <BloklyLogo stacked />               blocks, wordmark and the three dots
 *                                        underneath (full-screen pages)
 *
 * The wordmark takes `color` (default: currentColor). "BLOKLY" is the brand
 * name, the same in every language, so it is not translated.
 */

import { LOGO_BLOCK_COLORS, LOGO_DOT_COLORS } from '../lib/brandColors';

/** Geometry in a 145 × 90 box, measured on the reference artwork (colours: lib/brandColors.js). */
const BLOCKS = [
  { x: 36, y: 0, ...LOGO_BLOCK_COLORS[0] },
  { x: 18, y: 32, ...LOGO_BLOCK_COLORS[1] },
  { x: 0, y: 64, ...LOGO_BLOCK_COLORS[2] },
];

/**
 * The three blocks.
 * @param {number} [height=24]  rendered height in px (width follows the 145:90 ratio)
 * @param {string} [title]      accessible name; without it the mark is decorative
 */
export function BloklyMark({ height = 24, title, className, style }) {
  return (
    <svg
      viewBox="0 0 145 90" height={height} width={(height * 145) / 90}
      className={className} style={{ display: 'block', flexShrink: 0, ...style }}
      role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}
    >
      {BLOCKS.map(b => (
        <g key={b.fill}>
          <rect x={b.x} y={b.y} width="109" height="26" rx="7.6" fill={b.fill} />
          <rect x={b.x + 12.8} y={b.y + 10} width="31.7" height="4" rx="2" fill={b.bar} />
        </g>
      ))}
    </svg>
  );
}

/**
 * The full logo.
 * @param {boolean} [stacked=false]  wordmark and dots under the blocks
 * @param {number}  [height]         height of the blocks (default 22, or 64 stacked)
 * @param {string}  [color]          wordmark colour
 * @param {boolean} [pulse=false]    stacked only: the dots pulse one after the other (loading)
 */
export default function BloklyLogo({ stacked = false, height, color = 'currentColor', pulse = false, className, style }) {
  const markHeight = height ?? (stacked ? 64 : 22);
  const word = (
    <span style={{
      color, fontWeight: 500, lineHeight: 1, whiteSpace: 'nowrap',
      fontSize: stacked ? markHeight * 0.42 : markHeight * 0.72,
      letterSpacing: stacked ? '.32em' : '.2em',
      // Letter-spacing also trails the last letter: pull it back so the word stays centred.
      marginRight: stacked ? '-.32em' : '-.2em',
    }}>
      BLOKLY
    </span>
  );

  if (!stacked) {
    return (
      <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: markHeight * 0.45, ...style }}>
        <BloklyMark height={markHeight} />
        {word}
      </span>
    );
  }

  const dot = markHeight * 0.13;
  return (
    <span className={className} style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: markHeight * 0.32, ...style }}>
      <BloklyMark height={markHeight} />
      {word}
      <span style={{ display: 'flex', gap: dot * 1.2 }} aria-hidden="true">
        {LOGO_DOT_COLORS.map((c, i) => (
          <span key={c} style={{
            width: dot, height: dot, borderRadius: '50%', background: c,
            animation: pulse ? `blokly-logo-dot 1.2s ease-in-out ${i * 0.2}s infinite` : undefined,
          }} />
        ))}
      </span>
      {pulse && (
        <style>{`
          @keyframes blokly-logo-dot { 0%, 100% { opacity: .35; transform: scale(.85); } 50% { opacity: 1; transform: scale(1); } }
          @media (prefers-reduced-motion: reduce) { [style*="blokly-logo-dot"] { animation: none !important; } }
        `}</style>
      )}
    </span>
  );
}
