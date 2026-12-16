/**
 * Client for the worker's /account routes: what the worker holds on an account
 * (documents, library, notifications), to export or to erase. Server side:
 * worker/src/account.js.
 *
 * A build without a worker URL has nothing stored there: each call then answers
 * as if the account had no data. Errors carry the worker's error `code`,
 * 'network' when it cannot be reached.
 */

const WORKER_URL = (import.meta.env.VITE_CALENDAR_WORKER_URL || '').replace(/\/+$/, '');

async function call(user, method, path) {
  if (!WORKER_URL) return {};
  const idToken = await user.getIdToken();
  let res;
  try {
    res = await fetch(`${WORKER_URL}${path}`, { method, headers: { Authorization: `Bearer ${idToken}` } });
  } catch {
    throw Object.assign(new Error('network'), { code: 'network' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'failed'), { code: data.error || 'failed' });
  return data;
}

/** Rejects unless the worker is up and knows these routes. Changes nothing. */
export const pingWorkerAccount = user => call(user, 'GET', '/account');
/** Everything the worker holds on the account. */
export const exportWorkerAccount = user => call(user, 'GET', '/account/export');
/** Erases it. Needs a sign-in less than 30 minutes old ('recent_login_required'). */
export const deleteWorkerAccount = user => call(user, 'DELETE', '/account');
