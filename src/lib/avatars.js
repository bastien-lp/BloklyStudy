/**
 * avatars — ONE answer to "what is this student's photo?", everywhere.
 * --------------------------------------------------------------------------
 * WHAT WAS WRONG: the photo lived in four places that drifted apart —
 *   - `users/{uid}/data/main.photoURL`, the real one;
 *   - a copy in each group's member entry and in each friend's list, written
 *     when joining or when the photo changed (lib/profilePhoto), so an old
 *     group or a friend added before the change kept the old face;
 *   - `leaderboard/{uid}.photoURL`, a LINK only (a Google picture), never
 *     removed when an uploaded photo replaced it — the ranking kept showing
 *     the old Google face, or nothing;
 *   - and many lists (chat messages, sessions, open sessions) showed no
 *     photo at all, only an initial.
 *
 * NOW every avatar of another student goes through useAvatar(uid, hint): the
 * copy at hand (`hint`) is shown at once, then the account's own answer
 * replaces it, the same for every screen. The answer comes from, in order:
 *   1. this session's cache (one read per account and per session);
 *   2. the account's small public card, `users/{uid}/data/profile`
 *      ({ photoURL, pseudo, cardAt } — an existing document, readable by any
 *      signed-in account and written by its owner only, additive fields);
 *   3. for an account that has not opened the app since the card exists, its
 *      main document (`main.photoURL`), read once.
 * Each account publishes its own card when the app opens and when the photo
 * changes (publishCard), with the photo the owner sees themself
 * (profilePhoto.resolveOwnPhoto), so everybody sees the same face.
 *
 * A photo that fails to load (an expired Google link) is remembered and the
 * initial is shown instead, without retrying it on every render.
 */

import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';

/** uid → { photo: string|null, pseudo: string } once known for this session. */
const cache = new Map();
/** uid → Promise, so one account is never read twice at the same time. */
const inflight = new Map();
/** Photo URLs that failed to load in this session. */
const broken = new Set();
const subs = new Set();
/** What this device last published, so an unchanged card is not read again. */
let lastPublished = '';

const emit = uid => subs.forEach(cb => cb(uid));

/** The same colour for a student everywhere: from the first character of the uid. */
export const avatarHue = uid => (String(uid || '').charCodeAt(0) * 47 || 0) % 360;

/** A photo value worth showing (a link or a data URL), else null. */
function usable(photo) {
  const value = typeof photo === 'string' ? photo.trim() : '';
  if (!value || broken.has(value)) return null;
  return /^(https?:|data:image\/)/i.test(value) ? value : null;
}

/** Puts a known answer in the cache (my own photo, a profile just read in full). */
export function primeAvatar(uid, photo, pseudo = '') {
  if (!uid) return;
  const before = cache.get(uid);
  const next = { photo: usable(photo), pseudo: pseudo || before?.pseudo || '' };
  if (before && before.photo === next.photo && before.pseudo === next.pseudo) return;
  cache.set(uid, next);
  emit(uid);
}

/** Reads the account's answer (card, else main), once per session. */
function load(uid) {
  if (!uid || cache.has(uid)) return Promise.resolve(cache.get(uid));
  if (inflight.has(uid)) return inflight.get(uid);
  const job = (async () => {
    try {
      const card = await getDoc(doc(db, 'users', uid, 'data', 'profile'));
      const data = card.exists() ? card.data() : null;
      if (data && 'photoURL' in data) {
        primeAvatar(uid, data.photoURL, data.pseudo);
        return cache.get(uid);
      }
      const main = await getDoc(doc(db, 'users', uid, 'data', 'main'));
      const d = main.exists() ? main.data() : {};
      primeAvatar(uid, d.photoURL || null, d.profile?.pseudo || '');
    } catch {
      // Unreadable (offline, a deleted account): the hint keeps showing.
    } finally {
      inflight.delete(uid);
    }
    return cache.get(uid);
  })();
  inflight.set(uid, job);
  return job;
}

/** The cached answer for `uid` (undefined until read), loaded once and kept live. */
function useCard(uid) {
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!uid) return undefined;
    const off = (() => {
      const cb = changed => { if (changed === uid) setVersion(v => v + 1); };
      subs.add(cb);
      return () => subs.delete(cb);
    })();
    load(uid);
    return off;
  }, [uid]);
  return uid ? cache.get(uid) : undefined;
}

/**
 * The photo to show for `uid`: the account's own once known, `hint` until
 * then (the copy the caller already has), or null for the initial.
 */
export function useAvatar(uid, hint = null) {
  const known = useCard(uid);
  return known ? known.photo : usable(hint);
}

/**
 * The name on `uid`'s public card (the same read as its photo), `hint`
 * until it is known, '' when the account has none.
 */
export function useCardName(uid, hint = '') {
  const known = useCard(uid);
  return known?.pseudo || hint || '';
}

/** A photo failed to load: show the initial from now on. */
export function markBroken(photo, uid) {
  if (!photo || broken.has(photo)) return;
  broken.add(photo);
  if (uid && cache.get(uid)?.photo === photo) cache.set(uid, { ...cache.get(uid), photo: null });
  emit(uid);
}

/**
 * Publishes my public card when it differs from what is stored (read once):
 * called when the app opens and whenever my photo or name changes.
 * Never throws: the app works the same without it.
 */
export async function publishCard(uid, photo, pseudo = '') {
  if (!uid) return;
  const value = { photoURL: usable(photo) || null, pseudo: String(pseudo || '').trim().slice(0, 40) };
  primeAvatar(uid, value.photoURL, value.pseudo);
  const key = `${uid}|${value.photoURL}|${value.pseudo}`;
  if (key === lastPublished) return;
  lastPublished = key;
  try {
    const ref = doc(db, 'users', uid, 'data', 'profile');
    const snap = await getDoc(ref);
    const stored = snap.exists() ? snap.data() : {};
    if ('photoURL' in stored && stored.photoURL === value.photoURL && (stored.pseudo || '') === value.pseudo) return;
    await setDoc(ref, { ...value, cardAt: new Date().toISOString() }, { merge: true });
  } catch { /* offline or refused: the main document still answers */ }
}
