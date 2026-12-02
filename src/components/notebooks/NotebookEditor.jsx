/**
 * NotebookEditor — writing in a notebook, full screen.
 * --------------------------------------------------------------------------
 * Pages are stacked vertically, like a scrolled notebook. Tools: pen (five
 * styles), highlighter, eraser (precise: cuts lines; or whole strokes),
 * lasso (select, then move / scale / rotate / recolour / duplicate / delete),
 * shapes, text boxes (tap to type; tap one to edit it) and images (placed in
 * the middle of the visible page, selected), with colours, any thickness,
 * undo / redo, zoom and adding pages. The bars are NotebookToolbar; the pages
 * are NotebookPage.
 *
 * Drawing instruments (ruler, set square, protractor, compass —
 * lib/geometryTools): one lies on a page at a time. Fingers move it and two
 * fingers turn it; a pen or the mouse moves it by its body and turns it by its
 * knob. A pen stroke starting against one of its edges follows that edge
 * (straight lines, rays at whole degrees, arcs), with the measure shown.
 *
 * Input (pointer events, so Apple Pencil, mouse and fingers share one path):
 *   - the stylus and the mouse write with the current tool;
 *   - "stylus only" (switched on by itself the first time a stylus touches a
 *     page, and toggleable): one finger scrolls, two fingers pinch to zoom.
 *     Off: one finger writes, two fingers scroll / zoom;
 *   - palm rejection: touches are ignored while the stylus is down and for a
 *     moment after it lifts;
 *   - the wheel scrolls; Ctrl/⌘ + wheel (a trackpad pinch) zooms.
 * The stroke in progress goes straight into an SVG path, once per frame,
 * from every point the device reported (coalesced events) plus where it
 * predicts the pen is going (predicted events), so the line keeps up with
 * the tip. React only hears about a stroke once it is finished.
 *
 * Each page holds { strokes, items }; undo / redo swap whole page contents.
 * Content is saved to this device (notebookStore) a moment after each change,
 * and at once when the page is hidden or the editor closes. Tool settings are
 * remembered too (notebookSettings).
 *
 * Props: { user, notebookId, onClose }
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from '../../i18n';
import NotebookPage from './NotebookPage';
import NotebookToolbar from './NotebookToolbar';
import {
  getNotebook, saveNotebook, loadPageContent, savePageContent, loadPdfBytes, saveAsset, loadAsset, newId, PAGE_W, A4_H,
} from '../../lib/notebookStore';
import { openPdf, closePdf } from '../../lib/pdf';
import { strokeGeometry, eraseAlong } from '../../lib/ink';
import { loadSettings, saveSettings } from '../../lib/notebookSettings';
import { shapePoints } from '../../lib/shapes';
import { lassoSelect, selectionBounds, handlePositions, bake, duplicate, remove, recolor } from '../../lib/inkSelection';
import { translate, scaleAbout, rotateAbout, svgMatrix, cssMatrix, isIdentity } from '../../lib/affine';
import { newTextItem, newImageItem, itemBounds, prepareImage } from '../../lib/notebookItems';
import {
  newInstrument, hitInstrument, pickEdge, snapTo, arcPoints, circleAngle, angleAround, turnTo, turnByKnob, openCompass,
  toWorld, formatCm,
} from '../../lib/geometryTools';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const MAX_BASE_W = 860;     // page width at zoom 1, at most
const PAGE_GAP = 28;
const SAVE_DELAY = 600;     // ms after the last change
const PALM_GRACE_MS = 450;  // touches ignored this long after the stylus lifts
const UNDO_MAX = 100;
const PREDICTED_MAX = 2;    // predicted points drawn ahead of the pen (never saved)
const GRAB_PX = 22;         // how close (screen px) a finger must be to a selection handle
const EDGE_PX = 18;         // how close (screen px) a pen must start to an instrument's edge to follow it
const DUPLICATE_OFFSET = 24;
const EMPTY = { strokes: [], items: [] };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const centroid = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const spread = pts => (pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
const pressureOf = (e, fallback = 0.5) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : fallback);

/** Writes a stroke's current shape into a live SVG path. */
function paintLive(el, stroke) {
  if (!el) return;
  const geo = strokeGeometry(stroke, true);
  el.setAttribute('d', geo.d);
  if (geo.line) {
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', stroke.color);
    el.setAttribute('stroke-width', stroke.size);
    el.setAttribute('stroke-opacity', geo.opacity);
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
  } else {
    el.setAttribute('fill', stroke.color);
    el.setAttribute('fill-opacity', geo.opacity);
    el.setAttribute('stroke', 'none');
  }
}

