/**
 * NotebookGrapher — plotting, like GeoGebra or Desmos, inside the notebook.
 * --------------------------------------------------------------------------
 * The lines on the left are expressions (see lib/graphMath for what each kind
 * draws): functions, equations of curves, inequalities, points, parametric
 * and polar curves, named numbers with a slider. The graph on the right: drag
 * to move it, pinch / wheel / buttons to zoom; a tap on a curve or a
 * remarkable point (zero, extremum, intersection) shows its coordinates; a
 * point given by numbers can be dragged. "Insert" puts a picture of the
 * graph on the page in view. Lines and view are remembered in this browser.
 *
 * Props: { onInsertImage(blob) }
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, X, ZoomIn, ZoomOut, LocateFixed, Sparkles, ImagePlus } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { buildItems, viewBounds } from '../../lib/graphMath';
import { drawGraph } from '../../lib/graphDraw';
import { iconBtn } from './notebookUi';

const COLORS = ['#C0392B', '#2E86DE', '#1E7A4C', '#7B3FA0', '#E67E22', '#16A2A2', '#E84393', '#1F2328'];
const STORE = 'blokly-grapher';
const HOME = { cx: 0, cy: 0, scale: 40 };
const MIN_SCALE = 0.5, MAX_SCALE = 50000;
const TAP_PX = 6, HIT_PX = 16;
const SYMBOLS = ['x', 'y', '^', '²', '√', 'π', 'θ', 't', '≤', '≥', '(', ')', 'sin(', 'cos(', 'ln(', '|'];
const SPECIAL_KEYS = { zero: 'notebooks.graphZero', max: 'notebooks.graphMaximum', min: 'notebooks.graphMinimum', intercept: 'notebooks.graphIntercept', cross: 'notebooks.graphCross' };
const ERROR_KEYS = { syntax: 'notebooks.calcErrSyntax', unknown: 'notebooks.calcErrUnknown', arity: 'notebooks.calcErrArity', domain: 'notebooks.calcErrDomain', empty: 'notebooks.calcErrSyntax' };

let nextId = 0;
const newRow = (src = '', color = COLORS[0]) => ({ id: `g${Date.now().toString(36)}${nextId++}`, src, color });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** The lines, with an empty one at the end to type a new one in. */
const withBlank = rows => (rows.length && !rows[rows.length - 1].src.trim() ? rows : [...rows, newRow('', COLORS[rows.length % COLORS.length])]);
const round = (v, step) => Number((Math.round(v / step) * step).toFixed(Math.max(0, -Math.floor(Math.log10(step)) + 1)));

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (s && Array.isArray(s.rows) && s.rows.length) {
      const rows = s.rows.filter(r => typeof r.src === 'string').map(r => ({ ...newRow(r.src, r.color), ...r }));
      return { rows: withBlank(rows), view: { ...HOME, ...s.view }, showPoints: s.showPoints !== false };
    }
  } catch { /* nothing saved, or unreadable */ }
  return { rows: withBlank([newRow('y = x^2 - 2', COLORS[0])]), view: HOME, showPoints: true };
}

