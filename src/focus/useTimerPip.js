/**
 * useTimerPip — shows a focus timer in a floating window (picture in picture)
 * --------------------------------------------------------------------------
 * Used by the study timer (PageStudy) and a group's live session
 * (GroupSessionBar). The caller passes the timer as it shows it; the hook
 * keeps the floating window in step after every render.
 *
 *   const pip = useTimerPip({ timeLeft, totalTime, running, color, title,
 *                             titleColor, detail, onToggle, toggleLabel });
 *   pip.kind   'document' | 'video' | null — null: offer no button
 *   pip.open   whether the timer floats right now
 *   pip.toggle opens it (call it from a click) or closes it
 *
 * timeLeft / totalTime in seconds. The end time handed to the window is
 * anchored when the countdown moves or starts, not on every render, so a
 * render between two ticks does not shift it. See lib/timerPip for the two
 * ways the browser may float it.
 */

import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PipTimerView from '../components/PipTimerView';
import { pipKind, openPipWindow, openVideoPip, syncLook } from '../lib/timerPip';
import { notify } from '../lib/notify';

const WINDOW_SIZE = { width: 300, height: 320 };

/**
 * Opens the Document Picture-in-Picture window and renders the timer in it,
 * with a React root of its own (events of a portal would not reach it).
 */
async function openDocumentPip(state, onClose) {
  const win = await openPipWindow({ ...WINDOW_SIZE, title: state.title });
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host);
  let closed = false;
  root.render(createElement(PipTimerView, { state }));
  // Closed from the page or by the window's own close button: the page is
  // told first, then the window's React root is taken down (best effort: the
  // window may already be torn down).
  const finish = () => {
    if (closed) return;
    closed = true;
    onClose();
    try { root.unmount(); } catch { /* window already gone */ }
  };
  win.addEventListener('pagehide', finish, { once: true });
  return {
    update(next) {
      if (closed) return;
      syncLook(document, win.document);
      root.render(createElement(PipTimerView, { state: next }));
    },
    close: () => { finish(); win.close(); },
  };
}

export function useTimerPip(timer) {
  const [kind] = useState(pipKind);
  const [open, setOpen] = useState(false);
  const pip = useRef({ ctrl: null, busy: false, endAt: null, state: null });

  // Anchor the end time when the countdown moves, starts or stops.
  useEffect(() => {
    pip.current.endAt = timer.running ? Date.now() + timer.timeLeft * 1000 : null;
  }, [timer.timeLeft, timer.running]);

  // Hand the latest state to the floating window, after every render.
  useEffect(() => {
    pip.current.state = { ...timer, endAt: pip.current.endAt };
    pip.current.ctrl?.update(pip.current.state);
  });

  // Leaving the page closes the window: its controls belong to this timer.
  useEffect(() => {
    const box = pip.current;
    return () => box.ctrl?.close();
  }, []);

  const toggle = useCallback(async () => {
    const box = pip.current;
    if (box.ctrl) { box.ctrl.close(); return; }
    if (box.busy || !kind) return;
    box.busy = true;
    const onClose = () => { box.ctrl = null; setOpen(false); };
    try {
      box.ctrl = kind === 'document'
        ? await openDocumentPip(box.state, onClose)
        : await openVideoPip(box.state, onClose);
      setOpen(true);
    } catch (error) {
      console.warn('[pip]', error);
      notify('study.pipFailed', 'error');
    } finally {
      box.busy = false;
    }
  }, [kind]);

  return { kind, open, toggle };
}
