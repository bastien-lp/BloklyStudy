/**
 * OpenSessions — focus sessions open to every student (Social → Messaging).
 * --------------------------------------------------------------------------
 * A group session needs a group. An open session does not: any signed-in
 * student can start one, it is listed here for everyone, and anyone can join
 * it — the same shared Pomodoro, countdown and pro-rata XP as in a group.
 *
 * Data: the Realtime Database root `openSessions/{hostUid}` (one room per
 * host), handled by lib/groupSession with the room id `open-{hostUid}`
 * (openRoomId). Joining uses the app-wide membership (focus/groupFocus), so
 * GroupSessionEngine keeps the time, the top-bar chrono shows it, and
 * lib/groupSessionBank credits it. There is no group and so no grove, but
 * every open session drops its minutes in one jar shared by everyone who
 * came (grove/SharedJar).
 *
 * The section:
 *   - my open session, when I am in one: the live bar (GroupSessionPanel),
 *     host controls included, and its two full-screen views. It is not ended
 *     or cancelled for everyone: it closes when its last participant leaves,
 *     and its host's role passes on when they go (lib/groupSession);
 *   - the other open sessions, gathering or running, with "Join";
 *   - "Start an open session" (the group creation modal's open variant);
 *   - the week's jar of the open sessions.
 * A guest (no account) sees the list's explanation but cannot start or join.
 * If the database refuses the read (its rules not published yet), the
 * section says the feature is not available yet and nothing else breaks.
 *
 * Props: { user, prefs }
 */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Globe, Plus, Users, CloudOff, Radio } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { isGuestSession } from '../../firebase/guest';
import {
  createSession, joinSession, startSession, pauseSession, resumeSession, skipPhase, clearSession,
  subscribeOpenSessions, openRoomId, isOpenRoom, phaseAt,
} from '../../lib/groupSession';
import { startServerClock, serverNow } from '../../lib/serverClock';
import { setMembership } from '../../focus/groupFocus';
import { useGroupSession, fmtLeft } from '../../focus/useGroupSession';
import { bankMyGroupSession } from '../../lib/groupSessionBank';
import { enterFullscreen, exitFullscreen } from '../../lib/fullscreen';
import { readSessionView, saveSessionView } from '../../lib/sessionView';
import { notify, reportSaveError } from '../../lib/notify';
import { GroupSessionBar, SessionFocusView, SessionFullscreen, NewSessionModal } from '../GroupSessionPanel';
import { OpenSessionsJar } from '../grove/SharedJar';
import styles from './OpenSessions.module.css';
import { AvatarFill } from '../UserAvatar';

/** Same colour rule as the conversations, so a student keeps their colour. */
const hueOf = uid => (String(uid || '').charCodeAt(0) * 47 || 0) % 360;

