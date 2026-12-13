/**
 * Guest session — "try the app without an account".
 * --------------------------------------------------------------------------
 * A visitor can open the full app from the landing page without signing up.
 * The promise made to them is simple: NOTHING IS SAVED. Everything they do
 * lives in this browser tab's memory and disappears when the tab is closed or
 * reloaded. This module is where that promise is kept:
 *
 *   - The session is a flag in sessionStorage (this tab only). It is read once,
 *     when the page loads: entering or leaving guest mode reloads the page, so
 *     the whole app starts in one mode and never switches under its own feet.
 *   - Firestore and the Realtime Database are reached through
 *     `src/firebase/firestore.js` and `src/firebase/database.js`. In a guest
 *     session those send everything to an in-memory, offline database instead
 *     of the real one: not a single read or write reaches Firebase.
 *   - `localStorage` is swapped for an in-memory copy (see below), so drafts,
 *     timers and caches written during the visit leave no trace in the browser
 *     and never mix with a real account used on the same computer.
 *
 * Import this module first (main.jsx) so the storage swap happens before any
 * other module reads localStorage.
 */

const SESSION_KEY = 'blokly-guest-session-v1';
/** What the landing page should open after leaving guest mode ('signup' | 'login'). */
const INTENT_KEY = 'blokly-auth-intent-v1';
/** The visitor preferences the landing page keeps (language); see App.jsx. */
const VISITOR_PREFS_KEY = 'blokly-prefs-v3';
/** lib/accountPrefs.js's per-account cache: preset so the app opens in the visitor's language. */
const accountPrefsKey = uid => `blokly-account-prefs-v1:${uid}`;

/** The stand-in account's id. Never a real Firebase uid (those are 28 characters). */
export const GUEST_UID = 'blokly-guest';

function readSession() {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const SESSION = typeof window !== 'undefined' ? readSession() : null;

/** True when this page was loaded as a guest session. Fixed for the page's lifetime. */
export function isGuestSession() {
  return SESSION !== null;
}

/** The guest's name and language, as chosen on the landing page. */
export function guestSettings() {
  return { name: SESSION?.name || 'Guest', lang: SESSION?.lang || 'fr' };
}

/**
 * Opens the app as a guest: remembers the choice for this tab and reloads.
 * @param {{ name: string, lang: string }} settings  display name (already translated) and language
 */
export function startGuestSession({ name, lang }) {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ name, lang }));
  } catch {
    return false; // storage refused (rare private modes): stay on the landing page
  }
  window.location.reload();
  return true;
}

/**
 * Leaves guest mode — everything done during the visit is dropped with the page.
 * @param {'signup'|'login'} [next]  open the sign-up or log-in form on the landing page
 */
export function endGuestSession(next) {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
    if (next) window.sessionStorage.setItem(INTENT_KEY, next);
  } catch { /* the reload below still leaves the guest page */ }
  window.location.reload();
}

/** The form the landing page should open on arrival, read once ('signup' | 'login' | null). */
export function takeAuthIntent() {
  try {
    const intent = window.sessionStorage.getItem(INTENT_KEY);
    window.sessionStorage.removeItem(INTENT_KEY);
    return intent === 'signup' || intent === 'login' ? intent : null;
  } catch {
    return null;
  }
}

/** Thrown by anything that needs a real account (worker calls ask for an ID token). */
export class GuestAccountError extends Error {
  constructor() {
    super('This needs an account: the guest session has no ID token.');
    this.name = 'GuestAccountError';
    this.code = 'guest/no-account';
  }
}

let guestUserObject = null;

/**
 * The stand-in for a Firebase `User` during a guest session: the fields the
 * app reads (uid, displayName, email, photoURL, getIdToken). `isGuest` lets a
 * screen show "create an account" instead of a feature that needs one.
 */
export function guestUser() {
  if (!guestUserObject) {
    guestUserObject = Object.freeze({
      uid: GUEST_UID,
      isGuest: true,
      isAnonymous: true,
      displayName: guestSettings().name,
      email: null,
      photoURL: null,
      emailVerified: false,
      providerData: [],
      metadata: {},
      getIdToken: () => Promise.reject(new GuestAccountError()),
      getIdTokenResult: () => Promise.reject(new GuestAccountError()),
    });
  }
  return guestUserObject;
}

/* ── localStorage, in memory ────────────────────────────────────────────────
   Many screens keep small things in localStorage (a journal draft, the running
   timer, caches, dismissed hints). During a guest session they get a private,
   in-memory Storage instead: it behaves the same for the page, and vanishes
   with it. Only the visitor preferences (the landing page's language) are
   copied in, so the app opens in the language the visitor was reading. */

class MemoryStorage {
  #items = new Map();
  get length() { return this.#items.size; }
  key(i) { return [...this.#items.keys()][i] ?? null; }
  getItem(k) { return this.#items.has(String(k)) ? this.#items.get(String(k)) : null; }
  setItem(k, v) { this.#items.set(String(k), String(v)); }
  removeItem(k) { this.#items.delete(String(k)); }
  clear() { this.#items.clear(); }
}

if (SESSION) {
  const memory = new MemoryStorage();
  try {
    const visitorPrefs = window.localStorage.getItem(VISITOR_PREFS_KEY);
    if (visitorPrefs !== null) memory.setItem(VISITOR_PREFS_KEY, visitorPrefs);
  } catch { /* nothing to copy */ }
  memory.setItem(accountPrefsKey(GUEST_UID), JSON.stringify({ lang: guestSettings().lang }));
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, get: () => memory });
  } catch { /* a browser that refuses: writes then reach the real storage, as before */ }
}
