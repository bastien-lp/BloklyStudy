/**
 * Where an account deletion stands: asked for, running, cut short, finished.
 * --------------------------------------------------------------------------
 * Kept apart from the deletion itself (lib/accountDeletion), which only the
 * deletion screen loads: App.jsx needs these few flags on every visit.
 */

const REQUEST_EVENT = 'blokly:delete-account';
const DONE_KEY = 'blokly-account-deleted';
const pendingKey = uid => `blokly-deletion-pending:${uid}`;

/** Opens the deletion screen (App.jsx shows it INSTEAD of the app, so nothing writes meanwhile). */
export const requestAccountDeletion = () => window.dispatchEvent(new Event(REQUEST_EVENT));

/**
 * Calls back when the screen is asked for — or when a deletion starts in another
 * tab, whose app would otherwise keep writing to the account.
 */
export function onAccountDeletionRequest(uid, cb) {
  const onStorage = e => { if (e.key === pendingKey(uid) && e.newValue) cb(); };
  window.addEventListener(REQUEST_EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(REQUEST_EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
}

// ── Started, and not finished ───────────────────────────────────────────────

/** True when a deletion was started in this browser and did not reach its end. */
export function isDeletionPending(uid) {
  try { return !!localStorage.getItem(pendingKey(uid)); } catch { return false; }
}

export function markDeletionPending(uid) {
  try { localStorage.setItem(pendingKey(uid), new Date().toISOString()); } catch { /* the screen can be reopened by hand */ }
}

// ── Running, in this tab ────────────────────────────────────────────────────

let running = false;

/** True from the first step until a failure — and until the page reloads when all went well. */
export const isDeletionRunning = () => running;
export const setDeletionRunning = value => { running = value; };

// ── Finished ────────────────────────────────────────────────────────────────

export function markDeletionDone() {
  try { sessionStorage.setItem(DONE_KEY, '1'); } catch { /* the notice is skipped */ }
}

/** True once, on the page that follows a finished deletion. */
export function takeDeletionDone() {
  try {
    const done = sessionStorage.getItem(DONE_KEY) === '1';
    sessionStorage.removeItem(DONE_KEY);
    return done;
  } catch {
    return false;
  }
}
