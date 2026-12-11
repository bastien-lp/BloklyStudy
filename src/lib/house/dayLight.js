/**
 * Daylight of the home scene — a one-hour cycle: 30 minutes of day, 30 of night.
 * --------------------------------------------------------------------------
 * Pure: give it a minute of the cycle (0 → 60), it returns the colours of the
 * sky, where the sun or the moon stands and how dark it is. The cycle follows
 * the clock's minutes, the same for everyone (a friend visiting sees the
 * same sky): day from :00 to :30, night from :30 to :00, every hour. Dawn
 * and dusk sit on those two edges, a few minutes each, so the light never
 * switches abruptly. The scene reads the clock every few seconds
 * (components/home/useDayPhase.js): between two key times every colour moves
 * a little at each reading, without any animation running.
 *
 * Key times (minutes of the cycle): dawn at 0, full day from 2.5, golden
 * light around 27.5, dusk at 30, night from 32.5 to 57.5, then dawn again.
 */

/** Length of the whole cycle and of its day half, in minutes. */
export const CYCLE_MIN = 60;
export const DAY_MIN = 30;

/** Key times in minutes of the cycle, with the look at that moment. */
const KEYS = [
  { t: 0,    top: '#3C4C7E', low: '#E8A98C', glow: '#F6C59E', night: 0.5 },
  { t: 2.5,  top: '#8CB4D8', low: '#F4E2C6', glow: '#FFF0CC', night: 0 },
  { t: 13,   top: '#7DB0DF', low: '#DDEBF1', glow: '#FFF6DD', night: 0 },
  { t: 24,   top: '#86AFD7', low: '#F0E3C8', glow: '#FFEBC2', night: 0 },
  { t: 27.5, top: '#7E9AC6', low: '#F5C381', glow: '#FFD08A', night: 0.08 },
  { t: 30,   top: '#3D4C84', low: '#E58A6C', glow: '#F7A777', night: 0.5 },
  { t: 32.5, top: '#111B3A', low: '#2B3763', glow: '#46548A', night: 0.95 },
  { t: 35,   top: '#0C1431', low: '#25305A', glow: '#3A4775', night: 1 },
  { t: 55,   top: '#0E1736', low: '#2A365F', glow: '#3E4B79', night: 1 },
  { t: 57.5, top: '#1B2650', low: '#4E4C72', glow: '#625F8A', night: 0.85 },
  { t: 60,   top: '#3C4C7E', low: '#E8A98C', glow: '#F6C59E', night: 0.5 },
];

const hexToRgb = hex => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbToHex = rgb => `#${rgb.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;

/** Mixes two hex colours: t = 0 gives a, t = 1 gives b. */
export function mixHex(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(ca.map((v, i) => v + (cb[i] - v) * t));
}

/** The minute of the cycle (0 → 60, with decimals) at a time in ms. */
export function cycleMinute(ms) {
  const m = (ms / 60000) % CYCLE_MIN;
  return m < 0 ? m + CYCLE_MIN : m;
}

/**
 * Reads a forced moment from the URL, for testing the night look without
 * waiting: `?homeCycle=40` (a minute of the cycle) or `?homeTime=22:30` (a time
 * of day, mapped onto the cycle: 6:00 is dawn, 18:00 dusk). Null when absent
 * or invalid.
 */
export function forcedCycleMinute(search) {
  const cycle = /[?&]homeCycle=(\d{1,2}(?:\.\d+)?)/.exec(search || '');
  if (cycle) {
    const m = Number(cycle[1]);
    return m >= 0 && m < CYCLE_MIN ? m : null;
  }
  const time = /[?&]homeTime=(\d{1,2}):(\d{2})/.exec(search || '');
  if (!time) return null;
  const h = Number(time[1]);
  const min = Number(time[2]);
  if (h >= 24 || min >= 60) return null;
  return cycleMinute(((h * 60 + min - 360) / 1440) * CYCLE_MIN * 60000);
}

/**
 * The look of the sky at that minute of the cycle.
 * @returns {{ top, low, glow, night, sun: {x, y, up} , moon: {x, y, up}, phase }}
 *   top / low: sky gradient; glow: the light around the sun near the horizon;
 *   night: 0 (day) → 1 (deep night), rounded to 0.02 so a layer that depends
 *   on it re-renders a few times at dusk, not at every reading;
 *   sun / moon: position as shares of the sky (x 0..1 left → right, y 0..1
 *   from the horizon up) and whether it is above the horizon;
 *   phase: 'night' | 'dawn' | 'day' | 'golden' | 'dusk', for labels.
 */
export function skyAt(minute) {
  const t = cycleMinute(minute * 60000);
  const i = KEYS.findIndex((k, n) => n < KEYS.length - 1 && t >= k.t && t < KEYS[n + 1].t);
  const a = KEYS[Math.max(0, i)];
  const b = KEYS[Math.max(0, i) + 1];
  const p = (t - a.t) / (b.t - a.t);
  const ease = p * p * (3 - 2 * p);
  const night = Math.round((a.night + (b.night - a.night) * ease) * 50) / 50;

  // The sun crosses the sky during the day half, the moon during the night half.
  const dayShare = t / DAY_MIN;
  const sunUp = dayShare > -0.04 && dayShare < 1.04;
  const nightShare = (t - DAY_MIN) / (CYCLE_MIN - DAY_MIN);
  const moonUp = !sunUp;

  let phase = 'day';
  if (night >= 0.9) phase = 'night';
  else if ((t < 13 || t > 45) && night > 0.05) phase = 'dawn';
  else if (t >= 24 && t < 28.75) phase = 'golden';
  else if (t >= 28.75 && night > 0.05) phase = 'dusk';

  return {
    top: mixHex(a.top, b.top, ease),
    low: mixHex(a.low, b.low, ease),
    glow: mixHex(a.glow, b.glow, ease),
    night,
    sun: { x: 0.1 + 0.8 * dayShare, y: Math.sin(Math.min(1, Math.max(0, dayShare)) * Math.PI), up: sunUp },
    moon: { x: 0.12 + 0.76 * nightShare, y: Math.sin(Math.min(1, Math.max(0, nightShare)) * Math.PI), up: moonUp },
    phase,
  };
}

/** The deep blue the outdoors sinks into at night. */
export const NIGHT_INK = '#141B38';
/** How far the outdoors sinks into NIGHT_INK at deep night (0..1). */
export const NIGHT_MIX = 0.62;

/**
 * A colour as seen at that darkness: mixed towards the night blue.
 * Applied to everything outdoors (garden, facade, roofs, horizon).
 */
export function tintFor(night) {
  const amount = night * NIGHT_MIX;
  if (amount <= 0) return c => c;
  const cache = new Map();
  return color => {
    if (!color || color[0] !== '#' || color.length !== 7) return color;
    if (!cache.has(color)) cache.set(color, mixHex(color, NIGHT_INK, amount));
    return cache.get(color);
  };
}
