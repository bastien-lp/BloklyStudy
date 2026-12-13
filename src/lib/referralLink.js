/**
 * Referral link — the "?ref=CODE" part of an invitation, kept until sign-up.
 * --------------------------------------------------------------------------
 * An invitation is https://bloklystudy.app/?ref=BAST42. The friend may not sign
 * up right away, so on arrival the code is kept in this browser (30 days) and
 * the address is cleaned. lib/referral.js reads it once the account exists.
 *
 * This module runs on import, from main.jsx, BEFORE firebase/guest.js: a guest
 * session swaps localStorage for an in-memory copy, and the code must land in
 * the real storage so it survives the visit and the sign-up that may follow.
 * It imports nothing, so importing it first changes nothing else.
 *
 * Stored under its own key, `blokly-referral-v1`: { code, at }.
 */

const KEY = 'blokly-referral-v1';
const KEEP_MS = 30 * 86_400_000;
const CODE_RE = /^[A-Z0-9]{4,10}$/;

/** The address an invitation points to. */
export const INVITE_BASE_URL = 'https://bloklystudy.app/';

/** A code as stored and checked by the security rules: 4 to 10 of A-Z and 0-9. */
export function normalizeCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** The invitation link for a code. */
export function inviteLink(code) {
  return `${INVITE_BASE_URL}?ref=${encodeURIComponent(code)}`;
}

/** The code this browser arrived with, if still fresh (null otherwise). */
export function pendingReferralCode() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
    if (!saved || Date.now() - Number(saved.at || 0) > KEEP_MS) return null;
    return normalizeCode(saved.code);
  } catch {
    return null;
  }
}

/** Forgets the code (used, refused, or not applicable to this account). */
export function clearPendingReferralCode() {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}

/** Reads ?ref= from the address, keeps it, and removes it from the address bar. */
function captureFromUrl() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('ref')) return;
    const code = normalizeCode(url.searchParams.get('ref'));
    if (code) window.localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
    url.searchParams.delete('ref');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch { /* a browser without storage: the link simply does nothing */ }
}

captureFromUrl();
