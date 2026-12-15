/**
 * "Who's online" — publishing my presence to the Realtime Database.
 * --------------------------------------------------------------------------
 * Read by lib/onlineNow, which says who counts as online.
 *
 * Shape:
 *   presence/{uid} : { uid, startedAt, at, until? }
 *     startedAt  when I arrived
 *     at         the last time the server heard from me, renewed every BEAT_MS
 *     until      the end of the focus timer I am running, if any
 * `at` and `until` came later. Should the database rules refuse them, the
 * entry goes back to the two fields of the original site, `startedAt` then
 * being the one renewed.
 *
 * Behaviour:
 *   - published while the app is open and the tab is visible, and again after
 *     every reconnection;
 *   - withdrawn after HIDDEN_GRACE_MS on a hidden tab, so a forgotten tab does
 *     not count as someone studying — EXCEPT while a focus timer runs (my own,
 *     or the group session I joined): a student who starts a timer and locks
 *     the phone is studying. A phone drops the connection then, which would
 *     remove the entry; so while a timer runs the entry is left in place, and
 *     `until` is what ends it;
 *   - otherwise the server removes the entry as soon as the connection drops;
 *   - TWO TABS OR DEVICES share the one entry: closing one used to take the
 *     other offline. The one still open sees the entry go and puts it back;
 *   - never published when the user turned off "show me online"
 *     (`profile.privacy.online === false`) — the caller simply doesn't start it.
 */

import { ref as dbRef, onValue, onDisconnect, set, update, remove, serverTimestamp } from '../firebase/database';
import { rtdb } from '../firebase/config';
import { runningTimer, subscribeDraft } from '../focus/focusSession';
import { subscribeGroupFocus } from '../focus/groupFocus';
import { isLive, sessionEndMs } from './groupSession';
import { BEAT_MS, isOnline } from './onlineNow';
import { clockOffset, serverNow, startServerClock } from './serverClock';

const HIDDEN_GRACE_MS = 5 * 60 * 1000;
/** A timer never keeps me online longer than this. */
const MAX_FOCUS_MS = 6 * 3_600_000;
/** Lets a refused or a crossing write settle before mine is put back. */
const PUT_BACK_MS = 1000;
/** The same end, read again, moves by a few milliseconds. */
const SAME_END_MS = 5000;

const presenceRef = uid => dbRef(rtdb, `presence/${uid}`);

/** Ends the presence published by this tab, if there is one. */
let stopCurrent = null;

