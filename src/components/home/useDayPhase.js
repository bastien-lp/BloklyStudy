/**
 * useDayPhase — the home scene's sky: a one-hour cycle, 30 min of day, 30 of night.
 * --------------------------------------------------------------------------
 * Reads the clock when mounted and then every few seconds; the cycle and its
 * colours are lib/house/dayLight.js's. `?homeCycle=MM` (a minute of the cycle)
 * or `?homeTime=HH:MM` in the URL forces the moment, to check the night look
 * without waiting (docs/house-system.md §4.4).
 *
 * The scene is only redrawn when the sky really changes: around dawn and
 * dusk the minute is followed reading by reading, the rest of the time it
 * moves in steps of STEADY_STEP (the colours then drift too slowly to see,
 * and the sun moves a few pixels). Every new minute repaints the whole sky,
 * which a tablet feels: twice a minute instead of twelve times.
 */

import { useEffect, useMemo, useState } from 'react';
import { cycleMinute, forcedCycleMinute, skyAt, tintFor, CYCLE_MIN, DAY_MIN } from '../../lib/house/dayLight';

/** How often the clock is read: often enough for a smooth dawn and dusk. */
const TICK_MS = 5000;
/** Outside dawn and dusk, the minute moves in steps of this much. */
const STEADY_STEP = 0.5;
/** Minutes around the start of the day and of the night that are followed closely. */
const TWILIGHT = 3.5;

/** The minute the scene shows: exact near dawn and dusk, in steps elsewhere. */
function shownMinute(m) {
  const fromEdge = Math.min(m, Math.abs(m - DAY_MIN), CYCLE_MIN - m);
  return fromEdge < TWILIGHT ? m : Math.floor(m / STEADY_STEP) * STEADY_STEP;
}

const readMinute = () => forcedCycleMinute(window.location.search) ?? shownMinute(cycleMinute(Date.now()));

/** @returns {{ sky: ReturnType<skyAt>, tint: (hex: string) => string }} */
export default function useDayPhase() {
  const [minute, setMinute] = useState(readMinute);

  useEffect(() => {
    // the same minute as before leaves the state alone: no render
    const id = setInterval(() => setMinute(readMinute()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const sky = useMemo(() => skyAt(minute), [minute]);
  // The tint only changes with the darkness, which moves in steps of 0.02.
  const tint = useMemo(() => tintFor(sky.night), [sky.night]);
  return { sky, tint };
}
