/**
 * ObjectFx — what a placed object gives off: the smoke machine's fog, the
 * twinkles of the disco balls and the fireworks (lib/house/objectFx.js).
 * --------------------------------------------------------------------------
 * Drawn over the object's picture, in the object's own box, so it follows the
 * object when it is moved, resized or turned. Only `transform` and `opacity`
 * are animated (the browser composites them, nothing is laid out or drawn
 * again), and under prefers-reduced-motion the global rule of index.css stops
 * the loops: the styles then show a still cloud and a few still stars.
 *
 * Props: { itemId, contain (the picture is fitted inside a square box, as in
 *          the rooms; otherwise it fills its box, as outdoors), dim (0…1: how
 *          much the night darkens an object outdoors) }
 */

import { OBJECT_FX } from '../../lib/house/objectFx';
import { pictureInfo } from '../../lib/house/furniture';
import { itemById } from '../../lib/houseCatalog';
import styles from './ObjectFx.module.css';

/** A four-pointed star in a 24 x 24 box. */
const STAR = 'M12 0C12.8 8 16 11.2 24 12C16 12.8 12.8 16 12 24C11.2 16 8 12.8 0 12C8 11.2 11.2 8 12 0Z';

/**
 * The puffs of the cloud: how far each drifts right and up (% of its own
 * size), and its size. Different enough that the loop is not noticed.
 */
const PUFFS = [
  { x: 74, y: -6, size: 1 }, { x: 38, y: -24, size: .8 }, { x: 96, y: -14, size: .9 }, { x: 58, y: 0, size: 1.05 },
  { x: 28, y: -10, size: .75 }, { x: 84, y: -26, size: .8 }, { x: 50, y: -14, size: 1 }, { x: 104, y: -4, size: .95 },
  { x: 66, y: -20, size: .85 }, { x: 90, y: 1, size: 1 },
];
const FOG_SECONDS = 12;

const pct = v => `${v * 100}%`;

export default function ObjectFx({ itemId, contain = false, dim = 0 }) {
  const fx = OBJECT_FX[itemId];
  if (!fx) return null;
  // The box of the picture itself inside a square one.
  const aspect = contain ? pictureInfo(itemById(itemId)?.image)?.aspect ?? 1 : 1;
  const w = contain ? Math.min(1, aspect) : 1;
  const h = contain ? Math.min(1, 1 / aspect) : 1;
  return (
    <span aria-hidden="true" className={styles.fx}
      style={{ left: pct((1 - w) / 2), top: pct((1 - h) / 2), width: pct(w), height: pct(h),
        // the night darkens the fog, not the sparks
        opacity: fx.kind === 'fog' ? 1 - dim : 1 }}>
      {fx.kind === 'fog'
        ? PUFFS.map((p, i) => (
          <span key={i} className={styles.puff} style={{
            left: pct(fx.from[0]), top: pct(fx.from[1]), '--x': `${p.x}%`, '--y': `${p.y}%`, '--size': p.size,
            animationDuration: `${FOG_SECONDS}s`, animationDelay: `${(-FOG_SECONDS * i) / PUFFS.length}s`,
          }} />
        ))
        : fx.stars.map((s, i) => (
          <span key={i} className={styles.star} style={{
            left: pct(s.at[0]), top: pct(s.at[1]), width: pct(s.size), '--c': s.color,
            animationDuration: `${fx.period}s`, animationDelay: `${(-fx.period * i) / fx.stars.length}s`,
          }}>
            <svg viewBox="-2 -2 28 28"><path d={STAR} /></svg>
          </span>
        ))}
    </span>
  );
}
