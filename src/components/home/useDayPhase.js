/**
 * useDayPhase — the home scene's sky: a one-hour cycle, 30 min of day, 30 of night.
 * --------------------------------------------------------------------------
 * Reads the clock when mounted and then every few seconds; the cycle and its
 * colours are lib/house/dayLight.js's. `?homeCycle=MM` (a minute of the cycle)
 * or `?homeTime=HH:MM` in the URL forces the moment, to check the night look
 * without waiting (docs/house-system.md §4.4).
 */

import { useEffect, useMemo, useState } from 'react';
import { cycleMinute, forcedCycleMinute, skyAt, tintFor } from '../../lib/house/dayLight';

/** How often the sky is read: often enough for a smooth dawn and dusk. */
const TICK_MS = 5000;

const readMinute = () => forcedCycleMinute(window.location.search) ?? cycleMinute(Date.now());

/** @returns {{ sky: ReturnType<skyAt>, tint: (hex: string) => string }} */
export default function useDayPhase() {
  const [minute, setMinute] = useState(readMinute);

  useEffect(() => {
    const id = setInterval(() => setMinute(readMinute()), TICK_MS);
    return () => clearInterval(id);
  }, []);

  const sky = useMemo(() => skyAt(minute), [minute]);
  // The tint only changes with the darkness, which moves in steps of 0.02.
  const tint = useMemo(() => tintFor(sky.night), [sky.night]);
  return { sky, tint };
}
