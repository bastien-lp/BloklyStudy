/**
 * timerPip — a focus timer that floats above the other windows and apps
 * --------------------------------------------------------------------------
 * Picture in picture, the way the browser allows it (pipKind):
 *   - 'document': Document Picture-in-Picture (Chrome and Edge on a computer).
 *     A small always-on-top window holding real page content: openPipWindow
 *     opens it and gives it the page's styles and theme (syncLook); the
 *     caller renders into it (focus/useTimerPip, components/PipTimerView).
 *   - 'video': the classic video picture in picture (Safari, iPad, Android).
 *     Only a video can float there, so the timer is drawn on a canvas
 *     (drawTimer), streamed into a hidden video, and that video floats.
 *     prepareVideoPip sets all of this up ahead of time, so that the click
 *     only has to ask for the picture in picture (Safari on iPad refuses it
 *     once anything was awaited in the click). Its play / pause button drives
 *     the timer through the Media Session.
 *   - null: neither (Firefox): no button is offered.
 *
 * The timer state handed over (TimerState):
 *   { timeLeft, totalTime, running, endAt, color, title, titleColor, detail,
 *     onToggle, toggleLabel }
 *   endAt: when a running countdown reaches zero (ms, wall clock). The
 *   floating timer counts down on its own from it (secondsLeft), so the
 *   digits keep moving while the page's own timers are slowed down in a
 *   background tab.
 */

import { formatClock } from './duration';

const VIDEO_SIZE = 360; // px, the square canvas behind the video picture in picture
const VIDEO_TICK_MS = 250;

/** 'document', 'video' or null: which picture in picture this browser offers. */
export function pipKind() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if ('documentPictureInPicture' in window) return 'document';
  const canStream = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  const canFloat = document.pictureInPictureEnabled
    || (typeof HTMLVideoElement !== 'undefined' && 'webkitSetPresentationMode' in HTMLVideoElement.prototype);
  return canStream && canFloat ? 'video' : null;
}

/**
 * Seconds left at `now`. While running, counted down from endAt (never above
 * the page's own count, which only goes down); otherwise the page's count.
 */
export function secondsLeft({ timeLeft, running, endAt }, now) {
  if (!running || endAt == null) return Math.max(0, timeLeft);
  return Math.max(0, Math.min(timeLeft, Math.ceil((endAt - now) / 1000)));
}

// ── Document picture in picture ─────────────────────────────────────────────

/**
 * Gives `to` (the floating window's document) the look of `from`: the theme's
 * CSS variables and the classes / data attributes of the root element.
 * Cheap enough to run on every update, so a theme change follows.
 */
export function syncLook(from, to) {
  const a = from.documentElement, b = to.documentElement;
  if (b.style.cssText !== a.style.cssText) b.style.cssText = a.style.cssText;
  if (b.className !== a.className) b.className = a.className;
  for (const { name, value } of a.attributes) {
    if ((name.startsWith('data-') || name === 'lang') && b.getAttribute(name) !== value) b.setAttribute(name, value);
  }
}

/** Copies the page's stylesheets (fonts included) into the floating window. */
function copyStyles(from, to) {
  for (const sheet of from.styleSheets) {
    try {
      const style = to.createElement('style');
      style.textContent = [...sheet.cssRules].map(r => r.cssText).join('\n');
      to.head.appendChild(style);
    } catch {
      // A stylesheet from another origin (the web fonts) cannot be read: link it.
      if (!sheet.href) continue;
      const link = to.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      to.head.appendChild(link);
    }
  }
}

/**
 * Opens the floating window (Document Picture-in-Picture) with the page's
 * styles and theme, and returns it. Must be called from a click.
 */
export async function openPipWindow({ width, height, title }) {
  const win = await window.documentPictureInPicture.requestWindow({ width, height });
  copyStyles(document, win.document);
  syncLook(document, win.document);
  win.document.title = title || document.title;
  win.document.body.style.margin = '0';
  return win;
}

// ── Video picture in picture ────────────────────────────────────────────────

/**
 * Calls `fn` every `ms` from a worker: a hidden page's own timers can be slowed
 * down to one call a minute, a worker's are not. Falls back to setInterval.
 * Returns the function that stops it.
 */
function startTicker(fn, ms) {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = fn;
    return () => { worker.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }
}

/** A CSS colour (variables, color-mix…) as the browser computes it, for the canvas. */
function computedColor(value, fallback) {
  if (!value) return fallback;
  const probe = document.createElement('span');
  probe.style.display = 'none';
  probe.style.color = value;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color || fallback;
}

