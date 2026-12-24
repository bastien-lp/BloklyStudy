/**
 * Reports — telling the administrator about a person, a message or a deck.
 * --------------------------------------------------------------------------
 * `reports/{reporterUid}_{targetType}_{contentId}` :
 *   { reporterUid, reporterPseudo, targetUid, targetPseudo,
 *     targetType: 'profile' | 'group' | 'dm' | 'deck', contentId, roomId,
 *     reason, comment, content, status: 'pending' | 'handled' | 'rejected',
 *     createdAt, closedAt? }
 *
 * `content` is a COPY taken as the report is sent, in case the original is
 * edited or deleted. firestore.rules compare it with the original, so it cannot
 * be made up; they also impose the id, so the same person cannot report the same
 * thing twice, and let nobody but the administrator read a report.
 *
 * `roomId` is the group or the private conversation of a message, '' otherwise.
 * Closed reports are erased after REPORT_RETENTION_MONTHS (legal/policy.js), by
 * the admin console (components/dev/ModerationTab), which also closes them.
 */

import { doc, getDoc, serverTimestamp, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';

export const REPORT_REASONS = ['harassment', 'inappropriate', 'spam', 'other'];
export const REPORT_COMMENT_MAX = 500;
const PSEUDO_MAX = 60;

/** What other people add to a message or a deck: no part of what is reported. */
const ADDED_TO_MESSAGE = ['reactions', 'votes', 'participants', 'mentions', 'readAt'];
const ADDED_TO_DECK = ['likes', 'importCount'];
const PROFILE_FIELDS = ['pseudo', 'bio', 'school', 'studies'];

const without = (data, keys) => Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k)));

/** Where the reported thing is stored. */
export function reportedRef({ targetType, targetUid, contentId, roomId }) {
  switch (targetType) {
    case 'group': return doc(db, 'groups', roomId, 'messages', contentId);
    case 'dm':    return doc(db, 'privateMessages', roomId, 'messages', contentId);
    case 'deck':  return doc(db, 'public_decks', contentId);
    default:      return doc(db, 'users', targetUid, 'data', 'main');
  }
}

/** The copy kept in the report, exactly as the rules check it. */
export function copyOf(targetType, data) {
  if (targetType === 'deck') return without(data, ADDED_TO_DECK);
  if (targetType !== 'profile') return without(data, ADDED_TO_MESSAGE);
  const profile = data.profile || {};
  return {
    ...Object.fromEntries(PROFILE_FIELDS.map(k => [k, profile[k] ?? ''])),
    photoURL: data.photoURL === undefined ? '' : data.photoURL,
  };
}

/**
 * Sends a report.
 * @param {import('firebase/auth').User} user
 * @param {{ targetType: string, targetUid: string, targetPseudo: string, contentId: string, roomId?: string }} target
 * @param {{ reason: string, comment?: string }} why
 * @throws {Error & { code: string }}  'gone' when the content no longer exists,
 *   'permission-denied' when this person already reported it
 */
export async function sendReport(user, target, { reason, comment = '' }) {
  const { targetType, targetUid, targetPseudo, contentId, roomId = '' } = target;
  const snap = await getDoc(reportedRef(target));
  if (!snap.exists()) throw Object.assign(new Error('gone'), { code: 'gone' });
  await setDoc(doc(db, 'reports', `${user.uid}_${targetType}_${contentId}`), {
    reporterUid: user.uid,
    reporterPseudo: String(user.displayName || '').slice(0, PSEUDO_MAX),
    targetUid,
    targetPseudo: String(targetPseudo || '').slice(0, PSEUDO_MAX),
    targetType, contentId, roomId, reason,
    comment: comment.trim().slice(0, REPORT_COMMENT_MAX),
    content: copyOf(targetType, snap.data()),
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}
