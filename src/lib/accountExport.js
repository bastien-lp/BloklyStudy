/**
 * "Download my data" — everything about one account, in one readable JSON file
 * (GDPR, articles 15 and 20).
 * --------------------------------------------------------------------------
 * Same footprint as the deletion (lib/accountFootprint), so what can be erased
 * can be read first; the list of stores is docs/data-inventory.md. The keys are
 * in English and stable, for another program; `about` explains the file in the
 * reader's language.
 *
 * ONLY MY DATA: what other people wrote or did is left out. Their reactions and
 * votes on my messages become counts, a group shows its name and my place in
 * it, not its members. Secrets that open something (the push keys of a device,
 * a group's join code) are left out too.
 *
 * A part that cannot be read does not cost the others: it is named in
 * `couldNotRead`, and the caller says so.
 */

import { get, ref as dbRef } from '../firebase/database';
import { db, rtdb } from '../firebase/config';
import { collection, query, where } from '../firebase/firestore';
import {
  findIn, readAll, readMyMessages, readOne, readSentRequests, withTimeout,
} from './accountFootprint';
import { exportWorkerAccount } from './accountWorker';
import { listNotebooks } from './notebookStore';
import { downloadFile } from './notebookExport';
import { OPEN_JAR } from './groupGrove';
import { dayKey } from './dayKeys';

/** Firestore dates as ISO text, at any depth. */
function plain(value) {
  if (typeof value?.toDate === 'function') return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
}
const withId = d => ({ id: d.id, ...plain(d.data()) });
const size = map => Object.keys(map || {}).length;

/** One of my messages, without what the others added to it. */
function myMessage({ ref, data }) {
  const { reactions, votes, participants, ...mine } = data;
  return {
    id: ref.id, ...plain(mine),
    ...(size(reactions) ? { reactionCount: size(reactions) } : {}),
    ...(size(votes) ? { voteCount: size(votes) } : {}),
    ...(size(participants) ? { participantCount: size(participants) } : {}),
  };
}

/** Messages grouped by the conversation they are in: [{ [label]: room, messages }]. */
function byRoom(messages, label) {
  const rooms = new Map();
  for (const m of messages) rooms.set(m.room, [...(rooms.get(m.room) || []), myMessage(m)]);
  return [...rooms].map(([room, list]) => ({
    [label]: room,
    messages: list.sort((a, b) => String(a.sentAt).localeCompare(String(b.sentAt))),
  }));
}

/** What the Realtime Database holds under my uid, in the rooms I belong to. */
async function readLive(uid, groupIds) {
  const read = async path => (await withTimeout(get(dbRef(rtdb, path)))).val();
  const paths = [
    `presence/${uid}`, `openSessions/${uid}`, `groupGroves/${OPEN_JAR}/${uid}`,
    ...groupIds.flatMap(id => [
      `groupGroves/${id}/${uid}`, `groupSessions/${id}/participants/${uid}`, `groupQuiz/${id}/players/${uid}`,
    ]),
  ];
  const found = await Promise.all(paths.map(async path => [path, await read(path)]));
  return Object.fromEntries(found.filter(([, value]) => value !== null));
}

/** What this browser remembers for this account. */
function readBrowser(uid) {
  const out = {};
  for (const key of Object.keys(localStorage)) {
    const otherAccount = /[A-Za-z0-9]{28}/.test(key) && !key.includes(uid);
    if (!/^(blokly|todo)-/.test(key) || otherAccount) continue;
    const raw = localStorage.getItem(key);
    try { out[key] = JSON.parse(raw); } catch { out[key] = raw; }
  }
  return out;
}

/**
 * Builds the export.
 * @param {import('firebase/auth').User} user
 * @param {(key: string, params?: object) => string} t
 * @returns {Promise<object>} the file's content; `couldNotRead` names what is missing
 */
export async function buildAccountExport(user, t) {
  const { uid } = user;
  const couldNotRead = [];
  const part = async (name, read) => {
    try { return await read(); } catch (e) {
      console.error(`[export] ${name}`, e);
      couldNotRead.push(name);
      return null;
    }
  };
  const list = (name, target) => part(name, async () => (await readAll(target)).map(withId));
  const found = (name, top, field) => part(name, async () => (await findIn(top, field, uid)).map(withId));

  const groups = await part('groups', async () =>
    (await readAll(query(collection(db, 'groups'), where('memberIds', 'array-contains', uid)))).map(d => {
      const g = d.data();
      return {
        id: d.id, name: g.name, description: g.desc || '', createdByMe: g.createdBy === uid,
        joinedAt: g.members?.[uid]?.joinedAt || null, myNameThere: g.members?.[uid]?.pseudo || '',
      };
    }));

  const [
    documents, ranking, messages, friends, received, sent, blocked, decks, reviews, contact, codes,
    followed, invited, live, worker, notebooks,
  ] = await Promise.all([
    part('documents', async () => Object.fromEntries(
      (await readAll(collection(db, 'users', uid, 'data'))).map(d => [d.id, plain(d.data())]))),
    part('ranking', async () => plain(await readOne('leaderboard', uid))),
    part('messagesSent', () => readMyMessages(uid)),
    list('friends', collection(db, 'friends', uid, 'list')),
    list('friendRequestsReceived', collection(db, 'friendRequests', uid, 'requests')),
    part('friendRequestsSent', async () => (await readSentRequests(uid)).map(withId)),
    list('blockedPeople', collection(db, 'blocks', uid, 'users')),
    found('publicDecks', 'public_decks', 'authorId'),
    found('reviews', 'reviews', 'uid'),
    found('contactMessages', 'contactMessages', 'uid'),
    found('invitationCodes', 'referralCodes', 'uid'),
    part('invitationFollowed', async () => plain(await readOne('referrals', uid))),
    found('invitationsGiven', 'referrals', 'referrer'),
    part('live', () => readLive(uid, (groups || []).map(g => g.id))),
    part('worker', () => exportWorkerAccount(user)),
    part('notebooks', () => listNotebooks(uid)),
  ]);

  return {
    about: {
      service: 'Blokly Study', exportedAt: new Date().toISOString(),
      explanation: t('account.exportAbout'),
      files: t('account.exportFiles'),
      othersData: t('account.exportOthers'),
    },
    couldNotRead,
    account: {
      uid, email: user.email, emailVerified: user.emailVerified, name: user.displayName, photoURL: user.photoURL,
      signInWith: (user.providerData || []).map(p => p.providerId),
      createdAt: user.metadata?.creationTime || null, lastSignInAt: user.metadata?.lastSignInTime || null,
    },
    documents, ranking,
    social: {
      friends, friendRequestsReceived: received, friendRequestsSent: sent, blockedPeople: blocked, groups,
    },
    messagesSent: messages && {
      inGroups: byRoom(messages.filter(m => m.kind === 'group'), 'groupId'),
      inPrivate: byRoom(messages.filter(m => m.kind === 'private'), 'conversationId'),
    },
    published: { publicDecks: decks, reviews, contactMessages: contact },
    invitations: { codes, followed, given: invited },
    live,
    documentsLibraryAndNotifications: worker,
    thisBrowser: { storage: readBrowser(uid), notebooks },
  };
}

/** Builds the export and saves it as a file. Resolves to the parts that could not be read. */
export async function downloadAccountData(user, t) {
  const data = await buildAccountExport(user, t);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadFile(blob, `blokly-${t('account.exportFileName')}-${dayKey(new Date())}.json`);
  return data.couldNotRead;
}
