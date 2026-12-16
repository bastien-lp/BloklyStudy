/**
 * The calendars a student imported: their addresses, and the kept copies.
 * --------------------------------------------------------------------------
 * Shared by GET /events (index.js), which loads the feeds, and by the account
 * routes (account.js), which erase the copies. Addresses embed a private token:
 * they are read with the student's own ID token and never leave the worker.
 */

/** Returns `[{ id, url }]` from `users/{uid}/data/calendars`; `[]` if the doc doesn't exist. */
export async function readUserCalendars(uid, idToken, projectId) {
  const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}/data/calendars`;
  const res = await fetch(docUrl, { headers: { Authorization: `Bearer ${idToken}` } });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`firestore_${res.status}`);

  const docJson = await res.json();
  const entries = docJson.fields?.calendars?.arrayValue?.values || [];
  return entries
    .map(v => v.mapValue?.fields || {})
    .map(f => ({ id: f.id?.stringValue || '', url: f.url?.stringValue || '' }))
    .filter(c => c.id);
}

/** The KV key of a feed's last good copy: a digest of its address, never the address. */
export async function feedCopyKey(url) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(url));
  return `ics:${[...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
}
