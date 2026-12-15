/**
 * weekJars — last week's shared jars an account can still collect.
 * --------------------------------------------------------------------------
 * Asked once when the app opens (components/PodiumReward), so a jar is not
 * forgotten in a conversation nobody reopens before the next week is over.
 *
 * Which rooms? The focus log says it: a shared session keeps its `room`
 * (lib/focusBank). Only rooms where the account did its share of last week are
 * looked at, so most visits read nothing at all.
 */

import { get, ref } from '../firebase/database';
import { doc, getDoc } from '../firebase/firestore';
import { db, rtdb } from '../firebase/config';
import { isDuoRoom } from './duoRoom';
import { JAR_SHARE, OPEN_JAR, grovePath, groveWeek, jarKey, jarState, lastGroveWeek } from './groupGrove';

/** The rooms where `sessions` hold my share of the week `week`. */
function roomsOfWeek(sessions, week) {
  const mins = new Map();
  for (const s of Array.isArray(sessions) ? sessions : []) {
    const at = new Date(s?.at);
    if (!s?.room || Number.isNaN(at.getTime()) || groveWeek(at) !== week) continue;
    mins.set(s.room, (mins.get(s.room) || 0) + (Number(s.mins) || 0));
  }
  return [...mins].filter(([, n]) => n >= JAR_SHARE).map(([room]) => room);
}

/** Who fills a room's jar, and what the room is called. `memberIds` null: everyone. */
async function describeRoom(room, uid, entries) {
  if (room === OPEN_JAR) return { memberIds: null, name: '', open: true };
  if (isDuoRoom(room)) {
    const memberIds = Object.keys(entries);
    return { memberIds, name: entries[memberIds.find(id => id !== uid)]?.pseudo || '' };
  }
  const snap = await getDoc(doc(db, 'groups', room));
  if (!snap.exists()) return null; // the group is gone, its jar with it
  const { name = '', memberIds, members } = snap.data();
  return { memberIds: memberIds || Object.keys(members || {}), name };
}

/**
 * @returns {Promise<Array<{ key: string, room: string, name: string, open?: boolean, coins: number }>>}
 */
export async function pendingJars(user, sessions, now = new Date()) {
  if (!user?.uid || user.isGuest) return [];
  const week = lastGroveWeek(now);
  const rooms = roomsOfWeek(sessions, week);
  if (!rooms.length) return [];

  const reserve = await getDoc(doc(db, 'users', user.uid, 'data', 'reserve'));
  const claims = (reserve.exists() && reserve.data().groveClaims) || {};

  const jars = [];
  for (const room of rooms) {
    const key = jarKey(room, week);
    if (claims[key]) continue;
    try {
      const entries = (await get(ref(rtdb, grovePath(room)))).val() || {};
      const about = await describeRoom(room, user.uid, entries);
      if (!about) continue;
      const { last } = jarState(entries, about.memberIds, user.uid, now);
      if (last.earned) jars.push({ key, room, name: about.name, open: about.open, coins: last.total });
    } catch { /* this room cannot be read now: the others still can */ }
  }
  return jars;
}
