/**
 * Referral — invite a friend; both get coins once the friend really studies.
 * --------------------------------------------------------------------------
 * THE RULES (what a student sees):
 *   - everyone has a short code (BAST42) and a link https://bloklystudy.app/?ref=BAST42;
 *   - a friend who signs up through the link is "referred" (once, at sign-up);
 *   - the referral is validated when the friend has focused QUALIFY_MINUTES
 *     in total (any timer, solo or group) AND confirmed their e-mail address;
 *   - then the friend receives REFERRAL_COINS at once, and the person who
 *     invited them receives REFERRAL_COINS the next time they open the app.
 *   No monthly limit.
 *
 * STORAGE (all new — nothing existing was renamed or reshaped):
 *   referralCodes/{CODE}         { uid, createdAt }            code → owner
 *   referrals/{refereeUid}       { referrer, code, status: 'pending'|'qualified',
 *                                  claimed, createdAt, qualifiedAt?, claimedAt? }
 *   users/{uid}/data/main        referredBy: referrer's uid — a copy, for reading;
 *                                the protected record is referrals/{uid}
 *   users/{uid}/data/reserve     coins (+REFERRAL_COINS, in the same transaction
 *                                as the referral's change, so never paid twice)
 *
 * WHO WRITES WHAT (each client only ever writes its own reserve; the security
 * rules — see the referral block of the Firestore rules — check every step):
 *   - the new account creates referrals/{itself}, pointing at the code's owner,
 *     never itself, only while it has no XP yet (registerReferral);
 *   - the friend turns it 'pending' → 'qualified' and credits ITS reserve; the
 *     rules require a verified e-mail and the focus minutes (qualifyReferral);
 *   - the referrer turns `claimed` false → true and credits ITS reserve
 *     (claimReferralRewards), as the group grove's reward already works.
 *
 * A guest visit never takes part: every function returns early for a guest.
 */

import {
  doc, getDoc, getDocs, collection, query, where, limit, runTransaction, writeBatch, serverTimestamp,
} from '../firebase/firestore';
import { reload, sendEmailVerification } from 'firebase/auth';
import { db, auth } from '../firebase/config';
import { pendingReferralCode, clearPendingReferralCode } from './referralLink';
import { dayKey } from './dayKeys';

/** Coins each side receives when a referral is validated. */
export const REFERRAL_COINS = 500;
/** Minutes of focus (in total) that validate a referral. The rules check 0.083 h. */
export const QUALIFY_MINUTES = 5;
/** How long after its creation an account can still be referred. */
const NEW_ACCOUNT_MS = 24 * 3600 * 1000;

const isGuest = user => !user || user.isGuest;
const mainRef = uid => doc(db, 'users', uid, 'data', 'main');
const reserveRef = uid => doc(db, 'users', uid, 'data', 'reserve');
const referralRef = uid => doc(db, 'referrals', uid);

/* ── App-wide signals (window events) ────────────────────────────────────── */

const OPEN_EVENT = 'blokly:invite-open';
const BANKED_EVENT = 'blokly:focus-banked';
const LEVEL_EVENT = 'blokly:level-up';

/** Called by AppPage when the account reaches a new level (a good moment to invite). */
export function signalLevelUp(level) {
  try { window.dispatchEvent(new CustomEvent(LEVEL_EVENT, { detail: { level } })); } catch { /* no window */ }
}

/** @returns the unsubscribe function */
export function onLevelUp(callback) {
  window.addEventListener(LEVEL_EVENT, callback);
  return () => window.removeEventListener(LEVEL_EVENT, callback);
}

/** Opens the "invite a friend" sheet, from anywhere (ReferralHub listens). */
export function openInviteSheet() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** @returns the unsubscribe function */
export function onInviteSheetRequest(callback) {
  window.addEventListener(OPEN_EVENT, callback);
  return () => window.removeEventListener(OPEN_EVENT, callback);
}

/** Called by lib/focusBank once a focus session is saved (solo or group). */
export function signalFocusBanked(mins) {
  try { window.dispatchEvent(new CustomEvent(BANKED_EVENT, { detail: { mins } })); } catch { /* no window */ }
}

/** @param callback receives the minutes banked; returns the unsubscribe function */
export function onFocusBanked(callback) {
  const listener = e => callback(Number(e.detail?.mins) || 0);
  window.addEventListener(BANKED_EVENT, listener);
  return () => window.removeEventListener(BANKED_EVENT, listener);
}

/* ── My code ─────────────────────────────────────────────────────────────── */

const codeCache = new Map();

/** "Bastien" → "BAST": letters only, accents dropped; too short → "BLOK". */
function codeStem(name) {
  const letters = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z]/g, '');
  return letters.length >= 3 ? letters.slice(0, 4) : 'BLOK';
}

