/**
 * useTimerPip — shows a focus timer in a floating window (picture in picture)
 * --------------------------------------------------------------------------
 * Used by the study timer (PageStudy) and a group's live session
 * (GroupSessionBar). The caller passes the timer as it shows it; the hook
 * keeps the floating window in step after every render.
 *
 *   const pip = useTimerPip({ timeLeft, totalTime, running, color, title,
 *                             titleColor, detail, onToggle, toggleLabel },
 *                           { enabled });
 *   pip.kind   'document' | 'video' | null — null: offer no button
 *   pip.open   whether the timer floats right now
 *   pip.toggle opens it (call it from a click) or closes it
 *
 * enabled (default true): whether the button can be pressed right now. For
 * the video kind (Safari, iPad) the hidden video is prepared while enabled,
 * ahead of any click, and toggle() floats it synchronously inside the click:
 * Safari refuses a request made after anything was awaited.
 *
 * timeLeft / totalTime in seconds. The end time handed to the window is
 * anchored when the countdown moves or starts, not on every render, so a
 * render between two ticks does not shift it. See lib/timerPip for the two
 * ways the browser may float it.
 *
 * A refusal is logged as "[pip]" in the console and told in a toast:
 * NotAllowedError / InvalidStateError → tap again (the click was not
 * accepted as one); NotSupportedError → not offered on this device;
 * anything else → it could not open.
 */

import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PipTimerView from '../components/PipTimerView';
import { pipKind, openPipWindow, prepareVideoPip, syncLook } from '../lib/timerPip';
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

/** Logs why the timer could not float, and tells the user what to do. */
function reportPipError(error) {
  console.warn('[pip]', error);
  const name = error?.name;
  if (name === 'NotAllowedError' || name === 'InvalidStateError') notify('study.pipTapAgain', 'info');
  else if (name === 'NotSupportedError') notify('study.pipUnsupported', 'error');
  else notify('study.pipFailed', 'error');
}

export function useTimerPip(timer, { enabled = true } = {}) {
  const [kind] = useState(pipKind);
  const [open, setOpen] = useState(false);
  // doc: the open Document PiP window; video: the prepared video handle.
  const pip = useRef({ doc: null, video: null, busy: false, endAt: null, state: null });

  // Anchor the end time when the countdown moves, starts or stops.
  useEffect(() => {
    pip.current.endAt = timer.running ? Date.now() + timer.timeLeft * 1000 : null;
  }, [timer.timeLeft, timer.running]);

  // Hand the latest state to the floating window, after every render.
  useEffect(() => {
    const box = pip.current;
    box.state = { ...timer, endAt: box.endAt };
    box.doc?.update(box.state);
    box.video?.update(box.state);
  });

  // Video kind: prepare the hidden video while the button may be pressed, so
  // the click only has to float it. Disabled or unmounted, it is taken down.
  const prepareVideo = kind === 'video' && enabled;
  useEffect(() => {
    if (!prepareVideo) return undefined;
    const box = pip.current;
    const handle = prepareVideoPip(box.state, {
      onOpen: () => setOpen(true),
      onClose: () => setOpen(false),
    });
    box.video = handle;
    return () => {
      box.video = null;
      handle.dispose();
    };
  }, [prepareVideo]);

  // Leaving the page closes the document window: its controls belong to this timer.
  useEffect(() => {
    const box = pip.current;
    return () => box.doc?.close();
  }, []);

  const toggle = useCallback(() => {
    const box = pip.current;
    if (kind === 'video') {
      // Synchronous on purpose: nothing may run before enter() in the click.
      const handle = box.video;
      if (!handle) return;
      if (handle.isOpen()) handle.exit();
      else handle.enter().catch(reportPipError);
      return;
    }
    if (kind !== 'document') return;
    if (box.doc) { box.doc.close(); return; }
    if (box.busy) return;
    box.busy = true;
    openDocumentPip(box.state, () => { box.doc = null; setOpen(false); })
      .then(ctrl => { box.doc = ctrl; setOpen(true); })
      .catch(reportPipError)
      .finally(() => { box.busy = false; });
  }, [kind]);

  return { kind, open, toggle };
}
