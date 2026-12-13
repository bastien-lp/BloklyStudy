/**
 * Firestore, as the app uses it — the one door to the database.
 * --------------------------------------------------------------------------
 * Every module imports Firestore functions from here, never from
 * 'firebase/firestore' directly (src/firebase/config.js is the only exception:
 * it creates the real instance).
 *
 * SIGNED IN (the normal case): this module is a pass-through. Everything is
 * re-exported from the SDK and each override below calls the SDK function
 * unchanged, with the same arguments and the same result.
 *
 * GUEST SESSION (see ./guest.js): nothing may reach Firebase. All references
 * built on the app's `db` are moved to a second Firestore instance that:
 *   - lives in memory only (no IndexedDB: nothing survives the page), and
 *   - has its network switched off before its first use (nothing is sent).
 * Firestore applies writes to its local cache at once, so listeners, queries
 * and transactions behave as usual during the visit. Two things differ offline
 * and are handled here:
 *   - a write's promise only settles when the server acknowledges it, i.e.
 *     never: setDoc/updateDoc/addDoc/deleteDoc/batch.commit resolve at once;
 *   - getDoc of a missing document rejects ("client is offline"): it answers
 *     from the local cache instead, like a listener does;
 *   - transactions and server counts need the server: they run on the local
 *     cache, and counts read 0.
 * One exception: the app's switches (`config/app`: maintenance, closed
 * features, announcement) are still read from the real database, so a guest
 * meets the same app as everyone. Reading saves nothing, and a guest write to
 * anything outside the guest database is dropped.
 */

import { getApp, initializeApp } from 'firebase/app';
import * as sdk from 'firebase/firestore';
import { db as accountDb } from './config';
import { GUEST_UID, isGuestSession, guestSettings } from './guest';
import { DEFAULT_PREFERENCES } from '../themes/themes';

export * from 'firebase/firestore';

const GUEST = isGuestSession();

/* ── The guest database ──────────────────────────────────────────────────── */

let guestDb = null;

function guestFirestore() {
  if (guestDb) return guestDb;
  const app = initializeApp(getApp().options, 'blokly-guest');
  guestDb = sdk.initializeFirestore(app, { localCache: sdk.memoryLocalCache() });
  // Queued before any read or write, so the instance never opens a connection.
  sdk.disableNetwork(guestDb);
  seedGuestAccount(guestDb);
  return guestDb;
}

/**
 * What a new account has from its first minutes: its preferences and public
 * name on the main document (accountPrefs.js and publicName.js write them for
 * a real account). Screens update that document rather than create it.
 */
function seedGuestAccount(firestore) {
  const { name, lang } = guestSettings();
  sdk.setDoc(sdk.doc(firestore, 'users', GUEST_UID, 'data', 'main'), {
    prefs: { ...DEFAULT_PREFERENCES, lang },
    profile: { pseudo: name },
  }, { merge: true });
}

/** Shared documents a guest still reads from the real database (read-only for them). */
const SHARED_READ_ONLY = new Set(['config/app']);

/** The database a reference should be built on: the guest one replaces the app's `db`. */
const route = parent => (GUEST && parent === accountDb ? guestFirestore() : parent);

/**
 * A guest write: applied to the guest cache, resolved at once (its own promise
 * would wait for a server forever). Aimed anywhere else, it is dropped.
 */
function guestWrite(reference, write) {
  if (reference?.firestore !== guestDb) return Promise.resolve();
  write().catch(() => {});
  return Promise.resolve();
}

/* ── References ──────────────────────────────────────────────────────────── */

export function doc(parent, ...path) {
  if (GUEST && parent === accountDb && SHARED_READ_ONLY.has(path.join('/'))) return sdk.doc(parent, ...path);
  return sdk.doc(route(parent), ...path);
}

export function collection(parent, ...path) {
  return sdk.collection(route(parent), ...path);
}

export function collectionGroup(firestore, collectionId) {
  return sdk.collectionGroup(route(firestore), collectionId);
}

/* ── Reads ───────────────────────────────────────────────────────────────── */

/** One snapshot from the local cache — what a listener delivers first. */
function readLocal(target) {
  return new Promise((resolve, reject) => {
    const stop = sdk.onSnapshot(target, snap => { queueMicrotask(stop); resolve(snap); }, reject);
  });
}

export function getDoc(reference) {
  return GUEST ? readLocal(reference) : sdk.getDoc(reference);
}

const ZERO_COUNT = { data: () => ({ count: 0 }) };

export function getCountFromServer(query) {
  return GUEST ? Promise.resolve(ZERO_COUNT) : sdk.getCountFromServer(query);
}

/* ── Writes ──────────────────────────────────────────────────────────────── */

export function setDoc(reference, data, options) {
  if (!GUEST) return sdk.setDoc(reference, data, options);
  return guestWrite(reference, () => sdk.setDoc(reference, data, options));
}

export function updateDoc(reference, ...args) {
  if (!GUEST) return sdk.updateDoc(reference, ...args);
  return guestWrite(reference, () => sdk.updateDoc(reference, ...args));
}

export function deleteDoc(reference) {
  if (!GUEST) return sdk.deleteDoc(reference);
  return guestWrite(reference, () => sdk.deleteDoc(reference));
}

export function addDoc(reference, data) {
  if (!GUEST) return sdk.addDoc(reference, data);
  const created = sdk.doc(reference); // a new id, as addDoc would pick
  return guestWrite(created, () => sdk.setDoc(created, data)).then(() => created);
}

export function writeBatch(firestore) {
  const target = route(firestore);
  const batch = sdk.writeBatch(target);
  if (GUEST) {
    const commit = batch.commit.bind(batch);
    batch.commit = () => (target === guestDb ? guestWrite({ firestore: guestDb }, commit) : Promise.resolve());
  }
  return batch;
}

/**
 * Guest: the update function reads through the local cache and its writes are
 * committed together as one batch — the same result as a transaction with no
 * concurrent writer, which a tab's private database never has.
 */
export function runTransaction(firestore, updateFunction, options) {
  if (!GUEST) return sdk.runTransaction(firestore, updateFunction, options);
  const writes = [];
  const transaction = {
    get: reference => readLocal(reference),
    set(reference, data, setOptions) { writes.push(b => b.set(reference, data, setOptions)); return transaction; },
    update(reference, ...args) { writes.push(b => b.update(reference, ...args)); return transaction; },
    delete(reference) { writes.push(b => b.delete(reference)); return transaction; },
  };
  return Promise.resolve(updateFunction(transaction)).then(result => {
    const batch = writeBatch(firestore);
    writes.forEach(write => write(batch));
    return batch.commit().then(() => result);
  });
}
