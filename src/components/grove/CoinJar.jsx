/**
 * CoinJar — a corked glass jar, filled with coins up to `fill`.
 * --------------------------------------------------------------------------
 * Purely decorative (aria-hidden): the text beside it gives the figures. Its
 * colours are its own, like the coins' and the presents': a jar reads the same
 * on every theme.
 *
 * Props: { fill (0..1), size (px, its height), open } — `open` pops the cork
 * and lets coins fly, when the jar is collected.
 */

import { useId } from 'react';
import { CoinIcon } from '../GardenScene';
import styles from './CoinJar.module.css';

const PER_ROW = 6;
const ROWS = 9;
/** Where every coin lies, from the bottom up: staggered rows, a little untidy. */
const COINS = Array.from({ length: PER_ROW * ROWS }, (_, i) => {
  const row = Math.floor(i / PER_ROW);
  const wobble = ((i * 37) % 7) - 3;
  return {
    x: 23 + (i % PER_ROW) * 15 + (row % 2 ? 7 : 0) + wobble * .5,
    y: 137 - row * 10.4 + ((i * 53) % 5) * .6,
    turn: ((i * 71) % 60) - 30,
  };
});

/** Where the coins of an opened jar fly to, in % of its height. */
const BURST = [{ x: -70, y: -60 }, { x: -34, y: -92 }, { x: 0, y: -104 }, { x: 36, y: -90 }, { x: 72, y: -56 }];

const GLASS = 'M38 26h44v9c0 5 22 8 22 27v66c0 12-8 18-20 18H36c-12 0-20-6-20-18V62c0-19 22-22 22-27z';

export default function CoinJar({ fill = 0, size = 120, open = false }) {
  const clip = useId();
  const level = Math.max(0, Math.min(1, Number(fill) || 0));
  const shown = level > 0 ? Math.max(3, Math.round(level * COINS.length)) : 0;

  return (
    <span className={styles.jar} style={{ '--h': `${size}px` }} data-open={open || undefined} aria-hidden="true">
      <svg viewBox="0 0 120 152" height={size} width={size * 120 / 152}>
        <defs><clipPath id={clip}><path d={GLASS} /></clipPath></defs>
        <ellipse cx="60" cy="147" rx="42" ry="4" className={styles.shade} />
        <path d={GLASS} className={styles.back} />
        <g clipPath={`url(#${clip})`}>
          {COINS.slice(0, shown).map((c, i) => (
            <g key={i} transform={`translate(${c.x} ${c.y}) rotate(${c.turn})`}>
              <g className={styles.coin} style={{ '--d': `${Math.min(i, 40) * 14}ms` }}>
                <ellipse rx="10" ry="7.6" className={styles.metal} />
                <ellipse rx="6.6" ry="4.6" className={styles.ring} />
              </g>
            </g>
          ))}
        </g>
        <path d={GLASS} className={styles.glass} />
        <path d="M26 66c0-9 6-14 11-17v84c-7-1-11-5-11-11z" className={styles.shine} />
        <path d="M97 70v40" className={styles.glint} />
        <g className={styles.cork}>
          <path d="M42 8h36l-3 22H45z" className={styles.corkBody} />
          <path d="M42 8h36l-.7 5H42.7z" className={styles.corkTop} />
        </g>
        <path d="M37 37c14 5 32 5 46 0" className={styles.twine} />
        <path d="M82 37c10 1 15 8 15 17-9-1-15-7-15-17z" className={styles.leaf} />
      </svg>
      {open && BURST.map((c, i) => (
        <span key={i} className={styles.fly} style={{ '--x': `${c.x}%`, '--y': `${c.y}%`, '--d': `${i * 45}ms` }}>
          <CoinIcon size={Math.round(size * .17)} />
        </span>
      ))}
    </span>
  );
}
