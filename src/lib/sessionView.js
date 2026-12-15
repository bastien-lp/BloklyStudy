/**
 * The full-screen view of a live session last chosen on this device:
 * 'focus' (the solo timer's view) or 'classic' (dial, participants, host
 * controls). Shared by group sessions (pages/PageGroups) and open sessions
 * (components/social/OpenSessions), so the choice follows the student.
 *
 * Client-only, its own localStorage key (unchanged from when it lived in
 * PageGroups, so the choice already made is kept).
 */

const SESSION_VIEW_KEY = 'blokly-group-session-view';

/** @returns {'focus' | 'classic'} */
export function readSessionView() {
  try { return localStorage.getItem(SESSION_VIEW_KEY) === 'classic' ? 'classic' : 'focus'; } catch { return 'focus'; }
}

/** Remember the view (private mode: this visit only). */
export function saveSessionView(view) {
  try { localStorage.setItem(SESSION_VIEW_KEY, view); } catch { /* private mode: this visit only */ }
}
