/**
 * ConfidenceStars — rate a chapter from 1 to 5 stars.
 * --------------------------------------------------------------------------
 * A radio group of five stars. Hovering previews a rating; tapping the
 * current rating again clears it (back to "not rated"). The stars fill in the
 * subject's colour.
 *
 * Props: { value (0–5), color, onChange(value), size = 15, label }
 */

import { useState } from 'react';
import { Star } from 'lucide-react';
import { useTranslation } from '../i18n';

export default function ConfidenceStars({ value, color, onChange, size = 15, label }) {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;

  return (
    <div role="radiogroup" aria-label={label || t('syntheses.confidence')} onMouseLeave={() => setHovered(0)}
      style={{ display: 'inline-flex', gap: 0, flexShrink: 0 }}>
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" role="radio" aria-checked={value === n}
          aria-label={t('syntheses.confidenceN', { count: n })} title={t('syntheses.confidenceN', { count: n })}
          onMouseEnter={() => setHovered(n)}
          onClick={e => { e.stopPropagation(); onChange(n === value ? 0 : n); }}
          style={{ display: 'inline-flex', padding: 2, border: 'none', background: 'transparent', cursor: 'pointer', lineHeight: 0,
            color: n <= shown ? color : 'var(--border-strong)', transition: 'color .12s, transform .12s',
            transform: hovered === n ? 'scale(1.15)' : 'none' }}>
          <Star size={size} strokeWidth={2} fill={n <= shown ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
