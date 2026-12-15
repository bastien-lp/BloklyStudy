/**
 * readMarkers — up to when each conversation has been read.
 * --------------------------------------------------------------------------
 * A message is unread when it was sent after its conversation's marker. The
 * markers are kept WITH THE ACCOUNT, so signing in again, or on another device,
 * finds them where they were:
 *
 *   users/{uid}/data/main
 *     lastReadPrivate.{convId}   ISO date, private conversations
 *     lastReadGroups.{groupId}   ISO date, groups (added on 2026-12-15)
 *
 * The groups' markers used to live in this browser's localStorage only, which
 * made every message of every group unread again after signing in somewhere
 * else. That local copy is still read and written: it is what older visits
 * left, and it answers when the account cannot be written to. The later of the
 * two counts.
 *
 * Two more rules keep a read message read:
 *   - a marker is never earlier than the last message it covers, even when its
 *     sender's clock runs ahead (markUpTo);
 *   - what arrives in an open conversation is read as it arrives
 *     (useReadWhileOpen), not only what was there when it was opened.
 */

import { useEffect, useRef } from 'react';
import { doc, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';

const localKey = (groupId, uid) => `blokly-lastread-${groupId}-${uid}`;
const readLocal = (groupId, uid) => {
  try { return localStorage.getItem(localKey(groupId, uid)) || ''; } catch { return ''; }
};
const writeLocal = (groupId, uid, at) => {
  try { localStorage.setItem(localKey(groupId, uid), at); } catch { /* the account's marker is enough */ }
};

/** ISO dates compare as text. */
const later = (a = '', b = '') => (a > b ? a : b);
/** The marker to write for a conversation read now, whose last message is `lastSentAt`. */
const markUpTo = (lastSentAt = '') => later(new Date().toISOString(), lastSentAt);

/** When a group was last read, '' if never. `main`: the account's main document. */
export const groupReadAt = (main, groupId, uid) => later(main?.lastReadGroups?.[groupId], readLocal(groupId, uid));

/**
 * Marks conversations as read, in one write.
 * @param {object} read  { groups?: { [groupId]: last message's date }, convs?: { [convId]: … } }
 */
export async function markRead(uid, { groups = {}, convs = {} }) {
  const fields = {};
  for (const [id, last] of Object.entries(groups)) {
    fields[`lastReadGroups.${id}`] = markUpTo(last);
    writeLocal(id, uid, fields[`lastReadGroups.${id}`]);
  }
  for (const [id, last] of Object.entries(convs)) fields[`lastReadPrivate.${id}`] = markUpTo(last);
  if (Object.keys(fields).length) await updateDoc(doc(db, 'users', uid, 'data', 'main'), fields);
}

/**
 * Brings the account's group markers up to date when the app opens: a marker
 * this browser alone knows is copied to the account, and a group without any
 * starts being counted from now, rather than from its very first message.
 */
export async function settleGroupMarkers(main, uid, groupIds) {
  const fields = {};
  for (const id of groupIds) {
    const known = groupReadAt(main, id, uid);
    const at = known || new Date().toISOString();
    if (!known) writeLocal(id, uid, at);
    if (at > (main?.lastReadGroups?.[id] || '')) fields[`lastReadGroups.${id}`] = at;
  }
  if (Object.keys(fields).length) await updateDoc(doc(db, 'users', uid, 'data', 'main'), fields);
}

/** Lets a burst of messages settle into one write. */
const SETTLE_MS = 1200;

/**
 * While a conversation is open and on screen, marks as read what the others
 * write in it. Leaving it marks what had just arrived.
 * @param messages  the conversation's messages, oldest first
 * @param myUid
 * @param mark      (lastSentAt) => void
 */
export function useReadWhileOpen(messages, myUid, mark) {
  const last = messages.findLast(m => m.uid !== myUid)?.sentAt || '';
  const pending = useRef('');
  const markRef = useRef(mark);
  useEffect(() => { markRef.current = mark; });

  useEffect(() => {
    if (!last) return undefined;
    pending.current = last;
    const settle = () => {
      if (!pending.current || document.visibilityState !== 'visible') return;
      const upTo = pending.current;
      pending.current = '';
      markRef.current(upTo);
    };
    const id = setTimeout(settle, SETTLE_MS);
    document.addEventListener('visibilitychange', settle);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', settle); };
  }, [last]);

  useEffect(() => () => {
    if (pending.current && document.visibilityState === 'visible') markRef.current(pending.current);
  }, []);
}
