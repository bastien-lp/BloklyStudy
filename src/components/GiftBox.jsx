/**
 * GiftBox — a wrapped present that shivers, then bursts open on coins.
 * --------------------------------------------------------------------------
 * One drawing for every present of the app: the developer's gift in the house
 * (components/home/HouseGift), the podium prize (PodiumReward) and the chests
 * of the group grove. Purely decorative (aria-hidden): the button or the text
 * around it says what it is. Its colours are its own, like the coins': a
 * present reads the same on every theme.
 *
 * Props: { open, size (px), tone: 'russet' | 'forest' | 'gold', still } —
 * `still` keeps a closed box quiet (a chest that is not earned yet).
 */

import { CoinIcon } from './GardenScene';
import styles from './GiftBox.module.css';

/** Where each coin flies to, in % of the box, and when. */
const COINS = [
  { x: -78, y: -92, d: 0 }, { x: -34, y: -128, d: 40 }, { x: 12, y: -142, d: 80 }, { x: 52, y: -120, d: 30 },
  { x: 88, y: -84, d: 90 }, { x: -56, y: -60, d: 120 }, { x: 64, y: -54, d: 140 },
];

export default function GiftBox({ open = false, size = 72, tone = 'russet', still = false }) {
  return (
    <span className={styles.box} data-open={open || undefined} data-still={still || undefined} data-tone={tone}
      style={{ '--size': `${size}px` }} aria-hidden="true">
      <svg viewBox="0 0 80 80" width={size} height={size} className={styles.art}>
        <ellipse cx="40" cy="74" rx="27" ry="3.6" className={styles.shade} />
        <g>
          <path d="M14 38h52v30a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5z" className={styles.body} />
          <path d="M14 38h52v7H14z" className={styles.fold} />
          <path d="M34 38h12v35H34z" className={styles.ribbon} />
        </g>
        <g className={styles.lid}>
          <path d="M38 24c-4-12-19-13-19-5 0 6 11 7 19 5z" className={styles.bow} />
          <path d="M42 24c4-12 19-13 19-5 0 6-11 7-19 5z" className={styles.bow} />
          <path d="M35.5 23.5c0-4 9-4 9 0v3h-9z" className={styles.knot} />
          <rect x="10" y="26" width="60" height="14" rx="4" className={styles.cover} />
          <path d="M33.5 26h13v14h-13z" className={styles.ribbon} />
        </g>
      </svg>
      {open && COINS.map((c, i) => (
        <span key={i} className={styles.coin} style={{ '--x': `${c.x}%`, '--y': `${c.y}%`, '--d': `${c.d}ms` }}>
          <CoinIcon size={Math.round(size * .24)} />
        </span>
      ))}
    </span>
  );
}
