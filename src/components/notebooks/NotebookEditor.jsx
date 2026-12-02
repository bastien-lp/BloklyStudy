/**
 * NotebookEditor — writing in a notebook, full screen.
 * --------------------------------------------------------------------------
 * Pages are stacked vertically, like a scrolled notebook. Tools: pen,
 * highlighter, stroke eraser; colours and three sizes each; undo / redo;
 * zoom; adding a page.
 *
 * Input (pointer events, so Apple Pencil, mouse and fingers share one path):
 *   - the stylus and the mouse write with the current tool;
 *   - "stylus only" (switched on by itself the first time a stylus touches a
 *     page, and toggleable): one finger scrolls, two fingers pinch to zoom.
 *     Off: one finger writes, two fingers scroll / zoom;
 *   - palm rejection: touches are ignored while the stylus is down and for a
 *     moment after it lifts;
 *   - the wheel scrolls; Ctrl/⌘ + wheel (a trackpad pinch) zooms.
 * The stroke in progress is drawn once per frame from every point the device
 * reported (coalesced events), on a canvas of its own; finished strokes are
 * drawn by NotebookPage.
 *
 * Ink is saved to this device (notebookStore) a moment after each change, and
 * at once when the page is hidden or the editor closes.
 *
 * Props: { user, notebookId, onClose }
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft, Pen, Highlighter, Eraser, Undo2, Redo2, ZoomIn, ZoomOut, Plus, PenLine, Check, AlertTriangle,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import NotebookPage from './NotebookPage';
import { getNotebook, saveNotebook, loadInk, saveInk, loadPdfBytes, newId, PAGE_W, A4_H } from '../../lib/notebookStore';
import { openPdf, closePdf } from '../../lib/pdf';
import {
  PEN_COLORS, HIGHLIGHT_COLORS, PEN_SIZES, HIGHLIGHT_SIZES, ERASER_RADIUS, drawLiveStroke, hitsStroke,
} from '../../lib/ink';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const MAX_BASE_W = 860;     // page width at zoom 1, at most
const PAGE_GAP = 28;
const SAVE_DELAY = 600;     // ms after the last change
const PALM_GRACE_MS = 450;  // touches ignored this long after the stylus lifts
const UNDO_MAX = 100;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const centroid = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const spread = pts => (pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
const pressureOf = e => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5);

export default function NotebookEditor({ user, notebookId, onClose }) {
  const { t } = useTranslation();
  const uid = user.uid;
  const [notebook, setNotebook] = useState(null);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState(null);
  const [ink, setInk] = useState({});              // pageId → strokes
  const [tool, setTool] = useState('pen');
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [hlColor, setHlColor] = useState(HIGHLIGHT_COLORS[0]);
  const [penSize, setPenSize] = useState(1);       // index in PEN_SIZES
  const [hlSize, setHlSize] = useState(1);
  const [penOnly, setPenOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [resZoom, setResZoom] = useState(1);       // zoom the bitmaps are drawn for (lags during a pinch)
  const [baseW, setBaseW] = useState(MAX_BASE_W);
  const [activePage, setActivePage] = useState(null);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'error'

  const scrollRef = useRef(null);
  const inkRef = useRef({});
  const notebookRef = useRef(null);
  const zoomRef = useRef(1);
  const pendingScroll = useRef(null);
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const liveCanvases = useRef(new Map());          // pageId → { canvas, unitsToPx }
  const raf = useRef(0);
  const dirty = useRef(new Set());
  const saveTimer = useRef(null);
  const penOnlyChosen = useRef(false);             // the user toggled it: stop switching it automatically
  const g = useRef({ draw: null, touches: new Map(), pan: null, penDown: false, penUpAt: 0 });

  // ── Loading ──
  useEffect(() => {
    let cancelled = false;
    let doc = null;
    (async () => {
      try {
        const nb = await getNotebook(uid, notebookId);
        if (!nb) throw new Error('missing');
        const strokes = await Promise.all(nb.pages.map(p => loadInk(uid, nb.id, p.id)));
        if (nb.kind === 'pdf') {
          const bytes = await loadPdfBytes(uid, nb.id);
          if (bytes) doc = await openPdf(bytes.slice(0));
        }
        if (cancelled) { closePdf(doc); return; }
        notebookRef.current = nb;
        inkRef.current = Object.fromEntries(nb.pages.map((p, i) => [p.id, strokes[i]]));
        setNotebook(nb);
        setInk(inkRef.current);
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
      await Promise.all(ids.map(pid => saveInk(uid, nbId, pid, inkRef.current[pid] || [])));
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

  /** Replaces a page's strokes: state, mirror, and a save shortly after. */
  function commitInk(pageId, strokes) {
    inkRef.current = { ...inkRef.current, [pageId]: strokes };
    setInk(inkRef.current);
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
    commitInk(a.pageId, a.before);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  function redo() {
    const a = redoStack.current.pop();
    if (!a) return;
    undoStack.current.push(a);
    commitInk(a.pageId, a.after);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  useEffect(() => {
    function onKey(e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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

  // Bitmaps are redrawn for the new zoom once it rests.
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
  const onLiveCanvas = useCallback((pageId, canvas, unitsToPx) => {
    if (canvas) liveCanvases.current.set(pageId, { canvas, unitsToPx });
    else liveCanvases.current.delete(pageId);
  }, []);

  function renderLive() {
    raf.current = 0;
    const d = g.current.draw;
    if (!d) return;
    const live = liveCanvases.current.get(d.page.id);
    if (!live) { requestLive(); return; } // mounting: next frame
    const ctx = live.canvas.getContext('2d');
    ctx.clearRect(0, 0, live.canvas.width, live.canvas.height);
    if (d.kind === 'ink') drawLiveStroke(ctx, d.stroke, live.unitsToPx);
    else if (d.at) {
      ctx.save();
      ctx.setTransform(live.unitsToPx, 0, 0, live.unitsToPx, 0, 0);
      ctx.beginPath();
      ctx.arc(d.at[0], d.at[1], ERASER_RADIUS, 0, Math.PI * 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(60,60,60,.55)';
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
  function requestLive() { if (!raf.current) raf.current = requestAnimationFrame(renderLive); }
  function clearLive(pageId) {
    const live = liveCanvases.current.get(pageId);
    if (live) live.canvas.getContext('2d').clearRect(0, 0, live.canvas.width, live.canvas.height);
  }

  /** Page coordinates of a pointer event over a page element. */
  function toPage(e, el, page) {
    const r = el.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * page.w, ((e.clientY - r.top) / r.height) * page.h];
  }

  /**
   * Erases along the path from the eraser's previous position to (x, y): a
   * quick swipe reports few points, and testing only those let lines slip
   * between them.
   */
  function eraseAt(x, y) {
    const d = g.current.draw;
    const [px, py] = d.at || [x, y];
    d.at = [x, y];
    const steps = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / (ERASER_RADIUS / 2)));
    const touched = s => {
      for (let i = 0; i <= steps; i++) {
        if (hitsStroke(s, px + ((x - px) * i) / steps, py + ((y - py) * i) / steps, ERASER_RADIUS)) return true;
      }
      return false;
    };
    const strokes = inkRef.current[d.page.id] || [];
    const kept = strokes.filter(s => !touched(s));
    if (kept.length !== strokes.length) commitInk(d.page.id, kept);
  }

  function startDraw(e, el, page) {
    const [x, y] = toPage(e, el, page);
    const base = { id: e.pointerId, pointerType: e.pointerType, el, page };
    if (tool === 'eraser') {
      g.current.draw = { ...base, kind: 'erase', before: inkRef.current[page.id] || [] };
      eraseAt(x, y);
    } else {
      const hl = tool === 'highlighter';
      g.current.draw = {
        ...base, kind: 'ink',
        stroke: {
          id: newId(), tool, color: hl ? hlColor : penColor, size: hl ? HIGHLIGHT_SIZES[hlSize] : PEN_SIZES[penSize],
          pen: e.pointerType === 'pen', points: [[x, y, pressureOf(e)]],
        },
      };
    }
    setActivePage(page.id);
    requestLive();
  }

  function finishDraw(cancelled = false) {
    const d = g.current.draw;
    g.current.draw = null;
    if (!d) return;
    clearLive(d.page.id);
    const pid = d.page.id;
    if (d.kind === 'ink') {
      if (cancelled) return;
      const before = inkRef.current[pid] || [];
      const after = [...before, d.stroke];
      commitInk(pid, after);
      record(pid, before, after);
    } else if (inkRef.current[pid] !== d.before) {
      record(pid, d.before, inkRef.current[pid]);
    }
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
    if (s.touches.has(e.pointerId)) {
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.pan) { movePan(); return; }
    }
    const d = s.draw;
    if (!d || d.id !== e.pointerId) return;
    const events = e.nativeEvent.getCoalescedEvents?.() || [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      const [x, y] = toPage(ev, d.el, d.page);
      if (d.kind === 'ink') d.stroke.points.push([x, y, pressureOf(ev)]);
      else eraseAt(x, y);
    }
    requestLive();
  }

  function onPointerUp(e) {
    const s = g.current;
    if (s.touches.delete(e.pointerId)) {
      if (s.pan) { if (s.touches.size) startPan(); else s.pan = null; }
    }
    if (s.draw?.id === e.pointerId) finishDraw(e.type === 'pointercancel' && s.draw.kind === 'ink' && s.draw.stroke.points.length < 2);
    if (e.pointerType === 'pen') { s.penDown = false; s.penUpAt = performance.now(); }
  }

  function addPage() {
    const nb = notebookRef.current;
    const page = { id: newId(), w: PAGE_W, h: A4_H };
    const next = { ...nb, pages: [...nb.pages, page] };
    notebookRef.current = next;
    inkRef.current = { ...inkRef.current, [page.id]: [] };
    setInk(inkRef.current);
    setNotebook(next);
    saveNotebook(uid, next).then(saved => { notebookRef.current = saved; }).catch(() => setSaveState('error'));
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }));
  }

  function togglePenOnly() {
    penOnlyChosen.current = true;
    setPenOnly(v => !v);
  }

  async function close() {
    await flush();
    onClose();
  }

  // ── Render ──
  const colors = tool === 'highlighter' ? HIGHLIGHT_COLORS : PEN_COLORS;
  const color = tool === 'highlighter' ? hlColor : penColor;
  const setColor = tool === 'highlighter' ? setHlColor : setPenColor;
  const sizes = tool === 'highlighter' ? HIGHLIGHT_SIZES : PEN_SIZES;
  const sizeIdx = tool === 'highlighter' ? hlSize : penSize;
  const setSizeIdx = tool === 'highlighter' ? setHlSize : setPenSize;

  const iconBtn = active => ({
    width: 38, height: 38, borderRadius: 11, border: 'none', cursor: 'pointer', flexShrink: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: active ? 'var(--accent-subtle)' : 'transparent',
    color: active ? 'var(--accent)' : 'var(--text-secondary)',
  });
  const divider = <span style={{ width: 1, height: 24, background: 'var(--border)', flexShrink: 0 }} />;

  return (
    <div role="dialog" aria-modal="true" aria-label={notebook?.title || t('notebooks.title')}
      style={{ position: 'fixed', inset: 0, zIndex: 2500, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-base)', fontFamily: 'var(--font-family)' }}>

      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '8px 12px',
        background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)', backdropFilter: 'blur(14px)' }}>
        <button onClick={close} aria-label={t('notebooks.back')} title={t('notebooks.back')} style={iconBtn(false)}>
          <ChevronLeft size={20} strokeWidth={2.2} />
        </button>
        <span style={{ fontSize: '.88rem', fontWeight: 700, color: 'var(--text-primary)', maxWidth: 220,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 6 }}>
          {notebook?.title}
        </span>
        {divider}
        {[['pen', Pen, 'toolPen'], ['highlighter', Highlighter, 'toolHighlighter'], ['eraser', Eraser, 'toolEraser']].map(([id, Icon, key]) => (
          <button key={id} onClick={() => setTool(id)} aria-pressed={tool === id}
            aria-label={t(`notebooks.${key}`)} title={t(`notebooks.${key}`)} style={iconBtn(tool === id)}>
            <Icon size={18} strokeWidth={2} />
          </button>
        ))}
        {tool !== 'eraser' && (
          <>
            {divider}
            <div role="group" aria-label={t('notebooks.color')} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {colors.map(c => (
                <button key={c} onClick={() => setColor(c)} aria-pressed={color === c} aria-label={c}
                  style={{ width: 24, height: 24, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0,
                    background: c, boxShadow: color === c ? '0 0 0 2px var(--bg-nav), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.15)' }} />
              ))}
            </div>
            {divider}
            <div role="group" aria-label={t('notebooks.size')} style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
              {sizes.map((sz, i) => (
                <button key={sz} onClick={() => setSizeIdx(i)} aria-pressed={sizeIdx === i} aria-label={`${t('notebooks.size')} ${i + 1}`}
                  style={iconBtn(sizeIdx === i)}>
                  <span style={{ width: 6 + i * 5, height: 6 + i * 5, borderRadius: '50%', background: 'currentColor' }} />
                </button>
              ))}
            </div>
          </>
        )}
        {divider}
        <button onClick={undo} disabled={!history.undo} aria-label={t('a11y.undo')} title={t('a11y.undo')}
          style={{ ...iconBtn(false), opacity: history.undo ? 1 : 0.35 }}>
          <Undo2 size={18} strokeWidth={2} />
        </button>
        <button onClick={redo} disabled={!history.redo} aria-label={t('a11y.redo')} title={t('a11y.redo')}
          style={{ ...iconBtn(false), opacity: history.redo ? 1 : 0.35 }}>
          <Redo2 size={18} strokeWidth={2} />
        </button>

        <div style={{ flex: 1 }} />

        <span aria-live="polite" title={saveState === 'error' ? t('notebooks.saveFailed') : undefined}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.7rem', marginRight: 4,
            color: saveState === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
          {saveState === 'error' ? <AlertTriangle size={13} /> : saveState === 'saved' ? <Check size={13} /> : null}
          {saveState === 'saving' ? t('notebooks.saving') : saveState === 'saved' ? t('notebooks.saved') : t('notebooks.saveFailed')}
        </span>
        <button onClick={togglePenOnly} aria-pressed={penOnly} title={t('notebooks.penOnlyHint')}
          style={{ ...iconBtn(penOnly), width: 'auto', padding: '0 10px', gap: 6, fontSize: '.74rem', fontWeight: 600 }}>
          <PenLine size={16} strokeWidth={2} /> {t('notebooks.penOnly')}
        </button>
        <button onClick={() => zoomTo(zoomRef.current / 1.25)} aria-label={t('notebooks.zoomOut')} title={t('notebooks.zoomOut')} style={iconBtn(false)}>
          <ZoomOut size={18} strokeWidth={2} />
        </button>
        <button onClick={() => zoomTo(1)} title={t('notebooks.zoomReset')}
          style={{ ...iconBtn(false), width: 'auto', padding: '0 4px', fontSize: '.72rem', fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(zoom * 100)}%
        </button>
        <button onClick={() => zoomTo(zoomRef.current * 1.25)} aria-label={t('notebooks.zoomIn')} title={t('notebooks.zoomIn')} style={iconBtn(false)}>
          <ZoomIn size={18} strokeWidth={2} />
        </button>
        <button onClick={addPage} disabled={!notebook} aria-label={t('notebooks.addPage')} title={t('notebooks.addPage')} style={iconBtn(false)}>
          <Plus size={18} strokeWidth={2.2} />
        </button>
      </div>

      {/* Pages */}
      {error ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{error}</div>
      ) : !notebook ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{t('common.loading')}</div>
      ) : (
        <div ref={scrollRef}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove}
          onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
          style={{ flex: 1, overflow: 'auto', touchAction: 'none', overscrollBehavior: 'contain',
            cursor: tool === 'eraser' ? 'cell' : 'crosshair', WebkitUserSelect: 'none', userSelect: 'none',
            WebkitTouchCallout: 'none' }}>
          <div style={{ width: 'max-content', minWidth: '100%', display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: PAGE_GAP, padding: PAGE_GAP, boxSizing: 'border-box' }}>
            {notebook.pages.map(page => (
              <NotebookPage key={page.id} page={page} paper={page.pdfPage ? 'blank' : notebook.paper}
                width={baseW * zoom} resWidth={baseW * resZoom} strokes={ink[page.id] || []}
                pdf={pdf} active={activePage === page.id} scrollRootRef={scrollRef} onLiveCanvas={onLiveCanvas} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
