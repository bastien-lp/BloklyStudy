/**
 * Proving who you are again, before something that cannot be undone.
 * --------------------------------------------------------------------------
 * A password account types its password, a Google account goes through Google's
 * window. An account with both may use either. On success the ID token is
 * renewed, so that the worker sees the new sign-in date too.
 */

import {
  EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup,
} from 'firebase/auth';

/** How this account signs in: { password, google }. */
export function signInMethods(user) {
  const ids = (user.providerData || []).map(p => p.providerId);
  return { password: ids.includes('password'), google: ids.includes('google.com') };
}

/** Firebase error code → i18n key. */
const ERROR_KEYS = {
  'auth/invalid-credential': 'account.errPassword',
  'auth/wrong-password': 'account.errPassword',
  'auth/missing-password': 'account.errPassword',
  'auth/user-mismatch': 'account.errOtherAccount',
  'auth/popup-closed-by-user': 'auth.errPopupClosed',
  'auth/cancelled-popup-request': 'auth.errPopupClosed',
  'auth/popup-blocked': 'account.errPopupBlocked',
  'auth/too-many-requests': 'auth.errTooManyRequests',
  'auth/network-request-failed': 'account.errOffline',
};
export const reauthErrorKey = error => ERROR_KEYS[error?.code] || 'auth.errGeneric';

export async function confirmWithPassword(user, password) {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  await user.getIdToken(true);
}

export async function confirmWithGoogle(user) {
  await reauthenticateWithPopup(user, new GoogleAuthProvider());
  await user.getIdToken(true);
}
