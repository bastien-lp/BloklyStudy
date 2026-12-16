/**
 * Deleting an account, and everything it left anywhere (GDPR, article 17).
 * --------------------------------------------------------------------------
 * No Cloud Function (free Firebase plan): the student's own browser does it,
 * each write being one the security rules allow to them alone, and the worker
 * erases its part on request (worker/src/account.js). What exists is listed in
 * docs/data-inventory.md; add a store there and it must be added here.
 *
 * THE ORDER MATTERS:
 *   check          every part must answer BEFORE anything is erased
 *   files          the worker's part — it needs `data/calendars` to still exist
 *   live           Realtime Database: presence, sessions, quizzes, groves — while
 *                  my messages still tell which rooms I was in
 *   messages       emptied, not removed (lib/erased): quotes and reactions first,
 *                  while the messages still say who wrote them
 *   groups         left; given to the oldest member, or deleted when empty
 *   contacts       friends on both sides, requests, blocked people
 *   publications   decks, reviews, messages to the team, invitation codes
 *   data           the account's documents and its ranking line
 *   account        the Firebase Auth account, last: it is the key to the rest
 *
 * RESUMING: every step looks for what is left and removes it, so running it all
 * again after a failure is always safe. A marker in localStorage reopens the
 * screen at the next visit until the end is reached (lib/accountDeletionRequest).
 * deleteAccount() rejects with an Error carrying `step` and `code`.
 *
 * KEPT ON PURPOSE: reports (evidence for moderation, erased 12 months after
 * being handled) and what others wrote themselves, such as a name in a sentence.
 */

import { signOut, deleteUser } from 'firebase/auth';
import {
  FieldPath, arrayRemove, clearIndexedDbPersistence, collection, deleteField, doc, query, terminate,
  updateDoc, where, writeBatch,
} from '../firebase/firestore';
import { get, ref as dbRef, remove } from '../firebase/database';
import { auth, db, rtdb } from '../firebase/config';
import { findIn, otherOf, readAll, readFootprint, readOne, withTimeout } from './accountFootprint';
import { ERASED_NAME, erasedMessage, erasedPreview } from './erased';
import { deleteWorkerAccount, pingWorkerAccount } from './accountWorker';
import { markDeletionDone, markDeletionPending, setDeletionRunning } from './accountDeletionRequest';
import { OPEN_JAR } from './groupGrove';

export const DELETION_STEPS = ['check', 'files', 'live', 'messages', 'groups', 'contacts', 'publications', 'data', 'account'];

/** Writes in one batch: far below Firestore's 500. */
const BATCH_SIZE = 200;
/** Updates whose rule reads other documents are sent one by one, this many at a time. */
const PARALLEL = 8;

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Commits `write(batch, item)` for every item, BATCH_SIZE at a time. */
async function inBatches(items, write) {
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    items.slice(i, i + BATCH_SIZE).forEach(item => write(batch, item));
    await withTimeout(batch.commit());
  }
}

const deleteAll = docs => inBatches(docs, (batch, d) => batch.delete(d.ref));

/** Runs `task(item)` for every item, PARALLEL at a time. */
async function inParallel(items, task) {
  for (let i = 0; i < items.length; i += PARALLEL) {
    await Promise.all(items.slice(i, i + PARALLEL).map(task));
  }
}

const messagesOf = (kind, room) => collection(db, kind === 'group' ? 'groups' : 'privateMessages', room, 'messages');

/** The names I wrote under: a quote only keeps a name, not an id. */
function myNames(user, { documents, messages, groups }) {
  return new Set([
    user.displayName, documents.main?.profile?.pseudo,
    ...messages.map(m => m.data.pseudo), ...groups.map(g => g.members?.[user.uid]?.pseudo),
  ].filter(Boolean));
}

// ── Messages ────────────────────────────────────────────────────────────────

