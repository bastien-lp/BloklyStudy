/**
 * screenShape — drawing right up to the edge of a phone's screen.
 * --------------------------------------------------------------------------
 * Two things stand between a web page and the real edge of a display, and the
 * focus view's border (components/FocusFullscreen) needs both:
 *
 *   - THE SAFE AREA. Held sideways, a phone keeps the page clear of its notch:
 *     the page is a rectangle in the middle, and a border along its edges is a
 *     rectangle too, far from the phone's outline. `viewport-fit=cover` gives
 *     the page the whole screen. The rest of the app is laid out for the safe
 *     area, so it is only asked for while the focus view is open
 *     (coverScreen), and index.html is left as it is.
 *
 *   - THE CORNERS. No browser tells a display's corner radius. Apple's are
 *     known for each screen size; other phones get a usual one.
 */

/** Corner radius of Apple screens, by "short×long" side in CSS pixels. */
const APPLE_CORNERS = {
  '375x812': 41, '414x896': 41, '390x844': 47, '428x926': 53, '393x852': 55, '430x932': 55,
  '402x874': 62, '420x912': 62, '440x956': 62,
  '320x568': 0, '375x667': 0, '414x736': 0, // with a home button: square
  '744x1133': 21, '820x1180': 18, '834x1194': 18, '834x1210': 18, '1024x1366': 18, '1032x1376': 18,
  '768x1024': 0, '810x1080': 0, '834x1112': 0,
};
const PHONE_CORNER = 40;
const TABLET_CORNER = 18;
/** A screen whose short side is at most this is a phone. */
const PHONE_MAX = 500;

const isTouch = () => (window.matchMedia?.('(any-pointer: coarse)').matches ?? false) || navigator.maxTouchPoints > 0;
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // an iPad says it is a Mac

/** The screen's corner radius in CSS pixels: 0 on a computer. */
export function screenCorner() {
  const short = Math.min(window.screen.width, window.screen.height);
  const long = Math.max(window.screen.width, window.screen.height);
  if (!isTouch()) return 0;
  const known = isApple() ? APPLE_CORNERS[`${short}x${long}`] : undefined;
  if (known !== undefined) return known;
  if (short <= PHONE_MAX) return PHONE_CORNER;
  // A large touch screen: a tablet, unless a mouse is its main pointer (a laptop).
  return window.matchMedia?.('(pointer: coarse)').matches ? TABLET_CORNER : 0;
}

/**
 * Gives the page the whole screen, notch side included, until the returned
 * function is called.
 */
export function coverScreen() {
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return () => {};
  const before = meta.content;
  if (/viewport-fit/.test(before)) return () => {};
  meta.content = `${before}, viewport-fit=cover`;
  return () => { meta.content = before; };
}