export default function NotebookGrapher({ onInsertImage }) {
  const { t } = useTranslation();
  const [initial] = useState(load);
  const [rows, setRows] = useState(initial.rows);
  const [view, setView] = useState(initial.view);
  const [showPoints, setShowPoints] = useState(initial.showPoints);
  const [mark, setMark] = useState(null);          // the tapped point: { x, y, title }
  const [size, setSize] = useState({ w: 400, h: 300 });
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const specials = useRef([]);
  const gesture = useRef({ pointers: new Map(), mode: null, moved: 0 });
  const focused = useRef(null);                    // the line input typed in last: { id, el }

  const items = useMemo(() => buildItems(rows), [rows]);
  const itemOf = id => items.find(it => it.id === id);

  useEffect(() => {
    const id = setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify({ rows: rows.filter(r => r.src.trim()), view, showPoints })); } catch { /* private mode */ }
    }, 400);
    return () => clearTimeout(id);
  }, [rows, view, showPoints]);

  // The canvas fills its box.
  useLayoutEffect(() => {
    const el = boxRef.current;
    const ro = new ResizeObserver(() => setSize({ w: Math.max(50, el.clientWidth), h: Math.max(50, el.clientHeight) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Drawing.
  useEffect(() => {
    const c = canvasRef.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    specials.current = drawGraph(ctx, size.w, size.h, { view, items, rows, showPoints, mark, separator: t('notebooks.graphCoordSep') });
  }, [items, rows, view, size, showPoints, mark, t]);

  // ── Lines ──
  const update = (id, patch) => setRows(r => withBlank(r.map(row => (row.id === id ? { ...row, ...patch } : row))));
  const remove = id => setRows(r => withBlank(r.filter(row => row.id !== id)));
  const cycleColor = row => update(row.id, { color: COLORS[(COLORS.indexOf(row.color) + 1) % COLORS.length] });

  /** Types a symbol where the caret is, in the line typed in last. */
  function typeSymbol(sym) {
    const f = focused.current;
    const row = f && rows.find(r => r.id === f.id);
    const el = f?.el;
    if (!row || !el) return;
    const a = el.selectionStart ?? row.src.length, b = el.selectionEnd ?? a;
    update(row.id, { src: row.src.slice(0, a) + sym + row.src.slice(b) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + sym.length, a + sym.length); });
  }

  /** A named number's slider moved: its line becomes `name = value`. */
  const setSlider = (row, name, v) => update(row.id, { src: `${name} = ${v}` });

  // ── The graph: move, zoom, tap, drag points ──
  const toWorld = (px, py, v = view) => {
    const [x0, , , y1] = viewBounds(v, size.w, size.h);
    return [x0 + px / v.scale, y1 - py / v.scale];
  };
  const toScreen = (x, y) => {
    const [x0, , , y1] = viewBounds(view, size.w, size.h);
    return [(x - x0) * view.scale, (y1 - y) * view.scale];
  };
  const zoomAt = (factor, px, py) => setView(v => {
    const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
    const [wx, wy] = toWorld(px, py, v);
    // Keep the world point under (px, py) still.
    return { scale, cx: wx - (px - size.w / 2) / scale, cy: wy + (py - size.h / 2) / scale };
  });

  useEffect(() => {
    const c = canvasRef.current;
    const onWheel = e => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  });

  const local = e => { const r = canvasRef.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  function onPointerDown(e) {
    const g = gesture.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    g.pointers.set(e.pointerId, p);
    g.moved = 0;
    if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()];
      g.mode = 'pinch';
      g.pinch = { dist: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, view };
      return;
    }
    // A point given by numbers: drag it.
    const hit = items.find(it => it.kind === 'point' && it.draggable && !rows.find(r => r.id === it.id)?.hidden
      && Math.hypot(...toScreen(it.x, it.y).map((v, i) => v - p[i])) <= HIT_PX);
    g.mode = hit ? 'point' : 'pan';
    g.point = hit;
    g.last = p;
  }

  function onPointerMove(e) {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    const p = local(e);
    const prev = g.pointers.get(e.pointerId);
    g.pointers.set(e.pointerId, p);
    g.moved += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    if (g.mode === 'pinch' && g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()];
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const k = Math.hypot(a[0] - b[0], a[1] - b[1]) / g.pinch.dist;
      const v0 = g.pinch.view;
      const scale = clamp(v0.scale * k, MIN_SCALE, MAX_SCALE);
      const [wx, wy] = toWorld(mid[0], mid[1], v0);
      setView({ scale, cx: wx - (mid[0] - size.w / 2) / scale, cy: wy + (mid[1] - size.h / 2) / scale });
      return;
    }
    if (g.mode === 'pan') {
      const dx = p[0] - g.last[0], dy = p[1] - g.last[1];
      g.last = p;
      setView(v => ({ ...v, cx: v.cx - dx / v.scale, cy: v.cy + dy / v.scale }));
    } else if (g.mode === 'point' && g.moved > TAP_PX) {
      const [wx, wy] = toWorld(p[0], p[1]);
      const step = 10 ** Math.floor(Math.log10(40 / view.scale)) / 2; // about a pixel or two
      const coords = `(${round(wx, step)}, ${round(wy, step)})`;
      const it = g.point;
      update(it.id, { src: it.name ? `${it.name} = ${coords}` : coords });
    }
  }

  function onPointerUp(e) {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    const p = g.pointers.get(e.pointerId);
    g.pointers.delete(e.pointerId);
    if (g.pointers.size) { g.mode = 'pan'; g.last = [...g.pointers.values()][0]; return; }
    if (g.moved < TAP_PX && e.type === 'pointerup') tap(p);
    g.mode = null;
  }

  /** A tap: the nearest remarkable point or point, else the curve under it, shows its coordinates. */
  function tap([px, py]) {
    const near = (x, y) => { const [sx, sy] = toScreen(x, y); return Math.hypot(sx - px, sy - py); };
    let best = null, dist = HIT_PX;
    for (const s of specials.current) {
      const d = near(s.x, s.y);
      if (d < dist) { dist = d; best = { x: s.x, y: s.y, title: t(SPECIAL_KEYS[s.type]) }; }
    }
    for (const it of items) {
      if (it.kind !== 'point' || rows.find(r => r.id === it.id)?.hidden) continue;
      const d = near(it.x, it.y);
      if (d < dist) { dist = d; best = { x: it.x, y: it.y, title: it.name || '' }; }
    }
    if (!best) {
      const [wx] = toWorld(px, py);
      for (const it of items) {
        if (it.kind !== 'function' || rows.find(r => r.id === it.id)?.hidden) continue;
        const y = it.f(wx);
        if (!Number.isFinite(y)) continue;
        const d = near(wx, y);
        if (d < dist) { dist = d; best = { x: wx, y, title: it.name ? `${it.name}(x)` : '' }; }
      }
    }
    setMark(best);
  }

  async function insert() {
    const scale = 2;
    const c = document.createElement('canvas');
    c.width = size.w * scale;
    c.height = size.h * scale;
    const ctx = c.getContext('2d');
    ctx.scale(scale, scale);
    drawGraph(ctx, size.w, size.h, { view, items, rows, showPoints, mark, separator: t('notebooks.graphCoordSep') });
    const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
    if (blob) onInsertImage(blob);
  }

  const small = { ...iconBtn(false), width: 30, height: 30, borderRadius: 9 };
  const numberInput = { width: 54, padding: '3px 6px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg-input)',
    color: 'var(--text-primary)', fontSize: '.72rem' };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', height: '100%', minHeight: 0 }}>
      {/* Lines */}
      <div style={{ flex: '1 1 250px', maxWidth: 340, minWidth: 220, display: 'flex', flexDirection: 'column', minHeight: 0,
        borderRight: '1px solid var(--border)', maxHeight: '100%' }}>
        <div role="toolbar" aria-label={t('notebooks.graphSymbols')}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: 8, borderBottom: '1px solid var(--border)' }}>
          {SYMBOLS.map(s => (
            <button key={s} onMouseDown={e => e.preventDefault()} onClick={() => typeSymbol(s)}
              style={{ minWidth: 30, height: 28, padding: '0 7px', borderRadius: 8, border: 'none', cursor: 'pointer',
                background: 'var(--bg-card-hover)', color: 'var(--text-primary)', fontSize: '.8rem', fontWeight: 600 }}>
              {s.length > 1 && s.endsWith('(') ? s.slice(0, -1) : s}
            </button>
          ))}
        </div>
        <div data-rows="" style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {rows.map((row, i) => {
            const it = itemOf(row.id) || {};
            const last = i === rows.length - 1;
            return (
              <div key={row.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 4px 6px 6px', borderRadius: 10,
                background: it.kind === 'error' ? 'rgba(231,76,60,.08)' : 'transparent' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button onClick={() => cycleColor(row)} aria-label={t('notebooks.graphColor')} title={t('notebooks.graphColor')}
                    style={{ width: 16, height: 16, borderRadius: '50%', border: 'none', padding: 0, cursor: 'pointer', flexShrink: 0,
                      background: row.color, opacity: row.hidden || last ? 0.35 : 1 }} />
                  <input value={row.src} spellCheck={false} autoCapitalize="off" autoCorrect="off"
                    placeholder={last ? t('notebooks.graphPlaceholder') : ''} aria-label={t('notebooks.graphLine', { n: i + 1 })}
                    onFocus={e => { focused.current = { id: row.id, el: e.target }; }}
                    onChange={e => update(row.id, { src: e.target.value })}
                    onKeyDown={e => {
                      e.stopPropagation();
                      if (e.key === 'Enter') e.currentTarget.closest('[data-rows]')?.querySelectorAll('input[data-line]')[i + 1]?.focus();
                    }}
                    data-line=""
                    style={{ flex: 1, minWidth: 0, padding: '7px 9px', borderRadius: 9, border: '1px solid var(--border)',
                      background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.86rem', outline: 'none',
                      fontFamily: '"Space Mono", ui-monospace, monospace' }} />
                  {!last && (
                    <>
                      <button onClick={() => update(row.id, { hidden: !row.hidden })} aria-pressed={!row.hidden}
                        aria-label={row.hidden ? t('notebooks.graphShow') : t('notebooks.graphHide')}
                        title={row.hidden ? t('notebooks.graphShow') : t('notebooks.graphHide')} style={small}>
                        {row.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      <button onClick={() => remove(row.id)} aria-label={t('notebooks.graphDelete')} title={t('notebooks.graphDelete')} style={small}>
                        <X size={15} />
                      </button>
                    </>
                  )}
                </div>
                {it.kind === 'error' && (
                  <span style={{ fontSize: '.68rem', color: 'var(--danger)', paddingLeft: 22 }}>
                    {t(ERROR_KEYS[it.error] || ERROR_KEYS.syntax, { name: it.detail || '' })}
                  </span>
                )}
                {it.kind === 'value' && Number.isFinite(it.value) && (
                  <span style={{ fontSize: '.74rem', color: 'var(--text-secondary)', paddingLeft: 22 }}>= {String(Number(it.value.toPrecision(10))).replace('-', '−')}</span>
                )}
                {it.kind === 'slider' && (() => {
                  const lo = Number.isFinite(row.sMin) ? row.sMin : Math.min(-10, it.value), hi = Number.isFinite(row.sMax) ? row.sMax : Math.max(10, it.value);
                  const step = (hi - lo) / 200;
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 22 }}>
                      <input type="number" value={lo} aria-label={t('notebooks.graphMin')} onChange={e => update(row.id, { sMin: Number(e.target.value) })} style={numberInput} />
                      <input type="range" min={lo} max={hi} step={step} value={it.value} aria-label={it.name}
                        onChange={e => setSlider(row, it.name, round(Number(e.target.value), step))}
                        style={{ flex: 1, minWidth: 0, accentColor: row.color }} />
                      <input type="number" value={hi} aria-label={t('notebooks.graphMax')} onChange={e => update(row.id, { sMax: Number(e.target.value) })} style={numberInput} />
                    </div>
                  );
                })()}
                {(it.kind === 'parametric' || it.kind === 'polar') && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 22, fontSize: '.72rem', color: 'var(--text-muted)' }}>
                    <input type="number" step="0.1" value={Number.isFinite(row.tMin) ? row.tMin : 0} aria-label={t('notebooks.graphMin')}
                      onChange={e => update(row.id, { tMin: Number(e.target.value) })} style={numberInput} />
                    ≤ {it.kind === 'polar' ? 'θ' : 't'} ≤
                    <input type="number" step="0.1" value={Number.isFinite(row.tMax) ? row.tMax : Number((2 * Math.PI).toFixed(4))} aria-label={t('notebooks.graphMax')}
                      onChange={e => update(row.id, { tMax: Number(e.target.value) })} style={numberInput} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Graph */}
      <div style={{ flex: '3 1 320px', position: 'relative', minHeight: 260, minWidth: 0 }}>
        <div ref={boxRef} style={{ position: 'absolute', inset: 0 }}>
          <canvas ref={canvasRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none', cursor: 'grab' }} />
        </div>
        <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', flexDirection: 'column', gap: 4, padding: 4, borderRadius: 12,
          background: 'var(--bg-modal)', border: '1px solid var(--border)', boxShadow: '0 6px 18px -10px rgba(0,0,0,.5)' }}>
          <button onClick={() => zoomAt(1.4, size.w / 2, size.h / 2)} aria-label={t('notebooks.zoomIn')} title={t('notebooks.zoomIn')} style={small}><ZoomIn size={16} /></button>
          <button onClick={() => zoomAt(1 / 1.4, size.w / 2, size.h / 2)} aria-label={t('notebooks.zoomOut')} title={t('notebooks.zoomOut')} style={small}><ZoomOut size={16} /></button>
          <button onClick={() => setView(HOME)} aria-label={t('notebooks.graphReset')} title={t('notebooks.graphReset')} style={small}><LocateFixed size={16} /></button>
          <button onClick={() => setShowPoints(v => !v)} aria-pressed={showPoints} aria-label={t('notebooks.graphPoints')} title={t('notebooks.graphPoints')}
            style={{ ...small, ...iconBtn(showPoints), width: 30, height: 30 }}><Sparkles size={16} /></button>
        </div>
        <button onClick={insert}
          style={{ position: 'absolute', right: 10, bottom: 10, display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 13px',
            borderRadius: 11, border: 'none', cursor: 'pointer', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.78rem', fontWeight: 700,
            boxShadow: '0 8px 20px -10px rgba(0,0,0,.6)' }}>
          <ImagePlus size={15} strokeWidth={2.2} /> {t('notebooks.graphInsert')}
        </button>
      </div>
    </div>
  );
}