/** Empties what other members' messages quote of mine. */
async function eraseQuotes(uid, names, { groups, messages }) {
  const mine = new Set(messages.map(m => m.ref.path));
  for (const group of groups) {
    const room = messagesOf('group', group.id);
    const found = (await Promise.all([...names].map(name =>
      readAll(query(room, where('replyTo.pseudo', '==', name)))))).flat();
    await inParallel(found.filter(d => d.data().uid !== uid), async d => {
      const quotedId = d.data().replyTo?.id;
      if (!quotedId) return;
      if (!mine.has(`groups/${group.id}/messages/${quotedId}`)) {
        // Not mine, or deleted since. Someone else may have the same name: leave theirs.
        if (await readOne('groups', group.id, 'messages', quotedId)) return;
      }
      await withTimeout(updateDoc(d.ref, { 'replyTo.pseudo': ERASED_NAME, 'replyTo.preview': '' }));
    });
  }
}

/** Takes my reactions, votes and places in a session off other people's messages. */
async function eraseMarks(uid, rooms) {
  // Each is a map keyed by uid: strings (a reaction, a name) or numbers (a vote).
  const fields = [['reactions', '>', ''], ['votes', '>=', 0], ['participants', '>', '']];
  for (const { kind, room } of rooms) {
    const marked = new Map(); // message path → { ref, fields }
    for (const [field, op, value] of fields) {
      const path = new FieldPath(field, uid);
      for (const d of await readAll(query(messagesOf(kind, room), where(path, op, value)))) {
        if (d.data().uid === uid) continue; // mine: emptied as a whole
        const entry = marked.get(d.ref.path) || { ref: d.ref, paths: [] };
        entry.paths.push(path);
        marked.set(d.ref.path, entry);
      }
    }
    await inBatches([...marked.values()], (batch, { ref, paths }) =>
      batch.update(ref, ...paths.flatMap(path => [path, deleteField()])));
  }
}

/** Unpins my messages, also in the groups I left. */
async function erasePins(messages) {
  const byGroup = new Map();
  for (const m of messages) if (m.kind === 'group') byGroup.set(m.room, (byGroup.get(m.room) || new Set()).add(m.ref.id));
  for (const [gid, ids] of byGroup) {
    const group = await readOne('groups', gid);
    if (group?.pinned && ids.has(group.pinned.id)) {
      await withTimeout(updateDoc(doc(db, 'groups', gid), { pinned: deleteField() }));
    }
  }
}

async function eraseMessages(user, footprint) {
  const { messages, groups, convIds } = footprint;
  await eraseQuotes(user.uid, myNames(user, footprint), footprint);
  await eraseMarks(user.uid, [
    ...groups.map(g => ({ kind: 'group', room: g.id })),
    ...[...convIds].map(room => ({ kind: 'private', room })),
  ]);
  await erasePins(messages);
  await inBatches(messages, (batch, m) => batch.set(m.ref, erasedMessage(m.data)));
}

// ── Groups ──────────────────────────────────────────────────────────────────

/** The member who joined first, among `ids`. */
function oldestMember(group, ids) {
  const joined = id => String(group.members?.[id]?.joinedAt || '9999');
  return [...ids].sort((a, b) => joined(a).localeCompare(joined(b)))[0];
}

const heirOf = (group, ids) => {
  const heir = oldestMember(group, ids);
  return { createdBy: heir, createdByPseudo: group.members?.[heir]?.pseudo || '' };
};

/** Nobody is left: the messages go with the group (deleting a document leaves what is under it). */
async function deleteEmptyGroup(uid, group) {
  const ref = doc(db, 'groups', group.id);
  // Only its creator may delete a group; the last member takes over when the creator left.
  if (group.createdBy !== uid) await withTimeout(updateDoc(ref, { createdBy: uid }));
  await deleteAll(await readAll(messagesOf('group', group.id)));
  await withTimeout(writeBatch(db).delete(ref).commit());
}

