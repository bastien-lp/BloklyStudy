/**
 * "Block" and "Report" buttons → the one window that answers them.
 * --------------------------------------------------------------------------
 * A profile, a message or a deck only asks; components/SafetyDialogs, mounted
 * once by AppPage, shows the window. Guests have no such window: the buttons
 * are not offered to them.
 */

let open = null;

/** Called by SafetyDialogs on mount. Returns the unsubscribe function. */
export function onSafetyRequest(fn) {
  open = fn;
  return () => { if (open === fn) open = null; };
}

/** @param {{ uid: string, pseudo: string }} person */
export const askToBlock = person => open?.({ kind: 'block', person });

/** @param {object} target  see sendReport (lib/reports) */
export const askToReport = target => open?.({ kind: 'report', target });
