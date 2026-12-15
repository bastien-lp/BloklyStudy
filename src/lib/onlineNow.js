/**
 * "Who is online right now" — the ONE reader of the `presence` node.
 * --------------------------------------------------------------------------
 * Every counter and every green dot of the app (top bar, Social, profile,
 * landing page, console) goes through here, so they always agree.
 *
 * Counting the keys of the node was wrong both ways: an entry whose removal
 * never reached the server stayed "online" for good, and a listener the server
 * had refused once (the sign-in was not finished) never came back, which froze
 * the figure. So here:
 *   - an entry counts while it is FRESH: seen by the server in the last
 *     FRESH_MS (lib/presence renews `at` every BEAT_MS), or with a focus timer
 *     still running (`until`), phone locked or not;
 *   - an entry without `at` (an older version of the app, or rules that refuse
 *     the field) is believed UNDATED_MS after it began;
 *   - the list is looked at again every minute, and a refused listener is
 *     asked for again.
 *
 * Only the people who left "show me online" on are in the node.
 */

import { useSyncExternalStore } from 'react';
import { ref as dbRef, onValue } from '../firebase/database';
import { rtdb } from '../firebase/config';
import { serverNow, startServerClock } from './serverClock';

/** How often an open app says it is still there (lib/presence). */
export const BEAT_MS = 2 * 60_000;
/** Two beats may be missed before someone is gone. */
const FRESH_MS = 5 * 60_000;
const UNDATED_MS = 6 * 3_600_000;
const LOOK_AGAIN_MS = 60_000;
const RETRY_MS = 5000;
const RETRY_MAX_MS = 5 * 60_000;

/** Whether one entry of `presence` is someone who is here at `now` (server time). Pure. */
export function isOnline(entry, now) {
  if (!entry || typeof entry !== 'object') return false;
  if (Number(entry.until) > now) return true;
  const at = Number(entry.at);
  return at > 0 ? now - at < FRESH_MS : now - (Number(entry.startedAt) || 0) < UNDATED_MS;
}

/** The entries of the node that count at `now`: { uid: entry }. Pure. */
export function onlineAmong(node, now) {
  return Object.fromEntries(Object.entries(node || {}).filter(([, entry]) => isOnline(entry, now)));
}

// One listener, shared by every reader on the screen.
const readers = new Set();
let node = {};          // the raw node, as last received
let online = {};        // the entries that count; replaced only when someone comes or goes
let stopListening = null;
let lookId = null;
let retryId = null;
let refusals = 0;

/** Same people, each since the same moment: nothing for a screen to redraw. */
function samePeople(a, b) {
  const ids = Object.keys(a);
  return ids.length === Object.keys(b).length && ids.every(id => b[id]?.startedAt === a[id].startedAt);
}

function look() {
  const next = onlineAmong(node, serverNow());
  if (samePeople(online, next)) return;
  online = next;
  readers.forEach(notify => notify());
}

function listen() {
  stopListening = onValue(dbRef(rtdb, 'presence'), snap => {
    refusals = 0;
    node = snap.val() || {};
    look();
  }, () => {
    // Refused: nobody is known to be there until the server accepts again.
    stopListening = null;
    node = {};
    look();
    retryId = setTimeout(listen, Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** refusals++));
  });
}

function subscribe(notify) {
  readers.add(notify);
  if (readers.size === 1) {
    startServerClock();
    listen();
    lookId = setInterval(look, LOOK_AGAIN_MS);
  }
  return () => {
    readers.delete(notify);
    if (readers.size) return;
    stopListening?.();
    stopListening = null;
    clearInterval(lookId);
    clearTimeout(retryId);
    refusals = 0;
  };
}

const getOnline = () => online;

/** Who is online, live: { [uid]: { uid, startedAt, … } }. The object changes only when someone comes or goes. */
export function useOnline() {
  return useSyncExternalStore(subscribe, getOnline);
}

/** How many people are online, live. */
export function useOnlineCount() {
  return Object.keys(useOnline()).length;
}
