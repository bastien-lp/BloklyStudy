/**
 * NotebookPage — one page of a notebook.
 * --------------------------------------------------------------------------
 * Layers, bottom to top:
 *   - paper (blank, lined or grid, in CSS: no bitmap) or a PDF page;
 *   - images;
 *   - highlighter strokes, translucent and multiplied with what is under them
 *     (so they tint printed text instead of veiling it);
 *   - ink strokes;
 *   - text boxes (HTML, so they stay sharp and can be edited in place);
 *   - the lasso loop and the selection box with its handles;
 *   - the drawing instrument lying on the page (GeometryOverlay), and the
 *     measure shown next to a pen following it.
 * Strokes and images are SVG: sharp at every zoom, no canvas memory. Each
 * stroke is a memoised element, so drawing a new line never redraws the
 * others. On the page being written on, empty "live" elements receive the
 * stroke in progress straight from the editor, frame by frame (onLive); the
 * selected content sits in groups of its own, which the editor moves with a
 * transform while a selection is dragged.
 *
 * A PDF page is a bitmap: a base canvas of capped size for the whole page,
 * plus — when zoomed in past that resolution — a detail canvas redrawn at full
 * resolution for the visible part only, once scrolling or zooming rests.
 * Canvases only exist while the page is near the viewport.
 *
 * Props: { page, paper, width, resWidth, content, pdf, active, scrollRootRef,
 *          selectedIds, assetUrl(assetId), editing, onTextInput, onTextDone,
 *          instrument, onLive(pageId, liveElements | null) }
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cachedGeometry } from '../../lib/ink';
import { selectionBounds, handlePositions, HANDLE_PX } from '../../lib/inkSelection';
import { itemCenter, TEXT_FONT, TEXT_LINE } from '../../lib/notebookItems';
import { PAPER_COLOR, paperPattern } from '../../lib/notebookPaper';
import GeometryOverlay from './GeometryOverlay';

const MAX_BASE_PX = 2_500_000;  // base PDF bitmap (10 MB); the detail layer covers zooming in
const MAX_PIXEL_RATIO = 2;
const DETAIL_DELAY = 160;       // ms of calm before the detail layer is redrawn

const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const dprOf = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

/** One finished stroke. Strokes are immutable, so identity says whether it changed. */
const StrokePath = memo(function StrokePath({ stroke }) {
  const g = cachedGeometry(stroke);
  return g.line
    ? <path d={g.d} fill="none" stroke={stroke.color} strokeWidth={stroke.size} strokeOpacity={g.opacity}
        strokeLinecap="round" strokeLinejoin="round" />
    : <path d={g.d} fill={stroke.color} fillOpacity={g.opacity} />;
});

/** One image, turned around its centre when it has been rotated. */
function ImageItem({ item, url }) {
  const [cx, cy] = itemCenter(item);
  const turn = item.rot ? `rotate(${item.rot} ${cx} ${cy})` : undefined;
  return url
    ? <image href={url} x={item.x} y={item.y} width={item.w} height={item.h} preserveAspectRatio="none" transform={turn} />
    : <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="rgba(0,0,0,.06)" transform={turn} />;
}

/** The style of a text box at `k` px per page unit. */
const textStyle = (it, k) => ({
  position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, margin: 0, padding: 0,
  fontSize: it.size * k, lineHeight: TEXT_LINE, fontFamily: TEXT_FONT, color: it.color,
  whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
});