function randomDigits(count) {
  let out = '';
  for (let i = 0; i < count; i++) out += Math.floor(Math.random() * 10);
  return out;
}

/**
 * The account's code, created the first time it is asked for. A transaction
 * claims the code only if nobody owns it yet; a taken code is retried with
 * other digits.
 * @returns {Promise<string|null>}
 */
export async function ensureMyCode(user, name = '') {
  if (isGuest(user)) return null;
  if (codeCache.has(user.uid)) return codeCache.get(user.uid);

  const mine = await getDocs(query(collection(db, 'referralCodes'), where('uid', '==', user.uid), limit(1)));
  if (!mine.empty) {
    codeCache.set(user.uid, mine.docs[0].id);
    return mine.docs[0].id;
  }

  const stem = codeStem(name || user.displayName || user.email?.split('@')[0]);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = stem + randomDigits(attempt < 5 ? 2 : 3);
    const ref = doc(db, 'referralCodes', code);
    const created = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (snap.exists()) return false;
      tx.set(ref, { uid: user.uid, createdAt: serverTimestamp() });
      return true;
    });
    if (created) {
      codeCache.set(user.uid, code);
      return code;
    }
  }
  throw new Error('No free referral code found.');
}

/** How many friends signed up with my link, and how many are validated. */
export async function loadReferralStats(user) {
  if (isGuest(user)) return { invited: 0, qualified: 0 };
  const snap = await getDocs(query(collection(db, 'referrals'), where('referrer', '==', user.uid)));
  return {
    invited: snap.size,
    qualified: snap.docs.filter(d => d.data().status === 'qualified').length,
  };
}

/* ── The friend: sign-up, then validation ────────────────────────────────── */

/**
 * Records that this new account came through an invitation (the code kept by
 * lib/referralLink). Done once: a referral already there, a code that leads
 * nowhere or to this very account, or an account that is not new any more
 * forgets the code for good. A network failure keeps it for the next visit.
 * @returns {Promise<boolean>} true when the referral was recorded now
 */
export async function registerReferral(user) {
  if (isGuest(user)) return false;
  const code = pendingReferralCode();
  if (!code) return false;

  const created = Date.parse(user.metadata?.creationTime || '');
  if (!Number.isFinite(created) || Date.now() - created > NEW_ACCOUNT_MS) {
    clearPendingReferralCode();
    return false;
  }

  try {
    const [codeSnap, mineSnap, mainSnap] = await Promise.all([
      getDoc(doc(db, 'referralCodes', code)), getDoc(referralRef(user.uid)), getDoc(mainRef(user.uid)),
    ]);
    const referrer = codeSnap.exists() ? codeSnap.data().uid : null;
    const hasXp = mainSnap.exists() && Number(mainSnap.data().xp) > 0;
    if (mineSnap.exists() || !referrer || referrer === user.uid || hasXp) {
      clearPendingReferralCode();
      return false;
    }
    const batch = writeBatch(db);
    batch.set(referralRef(user.uid), {
      referrer, code, status: 'pending', claimed: false, createdAt: serverTimestamp(),
    });
    batch.set(mainRef(user.uid), { referredBy: referrer }, { merge: true });
    await batch.commit();
    clearPendingReferralCode();
    return true;
  } catch (e) {
    // Refused by the rules: it will be refused again, stop trying.
    if (e?.code === 'permission-denied') clearPendingReferralCode();
    else console.warn('[referral] sign-up not recorded yet', e);
    return false;
  }
}

/** Accounts that sign in with a password must confirm their e-mail address. */
export function usesPassword(user) {
  return !isGuest(user) && (user.providerData || []).some(p => p?.providerId === 'password');
}

/**
 * Whether the e-mail address is verified, asking the server again if not, and
 * making sure the token the security rules read says so too.
 */
export async function refreshEmailVerified() {
  const current = auth.currentUser;
  if (!current) return false;
  if (!current.emailVerified) {
    try { await reload(current); } catch { /* offline: try again later */ }
  }
  if (!current.emailVerified) return false;
  try {
    const token = await current.getIdTokenResult();
    if (!token.claims.email_verified) await current.getIdToken(true);
  } catch { /* the next try refreshes it */ }
  return true;
}

/** Sends the e-mail with the confirmation link again, in the app's language. */
export async function resendVerificationEmail(lang) {
  const current = auth.currentUser;
  if (!current || current.emailVerified) return;
  auth.languageCode = lang || null;
  await sendEmailVerification(current);
}

/**
 * Where my own referral stands (I am the friend who was invited).
 * @returns {Promise<{ state: 'none'|'pending'|'qualified', focusOk: boolean,
 *          emailOk: boolean, referrerName: string }>}
 */
