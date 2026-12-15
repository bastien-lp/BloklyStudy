/**
 * PageStudy — Focus timer (free duration + Pomodoro)
 * --------------------------------------------------------------------------
 * A study timer that awards XP and feeds the gamified "reserve". Three modes:
 * free duration, Pomodoro 25/5, Pomodoro 50/10. Ambient sounds and a full
 * screen focus view (FocusFullscreen) are available.
 *
 * Layout: one stage card — the dial, and beside it (below it on phones) the
 * mode, the length, the start buttons and the session's numbers — then the
 * ambient sound and the recent sessions side by side (STUDY_CSS).
 *
 * The dial's corners hold full screen (FocusFullscreen) and picture in
 * picture (focus/useTimerPip): the same timer in a small window that floats
 * above other windows and apps, with play / pause.
 *
 * The countdown follows the wall clock: each tick moves by the whole seconds
 * really gone by, so it keeps its pace in a background tab, whose timers the
 * browser may slow down to one call a minute.
 *
 * A running session is mirrored to the shared `src/focus/focusSession` store
 * every second, so it survives leaving the (lazily-loaded) study tab: on return
 * the timer reconstructs from the wall clock and keeps counting, and AppPage
 * shows a floating chrono meanwhile. A session that finished while the user was
 * away is banked on the next mount.
 *
 * Firestore writes on a completed/paused session (>= 1 min):
 *   users/{uid}/data/main     : xp, todayMins, todaySess, totalFocusHours, leaves
 *   users/{uid}/data/reserve  : studyTime[subjId], streak, energy, lastStudyDay
 *
 * XP rule: 10 XP per full minute focused.
 *
 * Starting is choosing the subject: while stopped, the timer card shows one
 * start button per subject (SubjectStartPicker), the suggested one first —
 * the subject being resumed, else today's planned block, else the last one.
 *
 * Props: { user, prefs }
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { getDraft, setDraft, liveElapsed, runningTimer } from '../focus/focusSession';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError } from '../lib/notify';
import { bankFocusSession, computeXP } from '../lib/focusBank';
import { playChime } from '../lib/chime';
import { Ring } from '../components/Ring';
import { AMBIENCES, NEEDS_HEADPHONES, createAmbience } from '../lib/ambience';
import {
  VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain, Headphones, Play, Pause,
  RotateCcw, Maximize2, Zap, Check, Target, SlidersHorizontal, Volume1, History, AudioLines, PictureInPicture2,
} from 'lucide-react';
import { PAGE_MAX_W, SPACE, RADIUS } from '../components/ui/scale';
import { Card, Section } from '../components/ui';
import FocusFullscreen from '../components/FocusFullscreen';
import { enterFullscreen, exitFullscreen } from '../lib/fullscreen';
import { useTimerPip } from '../focus/useTimerPip';
import { formatClock } from '../lib/duration';
import { inkOn } from '../lib/contrast';
import { plannerDateStr } from '../lib/autoPlan';

/** Maps an ambience's `icon` name to its lucide component. */
const AMBIENCE_ICONS = { VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain };

// ── Pure helpers ────────────────────────────────────────────────────────────

/**
 * Reconstruct a running session from the shared store (if any), advancing its
 * elapsed by the wall-clock time since the last mirror so the timer resumes
 * where it truly is — even after the study tab was unmounted. Returns the
 * resumed engine values, or null when there is nothing to resume.
 * `timeLeft <= 0` means the session finished while the user was away.
 */
function computeResumed() {
  const d = getDraft();
  if (!d || !d.running) return null;
  const elapsed = liveElapsed(d);
  return { ...d, elapsed, timeLeft: d.totalTime - elapsed };
}

/** Decimal hour (e.g. 9.5) → "9h30". */
function fmtHour(h) {
  const hh = Math.floor(h);
  const mm = String(Math.round((h % 1) * 60)).padStart(2, '0');
  return `${hh}h${mm !== '00' ? mm : ''}`;
}

/** A planning block's ISO date (mirrors PageProgress' blockDateStr). */
function blockDateStr(b) {
  if (b.dateStr) return b.dateStr;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay() + 1 + (b.weekOffset || 0) * 7 + (b.day || 0));
  return d.toISOString().slice(0, 10);
}

/**
 * Planning blocks that are still to-do, of type "rev", tied to `subjId` and
 * scheduled for today — the candidates to offer marking as done after a focus
 * session on that subject.
 */
function pendingBlocksForToday(blocks, subjId, todayStr) {
  if (!subjId) return [];
  return blocks.filter(b =>
    b.type === 'rev' &&
    b.status !== 'done' &&
    String(b.subj) === String(subjId) &&
    blockDateStr(b) === todayStr
  );
}

/**
 * The subject offered first on the start buttons, as { id, plannedAt?, plannedNow? }:
 *   1. the one being resumed (paused mid-period),
 *   2. else the revision block planned right now — or next — today,
 *   3. else the subject of the last session,
 *   4. else the current selection.
 */