/** The text box being typed in: grows with its text and reports it (with its height) as it changes. */
function TextEditor({ item, k, onInput, onDone }) {
  const ref = useRef(null);
  const fit = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  useLayoutEffect(() => {
    const el = ref.current;
    fit(el);
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => { fit(ref.current); }, [k, item.size]);
  return (
    <textarea ref={ref} defaultValue={item.text} rows={1} spellCheck
      onInput={e => { fit(e.target); onInput(e.target.value, e.target.scrollHeight / k); }}
      onBlur={onDone}
      onKeyDown={e => { if (e.key === 'Escape') e.target.blur(); }}
      style={{ ...textStyle(item, k), resize: 'none', overflow: 'hidden', border: 'none', outline: '1.5px dashed var(--accent)',
        outlineOffset: 4, background: 'rgba(255,255,255,.4)', pointerEvents: 'auto' }} />
  );
}

/** Memoised: drawing on one page never re-renders the others. */
export default memo(function NotebookPage({
  page, paper, width, resWidth, content, pdf, active, scrollRootRef, selectedIds, assetUrl,
  editing, onTextInput, onTextDone, instrument, onLive,
}) {
  const boxRef = useRef(null);
  const baseRef = useRef(null);
  const detailRef = useRef(null);
  // Live elements, handed to the editor (see onLive).
  const hlLiveRef = useRef(null);
  const inkLiveRef = useRef(null);
  const eraserRef = useRef(null);
  const lassoRef = useRef(null);
  const selImgRef = useRef(null);
  const selHlRef = useRef(null);
  const selInkRef = useRef(null);
  const selBoxRef = useRef(null);
  const selTextRef = useRef(null);
  const readoutRef = useRef(null);
  const [near, setNear] = useState(false);
  const [detail, setDetail] = useState(null); // visible region { x, y, w, h } in CSS px, for a page `width` wide

  const height = (width * page.h) / page.w;
  const k = width / page.w;                   // CSS px per page unit
  const isPdf = Boolean(pdf && page.pdfPage);

  // Base PDF bitmap: the requested width at the pixel ratio, capped in area.
  let pxW = resWidth * dprOf();
  let pxH = (pxW * page.h) / page.w;
  const shrink = Math.sqrt(MAX_BASE_PX / (pxW * pxH));
  if (shrink < 1) { pxW *= shrink; pxH *= shrink; }
  pxW = Math.max(1, Math.round(pxW));
  pxH = Math.max(1, Math.round(pxH));

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting),
      { root: scrollRootRef.current, rootMargin: '500px 0px' });
    io.observe(boxRef.current);
    return () => io.disconnect();
  }, [scrollRootRef]);

  // Hand the live elements to the editor while this page is the one written on.
  useLayoutEffect(() => {
    if (!active || !near) return;
    onLive(page.id, {
      hl: hlLiveRef.current, ink: inkLiveRef.current, eraser: eraserRef.current, lasso: lassoRef.current,
      readout: readoutRef.current,
      selection: {
        svg: [selImgRef.current, selHlRef.current, selInkRef.current, selBoxRef.current].filter(Boolean),
        html: [selTextRef.current].filter(Boolean),
      },
    });
    return () => onLive(page.id, null);
  }, [active, near, page.id, onLive, selectedIds]);

  // Base PDF bitmap.
  useEffect(() => {
    const c = baseRef.current;
    if (!near || !isPdf || !c) return;
    let cancelled = false;
    let task = null;
    (async () => {
      const p = await pdf.getPage(page.pdfPage);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      task = p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: pxW / base.width }) });
      await task.promise;
    })().catch(() => { /* cancelled by a newer render, or an unreadable page: the paper stays */ });
    return () => { cancelled = true; task?.cancel(); };
  }, [near, isPdf, pdf, page.pdfPage, pxW, pxH]);

  // Which part of the page needs the detail layer (none while the base is sharp enough).
  useEffect(() => {
    const root = scrollRootRef.current;
    if (!near || !isPdf || !root) return;
    let timer = null;
    const measure = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (pxW >= width * dprOf() * 0.95) { setDetail(null); return; }
        const r = boxRef.current.getBoundingClientRect();
        const v = root.getBoundingClientRect();
        const x0 = Math.max(r.left, v.left) - r.left;
        const y0 = Math.max(r.top, v.top) - r.top;
        const x1 = Math.min(r.right, v.right) - r.left;
        const y1 = Math.min(r.bottom, v.bottom) - r.top;
        if (x1 <= x0 || y1 <= y0) { setDetail(null); return; }
        setDetail({ x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0), width });
      }, DETAIL_DELAY);
    };
    measure();
    root.addEventListener('scroll', measure, { passive: true });
    return () => { clearTimeout(timer); root.removeEventListener('scroll', measure); };
  }, [near, isPdf, width, pxW, scrollRootRef]);

  // Detail layer: the visible region at full resolution.
  useEffect(() => {
    const c = detailRef.current;
    if (!detail || !c || !isPdf) return;
    let cancelled = false;
    let task = null;
    (async () => {
      const p = await pdf.getPage(page.pdfPage);
      if (cancelled) return;
      const dpr = dprOf();
      const base = p.getViewport({ scale: 1 });
      c.width = Math.round(detail.w * dpr);
      c.height = Math.round(detail.h * dpr);
      task = p.render({
        canvas: c, canvasContext: c.getContext('2d'),
        viewport: p.getViewport({ scale: (detail.width * dpr) / base.width }),
        transform: [1, 0, 0, 1, -detail.x * dpr, -detail.y * dpr],
      });
      await task.promise;
    })().catch(() => { /* superseded */ });
    return () => { cancelled = true; task?.cancel(); };
  }, [detail, isPdf, pdf, page.pdfPage]);

  // Sort the content into its layers, selected content apart.
  const { strokes, items } = content;
  const selected = useMemo(() => new Set(selectedIds || []), [selectedIds]);
  const bounds = useMemo(() => (selectedIds?.length ? selectionBounds(content, selectedIds) : null), [content, selectedIds]);
  const layer = (list, pick) => [list.filter(x => pick(x) && !selected.has(x.id)), list.filter(x => pick(x) && selected.has(x.id))];
  const [images, selImages] = layer(items, it => it.type === 'image');
  const [texts, selTexts] = layer(items, it => it.type === 'text' && it.id !== editing?.id);
  const [highlights, selHl] = layer(strokes, s => s.tool === 'highlighter');
  const [ink, selInk] = layer(strokes, s => s.tool !== 'highlighter');

  const viewBox = `0 0 ${page.w} ${page.h}`;
  const kd = detail ? width / detail.width : 1; // the detail region follows a zoom in progress
  const unitsPerPx = 1 / k;
  const handles = bounds && handlePositions(bounds, unitsPerPx);
  const guide = { fill: 'none', stroke: 'var(--accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' };
  const knob = { fill: '#fff', stroke: 'var(--accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' };
  const svgLayer = extra => ({ ...fill, pointerEvents: 'none', ...extra });

  return (
    <div ref={boxRef} data-page-id={page.id}
      style={{ position: 'relative', width, height, flexShrink: 0, background: PAPER_COLOR, borderRadius: 3,
        boxShadow: '0 6px 24px -10px rgba(0,0,0,.45)', overflow: 'hidden', ...paperPattern(paper, k) }}>
      {near && isPdf && <canvas ref={baseRef} width={pxW} height={pxH} style={fill} />}
      {near && isPdf && detail && (
        <canvas ref={detailRef}
          style={{ position: 'absolute', left: detail.x * kd, top: detail.y * kd, width: detail.w * kd, height: detail.h * kd }} />
      )}
      {near && (
        <>
          {(images.length > 0 || selImages.length > 0) && (
            <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer()}>
              {images.map(it => <ImageItem key={it.id} item={it} url={assetUrl(it.assetId)} />)}
              {selImages.length > 0 && <g ref={selImgRef}>{selImages.map(it => <ImageItem key={it.id} item={it} url={assetUrl(it.assetId)} />)}</g>}
            </svg>
          )}
          <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer({ mixBlendMode: 'multiply' })}>
            {highlights.map(s => <StrokePath key={s.id} stroke={s} />)}
            {selHl.length > 0 && <g ref={selHlRef}>{selHl.map(s => <StrokePath key={s.id} stroke={s} />)}</g>}
            {active && <path ref={hlLiveRef} />}
          </svg>
          <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer()}>
            {ink.map(s => <StrokePath key={s.id} stroke={s} />)}
            {selInk.length > 0 && <g ref={selInkRef}>{selInk.map(s => <StrokePath key={s.id} stroke={s} />)}</g>}
            {active && <path ref={inkLiveRef} />}
            {active && (
              <circle ref={eraserRef} r="0" visibility="hidden" fill="rgba(255,255,255,.35)"
                stroke="rgba(60,60,60,.6)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {(texts.length > 0 || selTexts.length > 0 || editing) && (
            <div style={{ ...fill, pointerEvents: 'none' }}>
              {texts.map(it => <p key={it.id} style={textStyle(it, k)}>{it.text}</p>)}
              {selTexts.length > 0 && (
                <div ref={selTextRef} style={{ ...fill, transformOrigin: '0 0' }}>
                  {selTexts.map(it => <p key={it.id} style={textStyle(it, k)}>{it.text}</p>)}
                </div>
              )}
              {editing && <TextEditor key={editing.id} item={editing} k={k} onInput={onTextInput} onDone={onTextDone} />}
            </div>
          )}
          {/* Lasso loop and selection box (constant on-screen thickness at any zoom). */}
          <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer()}>
            {active && <path ref={lassoRef} style={{ ...guide, fill: 'rgba(217,130,59,.07)', strokeDasharray: '6 5' }} />}
            {bounds && (
              <g ref={selBoxRef}>
                <rect x={bounds[0]} y={bounds[1]} width={bounds[2] - bounds[0]} height={bounds[3] - bounds[1]}
                  style={{ ...guide, strokeDasharray: '7 5' }} />
                <line x1={handles.rotate[0]} y1={bounds[1]} x2={handles.rotate[0]} y2={handles.rotate[1]} style={guide} />
                <circle cx={handles.rotate[0]} cy={handles.rotate[1]} r={HANDLE_PX * unitsPerPx} style={knob} />
                <rect x={handles.scale[0] - HANDLE_PX * unitsPerPx} y={handles.scale[1] - HANDLE_PX * unitsPerPx}
                  width={2 * HANDLE_PX * unitsPerPx} height={2 * HANDLE_PX * unitsPerPx} rx={3 * unitsPerPx} style={knob} />
              </g>
            )}
            {instrument && <GeometryOverlay inst={instrument} k={k} />}
            {/* A measure next to the pen while it follows an instrument (cm, degrees). */}
            {active && (
              <text ref={readoutRef} visibility="hidden" fontSize={13 * unitsPerPx} fontWeight="700"
                fontFamily={TEXT_FONT} fill="#1F2328" stroke="#fff" strokeWidth={3 * unitsPerPx}
                style={{ paintOrder: 'stroke' }} />
            )}
          </svg>
        </>
      )}
    </div>
  );
});
