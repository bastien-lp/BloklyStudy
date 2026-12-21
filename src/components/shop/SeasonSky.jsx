/**
 * SeasonSky — the backdrop of a limited-time collection: snow falling for
 * Christmas, sparks lighting up for the New Year.
 * ----------------------------------------------------------------------------
 * Behind the shop window (SeasonShelf) and the opening alert (SeasonAlert).
 * Decoration only: hidden from screen readers, and still under
 * prefers-reduced-motion (the global rule of index.css stops the loops).
 *
 * Props: { season: 'christmas' | 'newYear' }
 */

import styles from './SeasonSky.module.css';

/** Spots spread by the golden ratio: even, without looking like a grid. */
const SPECKS = Array.from({ length: 26 }, (_, i) => ({
  x: (i * 61.8) % 100,
  y: (i * 38.2 + 7) % 100,
  size: 2 + ((i * 7) % 4),
  time: 7 + ((i * 5) % 6),
  tint: i % 4,
}));

export default function SeasonSky({ season }) {
  return (
    <span className={styles.sky} data-season={season} aria-hidden="true">
      {SPECKS.map((s, i) => (
        <span key={i} className={styles.speck} data-tint={s.tint} style={{
          left: `${s.x}%`, '--y': `${s.y}%`, '--s': `${s.size}px`,
          animationDuration: `${season === 'christmas' ? s.time : s.time / 2.5}s`, animationDelay: `${-(i * 1.7) % 9}s`,
        }} />
      ))}
    </span>
  );
}
