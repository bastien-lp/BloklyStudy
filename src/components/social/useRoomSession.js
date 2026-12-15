/**
 * useRoomSession — the shared focus session of one room, ready to draw.
 * --------------------------------------------------------------------------
 * Watches the room's session (lib/groupSession), joins and leaves it, runs the
 * host's controls and the full-screen view. Used by the private
 * conversations; RoomSession.jsx draws what it returns.
 *
 * `onCreated(session, cfg)` and `onEnded(session)` let the conversation post
 * its card. Every failure is reported; a refusal by the database rules says
 * that the sessions are not available yet.
 *
 * @param {object} o  { roomId, roomName, user, pseudo, onCreated, onEnded }
 */

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import {
  clearSession, createSession, endSession, joinSession, pauseSession, phaseAt, resumeSession, sessionEndMs,
  skipPhase, startSession, subscribeParticipants, subscribeSession,
} from '../../lib/groupSession';
import { bankMyGroupSession } from '../../lib/groupSessionBank';
import { serverNow, startServerClock } from '../../lib/serverClock';
import { readSessionView, saveSessionView } from '../../lib/sessionView';
import { enterFullscreen, exitFullscreen } from '../../lib/fullscreen';
import { notify, reportSaveError } from '../../lib/notify';
import { setMembership } from '../../focus/groupFocus';
import { fmtLeft, useGroupSession } from '../../focus/useGroupSession';

/** A finished session stays on screen this long, then makes way. */
const DONE_SHOWN_MS = 5 * 60_000;

const refused = e => /permission/i.test(String(e?.code || e?.message || ''));

export function useRoomSession({ roomId, roomName, user, pseudo, onCreated, onEnded }) {
  const { t } = useTranslation();
  const [session, setSession] = useState(null);
  const [participants, setParticipants] = useState({});
  const [asking, setAsking] = useState(false);       // the "new session" window
  const [fullscreen, setFullscreen] = useState(false);
  const [view, setView] = useState(readSessionView);
  const fsEntered = useRef(false);
  // My membership, kept app-wide; this hook also ticks twice a second.
  const { membership, myFocusMs } = useGroupSession(user.uid);

  useEffect(() => {
    startServerClock();
    const offSession = subscribeSession(roomId, setSession);
    const offPeople = subscribeParticipants(roomId, setParticipants);
    return () => { offSession(); offPeople(); };
  }, [roomId]);

  const phase = phaseAt(session, serverNow());
  const joined = !!session && membership?.sessionId === session.id;
  const visible = !!session && (phase.phase !== 'done' || serverNow() - sessionEndMs(session) < DONE_SHOWN_MS);
  const running = visible && phase.phase !== 'done';
  const paused = !!session?.pausedAt;
  // 'none' | 'lobby' | 'work' | 'break' | 'paused'
  const state = !running ? 'none' : paused && phase.phase !== 'lobby' ? 'paused' : phase.phase;

  const overlay = fullscreen && joined;
  useEffect(() => {
    if (overlay || !fsEntered.current) return;
    fsEntered.current = false;
    exitFullscreen();
  }, [overlay]);

  /** Runs one action on the session, and says what went wrong. */
  async function run(action) {
    try { return await action(); } catch (e) {
      if (refused(e)) notify('groups.duoUnavailable', 'error');
      else reportSaveError(e, 'Room session');
      return undefined;
    }
  }

  async function enter(target) {
    if (!target) return;
    // Time already earned in another session is banked first.
    if (membership && membership.sessionId !== target.id) await bankMyGroupSession(user.uid, membership);
    await joinSession(roomId, user.uid, pseudo);
    if (membership?.sessionId !== target.id) {
      setMembership({ groupId: roomId, groupName: roomName, sessionId: target.id });
    }
  }

  const open = () => {
    enterFullscreen();
    fsEntered.current = true;
    setFullscreen(true);
  };

  const people = t('groups.sessionInFocus', { count: Object.keys(participants).length });
  const detail = state === 'none' ? ''
    : state === 'lobby' ? `${t('groups.sessionWaitingStart')} · ${people}`
    : `${t(state === 'paused' ? 'groups.sessionPausedBy' : state === 'break' ? 'groups.sessionPhaseBreak' : 'groups.sessionPhaseWork')} · ${fmtLeft(phase.leftMs)} · ${people}`;

  return {
    session, participants, phase, state, detail, joined, visible, running, paused, overlay, view, asking, myFocusMs,
    isHost: !!session && session.hostUid === user.uid,
    ask: () => setAsking(true),
    closeAsk: () => setAsking(false),
    create: cfg => run(async () => {
      const res = await createSession(roomId, { uid: user.uid, pseudo, ...cfg });
      setAsking(false);
      if (!res.ok) { notify('groups.sessionAlreadyLive', 'info'); return; }
      await enter(res.session);
      await onCreated?.(res.session, cfg);
    }),
    join: () => run(() => enter(session)),
    leave: () => { setFullscreen(false); return run(() => bankMyGroupSession(user.uid, membership)); },
    start: () => run(() => startSession(roomId)),
    pause: () => run(() => pauseSession(roomId)),
    resume: () => run(() => resumeSession(roomId, session)),
    skip: () => run(() => skipPhase(roomId, session)),
    close: () => run(() => clearSession(roomId)),
    end: () => run(async () => {
      if (!window.confirm(t('groups.sessionEndConfirm'))) return;
      await endSession(roomId);
      await onEnded?.(session);
    }),
    openFullscreen: open,
    closeFullscreen: () => setFullscreen(false),
    switchView: next => { setView(next); saveSessionView(next); },
    /** What the session button does now: start one, join it, or show it full screen. */
    act: () => {
      if (state === 'none') setAsking(true);
      else if (joined) open();
      else run(() => enter(session));
    },
  };
}
