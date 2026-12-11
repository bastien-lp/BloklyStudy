/**
 * CoinFlight — coins flying from the bamboo to the coin counter.
 * --------------------------------------------------------------------------
 * Two components:
 *   - CoinCounter: the balance in the page header. When its value changes it
 *     counts up (or down) to the new one instead of jumping;
 *   - CoinFlight: after a cut, a handful of coins pop out of the bamboo,
 *     fly along an arc to the counter and land one after the other. The
 *     first landing calls onLand (the page then lets the counter tick up),
 *     the last one onDone.
 * Both are fixed-position HTML over the page, pointer-transparent. With
 * reduced motion the page skips the flight and the counter just updates.
 *
 * flight = { id, from: {x, y}, to: {x, y}, amount }  (client px)
 */

import { useEffect } from 'react';
import { motion, animate, useMotionValue, useTransform, useReducedMotion } from 'motion/react';
import { useTranslation } from '../../i18n';
import { CoinIcon } from '../GardenScene';

const rand = i => {
  const s = Math.sin(i * 91.17 + 12.3) * 43758.5453;
  return s - Math.floor(s);
};

/** The coin balance, counting to each new value. */
export function CoinCounter({ value }) {
  const { formatNumber } = useTranslation();
  const reduced = useReducedMotion();
  const mv = useMotionValue(value);
  const text = useTransform(mv, v => formatNumber(Math.round(v)));
  useEffect(() => {
    if (reduced) { mv.set(value); return undefined; }
    const controls = animate(mv, value, { duration: 0.9, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [value, reduced, mv]);
  return <motion.span>{text}</motion.span>;
}

/** The flying coins (see the header). */
export function CoinFlight({ flight, onLand, onDone }) {
  const { formatNumber } = useTranslation();
  if (!flight) return null;
  const { from, to, amount } = flight;
  const count = Math.max(4, Math.min(10, Math.round(amount / 60)));
  return (
    <div aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: 1200, pointerEvents: 'none' }}>
      {/* the amount, rising from the bamboo */}
      <motion.div initial={{ opacity: 0, y: 10, scale: .8 }} animate={{ opacity: [0, 1, 1, 0], y: [10, -16, -24, -40], scale: 1 }}
        transition={{ duration: 1.4, times: [0, .2, .7, 1] }}
        style={{ position: 'absolute', left: from.x, top: from.y - 40, translateX: '-50%',
          display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 20,
          background: '#FBF4E7', color: '#8A5E18', fontWeight: 900, fontSize: '1rem',
          boxShadow: '0 8px 20px -8px rgba(60,40,20,.5)' }}>
        +{formatNumber(amount)} <CoinIcon size={16} />
      </motion.div>

      {Array.from({ length: count }, (_, i) => {
        const burstX = from.x + (rand(i) - 0.5) * 90;
        const burstY = from.y - 30 - rand(i + 7) * 50;
        const midX = (burstX + to.x) / 2 + (rand(i + 3) - 0.5) * 80;
        const midY = Math.min(burstY, to.y) - 60 - rand(i + 5) * 60;
        const last = i === count - 1;
        return (
          <motion.div key={`${flight.id}-${i}`}
            initial={{ x: from.x, y: from.y, scale: 0.4, opacity: 0 }}
            animate={{ x: [from.x, burstX, midX, to.x], y: [from.y, burstY, midY, to.y], scale: [0.4, 1.1, 1, 0.7], opacity: [0, 1, 1, 0.9] }}
            transition={{ duration: 1.05, delay: 0.05 + i * 0.07, times: [0, 0.22, 0.6, 1], ease: ['easeOut', 'easeInOut', 'easeIn'] }}
            onAnimationComplete={() => {
              if (i === 0) onLand?.();
              if (last) onDone?.();
            }}
            style={{ position: 'absolute', left: -9, top: -9, width: 18, height: 18 }}>
            <CoinIcon size={18} />
          </motion.div>
        );
      })}
    </div>
  );
}
