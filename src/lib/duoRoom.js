/**
 * duoRoom — the live side of a private conversation between two friends.
 * --------------------------------------------------------------------------
 * A shared focus session, a live quiz and the weekly bamboo grove were built
 * for groups, around a room id that used to be a group id. A conversation
 * gets its own kind of room id, `duo-{convId}`, and the same modules
 * (lib/groupSession, lib/groupQuiz, lib/groupGrove) work with it unchanged:
 * only where it is stored differs.
 *
 * STORAGE (Realtime Database, additive): everything live of a conversation is
 * under one node, so one rule covers it — the two people, nobody else:
 *   privateRooms/{convId}/session/{current, participants}
 *   privateRooms/{convId}/quiz/{current, players}
 *   privateRooms/{convId}/grove/{uid}
 * `convId` is the conversation's own id ("uidA_uidB", sorted).
 */

import { convIdFor } from './privateMessages';

const PREFIX = 'duo-';

/** The room id of the conversation between two accounts. */
export const duoRoomId = (uidA, uidB) => `${PREFIX}${convIdFor(uidA, uidB)}`;

/** True for a private conversation's room id (false for a group's). */
export const isDuoRoom = roomId => typeof roomId === 'string' && roomId.startsWith(PREFIX);

/** Where one part of a conversation's room lives: 'session' | 'quiz' | 'grove'. */
export const duoPath = (roomId, part) => `privateRooms/${roomId.slice(PREFIX.length)}/${part}`;
