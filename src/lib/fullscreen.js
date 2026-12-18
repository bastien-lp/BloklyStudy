/**
 * fullscreen — enter and leave the browser's full screen for the focus view.
 * --------------------------------------------------------------------------
 * Best effort on purpose: iPhones have no Fullscreen API for web pages, and
 * locking the orientation to landscape only works in full screen on some
 * Android browsers. The focus view covers the viewport by itself, so nothing
 * depends on either call succeeding.
 *
 * enterFullscreen() must run inside the click handler that asks for it:
 * browsers only grant full screen in response to a user gesture.
 */

export const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

export function enterFullscreen({ landscape = true } = {}) {
  const el = document.documentElement;
  const request = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!request) return;
  try {
    Promise.resolve(request.call(el, { navigationUI: 'hide' }))
      .then(() => {
        if (landscape) return screen.orientation?.lock?.('landscape');
        return undefined;
      })
      .catch(() => { /* refused or unsupported: the view still covers the page */ });
  } catch { /* same */ }
}

export function exitFullscreen() {
  try { screen.orientation?.unlock?.(); } catch { /* nothing was locked */ }
  if (!isFullscreen()) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try { Promise.resolve(exit?.call(document)).catch(() => {}); } catch { /* already left */ }
}