export async function myReferralState(user) {
  const none = { state: 'none', focusOk: false, emailOk: false, referrerName: '' };
  if (isGuest(user)) return none;
  const snap = await getDoc(referralRef(user.uid));
  if (!snap.exists()) return none;
  const { status, referrer } = snap.data();
  const [main, referrerMain] = await Promise.all([
    getDoc(mainRef(user.uid)),
    getDoc(mainRef(referrer)).catch(() => null),
  ]);
  const hours = Number(main.exists() ? main.data().totalFocusHours : 0) || 0;
  return {
    state: status === 'qualified' ? 'qualified' : 'pending',
    focusOk: hours >= QUALIFY_MINUTES / 60,
    emailOk: !!auth.currentUser?.emailVerified,
    referrerName: referrerMain?.exists() ? referrerMain.data().profile?.pseudo || '' : '',
  };
}

let qualifying = null;

/**
 * Validates my referral when both conditions are met, and credits my coins in
 * the same transaction. Safe to call often (one run at a time, and the
 * transaction re-checks that the referral is still pending).
 * @returns {Promise<number>} the coins received now (0 when nothing happened)
 */
export function qualifyReferral(user) {
  if (isGuest(user)) return Promise.resolve(0);
  if (!qualifying) {
    qualifying = runQualify(user).catch(e => {
      console.warn('[referral] validation not possible yet', e);
      return 0;
    }).finally(() => { qualifying = null; });
  }
  return qualifying;
}

async function runQualify(user) {
  const state = await myReferralState(user);
  if (state.state !== 'pending' || !state.focusOk) return 0;
  if (!(await refreshEmailVerified())) return 0;

  return runTransaction(db, async tx => {
    const referral = await tx.get(referralRef(user.uid));
    if (!referral.exists() || referral.data().status !== 'pending') return 0;
    const reserve = await tx.get(reserveRef(user.uid));
    const balance = Number(reserve.exists() ? reserve.data().coins : 0) || 0;
    tx.update(referralRef(user.uid), { status: 'qualified', qualifiedAt: serverTimestamp() });
    tx.set(reserveRef(user.uid), { coins: balance + REFERRAL_COINS }, { merge: true });
    return REFERRAL_COINS;
  });
}

/* ── The referrer: collecting the rewards ────────────────────────────────── */

let claiming = null;

/**
 * Collects the rewards of my validated, not yet collected referrals: each is
 * marked `claimed` and my balance grows, in one transaction.
 * @returns {Promise<{ count: number, coins: number, names: string[] } | null>}
 *          null when there was nothing to collect
 */
export function claimReferralRewards(user) {
  if (isGuest(user)) return Promise.resolve(null);
  if (!claiming) {
    claiming = runClaim(user).catch(e => {
      console.warn('[referral] rewards not collected yet', e);
      return null;
    }).finally(() => { claiming = null; });
  }
  return claiming;
}

async function runClaim(user) {
  const found = await getDocs(query(collection(db, 'referrals'),
    where('referrer', '==', user.uid), where('status', '==', 'qualified'), where('claimed', '==', false), limit(20)));
  if (found.empty) return null;

  const ids = await runTransaction(db, async tx => {
    const snaps = await Promise.all(found.docs.map(d => tx.get(d.ref)));
    const reserve = await tx.get(reserveRef(user.uid));
    const due = snaps.filter(s => s.exists() && s.data().status === 'qualified' && s.data().claimed === false);
    if (!due.length) return [];
    const balance = Number(reserve.exists() ? reserve.data().coins : 0) || 0;
    due.forEach(s => tx.update(s.ref, { claimed: true, claimedAt: serverTimestamp() }));
    tx.set(reserveRef(user.uid), { coins: balance + due.length * REFERRAL_COINS }, { merge: true });
    return due.map(s => s.id);
  });
  if (!ids.length) return null;

  // The friends' names, for the thank-you (their main document is public to members).
  const names = await Promise.all(ids.slice(0, 3).map(id =>
    getDoc(mainRef(id)).then(s => (s.exists() && s.data().profile?.pseudo) || '').catch(() => '')));
  return { count: ids.length, coins: ids.length * REFERRAL_COINS, names: names.filter(Boolean) };
}

/* ── Gentle reminders ────────────────────────────────────────────────────── */

const NUDGE_KEY = 'blokly-invite-nudge-day';

/**
 * Whether the "invite a friend" reminder may show now: at most once a day on
 * this browser. Taking it marks today as used.
 */
export function takeDailyInviteNudge() {
  try {
    const today = dayKey();
    if (localStorage.getItem(NUDGE_KEY) === today) return false;
    localStorage.setItem(NUDGE_KEY, today);
    return true;
  } catch {
    return false;
  }
}
