/**
 * Shared constants and helpers of the administration console.
 * --------------------------------------------------------------------------
 * Kept out of the component files so those export components only (the
 * fast-refresh rule) and so every console surface formats numbers, days and
 * loading the same way.
 */

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { reportSaveError } from './notify';

/** Console chrome colour — intentionally outside the theme palette. */
export const DEV = '#ff6400';

/** Thousands-separated integer, the console's only number format. */
export const fmt = n => (Number(n) || 0).toLocaleString('fr-FR');

/** Text input style shared by every console field. */
export const inputStyle = {
  padding: '8px 11px', borderRadius: 10, outline: 'none', boxSizing: 'border-box',
  border: '1px solid var(--border-strong)', background: 'var(--bg-input)',
  color: 'var(--text-primary)', fontSize: '.82rem', fontFamily: 'inherit',
};

export const DAY_MS = 86_400_000;

/** ISO day key ("YYYY-MM-DD") of an ISO string, or '' when absent. */
export const dayOf = iso => (typeof iso === 'string' ? iso.slice(0, 10) : '');

/** Milliseconds of a Firestore timestamp, an ISO string or a number (0 when absent). */
export function millisOf(v) {
  if (!v) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return 0;
}

/** "il y a 3 j", "aujourd'hui"… from milliseconds, against `now`. */
export function agoLabel(ms, now) {
  if (!ms) return '—';
  const days = Math.floor((now - ms) / DAY_MS);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return 'hier';
  if (days < 30) return `il y a ${days} j`;
  const months = Math.floor(days / 30);
  return months < 12 ? `il y a ${months} mois` : `il y a ${Math.floor(months / 12)} an${months >= 24 ? 's' : ''}`;
}

/** Short French date of milliseconds ("24 déc. 2026"), or '—'. */
export const dateLabel = ms => (ms ? new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/**
 * How many members a group has. `members` is a MAP (uid → info) and
 * `memberIds` the array — reading `.length` off the map always yielded 0.
 */
export function memberCount(g) {
  if (Array.isArray(g?.memberIds)) return g.memberIds.length;
  if (g?.members && typeof g.members === 'object') return Object.keys(g.members).length;
  return 0;
}

/** Deterministic avatar hue — the same formula the app uses everywhere. */
export const avatarHue = uid => (uid?.charCodeAt(0) * 47 || 0) % 360;

/** Whether a media query matches, live (the console's layout follows the screen). */
export function useMedia(queryText) {
  const subscribe = useCallback(cb => {
    const mq = window.matchMedia(queryText);
    mq.addEventListener('change', cb);
    return () => mq.removeEventListener('change', cb);
  }, [queryText]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(queryText).matches, () => false);
}

/**
 * Fetch once on mount, plus a manual refresh and a local patch.
 *
 * The fetcher is a plain async function declared at module level, and the
 * effect's synchronous path performs NO setState — every state change happens
 * in a promise callback. That keeps mounting from triggering the cascading
 * re-render React warns about.
 */
export function useLoader(fetcher, context) {
  const [state, setState] = useState({ data: null, loading: true, error: false });

  const run = useCallback(() => fetcher()
    .then(data => setState({ data, loading: false, error: false }))
    .catch(e => {
      reportSaveError(e, context);
      setState({ data: null, loading: false, error: true });
    }), [fetcher, context]);

  useEffect(() => { run(); }, [run]);

  // From an event handler, so a synchronous setState is fine here.
  const refresh = useCallback(() => {
    setState(s => ({ ...s, loading: true }));
    run();
  }, [run]);

  /** Patch the loaded data locally (after a delete, say) without refetching. */
  const patch = useCallback(fn => setState(s => ({ ...s, data: fn(s.data) })), []);

  return { ...state, refresh, patch };
}
