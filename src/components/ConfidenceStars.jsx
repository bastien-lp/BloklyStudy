/**
 * ConfidenceStars — rate a chapter from 1 to 5 stars.
 * --------------------------------------------------------------------------
 * A radio group of five soft, rounded stars: the empty ones are a quiet tint,
 * the rated ones are filled in the subject's colour with a little shine.
 * Hovering previews a rating (paler than a rating that is set); tapping the
 * current rating again clears it (back to "not rated"); a new rating makes
 * the star pop. With `showLevel`, a word says what the rating means
 * (shaky … mastered). The arrow keys move the rating, as in any radio group.
 *
 * Props: { value (0–5), color, onChange(value), size = 15, label, showLevel? }
 */

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from '../i18n';

/** A five-pointed star with rounded points, on a 24 × 24 grid. */
const STAR = 'M12 2.7c.42 0 .8.24.98.62l2.27 4.6 5.08.74c.42.06.76.35.89.75.13.4.02.83-.28 1.12l-3.68 3.58.87 5.06c.07.41-.1.83-.44 1.07-.34.25-.78.28-1.15.08L12 17.94l-4.54 2.39c-.37.2-.81.17-1.15-.08a1.1 1.1 0 0 1-.44-1.07l.87-5.06-3.68-3.58a1.1 1.1 0 0 1 .61-1.87l5.08-.74 2.27-4.6c.18-.38.56-.62.98-.62z';
/** The shine on a filled star: a soft highlight on its upper left. */
const SHINE = 'M10.2 6.6c.3-.6.9-.9 1.5-.75-.7.9-1.25 2.05-1.5 3.3-.9.15-2.1.3-3.05.55.55-.55 1.85-.95 3.05-3.1z';

export default function ConfidenceStars({ value, color, onChange, size = 15, label, showLevel = false }) {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState(0);
  const [popped, setPopped] = useState(null); // { n, seq }: the star just rated, to pop it
  const shown = hovered || value;
  const previewing = hovered > 0 && hovered !== value;

  function rate(n) {
    const next = n === value ? 0 : n;
    if (next) setPopped(p => ({ n: next, seq: (p?.seq || 0) + 1 }));
    onChange(next);
  }
  function onKey(e) {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.min(5, Math.max(1, (value || 0) + step));
    if (next !== value) rate(next);
    e.currentTarget.parentElement?.querySelectorAll('[role="radio"]')[next - 1]?.focus();
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(size * .45), flexShrink: 0 }}>
      <span role="radiogroup" aria-label={label || t('syntheses.confidence')} onMouseLeave={() => setHovered(0)}
        style={{ display: 'inline-flex', gap: Math.max(1, Math.round(size * .08)) }}>
        {[1, 2, 3, 4, 5].map(n => {
          const on = n <= shown;
          const fill = !on ? 'var(--border)'
            : previewing ? `color-mix(in srgb, ${color} 55%, transparent)` : color;
          return (
            <button key={n} type="button" role="radio" aria-checked={value === n}
              tabIndex={n === (value || 1) ? 0 : -1}
              aria-label={t('syntheses.confidenceN', { count: n })} title={t(`syntheses.level${n}`)}
              onMouseEnter={() => setHovered(n)} onKeyDown={onKey}
              onClick={e => { e.stopPropagation(); rate(n); }}
              style={{ display: 'inline-flex', padding: 2, border: 'none', background: 'transparent', cursor: 'pointer',
                lineHeight: 0, borderRadius: 6 }}>
              <motion.svg key={popped?.n === n ? popped.seq : 0} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
                initial={popped?.n === n && !reduce ? { scale: .6 } : false}
                animate={{ scale: hovered === n && !reduce ? 1.14 : 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                style={{ display: 'block', overflow: 'visible',
                  filter: on && !previewing ? `drop-shadow(0 1px 1.5px color-mix(in srgb, ${color} 45%, transparent))` : 'none' }}>
                <path d={STAR} fill={fill} style={{ transition: 'fill .15s' }} />
                {on && !previewing && <path d={SHINE} fill="#fff" opacity=".45" />}
              </motion.svg>
            </button>
          );
        })}
      </span>
      {showLevel && shown > 0 && (
        <span style={{ fontSize: Math.max(11, Math.round(size * .55)), fontWeight: 800, whiteSpace: 'nowrap',
          color: previewing ? 'var(--text-muted)' : 'var(--text-secondary)' }}>
          {t(`syntheses.level${shown}`)}
        </span>
      )}
    </span>
  );
}