export default function OpenSessions({ user, prefs }) {
  const { t } = useTranslation();
  const guest = isGuestSession();
  const pseudo = user.displayName || user.email?.split('@')[0] || 'Anonyme';

  const [rooms, setRooms] = useState(null);       // null while loading
  const [blocked, setBlocked] = useState(false);  // the read was refused
  const [showNew, setShowNew] = useState(false);
  const [busyRoom, setBusyRoom] = useState(null); // the room being joined
  const [fullscreen, setFullscreen] = useState(false);
  const [view, setView] = useState(readSessionView);
  const fsEntered = useRef(false);

  // My joined session, kept app-wide by GroupSessionEngine; ticks twice a second.
  const g = useGroupSession(user.uid);
  const myRoomId = isOpenRoom(g.membership?.groupId) ? g.membership.groupId : null;
  const mine = myRoomId && g.session ? g : null;

  useEffect(() => {
    if (guest) return undefined;
    startServerClock();
    return subscribeOpenSessions(
      list => { setRooms(list); setBlocked(false); },
      () => setBlocked(true),
    );
  }, [guest]);

  // Closing the full-screen view (or the session going away) gives the
  // browser's full screen back.
  const overlay = fullscreen && !!mine;
  useEffect(() => {
    if (overlay || !fsEntered.current) return;
    fsEntered.current = false;
    exitFullscreen();
  }, [overlay]);

  function openFullscreen() {
    enterFullscreen();
    fsEntered.current = true;
    setFullscreen(true);
  }
  function switchView(next) {
    setView(next);
    saveSessionView(next);
  }

  /** Join a room. Time already earned in another session is banked first. */
  async function join(roomId, session) {
    if (guest || busyRoom) return;
    setBusyRoom(roomId);
    try {
      if (g.membership && g.membership.sessionId !== session.id) await bankMyGroupSession(user.uid, g.membership);
      await joinSession(roomId, user.uid, pseudo);
      if (g.membership?.sessionId !== session.id) {
        setMembership({ groupId: roomId, groupName: session.title || t('groups.openTitle'), sessionId: session.id });
      }
    } catch (e) {
      if (String(e?.code || e?.message || '').toLowerCase().includes('permission')) notify('groups.openUnavailable', 'error');
      else reportSaveError(e, 'Open sessions — join');
    }
    setBusyRoom(null);
  }

  /** Start my open session, then join it as its host. */
  async function create(cfg) {
    const roomId = openRoomId(user.uid);
    try {
      const res = await createSession(roomId, { uid: user.uid, pseudo, ...cfg });
      if (!res.ok) { notify('groups.openAlreadyLive', 'info'); setShowNew(false); return; }
      setShowNew(false);
      await join(roomId, res.session);
    } catch (e) {
      setShowNew(false);
      if (String(e?.code || e?.message || '').toLowerCase().includes('permission')) notify('groups.openUnavailable', 'error');
      else reportSaveError(e, 'Open sessions — create');
    }
  }

  // Host controls: one write each, the countdown is derived by every client.
  async function host(fn) {
    try { await fn(); } catch (e) { reportSaveError(e, 'Open sessions — control'); }
  }
  async function leave() {
    setFullscreen(false);
    try { await bankMyGroupSession(user.uid, g.membership); }
    catch (e) { reportSaveError(e, 'Open sessions — leave'); }
  }

  const others = (rooms || []).filter(r => r.roomId !== myRoomId);
  const canStart = !guest && !blocked && !myRoomId;

  return (
    <section className={styles.open} aria-labelledby="open-sessions-title">
      <header className={styles.head}>
        <span className={styles.headIcon} aria-hidden="true"><Globe size={20} /></span>
        <div className={styles.headText}>
          <h2 id="open-sessions-title" className={styles.title}>{t('groups.openTitle')}</h2>
          <p className={styles.sub}>{t('groups.openSub')}</p>
        </div>
        {canStart && (
          <button type="button" className={styles.start} onClick={() => setShowNew(true)} aria-label={t('groups.openStart')}>
            <Plus size={15} strokeWidth={2.6} aria-hidden="true" />
            <span className={styles.startLabel}>{t('groups.openStart')}</span>
          </button>
        )}
      </header>

      {/* My open session: the live bar, host controls included */}
      <AnimatePresence>
        {mine && (
          <div className={styles.mine}>
            <GroupSessionBar
              session={mine.session}
              participants={mine.participants}
              phase={mine.phase}
              round={mine.round}
              leftMs={mine.leftMs}
              remainingPct={mine.remainingPct}
              paused={mine.paused}
              joined
              openRoom
              isHost={mine.isHost}
              ringStyle={prefs?.ringStyle || 'default'}
              onJoin={() => {}}
              onLeave={leave}
              onStart={() => host(() => startSession(myRoomId))}
              onPause={() => host(() => pauseSession(myRoomId))}
              onResume={() => host(() => resumeSession(myRoomId, mine.session))}
              onSkip={() => host(() => skipPhase(myRoomId, mine.session))}
              onClose={() => host(() => clearSession(myRoomId))}
              onFullscreen={openFullscreen}
            />
          </div>
        )}
      </AnimatePresence>

      {guest ? (
        <p className={styles.note}>{t('groups.openGuest')}</p>
      ) : blocked ? (
        <p className={styles.note}><CloudOff size={15} aria-hidden="true" /> {t('groups.openUnavailable')}</p>
      ) : rooms === null ? (
        <p className={styles.note}>{t('common.loading')}</p>
      ) : others.length === 0 ? (
        !mine && <p className={styles.empty}>{t('groups.openEmpty')}</p>
      ) : (
        <ul className={styles.list}>
          {others.map(({ roomId, session, participants }) => {
            const p = phaseAt(session, serverNow());
            const paused = !!session.pausedAt && p.phase !== 'lobby';
            const people = Object.entries(participants);
            const meta = [
              session.subject,
              t('groups.openProgramme', { work: session.workMin, break: session.breakMin, rounds: session.rounds }),
              t('groups.sessionHostedBy', { pseudo: session.hostPseudo }),
            ].filter(Boolean).join(' · ');
            return (
              <li key={roomId} className={styles.room} data-phase={paused ? 'paused' : p.phase}>
                <span className={styles.clock}>
                  {p.phase === 'lobby' ? <Radio size={16} aria-hidden="true" /> : fmtLeft(p.leftMs)}
                </span>
                <span className={styles.roomText}>
                  <span className={styles.roomTitle}>{session.title || t('groups.openUntitled', { pseudo: session.hostPseudo })}</span>
                  <span className={styles.roomMeta}>{meta}</span>
                  <span className={styles.roomState}>
                    {p.phase === 'lobby' ? t('groups.sessionWaitingStart')
                      : paused ? t('groups.sessionPausedBy')
                      : p.phase === 'break' ? t('groups.nowBreak', { round: p.round, rounds: session.rounds })
                      : t('groups.nowRound', { round: p.round, rounds: session.rounds })}
                  </span>
                </span>
                <span className={styles.faces} title={people.map(([, x]) => x.pseudo).join(', ')}>
                  {people.slice(0, 3).map(([uid, x]) => (
                    <span key={uid} className={styles.face} style={{ '--h': hueOf(uid) }} aria-hidden="true">
                      <AvatarFill uid={uid} pseudo={x.pseudo} />
                    </span>
                  ))}
                  <span className={styles.count}><Users size={12} aria-hidden="true" /> {people.length}</span>
                </span>
                <button type="button" className={styles.join} disabled={!!busyRoom} onClick={() => join(roomId, session)}>
                  {t('groups.sessionJoin')}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {!guest && <OpenSessionsJar user={user} />}

      <AnimatePresence>
        {showNew && <NewSessionModal open onClose={() => setShowNew(false)} onCreate={create} />}
      </AnimatePresence>

      {overlay && view === 'focus' && (
        <SessionFocusView
          session={mine.session} participants={mine.participants} phase={mine.phase} round={mine.round}
          leftMs={mine.leftMs} phaseMs={mine.phaseMs} paused={mine.paused} isHost={mine.isHost}
          onStart={() => host(() => startSession(myRoomId))}
          onPause={() => host(() => pauseSession(myRoomId))}
          onResume={() => host(() => resumeSession(myRoomId, mine.session))}
          onExit={() => setFullscreen(false)} onSwitchView={() => switchView('classic')} />
      )}
      <AnimatePresence>
        {overlay && view === 'classic' && (
          <SessionFullscreen
            session={mine.session} participants={mine.participants} phase={mine.phase} round={mine.round}
            leftMs={mine.leftMs} remainingPct={mine.remainingPct} paused={mine.paused} isHost={mine.isHost}
            ringStyle={prefs?.ringStyle || 'default'} myFocusMs={mine.myFocusMs}
            onExit={() => setFullscreen(false)}
            onStart={() => host(() => startSession(myRoomId))}
            onPause={() => host(() => pauseSession(myRoomId))}
            onResume={() => host(() => resumeSession(myRoomId, mine.session))}
            onSkip={() => host(() => skipPhase(myRoomId, mine.session))}
            onSwitchView={() => switchView('focus')} />
        )}
      </AnimatePresence>
    </section>
  );
}