export default function NotebookEditor({ user, notebookId, onClose }) {
  const { t, lang } = useTranslation();
  const uid = user.uid;
  const [notebook, setNotebook] = useState(null);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState(null);
  const [content, setContent] = useState({});      // pageId → { strokes, items }
  const [tool, setTool] = useState('pen');
  const [settings, setSettings] = useState(loadSettings);
  const [penOnly, setPenOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [resZoom, setResZoom] = useState(1);       // zoom the PDF bitmaps are drawn for (lags during a pinch)
  const [baseW, setBaseW] = useState(MAX_BASE_W);
  const [activePage, setActivePage] = useState(null);
  const [selection, setSelection] = useState(null); // { pageId, ids } — lasso tool
  const [editing, setEditing] = useState(null);     // text box being typed in: { pageId, item, isNew }
  const [assetUrls, setAssetUrls] = useState({});   // assetId → object URL of the image
  const [instrument, setInstrument] = useState(null); // drawing instrument on a page (geometryTools)
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'error'

  const scrollRef = useRef(null);
  const contentRef = useRef({});
  const notebookRef = useRef(null);
  const zoomRef = useRef(1);
  const pendingScroll = useRef(null);
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const liveRefs = useRef(new Map());              // pageId → live elements (see NotebookPage)
  const editRef = useRef(null);                    // same as `editing`, plus the text as typed so far
  const urlsRef = useRef({});                      // object URLs to revoke when the editor closes
  const imageInputRef = useRef(null);
  const raf = useRef(0);
  const dirty = useRef(new Set());
  const saveTimer = useRef(null);
  const penOnlyChosen = useRef(false);             // the user toggled it: stop switching it automatically
  const g = useRef({ draw: null, touches: new Map(), pan: null, penDown: false, penUpAt: 0 });

  useEffect(() => { saveSettings(settings); }, [settings]);

  // ── Loading ──
  useEffect(() => {
    let cancelled = false;
    let doc = null;
    (async () => {
      try {
        const nb = await getNotebook(uid, notebookId);
        if (!nb) throw new Error('missing');
        const pages = await Promise.all(nb.pages.map(p => loadPageContent(uid, nb.id, p.id)));
        if (nb.kind === 'pdf') {
          const bytes = await loadPdfBytes(uid, nb.id);
          if (bytes) doc = await openPdf(bytes.slice(0));
        }
        if (cancelled) { closePdf(doc); return; }
        notebookRef.current = nb;
        contentRef.current = Object.fromEntries(nb.pages.map((p, i) => [p.id, pages[i]]));
        setNotebook(nb);
        setContent(contentRef.current);
        setPdf(doc);
      } catch {
        if (!cancelled) setError(t('notebooks.openFailed'));
      }
    })();
    return () => { cancelled = true; closePdf(doc); };
  }, [uid, notebookId, t]);

  // ── Saving ──
  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const ids = [...dirty.current];
    if (!ids.length || !notebookRef.current) return;
    dirty.current.clear();
    setSaveState('saving');
    try {
      const nbId = notebookRef.current.id;
      await Promise.all(ids.map(pid => savePageContent(uid, nbId, pid, contentRef.current[pid] || EMPTY)));
      notebookRef.current = await saveNotebook(uid, notebookRef.current); // bumps updatedAt
      setSaveState('saved');
    } catch {
      ids.forEach(id => dirty.current.add(id)); // try again with the next change
      setSaveState('error');
    }
  }, [uid]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  /** Replaces a page's content: state, mirror, and a save shortly after. */
  function commit(pageId, next) {
    contentRef.current = { ...contentRef.current, [pageId]: next };
    setContent(contentRef.current);
    dirty.current.add(pageId);
    setSaveState('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, SAVE_DELAY);
  }

  function record(pageId, before, after) {
    undoStack.current.push({ pageId, before, after });
    if (undoStack.current.length > UNDO_MAX) undoStack.current.shift();
    redoStack.current = [];
    setHistory({ undo: undoStack.current.length, redo: 0 });
  }

  function undo() {
    const a = undoStack.current.pop();
    if (!a) return;
    redoStack.current.push(a);
    commit(a.pageId, a.before);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  function redo() {
    const a = redoStack.current.pop();
    if (!a) return;
    undoStack.current.push(a);
    commit(a.pageId, a.after);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  useEffect(() => {
    function onKey(e) {
      if (selection && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSelection(); return; }
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Selection (lasso) ──
  function chooseTool(id) {
    if (editRef.current) finishText();
    setTool(id);
    if (id !== 'lasso') setSelection(null);
  }

  /** Applies `change(content, ids)` → { content, ids } to the selection, undoably. */
  function editSelection(change) {
    if (!selection) return;
    const before = contentRef.current[selection.pageId] || EMPTY;
    const res = change(before, selection.ids);
    commit(selection.pageId, res.content);
    record(selection.pageId, before, res.content);
    setSelection(res.ids?.length ? { pageId: selection.pageId, ids: res.ids } : null);
  }

  function deleteSelection() {
    editSelection((c, ids) => ({ content: remove(c, ids), ids: [] }));
  }
  function duplicateSelection() {
    editSelection((c, ids) => duplicate(c, ids, DUPLICATE_OFFSET));
  }
  function recolorSelection(color) {
    editSelection((c, ids) => ({ content: recolor(c, ids, color), ids }));
  }

  // ── Text boxes ──
  /** Opens a text box for typing: an existing one, or a new one (`isNew`). */
  function beginText(pageId, item, isNew) {
    editRef.current = { pageId, item, isNew };
    setEditing(editRef.current);
    setActivePage(pageId);
  }

  // Pages are memoised: they get callbacks that keep one identity.
  const finishTextRef = useRef(null);
  useEffect(() => { finishTextRef.current = finishText; });
  const onTextDone = useCallback(() => finishTextRef.current?.(), []);

  const onTextInput = useCallback((text, h) => {
    if (editRef.current) editRef.current = { ...editRef.current, item: { ...editRef.current.item, text, h } };
  }, []);

  /** Closes the text box: saves it (undoably), or drops it when it is left empty. */
  function finishText() {
    const e = editRef.current;
    editRef.current = null;
    setEditing(null);
    if (!e) return;
    const before = contentRef.current[e.pageId] || EMPTY;
    const empty = !e.item.text.trim();
    const original = before.items.find(it => it.id === e.item.id);
    if (e.isNew && empty) return;
    if (original && original.text === e.item.text && original.size === e.item.size && original.color === e.item.color) return;
    const others = before.items.filter(it => it.id !== e.item.id);
    const items = empty ? others : e.isNew ? [...others, e.item] : before.items.map(it => (it.id === e.item.id ? e.item : it));
    const after = { ...before, items };
    commit(e.pageId, after);
    record(e.pageId, before, after);
  }

  /** Settings change; a text box being typed in follows the new colour and size. */
  function changeSettings(update) {
    const next = typeof update === 'function' ? update(settings) : update;
    setSettings(next);
    const e = editRef.current;
    if (e && (e.item.color !== next.color.pen || e.item.size !== next.size.text)) {
      editRef.current = { ...e, item: { ...e.item, color: next.color.pen, size: next.size.text } };
      setEditing(editRef.current);
    }
  }

  // ── Images ──
  // Object URLs for the images on the pages, created as they are needed.
  useEffect(() => {
    const nbId = notebook?.id;
    if (!nbId) return;
    const wanted = new Set();
    for (const c of Object.values(content)) for (const it of c.items || []) if (it.type === 'image') wanted.add(it.assetId);
    for (const id of wanted) {
      if (urlsRef.current[id] !== undefined) continue;
      urlsRef.current[id] = null; // loading
      loadAsset(uid, nbId, id).then(blob => {
        if (!blob) return;
        urlsRef.current[id] = URL.createObjectURL(blob);
        setAssetUrls({ ...urlsRef.current });
      }).catch(() => { delete urlsRef.current[id]; });
    }
  }, [content, notebook, uid]);

  useEffect(() => {
    const urls = urlsRef.current; // filled in place, never replaced
    return () => { for (const url of Object.values(urls)) if (url) URL.revokeObjectURL(url); };
  }, []);

  const assetUrl = useCallback(id => assetUrls[id] || undefined, [assetUrls]);

  /** The page in the middle of the screen, and the centre of its visible part (page units). */
  function visiblePage() {
    const root = scrollRef.current;
    const v = root.getBoundingClientRect();
    const el = document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2)?.closest?.('[data-page-id]')
      || root.querySelector('[data-page-id]');
    const page = notebookRef.current.pages.find(p => p.id === el.dataset.pageId);
    const r = el.getBoundingClientRect();
    const cx = (Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2;
    const cy = (Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2;
    return { page, center: toPage({ clientX: cx, clientY: cy }, el, page) };
  }

  /** Places an image in the middle of the visible page, selected, ready to be moved or resized. */
  async function insertImage(file) {
    if (!file || !notebookRef.current) return;
    try {
      const { page, center } = visiblePage();
      const { blob, width, height } = await prepareImage(file);
      const assetId = await saveAsset(uid, notebookRef.current.id, blob);
      urlsRef.current[assetId] = URL.createObjectURL(blob);
      setAssetUrls({ ...urlsRef.current });
      const fit = Math.min(1, (page.w * 0.7) / width, (page.h * 0.6) / height);
      const w = width * fit, h = height * fit;
      const item = newImageItem(assetId, { x: center[0] - w / 2, y: center[1] - h / 2, w, h });
      const before = contentRef.current[page.id] || EMPTY;
      const after = { ...before, items: [...before.items, item] };
      commit(page.id, after);
      record(page.id, before, after);
      setTool('lasso');
      setActivePage(page.id);
      setSelection({ pageId: page.id, ids: [item.id] });
    } catch {
      setSaveState('error');
    }
  }

  // ── Drawing instruments ──
  /** Puts an instrument in the middle of the visible page; choosing the one in use puts it away. */
  function placeInstrument(type) {
    if (!notebookRef.current) return;
    if (instrument?.type === type) { setInstrument(null); return; }
    const { page, center } = visiblePage();
    setInstrument(newInstrument(type, page.id, center));
    setActivePage(page.id);
  }

  /** The instrument after a gesture that started on it (move, turn, open the compass, twist). */
  function instrumentAt(d, p) {
    const i0 = d.inst0;
    if (d.mode === 'move') return { ...i0, x: i0.x + p[0] - d.start[0], y: i0.y + p[1] - d.start[1] };
    if (d.mode === 'pencil') return openCompass(i0, p);
    return turnByKnob(i0, p); // the knob follows the pointer
  }

  /** Two fingers on an instrument: it follows their middle and turns with them. */
  function twistInstrument(d) {
    const [a, b] = [...d.fingers.values()];
    const [a0, b0] = [d.fingers0.get(d.ids[0]), d.fingers0.get(d.ids[1])];
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(b0[1] - a0[1], b0[0] - a0[0]);
    const dx = (a[0] + b[0] - a0[0] - b0[0]) / 2, dy = (a[1] + b[1] - a0[1] - b0[1]) / 2;
    const i0 = d.inst0;
    return turnTo({ ...i0, x: i0.x + dx, y: i0.y + dy }, i0.angle + (turn * 180) / Math.PI);
  }

  /** Shows the measure of a stroke following an instrument next to the pen (or hides it). */
  function showReadout(pageId, text, at) {
    const el = liveRefs.current.get(pageId)?.readout;
    if (!el) return;
    if (!text) { el.setAttribute('visibility', 'hidden'); return; }
    el.textContent = text;
    el.setAttribute('x', at[0] + 14);
    el.setAttribute('y', at[1] - 14);
    el.setAttribute('visibility', 'visible');
  }

  /** The stroke of a pen following an instrument's edge, once the pen is at `p`. */
  function followEdge(d, p, pressure) {
    const snap = d.snap;
    const { edge } = snap;
    let pts;
    let readout;
    if (edge.kind === 'line') {
      const q = snapTo(edge, p);
      pts = [snap.start, q];
      readout = formatCm(Math.hypot(q[0] - snap.start[0], q[1] - snap.start[1]), lang);
    } else if (edge.kind === 'ray') {
      const q = snapTo(edge, p);
      pts = [toWorld(edge.inst, [0, 0]), q];
      readout = `${Math.round(angleAround(edge.inst, q))}°`;
    } else {
      // Arcs: follow the angle continuously, so circling round adds up (and backing off takes back).
      const a = circleAngle(edge.inst, p);
      let delta = a - snap.lastAngle;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      snap.lastAngle = a;
      snap.swept += delta;
      pts = arcPoints(edge, snap.angle0, snap.angle0 + snap.swept);
      readout = `${Math.round(Math.abs((snap.swept * 180) / Math.PI))}°`;
    }
    d.stroke.points = pts.map(([x, y]) => [x, y, pressure]);
    showReadout(d.page.id, readout, pts[pts.length - 1]);
  }

  // ── Layout: page width and zoom ──
  // The observer reports the size once when it starts, then on every change.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBaseW(Math.min(MAX_BASE_W, Math.max(240, el.clientWidth - 2 * PAGE_GAP))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [notebook]);

  // Keep the point under the fingers (or the cursor) still while zooming.
  useLayoutEffect(() => {
    const p = pendingScroll.current;
    if (!p || !scrollRef.current) return;
    pendingScroll.current = null;
    scrollRef.current.scrollLeft = p.left;
    scrollRef.current.scrollTop = p.top;
  }, [zoom]);

  // PDF bitmaps are redrawn for the new zoom once it rests.
  useEffect(() => {
    const id = setTimeout(() => setResZoom(zoom), 220);
    return () => clearTimeout(id);
  }, [zoom]);

  /** Zooms to `next`, keeping the point `anchor` (client coordinates) still. */
  const zoomTo = useCallback((next, anchor) => {
    const el = scrollRef.current;
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (!el || z === zoomRef.current) return;
    const r = el.getBoundingClientRect();
    const at = anchor || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const ratio = z / zoomRef.current;
    pendingScroll.current = {
      left: (el.scrollLeft + at.x - r.left) * ratio - (at.x - r.left),
      top: (el.scrollTop + at.y - r.top) * ratio - (at.y - r.top),
    };
    zoomRef.current = z;
    setZoom(z);
  }, []);

  // Ctrl/⌘ + wheel (and trackpad pinches, which arrive as such) zooms.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onWheel(e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [notebook, zoomTo]);

  // ── The stroke in progress ──
  const onLive = useCallback((pageId, els) => {
    if (els) liveRefs.current.set(pageId, els);
    else liveRefs.current.delete(pageId);
  }, []);

  function renderLive() {
    raf.current = 0;
    const d = g.current.draw;
    if (!d) return;
    const live = liveRefs.current.get(d.page.id);
    if (!live) { requestLive(); return; } // the live paths are mounting: next frame
    if (d.kind === 'ink') {
      const pts = d.predicted?.length ? d.stroke.points.concat(d.predicted) : d.stroke.points;
      paintLive(d.stroke.tool === 'highlighter' ? live.hl : live.ink, { ...d.stroke, points: pts });
    } else if (d.kind === 'shape') {
      paintLive(live.ink, { ...d.stroke, points: shapePoints(d.stroke.shape, d.start, d.end, d.stroke.size) });
    } else if (d.kind === 'lasso') {
      live.lasso?.setAttribute('d', `M${d.pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')} Z`);
    } else if (d.kind === 'transform') {
      for (const el of live.selection.svg) el.setAttribute('transform', svgMatrix(d.m));
      for (const el of live.selection.html) el.style.transform = cssMatrix(d.m, d.pxPerUnit);
    } else if (d.kind === 'erase' && live.eraser) {
      live.eraser.setAttribute('cx', d.last[0]);
      live.eraser.setAttribute('cy', d.last[1]);
      live.eraser.setAttribute('r', d.radius);
      live.eraser.setAttribute('visibility', 'visible');
    }
  }
  function requestLive() { if (!raf.current) raf.current = requestAnimationFrame(renderLive); }
  function clearLive(pageId) {
    const live = liveRefs.current.get(pageId);
    live?.hl?.setAttribute('d', '');
    live?.ink?.setAttribute('d', '');
    live?.lasso?.setAttribute('d', '');
    live?.eraser?.setAttribute('visibility', 'hidden');
    live?.selection?.svg.forEach(el => el.removeAttribute('transform'));
    live?.selection?.html.forEach(el => { el.style.transform = ''; });
  }

  /** Page coordinates of a pointer event over a page element. */
  function toPage(e, el, page) {
    const r = el.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * page.w, ((e.clientY - r.top) / r.height) * page.h];
  }

  /** Erases along the eraser's path since its last position. */
  function eraseTo(x, y) {
    const d = g.current.draw;
    const page = contentRef.current[d.page.id] || EMPTY;
    const next = eraseAlong(page.strokes, d.last, [x, y], d.radius, d.precise);
    d.last = [x, y];
    if (next !== page.strokes) commit(d.page.id, { ...page, strokes: next });
  }

  /**
   * With the lasso: grab a handle or the selection box of this page, or start
   * a new loop. Returns the gesture to begin.
   */
  function lassoGesture(base, page, x, y) {
    const pageContent = contentRef.current[page.id] || EMPTY;
    const bounds = selection?.pageId === page.id ? selectionBounds(pageContent, selection.ids) : null;
    if (bounds) {
      const pxPerUnit = base.el.getBoundingClientRect().width / page.w;
      const unitsPerPx = 1 / pxPerUnit;
      const reach = GRAB_PX * unitsPerPx;
      const h = handlePositions(bounds, unitsPerPx);
      const near = ([hx, hy]) => Math.hypot(x - hx, y - hy) <= reach;
      const center = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
      const t = {
        ...base, kind: 'transform', start: [x, y], center, anchor: [bounds[0], bounds[1]], m: [1, 0, 0, 1, 0, 0], pxPerUnit,
      };
      if (near(h.rotate)) return { ...t, mode: 'rotate' };
      if (near(h.scale)) return { ...t, mode: 'scale' };
      if (x >= bounds[0] - reach && x <= bounds[2] + reach && y >= bounds[1] - reach && y <= bounds[3] + reach) return { ...t, mode: 'move' };
    }
    setSelection(null);
    return { ...base, kind: 'lasso', pts: [[x, y]] };
  }

  /** The matrix of a selection gesture once the pointer is at (x, y). */
  function transformAt(d, x, y) {
    const [sx, sy] = d.start;
    if (d.mode === 'move') return translate(x - sx, y - sy);
    if (d.mode === 'rotate') {
      const [cx, cy] = d.center;
      return rotateAbout(Math.atan2(y - cy, x - cx) - Math.atan2(sy - cy, sx - cx), d.center);
    }
    // Uniform scale from the opposite corner, along the drag.
    const [ax, ay] = d.anchor;
    const vx = sx - ax, vy = sy - ay;
    const s = ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1);
    return scaleAbout(Math.max(0.05, s), d.anchor);
  }

  function startDraw(e, el, page) {
    const [x, y] = toPage(e, el, page);
    const base = { id: e.pointerId, pointerType: e.pointerType, el, page };
    if (tool === 'lasso') {
      g.current.draw = lassoGesture(base, page, x, y);
    } else if (tool === 'text') {
      // Resolved when the pointer lifts (see finishDraw): a tap opens a text box.
      g.current.draw = { ...base, kind: 'text', start: [x, y], client: [e.clientX, e.clientY], moved: false };
    } else if (tool === 'shape') {
      g.current.draw = {
        ...base, kind: 'shape', start: [x, y], end: [x, y],
        stroke: { id: newId(), tool: 'shape', shape: settings.shapeType, color: settings.color.pen, size: settings.size.pen, pen: false },
      };
    } else if (tool === 'eraser') {
      g.current.draw = {
        ...base, kind: 'erase', before: contentRef.current[page.id] || EMPTY, last: [x, y],
        radius: settings.size.eraser, precise: settings.eraserPrecise,
      };
      eraseTo(x, y);
    } else {
      const stroke = {
        id: newId(), tool, color: settings.color[tool], size: settings.size[tool],
        pen: e.pointerType === 'pen', points: [[x, y, pressureOf(e)]],
      };
      if (tool === 'pen') stroke.style = settings.penStyle;
      g.current.draw = { ...base, kind: 'ink', stroke, predicted: null };
      // Starting against an instrument's edge: the line follows it.
      if (instrument?.pageId === page.id) {
        const pxPerUnit = el.getBoundingClientRect().width / page.w;
        const edge = pickEdge(instrument, [x, y], EDGE_PX / pxPerUnit);
        if (edge) {
          const start = snapTo(edge, [x, y]);
          const angle0 = edge.kind === 'circle' ? circleAngle(instrument, [x, y]) : 0;
          g.current.draw.snap = { edge, start, angle0, lastAngle: angle0, swept: 0 };
          followEdge(g.current.draw, [x, y], pressureOf(e));
        }
      }
    }
    setActivePage(page.id);
    requestLive();
  }

  function finishDraw(cancelled = false) {
    const d = g.current.draw;
    g.current.draw = null;
    if (!d) return;
    const pid = d.page.id;
    const before = contentRef.current[pid] || EMPTY;
    const add = stroke => {
      const after = { ...before, strokes: [...before.strokes, stroke] };
      commit(pid, after);
      record(pid, before, after);
    };
    if (d.kind === 'ink') {
      if (!cancelled) add(d.stroke);
    } else if (d.kind === 'shape') {
      // A tap is not a shape: it needs some extent.
      if (!cancelled && Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) > 3) {
        add({ ...d.stroke, points: shapePoints(d.stroke.shape, d.start, d.end, d.stroke.size) });
      }
    } else if (d.kind === 'lasso') {
      const ids = cancelled ? [] : lassoSelect(before, d.pts);
      setSelection(ids.length ? { pageId: pid, ids } : null);
    } else if (d.kind === 'text') {
      if (!cancelled && !d.moved) {
        // A tap: edit the text box under it, or open a new one there.
        const [x, y] = d.start;
        const hit = before.items.find(it => {
          if (it.type !== 'text') return false;
          const [x0, y0, x1, y1] = itemBounds(it);
          return x >= x0 && x <= x1 && y >= y0 && y <= y1;
        });
        const size = settings.size.text;
        if (hit) beginText(pid, hit, false);
        else beginText(pid, newTextItem(x, y - size * 0.75, { size, color: settings.color.pen }), true);
      }
    } else if (d.kind === 'transform') {
      if (!cancelled && !isIdentity(d.m)) {
        const after = bake(before, selection.ids, d.m);
        commit(pid, after);
        record(pid, before, after);
      }
    } else if (before !== d.before) {
      record(pid, d.before, before);
    }
    // Same task as the commit: React draws the finished stroke before the next paint.
    clearLive(pid);
    showReadout(pid, null);
  }

  function startPan() {
    const el = scrollRef.current;
    const pts = [...g.current.touches.values()];
    g.current.pan = { last: centroid(pts), dist: spread(pts), zoom: zoomRef.current, count: pts.length, el };
  }

  function movePan() {
    const pan = g.current.pan;
    const pts = [...g.current.touches.values()];
    if (!pan || !pts.length) return;
    if (pts.length !== pan.count) { startPan(); return; } // a finger landed or lifted: new baseline
    const c = centroid(pts);
    if (pts.length >= 2 && pan.dist > 0) zoomTo(pan.zoom * (spread(pts) / pan.dist), c);
    pan.el.scrollLeft -= c.x - pan.last.x;
    pan.el.scrollTop -= c.y - pan.last.y;
    pan.last = c;
  }

  function onPointerDown(e) {
    const s = g.current;
    // The text box being typed in handles its own pointer (caret, selection);
    // a press anywhere else closes it.
    if (e.target.closest?.('textarea')) return;
    if (editRef.current) { finishText(); return; }

    // A second finger while one moves the instrument: twist it.
    const held = s.draw;
    if (held?.kind === 'instrument' && held.pointerType === 'touch' && e.pointerType === 'touch' && held.fingers.size === 1) {
      held.fingers.set(e.pointerId, toPage(e, held.el, held.page));
      held.ids = [...held.fingers.keys()];
      held.fingers0 = new Map(held.fingers);
      held.inst0 = instrument;
      held.mode = 'twist';
      scrollRef.current.setPointerCapture(e.pointerId);
      return;
    }
    // A press on the instrument moves or turns it: a finger anywhere on it,
    // a pen or the mouse away from its edges (near one, they draw along it).
    if (instrument && !s.draw && !(e.pointerType === 'mouse' && e.button !== 0)) {
      const el = e.target.closest?.('[data-page-id]');
      const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
      const finger = e.pointerType === 'touch';
      const palm = finger && (s.penDown || performance.now() - s.penUpAt < PALM_GRACE_MS);
      if (page?.id === instrument.pageId && !palm) {
        const p = toPage(e, el, page);
        const pxPerUnit = el.getBoundingClientRect().width / page.w;
        const hit = hitInstrument(instrument, p, GRAB_PX / pxPerUnit, finger);
        if (hit) {
          e.preventDefault();
          scrollRef.current.setPointerCapture(e.pointerId);
          s.draw = {
            id: e.pointerId, pointerType: e.pointerType, el, page, kind: 'instrument',
            mode: hit === 'body' || hit === 'needle' ? 'move' : hit, start: p, inst0: instrument,
            fingers: new Map([[e.pointerId, p]]), fingers0: null, ids: [e.pointerId],
          };
          setActivePage(page.id);
          return;
        }
      }
    }

    if (e.pointerType === 'touch') {
      // Palm rejection: a hand resting on the screen while the stylus writes.
      if (s.penDown || performance.now() - s.penUpAt < PALM_GRACE_MS) return;
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      scrollRef.current.setPointerCapture(e.pointerId);
      if (penOnly || s.touches.size > 1) {
        // A second finger means the first one was a gesture, not a line.
        if (s.draw?.pointerType === 'touch') finishDraw(true);
        startPan();
        return;
      }
    } else if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (e.pointerType === 'pen') {
      s.penDown = true;
      if (!penOnlyChosen.current && !penOnly) setPenOnly(true);
    }
    const el = e.target.closest?.('[data-page-id]');
    const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
    if (!page || s.draw) return;
    e.preventDefault();
    if (e.pointerType !== 'touch') scrollRef.current.setPointerCapture(e.pointerId);
    startDraw(e, el, page);
  }

  function onPointerMove(e) {
    const s = g.current;
    const held = s.draw;
    if (held?.kind === 'instrument' && held.fingers.has(e.pointerId)) {
      const p = toPage(e.nativeEvent, held.el, held.page);
      held.fingers.set(e.pointerId, p);
      setInstrument(held.mode === 'twist' ? twistInstrument(held) : instrumentAt(held, p));
      return;
    }
    if (s.touches.has(e.pointerId)) {
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.pan) { movePan(); return; }
    }
    const d = s.draw;
    if (!d || d.id !== e.pointerId) return;
    const ne = e.nativeEvent;
    if (d.kind === 'text') {
      // More than a few pixels: a drag, not a tap.
      if (Math.hypot(ne.clientX - d.client[0], ne.clientY - d.client[1]) > 8) d.moved = true;
      return;
    }
    if (d.kind === 'shape' || d.kind === 'transform') {
      // Only where the pointer is now matters.
      const [x, y] = toPage(ne, d.el, d.page);
      if (d.kind === 'shape') d.end = [x, y];
      else d.m = transformAt(d, x, y);
      requestLive();
      return;
    }
    if (d.kind === 'ink' && d.snap) {
      // Following an instrument: the line is rebuilt from the edge, only the pen's position matters.
      followEdge(d, toPage(ne, d.el, d.page), pressureOf(ne));
      requestLive();
      return;
    }
    const events = ne.getCoalescedEvents?.() || [];
    for (const ev of events.length ? events : [ne]) {
      const [x, y] = toPage(ev, d.el, d.page);
      if (d.kind === 'ink') d.stroke.points.push([x, y, pressureOf(ev)]);
      else if (d.kind === 'lasso') d.pts.push([x, y]);
      else eraseTo(x, y);
    }
    if (d.kind === 'ink') {
      const lastP = d.stroke.points[d.stroke.points.length - 1][2];
      d.predicted = (ne.getPredictedEvents?.() || []).slice(0, PREDICTED_MAX)
        .map(ev => [...toPage(ev, d.el, d.page), lastP]);
    }
    requestLive();
  }

  function onPointerUp(e) {
    const s = g.current;
    const held = s.draw;
    if (held?.kind === 'instrument' && held.fingers.has(e.pointerId)) {
      held.fingers.delete(e.pointerId);
      if (held.fingers.size) {
        // Twist down to one finger: that one keeps moving the instrument.
        const [id, p] = [...held.fingers.entries()][0];
        Object.assign(held, { id, mode: 'move', start: p, inst0: instrument });
      } else {
        s.draw = null;
      }
      return;
    }
    if (s.touches.delete(e.pointerId)) {
      if (s.pan) { if (s.touches.size) startPan(); else s.pan = null; }
    }
    if (s.draw?.id === e.pointerId) {
      const d = s.draw;
      finishDraw(e.type === 'pointercancel' && (d.kind !== 'ink' || d.stroke.points.length < 2));
    }
    if (e.pointerType === 'pen') { s.penDown = false; s.penUpAt = performance.now(); }
  }

  function addPage() {
    const nb = notebookRef.current;
    const page = { id: newId(), w: PAGE_W, h: A4_H };
    const next = { ...nb, pages: [...nb.pages, page] };
    notebookRef.current = next;
    contentRef.current = { ...contentRef.current, [page.id]: EMPTY };
    setContent(contentRef.current);
    setNotebook(next);
    saveNotebook(uid, next).then(saved => { notebookRef.current = saved; }).catch(() => setSaveState('error'));
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
  }

  async function close() {
    await flush();
    onClose();
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={notebook?.title || t('notebooks.title')}
      style={{ position: 'fixed', inset: 0, zIndex: 2500, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-base)', fontFamily: 'var(--font-family)' }}>

      <NotebookToolbar title={notebook?.title} onBack={close}
        tool={tool} onTool={chooseTool} settings={settings} onSettings={changeSettings}
        selectionCount={selection?.ids.length || 0} onDeleteSelection={deleteSelection}
        onDuplicateSelection={duplicateSelection} onRecolorSelection={recolorSelection}
        onClearSelection={() => setSelection(null)} onPickImage={() => imageInputRef.current?.click()}
        instrumentType={instrument?.type || null} onInstrument={placeInstrument}
        history={history} onUndo={undo} onRedo={redo} saveState={saveState}
        penOnly={penOnly} onTogglePenOnly={() => { penOnlyChosen.current = true; setPenOnly(v => !v); }}
        zoom={zoom} onZoomIn={() => zoomTo(zoomRef.current * 1.25)} onZoomOut={() => zoomTo(zoomRef.current / 1.25)}
        onZoomReset={() => zoomTo(1)} onAddPage={addPage} canAddPage={Boolean(notebook)}
        pxPerUnit={(baseW * zoom) / PAGE_W} />
      <input ref={imageInputRef} type="file" accept="image/*" hidden
        onChange={e => { insertImage(e.target.files?.[0]); e.target.value = ''; }} />

      {error ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{error}</div>
      ) : !notebook ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{t('common.loading')}</div>
      ) : (
        <div ref={scrollRef}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          style={{ flex: 1, overflow: 'auto', touchAction: 'none', overscrollBehavior: 'contain',
            cursor: tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair', WebkitUserSelect: 'none', userSelect: 'none',
            WebkitTouchCallout: 'none' }}>
          <div style={{ width: 'max-content', minWidth: '100%', display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: PAGE_GAP, padding: PAGE_GAP, boxSizing: 'border-box' }}>
            {notebook.pages.map(page => (
              <NotebookPage key={page.id} page={page} paper={page.pdfPage ? 'blank' : notebook.paper}
                width={baseW * zoom} resWidth={baseW * resZoom} content={content[page.id] || EMPTY}
                pdf={pdf} active={activePage === page.id} scrollRootRef={scrollRef} onLive={onLive}
                selectedIds={selection?.pageId === page.id ? selection.ids : null} assetUrl={assetUrl}
                editing={editing?.pageId === page.id ? editing.item : null}
                onTextInput={onTextInput} onTextDone={onTextDone}
                instrument={instrument?.pageId === page.id ? instrument : null} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
