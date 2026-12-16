/**
 * Where one account's data is — the shared first step of "Download my data"
 * (lib/accountExport) and "Delete my account" (lib/accountDeletion).
 * --------------------------------------------------------------------------
 * Both must miss nothing, so both read the same footprint, always from the
 * SERVER: the offline cache would answer "nothing there" without a connection,
 * and a deletion would believe it was done. What is stored where is described in
 * docs/data-inventory.md.
 *
 * Messages are found wherever they were written, including in groups left since
 * and with people who are not friends any more: a query over every collection
 * named `messages` (and `requests` for the friend requests sent). Those two
 * queries need, besides the rules, one index each (firestore.indexes.json).
 *
 * Every read gives up after READ_TIMEOUT_MS. Errors carry a `code`:
 * 'timeout', 'failed-precondition' (an index is missing), 'permission-denied'…
 */

import {
  collection, collectionGroup, doc, getDocFromServer, getDocsFromServer, query, where,
} from '../firebase/firestore';
import { db } from '../firebase/config';
import { ADMIN_UIDS } from './admin';
import { convIdFor } from './privateMessages';

const READ_TIMEOUT_MS = 30_000;

/** Rejects with the code 'timeout' when `promise` takes too long (a lost connection never answers). */
export function withTimeout(promise, ms = READ_TIMEOUT_MS) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** The documents of a query or a collection, read from the server. */
export const readAll = async target => (await withTimeout(getDocsFromServer(target))).docs;
/** One document's data from the server, or null. */
export const readOne = async (...path) => (await withTimeout(getDocFromServer(doc(db, ...path)))).data() ?? null;

/** Documents of a top-level collection whose `field` is `value`. */
export const findIn = (name, field, value) => readAll(query(collection(db, name), where(field, '==', value)));

/** The other person of a conversation id ("uidA_uidB"). */
export const otherOf = (convId, uid) => convId.split('_').find(id => id !== uid) || '';

/**
 * Every message I wrote: [{ ref, data, kind: 'group'|'private', room }], `room`
 * being the group's id or the conversation's.
 */
export async function readMyMessages(uid) {
  const docs = await readAll(query(collectionGroup(db, 'messages'), where('uid', '==', uid)));
  return docs.flatMap(d => {
    const room = d.ref.parent.parent; // groups/{gid} or privateMessages/{convId}
    const kind = { groups: 'group', privateMessages: 'private' }[room?.parent.id];
    return kind ? [{ ref: d.ref, data: d.data(), kind, room: room.id }] : [];
  });
}

/** The friend requests I sent that are still waiting: documents of `friendRequests/{to}/requests`. */
export const readSentRequests = uid => readAll(query(collectionGroup(db, 'requests'), where('from', '==', uid)));

/**
 * The account's footprint: its documents, its messages, its groups, and the
 * people and rooms its data is shared with.
 */
export async function readFootprint(uid) {
  const [own, messages, groups, friends, received, sent, blocked] = await Promise.all([
    readAll(collection(db, 'users', uid, 'data')),
    readMyMessages(uid),
    readAll(query(collection(db, 'groups'), where('memberIds', 'array-contains', uid))),
    readAll(collection(db, 'friends', uid, 'list')),
    readAll(collection(db, 'friendRequests', uid, 'requests')),
    readSentRequests(uid),
    readAll(collection(db, 'blocks', uid, 'users')),
  ]);
  const documents = Object.fromEntries(own.map(d => [d.id, d.data()]));
  const main = documents.main || {};

  // Rooms I was ever in: what I wrote in, belong to, or have read.
  const groupIds = new Set([
    ...groups.map(g => g.id),
    ...messages.filter(m => m.kind === 'group').map(m => m.room),
    ...Object.keys(main.lastReadGroups || {}),
  ]);
  const convIds = new Set([
    ...messages.filter(m => m.kind === 'private').map(m => m.room),
    ...Object.keys(main.lastReadPrivate || {}),
    ...[...friends.map(f => f.id), ...ADMIN_UIDS.filter(id => id !== uid)].map(id => convIdFor(uid, id)),
  ]);
  const people = new Set([
    ...friends.map(f => f.id), ...received.map(r => r.id), ...sent.map(r => r.ref.parent.parent.id),
    ...[...convIds].map(id => otherOf(id, uid)),
  ].filter(Boolean));

  return {
    documents, messages, friends, received, sent, blocked, groupIds, convIds, people,
    groups: groups.map(g => ({ ...g.data(), id: g.id })),
  };
}
