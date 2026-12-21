/**
 * useQuietMoment — opens a window of the app's own accord, at a good time.
 * --------------------------------------------------------------------------
 * For the windows nobody asked for (the review, a new collection). While `due`
 * is true it lets the page settle, then waits for a moment when the student is
 * not typing, not focusing, and no other window or badge won is on screen, and
 * calls `onQuiet` once. It gives up until the next visit when no such moment
 * came GIVE_UP_MS after the start.
 */

import { useEffect, useEffectEvent } from 'react';
import { runningTimer } from '../focus/focusSession';
import { getMembership } from '../focus/groupFocus';

/** Lets the page settle, then looks for a free moment this often. */
const FIRST_LOOK_MS = 1500;
const LOOK_EVERY_MS = 1000;
const GIVE_UP_MS = 2 * 60_000;

/** When a window last took its moment: two of them due together open one by one. */
let lastTaken = -Infinity;

/** Whether the student is in the middle of something. */
function isBusy() {
  const active = document.activeElement;
  return document.visibilityState === 'hidden'
    || !!document.querySelector('[aria-modal="true"], [data-celebration]')
    || !!(active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)))
    || !!runningTimer() || !!getMembership();
}

export function useQuietMoment(due, onQuiet) {
  const open = useEffectEvent(onQuiet);
  useEffect(() => {
    if (!due) return undefined;
    const since = performance.now();
    let id = setTimeout(function look() {
      if (performance.now() - since > GIVE_UP_MS) return;
      // The window that has just opened may not be on the page yet for isBusy to see.
      const now = performance.now();
      if (now - lastTaken < LOOK_EVERY_MS || isBusy()) { id = setTimeout(look, LOOK_EVERY_MS); return; }
      lastTaken = now;
      open();
    }, FIRST_LOOK_MS);
    return () => clearTimeout(id);
  }, [due]);
}
