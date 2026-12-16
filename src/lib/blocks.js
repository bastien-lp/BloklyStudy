/**
 * Blocked people — one shared copy for the whole app.
 * --------------------------------------------------------------------------
 * `blocks/{uid}/users/{blockedUid}` : { uid, pseudo, blockedAt }, readable by
 * its owner only: the other person is never told.
 *
 * What a block does is enforced by firestore.rules, in both directions: no
 * private message and no friend request between the two. Blocking also ends the
 * friendship and drops any pending request, in the same write. On screen, their
 * messages in shared groups are folded (components/social/QuietMessage) and
 * make no sound.
 *
 * The worker keeps its own copy with the mute lists, to skip their push
 * notifications. That copy is best effort, and put right at the next visit.
 *
 *   const { uids, list } = useBlocks();
 *   await blockPerson(user, { uid, pseudo }, lang);
 */

import { useSyncExternalStore } from 'react';
import { collection, deleteDoc, doc, onSnapshot, writeBatch } from '../firebase/firestore';
import { db } from '../firebase/config';
import { mutesLoaded } from './mutes';
import { setMutedRemote } from './notifications';

const EMPTY = { uids: new Set(), list: [] };
const PSEUDO_MAX = 60; // enforced by the rules

let state = EMPTY;
const listeners = new Set();

function emit(next) {
  state = next;
  listeners.forEach(l => l());
}

const subscribe = l => { listeners.add(l); return () => listeners.delete(l); };
const snapshot = () => state;

/** { uids: Set, list: [{ uid, pseudo, blockedAt }] } latest first, re-rendering when it changes. */
export function useBlocks() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Keeps the list up to date while the app is open. Returns the unsubscribe function. */
export function watchBlocks(user, lang) {
  let checked = false;
  const stop = onSnapshot(collection(db, 'blocks', user.uid, 'users'), snap => {
    const list = snap.docs.map(d => ({ ...d.data(), uid: d.id }))
      .sort((a, b) => String(b.blockedAt).localeCompare(String(a.blockedAt)));
    emit({ uids: new Set(list.map(p => p.uid)), list });
    if (!checked && !snap.metadata.fromCache) { checked = true; alignWorker(user, lang); }
  }, e => console.error('[blocks] watch', e));
  return () => { stop(); emit(EMPTY); };
}

const tellWorker = (user, uid, blocked, lang) =>
  setMutedRemote(user, 'blocked', uid, blocked, lang).catch(e => console.error('[blocks] notifications', e));

/** A block or an unblock the worker missed (offline, for example) is sent again. */
async function alignWorker(user, lang) {
  const muted = await mutesLoaded();
  if (!muted) return;
  for (const uid of state.uids) if (!muted.blocked.has(uid)) await tellWorker(user, uid, true, lang);
  for (const uid of muted.blocked) if (!state.uids.has(uid)) await tellWorker(user, uid, false, lang);
}

/** Blocks someone, all or nothing. Rejects when it could not be saved. */
export async function blockPerson(user, { uid, pseudo }, lang) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'blocks', user.uid, 'users', uid), {
    uid, pseudo: String(pseudo || '').slice(0, PSEUDO_MAX), blockedAt: new Date().toISOString(),
  });
  batch.delete(doc(db, 'friends', user.uid, 'list', uid));
  batch.delete(doc(db, 'friends', uid, 'list', user.uid));
  batch.delete(doc(db, 'friendRequests', user.uid, 'requests', uid));
  batch.delete(doc(db, 'friendRequests', uid, 'requests', user.uid));
  await batch.commit();
  tellWorker(user, uid, true, lang);
}

/** Unblocks someone. The friendship does not come back by itself. */
export async function unblockPerson(user, uid, lang) {
  await deleteDoc(doc(db, 'blocks', user.uid, 'users', uid));
  tellWorker(user, uid, false, lang);
}
