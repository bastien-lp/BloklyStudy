/**
 * focusPresence — is someone really there while the focus timer runs?
 * --------------------------------------------------------------------------
 * NOT USED since 2026-12-15: the owner removed the 45-minute rule. Nothing
 * imports it but components/PresenceCheck, which is not mounted either.
 *
 * The day and week rankings pay coins to the top three (lib/podium), so a
 * timer left running with nobody around must not climb them. Nothing is taken
 * from anyone: the XP, the streak, the bamboo and the coins of a session stay
 * exactly what they were. Only the RANKING leaves out the minutes spent
 * without a sign of presence.
 *
 * The rule, said simply to the student: "tap the app at least once every
 * GRACE_MS". A sign is any touch, click or key in the app. Past that silence,
 * the minutes go unconfirmed until the next sign; what came before stays
 * counted. A reminder shows a little before (components/PresenceCheck), so an
 * honest student working on paper loses nothing: one tap is enough.
 *
 * Stored on this device only (localStorage): the last sign, and the stretches
 * of focus without any over the last day. It survives a reload, and every open
 * tab of the app shares it.
 *
 * No timer runs in here: the answer is worked out from timestamps when a
 * session is saved (lib/focusBank → unconfirmedSecs).
 */

import { getDraft, runningTimer } from '../focus/focusSession';
import { getMembership, getSnapshot } from '../focus/groupFocus';
import { phaseAt } from './groupSession';

const KEY = 'blokly-focus-signs-v1';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Silence after which the minutes stop counting for the ranking. */
export const GRACE_MS = 45 * MINUTE;
/** Silence after which the reminder shows, leaving time to answer it. */
export const PROMPT_MS = 38 * MINUTE;
/** Two signs closer than this are one: localStorage is not written on every tap. */
const THROTTLE_MS = 10_000;

/** { last: ms, away: [[from, to], …] } — `away`: focus without a sign. */
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Number.isFinite(raw.last)) return { last: raw.last, away: Array.isArray(raw.away) ? raw.away : [] };
  } catch { /* unreadable: start again */ }
  return null;
}

function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: in memory only */ }
}

let memory = load();

/** Whether a work phase is running right now, alone or in a shared session. */
export function isFocusingNow() {
  const solo = runningTimer(getDraft());
  if (solo && !solo.isBreak) return true;
  const { session } = getSnapshot();
  return !!getMembership() && !!session && !session.pausedAt && phaseAt(session).phase === 'work';
}

/** Records a sign of presence (a tap, a click, a key). */
export function noteSign(now = Date.now()) {
  const state = load() || memory;
  if (state && now - state.last < THROTTLE_MS && now >= state.last) return;
  let away = (state?.away || []).filter(([, to]) => now - to < DAY);
  // Only silence DURING focus matters: coming back from a pause is no absence.
  if (state && now - state.last > GRACE_MS && isFocusingNow()) {
    away = [...away, [state.last + GRACE_MS, now]].slice(-20);
  }
  memory = { last: now, away };
  save(memory);
}

/** How long since the last sign, in ms. */
export function silenceMs(now = Date.now()) {
  const state = load() || memory;
  return state ? Math.max(0, now - state.last) : 0;
}

/**
 * Of the `secs` seconds of focus that end at `now` (the session's own end,
 * which may be a while ago), how many had nobody around. Pure reading: the
 * same question gives the same answer.
 */
export function unconfirmedSecs(secs, now = Date.now()) {
  const state = load() || memory;
  if (!state || !(secs > 0)) return 0;
  const start = now - secs * 1000;
  const stretches = [...state.away, [state.last + GRACE_MS, now]];
  const ms = stretches.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(to, now) - Math.max(from, start)), 0);
  return Math.min(secs, Math.round(ms / 1000));
}

/** Listens for signs on the whole page. Returns the function that stops it. */
export function watchPresence() {
  noteSign();
  const onSign = () => noteSign();
  const options = { capture: true, passive: true };
  const events = ['pointerdown', 'keydown', 'wheel'];
  events.forEach(name => window.addEventListener(name, onSign, options));
  return () => events.forEach(name => window.removeEventListener(name, onSign, options));
}