function suggestSubject({ subjects, blocks, sessions, subjId, resuming, now }) {
  const exists = id => subjects.some(s => String(s.id) === String(id));
  if (resuming && exists(subjId)) return { id: String(subjId) };
  const hourNow = now.getHours() + now.getMinutes() / 60;
  const planned = blocks
    .filter(b => b.type === 'rev' && b.status !== 'done' && exists(b.subj)
      && blockDateStr(b) === plannerDateStr(now) && hourNow < (b.hour || 0) + (b.dur || 0))
    .sort((a, b) => (a.hour || 0) - (b.hour || 0))[0];
  if (planned) return { id: String(planned.subj), plannedAt: planned.hour || 0, plannedNow: hourNow >= (planned.hour || 0) };
  const last = [...sessions].reverse().find(s => exists(s.subjId));
  return { id: String(last ? last.subjId : subjId) };
}

/** Days until a subject's exam, when it is within a week (else null). */
function examSoon(subject) {
  if (!subject.date) return null;
  const dl = Math.ceil((new Date(subject.date) - new Date()) / 86400000);
  return dl >= 0 && dl <= 7 ? dl : null;
}

/**
 * Starting the timer IS picking the subject: one button per subject, and a tap
 * selects it and starts. The suggested subject (suggestSubject) is the big
 * button; the others sit below it.
 */