/** The theme's colours and font, read once per state change. */
function readLook(state) {
  const running = state.running;
  return {
    bg: computedColor('var(--bg-base)', '#111'),
    text: computedColor('var(--text-primary)', '#eee'),
    muted: computedColor('var(--text-secondary)', '#aaa'),
    ring: computedColor(running ? state.color || 'var(--accent)' : 'var(--border-strong)', '#888'),
    detail: computedColor(state.color || 'var(--accent)', '#888'),
    dot: computedColor(state.titleColor, ''),
    font: getComputedStyle(document.documentElement).getPropertyValue('--font-family').trim() || 'system-ui, sans-serif',
  };
}

/** `text` cut with an ellipsis to fit `max` px in the context's current font. */
function fitText(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s}…`;
}

/**
 * Draws the timer on a square canvas of side `size`: the ring emptying like
 * the page's dial, the digits, the phase above them and the subject below.
 * Paused, the digits dim and two bars sit where the phase goes.
 */
export function drawTimer(ctx, size, state, look, now) {
  const s = size;
  const left = secondsLeft(state, now);
  const pct = state.totalTime > 0 ? Math.max(0, Math.min(1, left / state.totalTime)) : 1;

  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, s, s);

  // The ring: a faint track, the time left on top of it, from the top, clockwise.
  const line = s * 0.05;
  const r = s / 2 - line / 2 - s * 0.05;
  ctx.lineWidth = line;
  ctx.strokeStyle = look.ring;
  ctx.globalAlpha = 0.16;
  ctx.beginPath(); ctx.arc(s / 2, s / 2, r, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
  if (pct > 0) {
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(s / 2, s / 2, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct); ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const inner = r * 1.5; // the width text may use inside the ring

  // Above the digits: the phase, or the paused sign.
  if (!state.running) {
    ctx.fillStyle = look.muted;
    const w = s * 0.018, h = s * 0.06, y = s * 0.3 - h / 2;
    ctx.fillRect(s / 2 - w * 2, y, w, h);
    ctx.fillRect(s / 2 + w, y, w, h);
  } else if (state.detail) {
    ctx.fillStyle = look.detail;
    ctx.font = `700 ${Math.round(s * 0.05)}px ${look.font}`;
    ctx.fillText(fitText(ctx, state.detail, inner), s / 2, s * 0.3);
  }

  // The digits.
  const clock = formatClock(left);
  ctx.fillStyle = look.text;
  ctx.globalAlpha = state.running ? 1 : 0.6;
  ctx.font = `800 ${Math.round(s * (clock.length > 5 ? 0.15 : 0.2))}px ${look.font}`;
  ctx.fillText(clock, s / 2, s * 0.49);
  ctx.globalAlpha = 1;

  // Below: the subject, after its colour dot.
  if (state.title) {
    ctx.font = `600 ${Math.round(s * 0.052)}px ${look.font}`;
    const dot = look.dot ? s * 0.022 : 0;
    const gap = dot ? s * 0.02 : 0;
    const text = fitText(ctx, state.title, inner - dot * 2 - gap);
    const w = ctx.measureText(text).width + (dot ? dot * 2 + gap : 0);
    const x = s / 2 - w / 2;
    if (dot) {
      ctx.fillStyle = look.dot;
      ctx.beginPath(); ctx.arc(x + dot, s * 0.67, dot, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = look.muted;
    ctx.textAlign = 'left';
    ctx.fillText(text, x + (dot ? dot * 2 + gap : 0), s * 0.67);
  }
}

/** Whether `video` floats right now (standard or Safari's own API). */
function isFloating(video) {
  return document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
}

/** A rejected promise carrying a DOMException named `name`. */
function failWith(name, message) {
  return Promise.reject(new DOMException(message, name));
}

/**
 * Gets the timer ready to float as a video (see the file header), BEFORE any
 * click: Safari on iPad only floats a video when the request is made in the
 * click itself, with nothing awaited first, and the video already playing.
 * So the canvas, its stream and a playing hidden video are set up here, and
 * enter() asks for the picture in picture as its very first step.
 *
 * Returns a handle:
 *   update(state)  hands it the latest timer state (repaints once)
 *   enter()        floats it; call it synchronously from a click. Returns the
 *                  browser's promise (rejects with NotAllowedError,
 *                  InvalidStateError, NotSupportedError…)
 *   exit()         stops floating; the video stays ready for the next enter()
 *   isOpen()       whether it floats right now
 *   dispose()      takes everything down (closes it first if it floats)
 * `onOpen` / `onClose` run each time it starts / stops floating, whoever
 * caused it (the page, the floating window's close button, the system).
 *
 * To spare the battery, the canvas is repainted 4 times a second only while
 * it floats or the timer runs; otherwise once per update(). The play / pause
 * handlers of the Media Session are only claimed while it floats.
 */
export function prepareVideoPip(first, { onOpen, onClose } = {}) {
  let state = first;
  let look = readLook(state);
  let open = false;
  let disposed = false;
  let stopTicker = null;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = VIDEO_SIZE;
  const ctx = canvas.getContext('2d');
  const paint = () => drawTimer(ctx, VIDEO_SIZE, state, look, Date.now());

  const stream = canvas.captureStream();
  paint(); // a first frame for the stream, so the video gets its size
  const video = document.createElement('video');
  video.muted = true;
  video.setAttribute('muted', '');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  // In the page and in the viewport, barely visible: Safari refuses to float a
  // video it considers hidden (zero size, fully transparent, off screen).
  Object.assign(video.style, {
    position: 'fixed', right: '0', bottom: '0', width: '16px', height: '16px',
    opacity: '0.01', pointerEvents: 'none',
  });
  video.srcObject = stream;
  document.body.appendChild(video);
  video.addEventListener('loadedmetadata', paint);
  video.play().catch(() => { /* retried by enter(), inside the click */ });

  // Repaint 4 times a second only while it floats or the timer runs.
  const syncTicker = () => {
    const wanted = !disposed && (open || state.running);
    if (wanted && !stopTicker) stopTicker = startTicker(paint, VIDEO_TICK_MS);
    else if (!wanted && stopTicker) { stopTicker(); stopTicker = null; }
  };

  // The floating window's play / pause button, only while it floats.
  const session = navigator.mediaSession;
  const setAction = (action, fn) => { try { session?.setActionHandler(action, fn); } catch { /* not offered */ } };
  const setPlayback = () => { if (session && open) session.playbackState = state.running ? 'playing' : 'paused'; };
  const claimSession = () => {
    setAction('play', () => { if (!state.running) state.onToggle?.(); });
    setAction('pause', () => { if (state.running) state.onToggle?.(); });
    setPlayback();
  };
  const releaseSession = () => {
    setAction('play', null);
    setAction('pause', null);
    if (session) session.playbackState = 'none';
  };

  const opened = () => {
    if (open || disposed) return;
    open = true;
    claimSession();
    syncTicker();
    paint();
    onOpen?.();
  };
  const closed = () => {
    if (!open) return;
    open = false;
    releaseSession();
    syncTicker();
    onClose?.();
  };

  video.addEventListener('enterpictureinpicture', opened);
  video.addEventListener('leavepictureinpicture', closed);
  video.addEventListener('webkitpresentationmodechanged', () => { if (isFloating(video)) opened(); else closed(); });
  // The video must keep playing for its frames to show: a pause that does not
  // come from the timer (the system, the floating window) is undone; the
  // timer's own play / pause goes through the Media Session above.
  video.addEventListener('pause', () => { if (!disposed) video.play().catch(() => {}); });

  syncTicker();

  function enter() {
    let request;
    // First, before anything else: the request must stay inside the click.
    if (video.requestPictureInPicture && document.pictureInPictureEnabled) request = video.requestPictureInPicture();
    else if (video.webkitSetPresentationMode) {
      try { video.webkitSetPresentationMode('picture-in-picture'); request = Promise.resolve(); }
      catch (error) { request = Promise.reject(error); }
    } else request = failWith('NotSupportedError', 'Picture in picture is not offered here');
    if (video.paused) video.play().catch(() => {});
    paint();
    // The standard API also says so by an event; either way opened() runs once.
    return request.then(() => { if (isFloating(video)) opened(); });
  }

  function exit() {
    if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
    else if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode('inline');
    closed();
  }

  return {
    update(next) {
      if (disposed) return;
      const restyle = next.running !== state.running || next.color !== state.color || next.titleColor !== state.titleColor;
      state = next;
      if (restyle) look = readLook(state);
      setPlayback();
      syncTicker();
      paint();
    },
    enter,
    exit,
    isOpen: () => open,
    dispose() {
      if (disposed) return;
      if (open) exit();
      disposed = true;
      syncTicker();
      stream.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      video.remove();
    },
  };
}
