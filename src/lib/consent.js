/**
 * Acceptance of the privacy policy, and confirmation of the minimum age.
 * --------------------------------------------------------------------------
 * Recorded once per account and per version of the policy, in a document only
 * its owner reads:
 *   users/{uid}/data/consent : {
 *     policyVersion, acceptedAt (server time), ageConfirmed: true, minAge,
 *     history: [{ version, at }]   every version accepted, with its date
 *   }
 *
 * WHEN IT IS ASKED:
 *   - at sign-up: the box is ticked BEFORE the account exists. The form calls
 *     declareConsent(); the account's first screen finds it and records it, so a
 *     new student is not asked twice;
 *   - otherwise at the next visit, by components/ConsentGate: an account made
 *     before the policy, one that Google created from the "log in" tab, or any
 *     account when POLICY_VERSION is raised (src/legal/policy.js).
 *
 * A per-account marker in localStorage spares a read (and a blank screen) at
 * every visit. If the document cannot be read (offline), the app opens as usual
 * and the question waits for the next visit: nobody is locked out of their work
 * by a bad connection.
 */

import { useCallback, useEffect, useState } from 'react';
import { arrayUnion, doc, getDoc, serverTimestamp, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { MIN_AGE, POLICY_VERSION } from '../legal/policy';
import { reportSaveError } from './notify';

const READ_TIMEOUT_MS = 6000;
const markKey = uid => `blokly-policy-accepted:${uid}`;
const consentRef = uid => doc(db, 'users', uid, 'data', 'consent');

function hasMark(uid) {
  try { return localStorage.getItem(markKey(uid)) === POLICY_VERSION; } catch { return false; }
}

function setMark(uid) {
  settled.add(uid);
  try { localStorage.setItem(markKey(uid), POLICY_VERSION); } catch { /* asked of the server again */ }
}

/** Accounts that accepted during this visit, whether or not it is saved yet. */
const settled = new Set();
const isSettled = uid => settled.has(uid) || hasMark(uid);

/** The box was ticked on the sign-up form; its account does not exist yet. */
let declared = false;
export function declareConsent() { declared = true; }
/** The sign-up failed: the declaration belongs to nobody. */
export function withdrawDeclaredConsent() { declared = false; }

/** Records the current version for this account. */
async function recordConsent(uid) {
  await setDoc(consentRef(uid), {
    policyVersion: POLICY_VERSION,
    acceptedAt: serverTimestamp(),
    ageConfirmed: true,
    minAge: MIN_AGE,
    history: arrayUnion({ version: POLICY_VERSION, at: new Date().toISOString() }),
  }, { merge: true });
  setMark(uid);
}

/** The version this account accepted last; null when it never did. */
async function acceptedVersion(uid) {
  const timeout = new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), READ_TIMEOUT_MS); });
  const snap = await Promise.race([getDoc(consentRef(uid)), timeout]);
  return snap.exists() ? snap.data().policyVersion || null : null;
}

/**
 * Where the signed-in account stands.
 * @returns {{ status: 'checking'|'accepted'|'needed', previous: string|null, accept: () => void }}
 *   `previous` is the version accepted before, when the policy has changed
 */
export function useConsent(user) {
  const uid = user && !user.isGuest ? user.uid : null;
  // Tagged with its uid: an answer never carries over to the next account.
  const [state, setState] = useState({ uid: null, status: 'checking', previous: null });

  const accept = useCallback(() => {
    if (!uid) return;
    settled.add(uid);
    setState({ uid, status: 'accepted', previous: null });
    recordConsent(uid).catch(e => reportSaveError(e, 'Privacy policy — acceptance'));
  }, [uid]);

  useEffect(() => {
    if (!uid) return undefined;
    if (declared) {
      declared = false;
      settled.add(uid);
      recordConsent(uid).catch(e => reportSaveError(e, 'Privacy policy — acceptance'));
      return undefined;
    }
    if (isSettled(uid)) return undefined;
    let alive = true;
    acceptedVersion(uid).then(version => {
      if (version === POLICY_VERSION) setMark(uid);
      if (alive) setState({ uid, status: version === POLICY_VERSION ? 'accepted' : 'needed', previous: version });
    }).catch(() => {
      if (alive) setState({ uid, status: 'accepted', previous: null });
    });
    return () => { alive = false; };
  }, [uid]);

  if (!uid) return { status: 'accepted', previous: null, accept };
  if (state.uid === uid) return { status: state.status, previous: state.previous, accept };
  return { status: isSettled(uid) || declared ? 'accepted' : 'checking', previous: null, accept };
}