/** Starts publishing my presence. Returns a stop function (which also withdraws it). */
export function startPresence(uid) {
  const myRef = presenceRef(uid);
  let stopped = false;
  let connected = false;
  let read = false;        // my entry was read once
  let mine = null;         // my entry, as it stands
  let myUntil = 0;         // the timer end this tab wrote in it
  let shown = false;       // whether this tab is the one (or one of those) publishing
  let refusals = 0;        // 1: the new fields are refused; 2: everything is
  let visible = document.visibilityState !== 'hidden';
  let groupSession = null; // the group session I joined
  let focusEnd = 0;        // when the running timer ends, 0 when none runs
  let hideTimer = null;
  let endTimer = null;
  let putBackTimer = null;

  startServerClock();

  /** When the timer I am running ends, in server time; 0 when none runs. */
  function readFocusEnd() {
    const now = serverNow();
    const solo = runningTimer();
    const ends = [
      solo ? solo.endAt + clockOffset() : 0,
      groupSession && Number.isFinite(groupSession.startedAt) && !groupSession.pausedAt && isLive(groupSession, now)
        ? sessionEndMs(groupSession) : 0,
    ];
    const end = Math.min(Math.max(...ends), now + MAX_FOCUS_MS);
    return end > now ? end : 0;
  }

  /** The end of a timer running on another device of mine. */
  const endElsewhere = () => {
    const until = Number(mine?.until) || 0;
    return until > serverNow() && until !== myUntil ? until : 0;
  };

  /** Brings my entry in line with what I am doing now. */
  function publish() {
    if (stopped || !connected || !read || refusals > 1) return;
    const plain = refusals > 0;
    if (!visible && !focusEnd) {
      if (!shown) return; // what is there belongs to another tab or device
      shown = false;
      onDisconnect(myRef).cancel().catch(() => {});
      if (!endElsewhere()) remove(myRef).catch(() => {});
      return;
    }
    shown = true;
    // Arm the server-side cleanup first, so a crash right after the write can
    // never leave a ghost behind. A running timer ends its entry by itself.
    const lasting = !plain && (focusEnd || endElsewhere());
    const cleanup = lasting ? onDisconnect(myRef).cancel() : onDisconnect(myRef).remove();
    cleanup.then(() => {
      if (stopped || !shown) return undefined; // withdrawn in the meantime
      return write(plain);
    }).catch(e => {
      if (!/permission/i.test(`${e?.code} ${e?.message}`)) return;
      refusals++;
      publish();
    });
  }

  function write(plain) {
    if (plain) return set(myRef, { uid, startedAt: Date.now() });
    const entry = {
      uid,
      startedAt: isOnline(mine, serverNow()) ? Number(mine.startedAt) || serverNow() : serverNow(),
      at: serverTimestamp(),
    };
    if (focusEnd > endElsewhere()) entry.until = focusEnd;
    else if (!endElsewhere()) entry.until = null;
    if ('until' in entry) myUntil = entry.until || 0;
    return update(myRef, entry);
  }

  const stopConnected = onValue(dbRef(rtdb, '.info/connected'), snap => {
    connected = snap.val() === true;
    if (connected) refusals = 0;
    publish();
  });

  const stopMine = onValue(myRef, snap => {
    const first = !read;
    read = true;
    mine = snap.val();
    if (first) { publish(); return; }
    if (mine) return;
    // Another tab or device of mine left and took the entry with it.
    clearTimeout(putBackTimer);
    putBackTimer = setTimeout(() => { if (!mine && shown) publish(); }, PUT_BACK_MS);
  }, () => { read = true; publish(); });

  const beat = setInterval(publish, BEAT_MS);

  function onVisibility() {
    clearTimeout(hideTimer);
    if (document.visibilityState === 'hidden') {
      // A running timer keeps me online: withdrawn only once it stops (below).
      hideTimer = setTimeout(() => { visible = false; publish(); }, HIDDEN_GRACE_MS);
    } else {
      visible = true;
      publish();
    }
  }
  document.addEventListener('visibilitychange', onVisibility);

  // A timer started, stopped or over. Both stores are rewritten every second
  // while one runs, so only a real change counts; its end is no event of its
  // own (the study page may be closed): look again then.
  function onFocusChange() {
    const end = readFocusEnd();
    if (Math.abs(end - focusEnd) < SAME_END_MS) return;
    focusEnd = end;
    clearTimeout(endTimer);
    if (end) endTimer = setTimeout(onFocusChange, end - serverNow() + 1000);
    publish();
  }
  const stopSolo = subscribeDraft(onFocusChange);
  const stopGroup = subscribeGroupFocus((membership, snapshot) => {
    groupSession = membership ? snapshot?.session ?? null : null;
    onFocusChange();
  });
  onFocusChange();

  function stop() {
    if (stopped) return;
    stopped = true;
    if (stopCurrent === stop) stopCurrent = null;
    stopConnected();
    stopMine();
    stopSolo();
    stopGroup();
    document.removeEventListener('visibilitychange', onVisibility);
    clearInterval(beat);
    clearTimeout(hideTimer);
    clearTimeout(endTimer);
    clearTimeout(putBackTimer);
    onDisconnect(myRef).cancel().catch(() => {});
    remove(myRef).catch(() => {});
  }
  stopCurrent = stop;
  return stop;
}

/** Withdraws my presence right away (call BEFORE signing out, while still authorised). */
export function clearPresence(uid) {
  stopCurrent?.();
  return remove(presenceRef(uid)).catch(() => {});
}
