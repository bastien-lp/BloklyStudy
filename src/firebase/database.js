/**
 * Realtime Database, as the app uses it — the one door to it.
 * --------------------------------------------------------------------------
 * Every module imports Realtime Database functions from here, never from
 * 'firebase/database' directly (src/firebase/config.js is the only exception).
 *
 * SIGNED IN: a pass-through — everything is the SDK's own function.
 *
 * GUEST SESSION (see ./guest.js): the Realtime Database only carries shared,
 * live data (who is online, group sessions and quizzes, the server clock), none
 * of which a guest takes part in. So nothing is opened at all: references are
 * inert, every read reports "nothing there", every write succeeds at once and
 * goes nowhere. The SDK never even creates its connection.
 */

import * as sdk from 'firebase/database';
import { isGuestSession } from './guest';

export * from 'firebase/database';

const GUEST = isGuestSession();
const done = () => Promise.resolve();

/** A guest reference: just a path. */
class GuestReference {
  constructor(path) {
    this.path = String(path || '');
    this.key = this.path.split('/').filter(Boolean).pop() ?? null;
  }
  toString() { return this.path; }
}

/** A snapshot of an empty location. */
function emptySnapshot(reference) {
  return {
    key: reference?.key ?? null,
    ref: reference,
    size: 0,
    val: () => null,
    exportVal: () => null,
    toJSON: () => null,
    exists: () => false,
    hasChildren: () => false,
    hasChild: () => false,
    child: path => emptySnapshot(new GuestReference(`${reference?.path ?? ''}/${path}`)),
    forEach: () => false,
  };
}

export function ref(database, path) {
  return GUEST ? new GuestReference(path) : sdk.ref(database, path);
}

export function onValue(query, callback, ...rest) {
  if (!GUEST) return sdk.onValue(query, callback, ...rest);
  const timer = setTimeout(() => callback(emptySnapshot(query)), 0);
  return () => clearTimeout(timer);
}

export function get(query) {
  return GUEST ? Promise.resolve(emptySnapshot(query)) : sdk.get(query);
}

export function set(reference, value) {
  return GUEST ? done() : sdk.set(reference, value);
}

export function update(reference, values) {
  return GUEST ? done() : sdk.update(reference, values);
}

export function remove(reference) {
  return GUEST ? done() : sdk.remove(reference);
}

export function onDisconnect(reference) {
  if (!GUEST) return sdk.onDisconnect(reference);
  return { set: done, update: done, remove: done, cancel: done, setWithPriority: done };
}

export function runTransaction(reference, transactionUpdate, options) {
  if (!GUEST) return sdk.runTransaction(reference, transactionUpdate, options);
  return Promise.resolve({ committed: false, snapshot: emptySnapshot(reference) });
}