async function leaveGroup(uid, names, groupId) {
  // Read again: the messages step may have just unpinned something.
  const group = { ...(await readOne('groups', groupId)), id: groupId };
  const others = (group.memberIds || []).filter(id => id !== uid);
  if (!others.length) { await deleteEmptyGroup(uid, group); return; }
  await withTimeout(updateDoc(doc(db, 'groups', group.id), {
    memberIds: arrayRemove(uid),
    [`members.${uid}`]: deleteField(),
    [`typing.${uid}`]: deleteField(),
    ...(group.createdBy === uid ? heirOf(group, others) : {}),
    ...(group.lastMessage?.uid === uid ? { lastMessage: erasedPreview(group.lastMessage) } : {}),
    ...(names.has(group.pinned?.byPseudo) ? { 'pinned.byPseudo': ERASED_NAME } : {}),
  }));
}

async function eraseFromGroups(user, footprint) {
  const { uid } = user;
  const names = myNames(user, footprint);
  for (const { id } of footprint.groups) await leaveGroup(uid, names, id);
  // Groups I created then left, and those whose last message was mine.
  for (const d of await findIn('groups', 'createdBy', uid)) {
    const group = { ...d.data(), id: d.id };
    if (group.memberIds?.length) await withTimeout(updateDoc(d.ref, heirOf(group, group.memberIds)));
    else await deleteEmptyGroup(uid, group);
  }
  for (const d of await findIn('groups', 'lastMessage.uid', uid)) {
    await withTimeout(updateDoc(d.ref, { lastMessage: erasedPreview(d.data().lastMessage) }));
  }
}

// ── Realtime Database ───────────────────────────────────────────────────────

const removeAt = path => withTimeout(remove(dbRef(rtdb, path)));
const readAt = async path => (await withTimeout(get(dbRef(rtdb, path)))).val();

/** My place in a live session or quiz, and the whole of it when I host it. */
async function leaveRoom(path, seats, uid) {
  if ((await readAt(`${path}/current`))?.hostUid === uid) await removeAt(`${path}/current`);
  await removeAt(`${path}/${seats}/${uid}`);
}

async function eraseLive(uid, { groupIds, convIds }) {
  await removeAt(`presence/${uid}`);
  await inParallel([...groupIds], async gid => {
    await leaveRoom(`groupSessions/${gid}`, 'participants', uid);
    await leaveRoom(`groupQuiz/${gid}`, 'players', uid);
    await removeAt(`groupGroves/${gid}/${uid}`);
    await removeAt(`groupPresence/${gid}/${uid}`);
  });
  await inParallel([...convIds], async convId => {
    await leaveRoom(`privateRooms/${convId}/session`, 'participants', uid);
    await leaveRoom(`privateRooms/${convId}/quiz`, 'players', uid);
    await removeAt(`privateRooms/${convId}/grove/${uid}`);
    await removeAt(`privateTyping/${convId}/${uid}`);
  });
  await removeAt(`groupGroves/${OPEN_JAR}/${uid}`);
  await removeAt(`openSessions/${uid}/current`);
  await removeAt(`openSessions/${uid}/participants`);
  const open = (await readAt('openSessions')) || {};
  for (const [host, room] of Object.entries(open)) {
    if (room?.participants?.[uid]) await removeAt(`openSessions/${host}/participants/${uid}`);
  }
}

// ── The rest of Firestore ───────────────────────────────────────────────────

async function eraseContacts(uid, { people, received, sent, blocked, convIds }) {
  const everyone = new Set([...people, ...[...convIds].map(id => otherOf(id, uid))].filter(Boolean));
  await inBatches([...everyone], (batch, other) => {
    batch.delete(doc(db, 'friends', uid, 'list', other));
    batch.delete(doc(db, 'friends', other, 'list', uid));
  });
  await deleteAll([...received, ...sent, ...blocked]);
}

