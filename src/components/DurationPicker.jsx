/**
 * DurationPicker — how long to focus: the minutes written large, minus and
 * plus around them, and the usual lengths underneath.
 * --------------------------------------------------------------------------
 * The number is a text field: while it is being typed it may be empty or out
 * of range, so every digit can be erased (the former field put "45" back as
 * soon as it was empty). What is typed counts as soon as it is a valid length;
 * leaving the field brings back the last valid one, kept within min and max.
 *
 * Props: { value (minutes), onChange(minutes), presets, min, max, disabled }
 */

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from '../i18n';
import styles from './DurationPicker.module.css';

const STEP = 5;

export default function DurationPicker({ value, onChange, presets = [], min = 1, max = 600, disabled = false }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState(null); // what the field holds while it is edited
  const shown = typed ?? String(value);
  const clamp = n => Math.min(max, Math.max(min, n));

  function type(text) {
    const digits = text.replace(/\D/g, '').slice(0, String(max).length);
    setTyped(digits);
    const n = Number(digits);
    if (digits && n >= min && n <= max) onChange(n);
  }
  function leave() {
    if (typed) onChange(clamp(Number(typed)));
    setTyped(null);
  }
  /** To the next multiple of STEP, so 47 becomes 50 and not 52. */
  const step = way => {
    setTyped(null);
    onChange(clamp(way > 0 ? Math.floor(value / STEP + 1) * STEP : Math.ceil(value / STEP - 1) * STEP));
  };

  return (
    <div className={styles.picker} role="group" aria-label={t('study.sessionLength')}>
      <div className={styles.row}>
        <button type="button" className={styles.round} onClick={() => step(-1)} disabled={disabled || value <= min}
          aria-label={t('study.shorter')}><Minus size={20} strokeWidth={2.6} aria-hidden="true" /></button>
        <label className={styles.field}>
          <input type="text" inputMode="numeric" autoComplete="off" enterKeyHint="done" maxLength={3} disabled={disabled}
            value={shown} style={{ width: `${Math.max(2, shown.length)}ch` }} aria-label={t('study.customDuration')}
            onFocus={e => e.target.select()} onChange={e => type(e.target.value)} onBlur={leave}
            onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
          <span>min</span>
        </label>
        <button type="button" className={styles.round} onClick={() => step(1)} disabled={disabled || value >= max}
          aria-label={t('study.longer')}><Plus size={20} strokeWidth={2.6} aria-hidden="true" /></button>
      </div>
      <div className={styles.presets}>
        {presets.map(n => (
          <button key={n} type="button" className={styles.preset} aria-pressed={value === n} disabled={disabled}
            onClick={() => { setTyped(null); onChange(n); }}>{n}</button>
        ))}
      </div>
    </div>
  );
}