function SubjectStartPicker({ subjects, suggestion, resuming, onStart, onReset }) {
  const { t } = useTranslation();
  const first = subjects.find(s => String(s.id) === suggestion.id) || subjects[0];
  const others = subjects.filter(s => s !== first);
  const ink = inkOn(first.color);
  const note = suggestion.plannedNow ? t('study.plannedNow')
    : suggestion.plannedAt != null ? t('study.plannedAt', { time: fmtHour(suggestion.plannedAt) }) : null;
  const firstSoon = examSoon(first);

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '.6rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.12em' }}>
          {resuming ? t('study.resumeOn') : t('study.startOn')}
        </span>
        <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }} onClick={onReset}
          title={t('study.resetTimer')} aria-label={t('study.resetTimer')}
          style={{ width: 30, height: 30, borderRadius: 10, border: '1px solid var(--border)',
            background: 'var(--bg-card-hover)', color: 'var(--text-muted)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <RotateCcw size={14} strokeWidth={2.2} />
        </motion.button>
      </div>

      <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .97 }} onClick={() => onStart(first.id)}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '12px 14px', borderRadius: 14,
          border: 'none', background: `linear-gradient(135deg,${first.color},${first.color}cc)`, color: ink,
          fontSize: '.9rem', fontWeight: 800, cursor: 'pointer', textAlign: 'left',
          boxShadow: `0 4px 20px ${first.color}35` }}>
        <Play size={16} strokeWidth={0} fill="currentColor" style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{first.name}</span>
        {note && <span style={{ fontSize: '.64rem', fontWeight: 700, opacity: .85, whiteSpace: 'nowrap' }}>{note}</span>}
        {firstSoon !== null && (
          <span style={{ fontSize: '.6rem', fontWeight: 800, padding: '1px 6px', borderRadius: 8,
            background: 'rgba(0,0,0,.16)', whiteSpace: 'nowrap' }}>
            {t('study.daysLeft', { count: firstSoon })}
          </span>
        )}
      </motion.button>

      {others.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {others.map(s => {
            const soon = examSoon(s);
            return (
              <motion.button key={s.id} whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={() => onStart(s.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', padding: '6px 10px', borderRadius: 10,
                  border: `1px solid ${s.color}40`, background: `${s.color}12`, color: 'var(--text-primary)',
                  fontSize: '.74rem', fontWeight: 600, cursor: 'pointer' }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                {soon !== null && (
                  <span style={{ fontSize: '.58rem', padding: '1px 6px', borderRadius: 8,
                    background: 'rgba(231,76,60,.12)', color: '#ff6b6b', fontWeight: 700 }}>
                    {t('study.daysLeft', { count: soon })}
                  </span>
                )}
                <Play size={10} strokeWidth={0} fill="currentColor" style={{ flexShrink: 0, opacity: .5 }} />
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Length in seconds of the period the timer should run, from the mode and — for
 * Pomodoro — the current phase.
 *
 * THE one place this is computed. It used to be worked out twice: the engine
 * took the phase into account, the "configuration changed" effect did not. So
 * when a 25-minute work phase ended and flipped to the break, the effect never
 * recomputed the length (the phase was not even in its dependencies) and the
 * timer was left sitting at zero seconds — see the re-arm in beginInterval.
 */
function periodSeconds({ mode, pomoPhase, duration, customDur }) {
  if (mode === 'pomodoro')   return pomoPhase === 'work' ? 25 * 60 : 5 * 60;
  if (mode === 'pomodoro50') return pomoPhase === 'work' ? 50 * 60 : 10 * 60;
  return (duration === 'custom' ? customDur : duration) * 60;
}

/** Whether a mode runs in work/break phases. */
function isPomodoro(mode) {
  return mode === 'pomodoro' || mode === 'pomodoro50';
}

// Mode and option definitions. Labels are i18n keys, resolved at render time.
const MODES = [
  { id: 'custom',      labelKey: 'study.modeCustom' },
  { id: 'pomodoro',    labelKey: 'study.modePomodoro' },
  { id: 'pomodoro50',  labelKey: 'study.modePomodoro50' },
];
const DURATIONS = [25, 45, 60, 90, 120];

// ── Layout & shared styles ───────────────────────────────────────────────────

/**
 * Page layout. Wide: the dial beside its controls, then sound and history side
 * by side — as plain sections on the page, not more cards. Phones: everything
 * in one column, the dial centred on top.
 */
const STUDY_CSS = `
  .study-stage { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr);
    gap: 44px; align-items: center; }
  .study-dial { position: relative; justify-self: center; }
  .study-side { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
  .study-lower { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 40px; align-items: start; margin-top: 32px; padding: 0 6px; }
  @media (max-width: 760px) {
    .study-stage { grid-template-columns: minmax(0, 1fr); gap: 24px; }
    .study-lower { grid-template-columns: minmax(0, 1fr); gap: 32px; margin-top: 28px; }
  }
`;

/** Round icon button base (play/pause, reset, full screen). */
const ROUND = { border: 'none', borderRadius: '50%', cursor: 'pointer', flexShrink: 0,
  display: 'flex', alignItems: 'center', justifyContent: 'center' };

/** A duration chip: tinted when picked, no border either way. */
const chip = active => ({
  minWidth: 46, padding: '7px 10px', borderRadius: RADIUS.pill, border: 'none', cursor: 'pointer',
  fontSize: '.75rem', fontWeight: active ? 700 : 500, transition: 'background .15s, color .15s',
  background: active ? 'var(--accent-subtle)' : 'var(--bg-card-hover)',
  color: active ? 'var(--accent)' : 'var(--text-muted)',
});

/** One figure of the session (label above, value below). */
function Stat({ label, children }) {
  return (
    <div>
      <div style={{ fontSize: '.58rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: 3 }}>
        {label}
      </div>
      <div style={{ fontSize: '.92rem', color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{children}</div>
    </div>
  );
}
// ── Animated number (counts up to its target) ────────────────────────────────
function Ticker({ value, color = 'var(--xp-color)' }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const rafRef = useRef(null);
  useEffect(() => {
    if (value === prevRef.current) return;
    const start = prevRef.current, end = value;
    const startTime = performance.now();
    const duration = 600;
    function step(now) {
      const t = Math.min((now - startTime) / duration, 1);
      setDisplay(Math.round(start + (end - start) * t));
      if (t < 1) rafRef.current = requestAnimationFrame(step);
      else prevRef.current = end;
    }
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value]);
  return <span style={{ color, fontWeight: 800 }}>{display}</span>;
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function PageStudy({ user, prefs }) {
  const { t, formatDate } = useTranslation();
  const tour = useGuidedTour('study');

  // A session recovered from the shared store, computed once at mount. When it
  // has time left it is resumed live; when time is up it finished while away
  // and is banked on mount (see the resume effect below).
  const [resumed] = useState(computeResumed);
  const liveResume = resumed && resumed.timeLeft > 0 ? resumed : null;

  const [subjects, setSubjects]   = useState([]);
  const [blocks, setBlocks]       = useState([]);       // read-only: planning blocks, to offer marking one done
  const [sessionBlockIds, setSessionBlockIds] = useState([]); // block ids proposed after a session
  const [sessions, setSessions]   = useState([]);       // recent focus-session history
  const [subjId, setSubjId]       = useState(liveResume?.subjId ?? '');
  const [mode, setMode]           = useState(liveResume?.mode ?? 'custom');
  const [duration, setDuration]   = useState(liveResume?.duration ?? 45);
  const [customDur, setCustomDur] = useState(liveResume?.customDur ?? 45);
  const [timeLeft, setTimeLeft]   = useState(liveResume?.timeLeft ?? 45 * 60);
  const [totalTime, setTotalTime] = useState(liveResume?.totalTime ?? 45 * 60);
  const [running, setRunning]     = useState(!!liveResume);
  const [elapsed, setElapsed]     = useState(liveResume?.elapsed ?? 0);
  const [pomoPhase, setPomoPhase] = useState(liveResume?.pomoPhase ?? 'work');
  const [pomoCycle, setPomoCycle] = useState(0);
  const [sound, setSound]         = useState(liveResume?.sound ?? 'none');
  const [volume, setVolume]       = useState(liveResume?.volume ?? 0.5);
  const [xpEarned, setXpEarned]   = useState(0);
  const [showXP, setShowXP]       = useState(false);
  const [loading, setLoading]     = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  // Reactive narrow-screen flag (replaces a non-reactive window.innerWidth read).
  const [isNarrow, setIsNarrow]   = useState(() => typeof window !== 'undefined' && window.innerWidth < 600);

  const intervalRef = useRef(null);
  const soundRef    = useRef(null);
  const elapsedRef  = useRef(liveResume?.elapsed ?? 0);
  const wakeLockRef = useRef(null);
  const leftRef     = useRef(liveResume?.timeLeft ?? 45 * 60); // timeLeft, for the ticking interval

  useEffect(() => { leftRef.current = timeLeft; }, [timeLeft]);

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch { /* ignore */ }
  }
  function releaseWakeLock() {
    try {
      if (wakeLockRef.current) { wakeLockRef.current.release(); wakeLockRef.current = null; }
    } catch { /* ignore */ }
  }

  // Keep the ring size in sync with viewport width/height (and orientation).
  useEffect(() => {
    function onResize() { setIsNarrow(window.innerWidth < 600); }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onResize); };
  }, []);

  // On unmount: stop the ticking interval and release the wake lock so a
  // running timer never leaks when the user navigates away.
  useEffect(() => () => {
    clearInterval(intervalRef.current);
    releaseWakeLock();
  }, []);

  // Subscribe to the user's subjects.
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setSubjects(d.subjects || []);
        setBlocks(d.blocks || []);
        setSessions(Array.isArray(d.sessions) ? d.sessions : []);
        if (!subjId && d.subjects?.length) setSubjId(String(d.subjects[0].id));
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  // Recompute the timer length when the mode/duration/phase changes (while
  // stopped). The Pomodoro phase belongs in here: without it, a finished phase
  // kept the previous phase's length and a zeroed countdown.
  useEffect(() => {
    if (running) return;
    const total = periodSeconds({ mode, pomoPhase, duration, customDur });
    setTotalTime(total); setTimeLeft(total); setElapsed(0); elapsedRef.current = 0;
  }, [mode, duration, customDur, pomoPhase]);

  // Start/stop the ambient sound with the timer.
  useEffect(() => {
    if (soundRef.current) { soundRef.current.stop(); soundRef.current = null; }
    if (sound !== 'none' && running) soundRef.current = createAmbience(sound, volume);
    return () => { if (soundRef.current) { soundRef.current.stop(); soundRef.current = null; } };
  }, [sound, running]);

  // Live-update the ambient volume while it plays.
  useEffect(() => {
    soundRef.current?.setVolume(volume);
  }, [volume]);

  function getTotal() {
    return periodSeconds({ mode, pomoPhase, duration, customDur });
  }

  function flashXP(xp) {
    setXpEarned(xp);
    setShowXP(true);
    setTimeout(() => setShowXP(false), 3000);
  }

  /**
   * Credit the seconds focused so far, and CONSUME them.
   *
   * This is the XP invariant of the page: the counter is zeroed synchronously,
   * before the (async) write, so no path can ever credit the same seconds
   * twice. The end of a period used to bank without resetting it, so one real
   * 25-minute phase could be cashed in again and again.
   *
   * Under a minute nothing is credited (computeXP returns 0) and the seconds are
   * KEPT: pausing at 59 s and resuming must not throw that time away.
   *
   * `endedAt` (ms) is when the focus really stopped, if not just now: the
   * device may have slept through the end of the period.
   *
   * @returns {boolean} whether XP was credited
   */
  function bankElapsed(sessSubj = subjId, endedAt = undefined) {
    const secs = elapsedRef.current;
    const xp = computeXP(secs);
    if (xp <= 0) return false;
    elapsedRef.current = 0;
    setElapsed(0);
    flashXP(xp);
    saveSession(secs, xp, sessSubj, endedAt);
    return true;
  }

  // Set up the ticking interval, wake lock and ambient sound for the CURRENT
  // config. Does NOT touch `running` — the caller owns that (so it can be used
  // both from toggle() and from the mount-resume effect without a redundant,
  // lint-flagged setState in an effect).
  // `sid` is the session's subject, passed explicitly: when a subject button
  // both picks the subject and starts, the `subjId` state is not updated yet in
  // this render, and the interval would otherwise credit the previous subject.
  function beginInterval(sid = subjId) {
    requestWakeLock();
    if (sound !== 'none') soundRef.current = createAmbience(sound, volume);
    // Counted against the wall clock: a background tab's timers can be slowed
    // down to one call a minute (Chrome, after five minutes hidden), and the
    // session must keep its true pace there — that is when the floating timer
    // shows it. A tick moves by the whole seconds really gone by (one, as a
    // rule), never past the end of the period.
    let startedAt = null; // set by the first tick, one second after the start
    let counted = 0;
    intervalRef.current = setInterval(() => {
      const now = Date.now();
      startedAt ??= now - 1000;
      const due = Math.max(1, Math.round((now - startedAt) / 1000) - counted);
      const step = Math.min(due, Math.max(1, leftRef.current));
      counted += due;
      elapsedRef.current += step;
      setElapsed(elapsedRef.current);
      // Mirror the live session to the shared store every second so a tab switch
      // (or reload) can resume it, and so the floating chrono stays accurate.
      setDraft({ subjId: sid, mode, duration, customDur, pomoPhase, sound, volume,
        totalTime, elapsed: elapsedRef.current, running: true, ts: Date.now() });
      setTimeLeft(tl => {
        if (tl <= step) {
          // Period over: stop, chime, bank what was focused, then ARM THE NEXT
          // PERIOD. Leaving the countdown at zero was the other half of the
          // unlimited-XP bug: pressing Play again hit this branch on the very
          // first tick, which both skipped the phase and cashed the previous
          // phase's seconds in a second time.
          clearInterval(intervalRef.current); setRunning(false);
          if (soundRef.current) { soundRef.current.stop(); soundRef.current = null; }
          releaseWakeLock();
          playChime(volume > 0 ? Math.max(volume, 0.4) : 0.6);
          if (bankElapsed(sid, now - (due - step) * 1000)) offerBlocks(sid);
          setDraft(null);

          const nextPhase = isPomodoro(mode) ? (pomoPhase === 'work' ? 'break' : 'work') : pomoPhase;
          if (isPomodoro(mode)) { setPomoPhase(nextPhase); setPomoCycle(c => c + 1); }
          const nextTotal = periodSeconds({ mode, pomoPhase: nextPhase, duration, customDur });
          setTotalTime(nextTotal);
          return nextTotal;
        }
        return tl - step;
      });
    }, 1000);
  }

  function toggle() {
    if (running) {
      // Pause: stop ticking and bank the session if >= 1 min. A pause ends the
      // session (unlike a tab switch, which keeps it running via the store).
      clearInterval(intervalRef.current); setRunning(false);
      if (soundRef.current) { soundRef.current.stop(); soundRef.current = null; }
      releaseWakeLock();
      if (bankElapsed()) offerBlocks();
      setDraft(null);
    } else {
      start();
    }
  }

  function start(sid = subjId) {
    // Starting from an exhausted countdown re-arms a full period instead of
    // running one tick and "finishing" it. Belt and braces: even if some
    // future change leaves timeLeft at zero again, Play cannot farm XP.
    if (timeLeft <= 0) {
      const total = getTotal();
      setTotalTime(total);
      setTimeLeft(total);
      elapsedRef.current = 0;
      setElapsed(0);
    }
    setRunning(true);
    beginInterval(sid);
  }

  /**
   * Pick the subject AND start, in one tap. Choosing the subject used to be a
   * separate panel that was easy to forget, so sessions were credited to
   * whatever subject was left selected (the first one, by default).
   */
  function startOn(id) {
    const sid = String(id);
    setSubjId(sid);
    start(sid);
  }

  function reset() {
    clearInterval(intervalRef.current); setRunning(false);
    if (soundRef.current) { soundRef.current.stop(); soundRef.current = null; }
    releaseWakeLock();
    const total = getTotal();
    setTotalTime(total); setTimeLeft(total); setElapsed(0); elapsedRef.current = 0; setPomoPhase('work');
    setDraft(null);
  }

  // Bank a finished session. The actual writes live in `lib/focusBank` so the
  // solo timer and live group sessions credit time through the same path.
  async function saveSession(secs, xp, sessSubj = subjId, endedAt = undefined) {
    if (!user) return;
    await bankFocusSession(user.uid, secs, xp, { subjId: sessSubj, mode, endedAt, context: 'Study' });
  }

  // After a session on a subject, surface that subject's still-pending planning
  // blocks scheduled for today so the user can tick them off in one tap.
  function offerBlocks(sid = subjId) {
    // The planner's own form of "today" (toISOString of LOCAL midnight). The
    // ISO date of *now* is a day ahead of it east of UTC, so in Europe the
    // prompt never found today's blocks.
    const todayStr = plannerDateStr(new Date());
    const pending = pendingBlocksForToday(blocks, sid, todayStr);
    if (pending.length) setSessionBlockIds(pending.map(b => b.id));
  }

  // Mark one planning block done. Same write PagePlanning/PageProgress use:
  // flip the block's status and recompute the subject's `doneBlocks` counter.
  async function markBlockDone(id) {
    const updatedBlocks = blocks.map(b => b.id === id ? { ...b, status: 'done' } : b);
    const updatedSubjects = subjects.map(s => ({
      ...s,
      doneBlocks: updatedBlocks.filter(b => b.subj === s.id && b.type === 'rev' && b.status === 'done').length,
    }));
    setBlocks(updatedBlocks);
    setSubjects(updatedSubjects);
    setSessionBlockIds(ids => ids.filter(x => x !== id));
    try {
      await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { blocks: updatedBlocks, subjects: updatedSubjects });
    } catch (e) { reportSaveError(e, 'Study — mark block done'); }
  }

  // Resume a session recovered from the store at mount: keep it ticking where
  // it left off, or bank it if it finished while the user was on another tab.
  // Declared after the engine functions it calls so it references them safely.
  useEffect(() => {
    if (resumed && resumed.timeLeft <= 0) {
      // The period ran out while the tab was away. Credit the PERIOD, not the
      // wall-clock gap: liveElapsed keeps growing while PageStudy is unmounted,
      // so an hour spent on another tab must never pay for an hour of focus.
      const secs = Math.min(resumed.elapsed || 0, resumed.totalTime || 0);
      const xp = computeXP(secs);
      const endedAt = runningTimer(getDraft())?.endAt;
      if (xp > 0) saveSession(secs, xp, resumed.subjId, endedAt);
      setDraft(null);
    } else if (liveResume) {
      beginInterval();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Derived values ──
  const subj = subjects.find(s => String(s.id) === subjId);
  const sessionBlocks = blocks.filter(b => sessionBlockIds.includes(b.id));
  const pct = totalTime > 0 ? timeLeft / totalTime : 1;
  const xpPotential = computeXP(totalTime);
  const ringSize = isNarrow ? 210 : 260;
  // Stopped with subjects to choose from: starting goes through the subject
  // buttons. A Pomodoro break needs no subject, so it keeps the plain button.
  const pickOnStart = !running && subjects.length > 0 && !(isPomodoro(mode) && pomoPhase === 'break');
  const resuming = timeLeft > 0 && timeLeft < totalTime;
  const suggestion = pickOnStart
    ? suggestSubject({ subjects, blocks, sessions, subjId, resuming, now: new Date() })
    : null;
  // In full screen, Play starts on the suggested subject, like the big start button.
  const focusSubject = pickOnStart ? subjects.find(s => String(s.id) === suggestion.id) : subj;
  const focusToggle = pickOnStart ? () => startOn(suggestion.id) : toggle;
  const toggleLabel = running ? t('study.pause') : timeLeft === totalTime ? t('study.start') : t('study.resume');

  // The same timer, floating above other windows and apps (picture in picture).
  const pip = useTimerPip({
    timeLeft, totalTime, running, toggleLabel, onToggle: focusToggle,
    color: isPomodoro(mode) && pomoPhase === 'break' ? 'var(--success)' : 'var(--accent)',
    title: focusSubject?.name || '', titleColor: focusSubject?.color,
    detail: isPomodoro(mode)
      ? `${pomoPhase === 'work' ? t('study.phaseWork') : t('study.phaseBreak')} · ${t('study.cycle', { count: pomoCycle + 1 })}`
      : '',
  });

  function openFullscreen() {
    enterFullscreen(); // here, in the click: browsers only grant full screen to a gesture
    setFocusMode(true);
  }

  /** Leaves the focus view, and the browser's full screen with it. */
  function closeFullscreen() {
    exitFullscreen();
    setFocusMode(false);
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', fontFamily: 'var(--font-family)' }}>
      <style>{STUDY_CSS}</style>

      {/* XP toast */}
      <AnimatePresence>
        {showXP && (
          <motion.div initial={{ opacity: 0, y: -30, scale: .8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20 }}
            style={{ position: 'fixed', top: 80, left: '50%', transform: 'translateX(-50%)', zIndex: 1000,
              display: 'flex', alignItems: 'center', gap: 8, padding: '12px 28px', borderRadius: 20,
              background: 'linear-gradient(135deg,var(--xp-color),#27AE60)',
              color: 'var(--bg-base)', fontSize: '1.1rem', fontWeight: 900,
              boxShadow: '0 8px 40px var(--accent-glow)' }}>
            <Zap size={18} strokeWidth={0} fill="currentColor" />
            {t('study.xpGained', { count: xpEarned })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Post-session prompt: tick off today's planned block(s) ── */}
      <AnimatePresence>
        {sessionBlocks.length > 0 && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            style={{ marginBottom: SPACE.lg, padding: '12px 14px', borderRadius: RADIUS.md,
              background: 'var(--accent-subtle)', border: '1px solid var(--accent-glow)',
              display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {t('study.blockPromptTitle', { subject: subj?.name || '' })}
              </div>
              <div style={{ fontSize: '.7rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                {t('study.blockPromptText')}
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {sessionBlocks.map(b => (
                <motion.button key={b.id} whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }}
                  onClick={() => markBlockDone(b.id)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10,
                    border: 'none', background: 'var(--success)', color: 'var(--bg-base)', fontSize: '.74rem', fontWeight: 700, cursor: 'pointer' }}>
                  <Check size={13} strokeWidth={3} /> {fmtHour(b.hour)} · {t('study.blockMarkDone')}
                </motion.button>
              ))}
              <button onClick={() => setSessionBlockIds([])}
                style={{ padding: '6px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '.74rem', cursor: 'pointer' }}>
                {t('study.blockLater')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Full screen focus ── */}
      {focusMode && (
        <FocusFullscreen timeLeft={timeLeft} totalTime={totalTime} running={running}
          subject={focusSubject} onToggle={focusToggle} onExit={closeFullscreen} />
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: SPACE.sm }}>
        <TourButton onClick={tour.start} label={t('common.guidedTour')} />
      </div>

      {/* ── The stage: the dial, and beside it everything that leads to starting ── */}
      <Card data-tour="tour-study-timer" className="study-stage" padding={isNarrow ? 'lg' : 'xl'}>
        <div data-tour="tour-study-ring" className="study-dial">
          {/* Full screen: tucked in the dial's corner, outside the circle. */}
          <motion.button whileHover={{ scale: 1.08 }} whileTap={{ scale: .94 }} onClick={openFullscreen}
            aria-label={t('study.fullscreen')} title={t('study.fullscreen')}
            style={{ ...ROUND, position: 'absolute', right: -6, bottom: -6, zIndex: 1, width: 36, height: 36,
              background: 'var(--bg-card-hover)', color: 'var(--text-muted)' }}>
            <Maximize2 size={16} strokeWidth={2.2} />
          </motion.button>
          {/* Picture in picture: the other corner, where the browser offers it. */}
          {pip.kind && (
            <motion.button whileHover={{ scale: 1.08 }} whileTap={{ scale: .94 }} onClick={pip.toggle}
              aria-label={pip.open ? t('study.pipClose') : t('study.pip')} title={pip.open ? t('study.pipClose') : t('study.pip')}
              aria-pressed={pip.open}
              style={{ ...ROUND, position: 'absolute', left: -6, bottom: -6, zIndex: 1, width: 36, height: 36,
                background: pip.open ? 'var(--accent-subtle)' : 'var(--bg-card-hover)',
                color: pip.open ? 'var(--accent)' : 'var(--text-muted)' }}>
              <PictureInPicture2 size={16} strokeWidth={2.2} />
            </motion.button>
          )}
          <Ring pct={pct} size={ringSize} stroke={12} color={running ? 'var(--accent)' : 'var(--border-strong)'}
            running={running} ringStyle={prefs?.ringStyle || 'default'}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: Math.round(ringSize * 0.2), fontWeight: 800, lineHeight: 1, color: 'var(--text-primary)',
                fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em',
                textShadow: running ? '0 0 24px var(--accent-glow)' : 'none' }}>
                {formatClock(timeLeft)}
              </span>
              {isPomodoro(mode) && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.7rem', fontWeight: 600,
                  color: pomoPhase === 'work' ? 'var(--accent)' : 'var(--success)' }}>
                  {pomoPhase === 'work' ? <Target size={12} strokeWidth={2.4} /> : <Coffee size={12} strokeWidth={2.4} />}
                  {pomoPhase === 'work' ? t('study.phaseWork') : t('study.phaseBreak')} · {t('study.cycle', { count: pomoCycle + 1 })}
                </span>
              )}
            </div>
          </Ring>
        </div>

        <div className="study-side">
          {/* Mode and length: set before starting, locked while the timer runs. */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, transition: 'opacity .3s',
            opacity: running ? .45 : 1, pointerEvents: running ? 'none' : 'auto' }}>
            <div data-tour="tour-study-selector" role="group"
              style={{ display: 'flex', gap: 4, padding: 4, borderRadius: RADIUS.md, background: 'var(--bg-card-hover)' }}>
              {MODES.map(m => (
                <button key={m.id} onClick={() => { if (!running) setMode(m.id); }} aria-pressed={mode === m.id}
                  style={{ flex: 1, padding: '8px 6px', borderRadius: RADIUS.sm, border: 'none', cursor: 'pointer',
                    fontSize: '.74rem', fontWeight: mode === m.id ? 700 : 500, transition: 'background .2s, color .2s',
                    background: mode === m.id ? 'var(--accent-subtle)' : 'transparent',
                    color: mode === m.id ? 'var(--accent)' : 'var(--text-muted)' }}>
                  {t(m.labelKey)}
                </button>
              ))}
            </div>

            {mode === 'custom' && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {DURATIONS.map(d => (
                  <button key={d} onClick={() => { if (!running) setDuration(d); }} aria-pressed={duration === d}
                    style={chip(duration === d)}>
                    {d}m
                  </button>
                ))}
                <button onClick={() => { if (!running) setDuration('custom'); }} aria-pressed={duration === 'custom'}
                  aria-label={t('study.customDuration')} title={t('study.customDuration')}
                  style={{ ...chip(duration === 'custom'), display: 'inline-flex', alignItems: 'center' }}>
                  <SlidersHorizontal size={14} strokeWidth={2.2} />
                </button>
                {duration === 'custom' && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.75rem', color: 'var(--text-muted)' }}>
                    <input type="number" min="1" max="600" value={customDur} aria-label={t('study.customDuration')}
                      onChange={e => !running && setCustomDur(parseInt(e.target.value) || 45)}
                      style={{ width: 70, padding: '6px 10px', borderRadius: RADIUS.sm, border: '1px solid var(--border-strong)',
                        background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.82rem' }} />
                    min
                  </label>
                )}
              </div>
            )}
          </div>

          {/* What to do now: pick a subject to start, or pause / resume. */}
          {pickOnStart ? (
            <SubjectStartPicker subjects={subjects} suggestion={suggestion} resuming={resuming}
              onStart={startOn} onReset={reset} />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!running && subjects.length === 0 && (
                <p style={{ margin: 0, fontSize: '.78rem', color: 'var(--text-muted)' }}>{t('study.noSubject')}</p>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }} onClick={toggle}
                  aria-label={toggleLabel} title={toggleLabel}
                  style={{ ...ROUND, width: 64, height: 64, background: 'var(--accent)', color: '#fff',
                    boxShadow: '0 8px 26px -10px var(--accent-glow)' }}>
                  {running
                    ? <Pause size={24} strokeWidth={0} fill="currentColor" />
                    : <Play size={24} strokeWidth={0} fill="currentColor" style={{ marginLeft: 3 }} />}
                </motion.button>
                <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }} onClick={reset}
                  aria-label={t('study.resetTimer')} title={t('study.resetTimer')}
                  style={{ ...ROUND, width: 44, height: 44, background: 'var(--bg-card-hover)', color: 'var(--text-muted)' }}>
                  <RotateCcw size={17} strokeWidth={2.2} />
                </motion.button>
                {running && subj && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 12px', borderRadius: RADIUS.pill,
                    background: `${subj.color}14`, color: 'var(--text-primary)', fontSize: '.8rem', fontWeight: 600, minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: subj.color, flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subj.name}</span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* The numbers of this session. */}
          <div style={{ display: 'flex', gap: SPACE.xl, flexWrap: 'wrap' }}>
            <Stat label={t('study.xpPotential')}>+<Ticker value={xpPotential} /> XP</Stat>
            {elapsed > 0 && <Stat label={t('study.xpAccumulated')}>+<Ticker value={computeXP(elapsed)} /> XP</Stat>}
            {elapsed > 0 && <Stat label={t('study.focusedTime')}>{formatClock(elapsed)}</Stat>}
          </div>
        </div>
      </Card>

      <div className="study-lower">
        {/* ── Ambient sound ── */}
        <Section data-tour="tour-study-sounds" title={t('study.ambiance')} icon={AudioLines}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 6 }}>
            {AMBIENCES.map(s => {
              const active = sound === s.id;
              const Icon = AMBIENCE_ICONS[s.icon];
              return (
                <motion.button key={s.id} onClick={() => setSound(s.id)} aria-pressed={active}
                  whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }}
                  title={NEEDS_HEADPHONES.includes(s.id) ? t('study.soundHeadphones') : undefined}
                  style={{ padding: '10px 4px', borderRadius: RADIUS.sm, border: 'none', cursor: 'pointer',
                    background: active ? 'var(--accent-subtle)' : 'var(--bg-card-hover)',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, transition: 'background .15s' }}>
                  {Icon && <Icon size={16} strokeWidth={1.9} style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />}
                  <span style={{ fontSize: '.62rem', color: active ? 'var(--accent)' : 'var(--text-muted)', fontWeight: active ? 700 : 500 }}>
                    {t(s.labelKey)}
                  </span>
                </motion.button>
              );
            })}
          </div>
          {/* Binaural beats only work when each ear hears its own tone. */}
          {NEEDS_HEADPHONES.includes(sound) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '.64rem', color: 'var(--text-muted)' }}>
              <Headphones size={11} strokeWidth={2} />
              {t('study.soundHeadphones')}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Volume1 size={15} strokeWidth={2} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <div style={{ flex: 1, position: 'relative', height: 18, display: 'flex', alignItems: 'center' }}>
              <div style={{ position: 'absolute', left: 0, right: 0, height: 4, background: 'var(--border)', borderRadius: 4 }} />
              <div style={{ position: 'absolute', left: 0, height: 4, background: 'var(--accent)', borderRadius: 4,
                width: `${volume * 100}%`, transition: 'width .05s' }} />
              <input type="range" min="0" max="1" step="0.05" value={volume} aria-label={t('study.volume')}
                onChange={e => setVolume(parseFloat(e.target.value))}
                style={{ position: 'absolute', width: '100%', opacity: 0, cursor: 'pointer', height: '100%', margin: 0 }} />
            </div>
            <span style={{ fontSize: '.66rem', color: 'var(--text-muted)', minWidth: 30, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
              {Math.round(volume * 100)}%
            </span>
          </div>
        </Section>

        {/* ── Recent sessions ── */}
        <Section title={t('study.historyTitle')} icon={History}>
          {sessions.length === 0 ? (
            <div style={{ fontSize: '.75rem', color: 'var(--text-muted)' }}>{t('study.historyEmpty')}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {[...sessions].reverse().slice(0, 6).map((sess, i) => {
                const sSubj = subjects.find(s => String(s.id) === String(sess.subjId));
                return (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 2px',
                    borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: sSubj?.color || 'var(--text-muted)', flexShrink: 0 }} />
                    <span style={{ flex: 1, fontSize: '.78rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {sSubj?.name || t('study.noSubject')}
                    </span>
                    <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>{formatDate(sess.at, { day: 'numeric', month: 'short' })}</span>
                    <span style={{ fontSize: '.74rem', fontWeight: 700, color: 'var(--text-primary)', minWidth: 46, textAlign: 'right' }}>{sess.mins} min</span>
                    <span style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--xp-color)', minWidth: 38, textAlign: 'right' }}>+{sess.xp}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </div>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}