async function erasePublications(uid) {
  await deleteAll((await Promise.all([
    findIn('public_decks', 'authorId', uid),
    findIn('public_decks', 'uid', uid), // the old site's field
    findIn('reviews', 'uid', uid),
    findIn('contactMessages', 'uid', uid),
    findIn('referralCodes', 'uid', uid),
  ])).flat());
}

async function eraseOwnDocuments(uid) {
  await deleteAll(await readAll(collection(db, 'users', uid, 'data')));
  await withTimeout(writeBatch(db).delete(doc(db, 'leaderboard', uid)).commit());
}

/** The invitation I followed, and those I gave (their rule waits for my documents to be gone). */
async function eraseReferrals(uid) {
  await withTimeout(writeBatch(db).delete(doc(db, 'referrals', uid)).commit());
  await deleteAll(await findIn('referrals', 'referrer', uid));
}

// ── This browser ────────────────────────────────────────────────────────────

/** A key made for another account of this browser (they end with a 28-character uid). */
const OTHER_ACCOUNT = /[A-Za-z0-9]{28}/;
/** The visitor's language on the home page: nobody's account. */
const VISITOR_PREFS = 'blokly-prefs-v3';

/** Forgets the account in this browser. Best effort: nothing here can fail the deletion. */
async function forgetThisBrowser(uid) {
  try {
    for (const key of Object.keys(localStorage)) {
      const shared = /^(blokly|todo)-/.test(key) && key !== VISITOR_PREFS && !OTHER_ACCOUNT.test(key);
      if (key.includes(uid) || shared) localStorage.removeItem(key);
    }
  } catch { /* storage refused */ }
  try { indexedDB.deleteDatabase(`blokly-notebooks-${uid}`); } catch { /* no IndexedDB */ }
  try {
    const registration = await navigator.serviceWorker?.getRegistration(import.meta.env.BASE_URL);
    await (await registration?.pushManager?.getSubscription())?.unsubscribe();
  } catch { /* no push here */ }
  try {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  } catch { /* another tab holds the offline copy: it goes with that tab's sign-out */ }
}

// ── All of it ───────────────────────────────────────────────────────────────

/**
 * Deletes the account. The caller has just confirmed who they are
 * (lib/reauth): the worker and Firebase Auth both ask for a recent sign-in.
 *
 * @param {import('firebase/auth').User} user
 * @param {(step: string) => void} onStep  called as each of DELETION_STEPS starts
 * @returns {Promise<void>} once resolved, the caller reloads the page
 * @throws {Error & { step: string, code: string }}  run it again to resume
 */
export async function deleteAccount(user, onStep) {
  const { uid } = user;
  let footprint;
  let current = null;
  const run = async (step, work) => { current = step; onStep(step); await work(); };
  setDeletionRunning(true);
  try {
    await run('check', async () => {
      if (navigator.onLine === false) throw Object.assign(new Error('offline'), { code: 'offline' });
      [footprint] = await Promise.all([readFootprint(uid), withTimeout(pingWorkerAccount(user))]);
    });
    markDeletionPending(uid);
    await run('files', () => deleteWorkerAccount(user));
    await run('live', () => eraseLive(uid, footprint));
    await run('messages', () => eraseMessages(user, footprint));
    await run('groups', () => eraseFromGroups(user, footprint));
    await run('contacts', () => eraseContacts(uid, footprint));
    await run('publications', () => erasePublications(uid));
    await run('data', async () => {
      await eraseOwnDocuments(uid);
      await eraseReferrals(uid);
    });
    await run('account', async () => {
      // Another device still open may have written something back meanwhile.
      await eraseOwnDocuments(uid);
      await removeAt(`presence/${uid}`);
      await deleteUser(user);
    });
  } catch (e) {
    setDeletionRunning(false);
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { step: current });
  }
  await signOut(auth).catch(() => {});
  await forgetThisBrowser(uid);
  markDeletionDone();
}
