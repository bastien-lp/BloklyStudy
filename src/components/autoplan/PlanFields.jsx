/**
 * PlanFields — the small controls of the automatic plan's settings.
 * --------------------------------------------------------------------------
 * The plan used to offer fixed lists (whole hours, 1 to 8 h a day, four
 * session lengths). These fields take any value, in 5-minute steps:
 *   - MinutesField: a duration, minus and plus around it, typed freely
 *     ("2h10", "2:10", "1,5", "130"…), with a few usual values under it;
 *   - TimeRange: from – to, any minute (native time inputs);
 *   - Choice: one option among a few, as cards (radio group);
 *   - Toggle: a yes / no line with a hint, drawn as a switch.
 * Each one is a plain controlled input: value in, onChange out.
 */

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { toClock, fromClock, minutesLabel, parseDuration } from './planFormat';
import styles from './AutoPlan.module.css';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/**
 * A duration in minutes: − / + by `step`, typed freely, presets underneath.
 * Props: { id, value, onChange, min, max, step, unit ('hours' | 'minutes'),
 *          presets (minutes), label (accessible name) }
 */
export function MinutesField({ id, value, onChange, min = 0, max = 1440, step = 5, unit = 'minutes', presets = [], label }) {
  const { t, lang } = useTranslation();
  const [typed, setTyped] = useState(null);
  const shown = typed ?? minutesLabel(value, lang);

  function leave() {
    if (typed != null) {
      const n = parseDuration(typed, unit);
      if (n != null) onChange(clamp(Math.round(n / 5) * 5, min, max));
    }
    setTyped(null);
  }
  /** To the next multiple of `step`, so 47 becomes 50 and not 52. */
  const nudge = way => {
    setTyped(null);
    onChange(clamp(way > 0 ? Math.floor(value / step + 1) * step : Math.ceil(value / step - 1) * step, min, max));
  };

  return (
    <div className={styles.minutes}>
      <div className={styles.stepper}>
        <button type="button" className={styles.stepBtn} onClick={() => nudge(-1)} disabled={value <= min}
          aria-label={t('autoPlan.less', { what: label })}><Minus size={15} strokeWidth={2.6} aria-hidden="true" /></button>
        <input id={id} type="text" inputMode="text" autoComplete="off" enterKeyHint="done" aria-label={label}
          className={styles.stepValue} value={shown}
          onFocus={e => { setTyped(minutesLabel(value, lang)); requestAnimationFrame(() => e.target.select()); }}
          onChange={e => setTyped(e.target.value)} onBlur={leave}
          onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} />
        <button type="button" className={styles.stepBtn} onClick={() => nudge(1)} disabled={value >= max}
          aria-label={t('autoPlan.more', { what: label })}><Plus size={15} strokeWidth={2.6} aria-hidden="true" /></button>
      </div>
      {presets.length > 0 && (
        <div className={styles.presets}>
          {presets.map(p => (
            <button key={p} type="button" className={styles.preset} aria-pressed={value === p}
              onClick={() => { setTyped(null); onChange(p); }}>{minutesLabel(p, lang)}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * From – to, any minute of the day. The end is kept after the start without
 * arguing: moving one past the other pushes the other along.
 * Props: { value: { from, to } (minutes), onChange, labelFrom, labelTo }
 */
export function TimeRange({ value, onChange, labelFrom, labelTo }) {
  const set = (key, text) => {
    const m = fromClock(text);
    if (m == null) return;
    const next = { ...value, [key]: m };
    if (key === 'from' && next.to <= m) next.to = Math.min(1439, m + 60);
    if (key === 'to' && next.from >= m) next.from = Math.max(0, m - 60);
    onChange(next);
  };
  return (
    <span className={styles.range}>
      <input type="time" step="300" className={styles.time} aria-label={labelFrom}
        value={toClock(value.from)} onChange={e => set('from', e.target.value)} />
      <span aria-hidden="true" className={styles.dash}>–</span>
      <input type="time" step="300" className={styles.time} aria-label={labelTo}
        value={toClock(value.to)} onChange={e => set('to', e.target.value)} />
    </span>
  );
}

/**
 * One option among a few, as cards.
 * Props: { name, value, onChange, options: [{ value, label, hint?, icon?, disabled?, children? }] }
 * `children` of the chosen option are drawn inside its card (a setting of its own).
 */
export function Choice({ name, value, onChange, options, columns }) {
  return (
    <div role="radiogroup" className={styles.choice} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {options.map(opt => {
        const on = value === opt.value;
        const Icon = opt.icon;
        return (
          <div key={String(opt.value)} className={styles.choiceCard} data-on={on || undefined} data-disabled={opt.disabled || undefined}>
            <label className={styles.choiceHead}>
              <input type="radio" name={name} checked={on} disabled={opt.disabled}
                onChange={() => onChange(opt.value)} className={styles.choiceRadio} />
              {Icon && <Icon size={16} aria-hidden="true" className={styles.choiceIcon} />}
              <span className={styles.choiceText}>
                <strong>{opt.label}</strong>
                {opt.hint && <span>{opt.hint}</span>}
              </span>
            </label>
            {on && opt.children && <div className={styles.choiceMore}>{opt.children}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** A yes / no setting, with a hint under its label. Props: { checked, onChange, label, hint, disabled } */
export function Toggle({ checked, onChange, label, hint, disabled = false }) {
  return (
    <label className={styles.toggle} data-disabled={disabled || undefined}>
      <span className={styles.toggleText}>
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled}
        onChange={e => onChange(e.target.checked)} className={styles.switchInput} />
      <span aria-hidden="true" className={styles.switch} />
    </label>
  );
}

/** A small − n + counter. Props: { value, onChange, min, max, label, suffix } */
export function Counter({ value, onChange, min = 0, max = 10, label, suffix }) {
  const { t } = useTranslation();
  return (
    <span className={styles.counter} role="group" aria-label={label}>
      <button type="button" className={styles.counterBtn} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}
        aria-label={t('autoPlan.less', { what: label })}><Minus size={13} strokeWidth={2.6} aria-hidden="true" /></button>
      <span className={styles.counterValue} aria-live="polite">{value}{suffix ? ` ${suffix}` : ''}</span>
      <button type="button" className={styles.counterBtn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}
        aria-label={t('autoPlan.more', { what: label })}><Plus size={13} strokeWidth={2.6} aria-hidden="true" /></button>
    </span>
  );
}
