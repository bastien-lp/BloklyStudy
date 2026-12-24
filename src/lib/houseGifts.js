/**
 * houseGifts — presents an administrator leaves at someone's house.
 * --------------------------------------------------------------------------
 * Sent from the developer console (DevPanel → Users, one house; → Cadeaux,
 * many houses at once), found in the garden of
 * the Réserve as a wrapped box (components/home/HouseGift) and paid when it is
 * opened, by the account itself.
 *
 * STORAGE (additive), in `users/{uid}/data/reserve`:
 *   gifts { [id]: { coins, note, at } }   waiting to be opened; an opened one
 *                                         is removed by the transaction that
 *                                         pays it, so it is paid once
 * The Firestore rules let an administrator write that document.
 */

import { deleteField, doc, increment, runTransaction, setDoc, writeBatch } from '../firebase/firestore';
import { db } from '../firebase/config';

/** Most coins one gift can hold. */
export const GIFT_MAX = 100_000;
const NOTE_MAX = 140;

const reserveRef = uid => doc(db, 'users', uid, 'data', 'reserve');

/** The gifts waiting in a reserve document, oldest first. */
export function readGifts(reserve = {}) {
  return Object.entries(reserve?.gifts || {})
    .map(([id, g]) => ({ id, coins: Math.max(0, Math.round(Number(g?.coins) || 0)), note: String(g?.note || ''), at: Number(g?.at) || 0 }))
    .filter(g => g.coins > 0)
    .sort((a, b) => a.at - b.at);
}

/** One gift, clamped: the shape every writer below stores. */
const giftOf = (coins, note, at) => ({ coins: Math.min(GIFT_MAX, Math.max(1, Math.round(coins))), note: String(note).trim().slice(0, NOTE_MAX), at });

/** Administrator: leaves a gift at `uid`'s house. */
export function sendHouseGift(uid, { coins, note = '' }) {
  const at = Date.now();
  return setDoc(reserveRef(uid), { gifts: { [`g${at}`]: giftOf(coins, note, at) } }, { merge: true });
}

/** Writes in one batch: below Firestore's 500, with room to spare. */
const BATCH = 450;

/**
 * Administrator: leaves the same gift at many houses, in batches. Each house
 * gets its own copy (same id, same fields as sendHouseGift).
 * @param {string[]} uids
 * @param {(done: number) => void} [onProgress]  houses written so far
 * @returns {Promise<number>} the houses written
 */
export async function sendHouseGiftToMany(uids, { coins, note = '' }, onProgress) {
  const at = Date.now();
  const gift = { [`g${at}`]: giftOf(coins, note, at) };
  let done = 0;
  for (let i = 0; i < uids.length; i += BATCH) {
    const batch = writeBatch(db);
    uids.slice(i, i + BATCH).forEach(uid => batch.set(reserveRef(uid), { gifts: gift }, { merge: true }));
    await batch.commit();
    done = Math.min(uids.length, i + BATCH);
    onProgress?.(done);
  }
  return done;
}

/** Opens one of my gifts. @returns {Promise<number>} the coins paid (0: already opened) */
export function openHouseGift(uid, giftId) {
  return runTransaction(db, async tx => {
    const snap = await tx.get(reserveRef(uid));
    const gift = readGifts(snap.exists() ? snap.data() : {}).find(g => g.id === giftId);
    if (!gift) return 0;
    tx.update(reserveRef(uid), { coins: increment(gift.coins), [`gifts.${giftId}`]: deleteField() });
    return gift.coins;
  });
}
