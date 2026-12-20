/**
 * planFormat — times and durations of the automatic plan, read and written.
 * --------------------------------------------------------------------------
 * Minutes since midnight for times, minutes for durations (lib/autoPlan works
 * in minutes). Shared by the plan's fields (PlanFields) and preview.
 */

import { formatDuration } from '../../lib/duration';

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** "HH:MM" ↔ minutes since midnight (24:00 is written 23:59, what a time input can hold). */
export const toClock = m => {
  const v = clamp(Math.round(m), 0, 1439);
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
};
export const fromClock = s => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ''));
  return m ? clamp(Number(m[1]) * 60 + Number(m[2]), 0, 1439) : null;
};

/** A time of day for reading ("9h05" / "09:05"). */
export function clockLabel(m, lang) {
  const h = Math.floor(m / 60);
  const mm = String(Math.round(m % 60)).padStart(2, '0');
  return lang === 'fr' ? `${h}h${mm === '00' ? '' : mm}` : `${String(h).padStart(2, '0')}:${mm}`;
}

/** A duration for reading, from minutes ("2 h 10", "50 min"). */
export const minutesLabel = (m, lang) => formatDuration(m / 60, lang);

/**
 * What a student types for a duration, in minutes. "2h10", "2 h", "2:10" and
 * "1,5" / "1.5" (hours) are read the same everywhere; a bare whole number is
 * hours or minutes depending on the field (`unit`), except that a number too
 * big to be hours is always minutes.
 */
export function parseDuration(text, unit) {
  const s = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  let m = /^(\d{1,2})(?:h|:)(\d{0,2})(?:min|m)?$/.exec(s);
  if (m) return Number(m[1]) * 60 + (Number(m[2]) || 0);
  m = /^(\d+)[.,](\d+)h?$/.exec(s);
  if (m) return Math.round(Number(`${m[1]}.${m[2]}`) * 60);
  m = /^(\d+)(min|m)$/.exec(s);
  if (m) return Number(m[1]);
  m = /^(\d+)$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    return unit === 'hours' && n <= 24 ? n * 60 : n;
  }
  return null;
}
