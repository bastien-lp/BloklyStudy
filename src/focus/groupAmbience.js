/**
 * The ambient sound of a group focus session — this device's choice.
 * --------------------------------------------------------------------------
 * The solo timer has always offered ambient sounds (lib/ambience.js). A group
 * session now offers the same ones. The choice is personal: each participant
 * picks their own sound and volume, nothing is shared with the group and
 * nothing goes to the database.
 *
 * Who does what:
 *   - this store keeps the choice { sound, volume } and remembers it on this
 *     device (localStorage, its own key `blokly-group-ambience-v1`);
 *   - GroupSessionEngine plays it, app-wide, while the joined session runs
 *     (not in the lobby, not paused, not over), so the sound carries on when
 *     the student opens another tab — like the session itself;
 *   - GroupAmbienceControl (components) is the picker.
 *
 * Subscribers are called synchronously: a pick made by a tap starts the sound
 * inside that tap, which is what browsers require before playing audio.
 */

import { useEffect, useState } from 'react';
import { AMBIENCES } from '../lib/ambience';

const KEY = 'blokly-group-ambience-v1';
const DEFAULT = { sound: 'none', volume: 0.5 };
const KNOWN = new Set(AMBIENCES.map(a => a.id));
const subs = new Set();

let state = load();

/** A clean value: a known sound, a volume between 0 and 1. */
function clean(value) {
  const sound = KNOWN.has(value?.sound) ? value.sound : DEFAULT.sound;
  const volume = Number.isFinite(Number(value?.volume)) ? Math.max(0, Math.min(1, Number(value.volume))) : DEFAULT.volume;
  return { sound, volume };
}

function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); }
  catch { return { ...DEFAULT }; }
}

/** The current choice: { sound, volume }. */
export function getGroupAmbience() {
  return state;
}

/** Changes the sound and/or the volume, remembers it, tells the subscribers. */
export function setGroupAmbience(patch) {
  state = clean({ ...state, ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: this visit only */ }
  subs.forEach(cb => cb(state));
}

/** Subscribe to changes; returns the unsubscribe function. */
export function subscribeGroupAmbience(cb) {
  subs.add(cb);
  return () => subs.delete(cb);
}

/** React view onto the choice: [state, setGroupAmbience]. */
export function useGroupAmbience() {
  const [value, setValue] = useState(getGroupAmbience);
  useEffect(() => subscribeGroupAmbience(setValue), []);
  return [value, setGroupAmbience];
}
