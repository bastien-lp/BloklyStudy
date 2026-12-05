/**
 * NotebookPage — one page of a notebook.
 * --------------------------------------------------------------------------
 * Layers, bottom to top:
 *   - paper (blank, lined, grid or dots: an SVG path in page units, so the
 *     ruling stays aligned with the ink at every zoom), a PDF page, or the
 *     art of a cover page (NotebookCover);
 *   - images;
 *   - highlighter strokes, translucent and multiplied with what is under them
 *     (so they tint printed text instead of veiling it); the one being drawn
 *     sits in a plain layer just above (a blended layer is recomposited on
 *     every frame, which made the highlighter stutter on tablets);
 *   - ink strokes;
 *   - the lines of a contents page (`page.toc`), under everything written;
 *   - text boxes (HTML, so they stay sharp and can be edited in place);
 *   - masks, links and pinned notes (NotebookObjects; `revealed`: masks
 *     shown uncovered, `maskEdit`: the mask tool is in hand, `openNoteId`:
 *     the note open in the editor; `pages`: the notebook's pages, for the
 *     labels of links and the contents);
 *   - the lasso loop and the selection box with its handles (and, for a lone
 *     shape, the points it can be reshaped by: `vertices`; for a circle or an
 *     ellipse, a cross on its centre: `shapeCenter`). A locked selection
 *     (`selectionLocked`) has a quiet box with a padlock and no handles;
 *   - a zone framed with the lasso around nothing (`zone`, page units), drawn
 *     as a dashed frame;
 *   - the drawing instrument lying on the page (GeometryOverlay), and the
 *     measure shown next to a pen following it;
 *   - the selection bubble (`bubble`, NotebookSelectionBubble): under the
 *     selection or the zone (above it near the bottom of the page).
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
 * Props: { page, paper, coverTitle, width, resWidth, content, pdf, active,
 *          scrollRootRef, selectedIds, selectionLocked, vertices, shapeCenter, assetUrl(assetId), editing,
 *          onTextInput, onTextDone, instrument, onLive(pageId, liveElements | null),
 *          pages, revealed, maskEdit, openNoteId, zone, bubble }
 */

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { selectionBounds, handlePositions, HANDLE_PX, SCALE_OUTSET_PX } from '../../lib/inkSelection';
import { textBoxStyle, TEXT_FONT } from '../../lib/notebookItems';
import { PAPER_COLOR, LINE, DOT, DOT_R, rulingPath } from '../../lib/notebookPaper';
import { isPageObject } from '../../lib/notebookObjects';
import GeometryOverlay from './GeometryOverlay';
import NotebookCover from './NotebookCover';
import { StrokePath, ImageItem } from './NotebookInk';
import { PageObjects, TocLines } from './NotebookObjects';

const MAX_BASE_PX = 2_500_000;  // base PDF bitmap (10 MB); the detail layer covers zooming in
const MAX_PIXEL_RATIO = 2;
const DETAIL_DELAY = 160;       // ms of calm before the detail layer is redrawn

const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/**
 * The ruling of the paper, in the page's own units like the ink. Lines keep a
 * one-pixel hairline at any zoom (snapped to the pixel grid: half a pixel off
 * at most, never adding up); dots grow with the page.
 */
const PaperRuling = memo(function PaperRuling({ paper, w, h }) {
  const ruling = useMemo(() => rulingPath(paper, w, h), [paper, w, h]);
  if (!ruling) return null;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true" style={{ ...fill, pointerEvents: 'none' }}>
      {ruling.dots
        ? <path d={ruling.d} style={{ fill: 'none', stroke: DOT, strokeWidth: DOT_R * 2, strokeLinecap: 'round' }} />
        : <path d={ruling.d} shapeRendering="crispEdges"
            style={{ fill: 'none', stroke: LINE, strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />}
    </svg>
  );
});
const dprOf = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);

/**
 * The text box being typed in: grows with its text and reports it (with its
 * height) as it changes. Leaving it for the text formatting controls
 * (`data-text-tools`) keeps it open, so they can change it.
 */
function TextEditor({ item, k, onInput, onDone }) {
  const ref = useRef(null);
  const fit = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
  useLayoutEffect(() => {
    const el = ref.current;
    fit(el);
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  useLayoutEffect(() => { fit(ref.current); }, [k, item.size, item.font, item.bold, item.italic, item.caps, item.lines]);
  return (
    <textarea ref={ref} defaultValue={item.text} rows={1} spellCheck
      onInput={e => { fit(e.target); onInput(e.target.value, e.target.scrollHeight / k); }}
      onBlur={e => { if (!e.relatedTarget?.closest?.('[data-text-tools]')) onDone(); }}
      onKeyDown={e => { if (e.key === 'Escape') e.target.blur(); }}
      style={{ ...textBoxStyle(item, k), resize: 'none', overflow: 'hidden', border: 'none', outline: '1.5px dashed var(--accent)',
        outlineOffset: 4, pointerEvents: 'auto', ...(item.highlight ? null : { background: 'rgba(255,255,255,.4)' }) }} />
  );
}

const CROSS_PX = 9; // half the length of the arms of a centre cross, on screen

/** The centre of a selected circle or ellipse: a cross with a light halo, readable on any ink. */
function CenterCross({ at: [x, y], unitsPerPx }) {
  const r = CROSS_PX * unitsPerPx;
  const arms = `M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`;
  const line = { fill: 'none', strokeLinecap: 'round', vectorEffect: 'non-scaling-stroke' };
  return (
    <>
      <path d={arms} style={{ ...line, stroke: '#fff', strokeWidth: 5 }} />
      <path d={arms} style={{ ...line, stroke: 'var(--accent)', strokeWidth: 2 }} />
    </>
  );
}

const BUBBLE_W = 330;  // room kept for the selection bubble (it wraps if it needs more)
const BUBBLE_H = 44;
const BUBBLE_GAP = 22; // between the selection's box and the bubble (clear of the scale handle)

const BADGE_PX = 13; // radius of the padlock badge of a locked selection, on screen
const LOCKED_INK = 'rgba(60, 64, 72, .6)'; // the box of a locked selection: paper is always light, whatever the theme

/** A padlock in a disc on the corner of a locked selection (constant size on screen). */
function LockBadge({ at: [x, y], unitsPerPx }) {
  const u = unitsPerPx;
  // The padlock drawn on a 24-unit grid like the lucide icons, scaled to the badge.
  const s = (BADGE_PX * 1.2 * u) / 24;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={BADGE_PX * u} style={{ fill: '#2B2F36', stroke: '#fff', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }} />
      <g transform={`scale(${s}) translate(-12 -12)`}
        style={{ fill: 'none', stroke: '#fff', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', vectorEffect: 'non-scaling-stroke' }}>
        <rect x="5" y="11" width="14" height="10" rx="2" />
        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      </g>
    </g>
  );
}

/** Memoised: drawing on one page never re-renders the others. */
export default memo(function NotebookPage({
  page, paper, coverTitle, width, resWidth, content, pdf, active, scrollRootRef, selectedIds, selectionLocked, vertices,
  shapeCenter, assetUrl, editing, onTextInput, onTextDone, instrument, onLive, pages, revealed, maskEdit, openNoteId,
  zone, bubble,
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
  const selObjRef = useRef(null);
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
        html: [selTextRef.current, selObjRef.current].filter(Boolean),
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
  const [objects, selObjects] = layer(items, isPageObject);
  const [highlights, selHl] = layer(strokes, s => s.tool === 'highlighter');
  const [ink, selInk] = layer(strokes, s => s.tool !== 'highlighter');

  const viewBox = `0 0 ${page.w} ${page.h}`;
  const kd = detail ? width / detail.width : 1; // the detail region follows a zoom in progress
  const unitsPerPx = 1 / k;
  const handles = bounds && handlePositions(bounds, unitsPerPx, vertices ? SCALE_OUTSET_PX : 0);
  const guide = { fill: 'none', stroke: 'var(--accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' };
  const knob = { fill: '#fff', stroke: 'var(--accent)', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' };
  const svgLayer = extra => ({ ...fill, pointerEvents: 'none', ...extra });

  // Where the bubble goes: under its zone, or above it when the page ends too soon.
  const bubbleFrame = bubble ? bounds || zone : null;
  const bubbleAt = bubbleFrame && {
    left: Math.max(6, Math.min(bubbleFrame[0] * k, width - BUBBLE_W - 6)),
    top: bubbleFrame[3] * k + BUBBLE_GAP + BUBBLE_H < height
      ? bubbleFrame[3] * k + BUBBLE_GAP
      : Math.max(6, bubbleFrame[1] * k - BUBBLE_H - BUBBLE_GAP - 12),
  };

  return (
    <div ref={boxRef} data-page-id={page.id}
      style={{ position: 'relative', width, height, flexShrink: 0, background: PAPER_COLOR, borderRadius: 3,
        boxShadow: '0 6px 24px -10px rgba(0,0,0,.45)', overflow: 'hidden' }}>
      {!page.cover && !isPdf && <PaperRuling paper={paper} w={page.w} h={page.h} />}
      {page.cover && <NotebookCover color={page.cover.color} motif={page.cover.motif} title={coverTitle} w={page.w} h={page.h} />}
      {near && isPdf && <canvas ref={baseRef} width={pxW} height={pxH} style={fill} />}
      {near && isPdf && detail && (
        <canvas ref={detailRef}
          style={{ position: 'absolute', left: detail.x * kd, top: detail.y * kd, width: detail.w * kd, height: detail.h * kd }} />
      )}
      {near && page.toc && (
        <div aria-hidden="true" style={{ ...fill, pointerEvents: 'none' }}><TocLines page={page} pages={pages} k={k} /></div>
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
          </svg>
          {active && (
            <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer()}>
              <path ref={hlLiveRef} />
            </svg>
          )}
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
              {texts.map(it => <p key={it.id} style={textBoxStyle(it, k)}>{it.text}</p>)}
              {selTexts.length > 0 && (
                <div ref={selTextRef} style={{ ...fill, transformOrigin: '0 0' }}>
                  {selTexts.map(it => <p key={it.id} style={textBoxStyle(it, k)}>{it.text}</p>)}
                </div>
              )}
              {editing && <TextEditor key={editing.id} item={editing} k={k} onInput={onTextInput} onDone={onTextDone} />}
            </div>
          )}
          {(objects.length > 0 || selObjects.length > 0) && (
            <div style={{ ...fill, pointerEvents: 'none' }}>
              <PageObjects items={objects} pages={pages} k={k} revealed={revealed} maskEdit={maskEdit} openNoteId={openNoteId} />
              {selObjects.length > 0 && (
                <div ref={selObjRef} style={{ ...fill, transformOrigin: '0 0' }}>
                  <PageObjects items={selObjects} pages={pages} k={k} revealed={revealed} maskEdit={maskEdit} openNoteId={openNoteId} />
                </div>
              )}
            </div>
          )}
          {/* Lasso loop and selection box (constant on-screen thickness at any zoom). */}
          <svg viewBox={viewBox} preserveAspectRatio="none" aria-hidden="true" style={svgLayer()}>
            {active && <path ref={lassoRef} style={{ ...guide, fill: 'rgba(217,130,59,.07)', strokeDasharray: '6 5' }} />}
            {zone && (
              <rect x={zone[0]} y={zone[1]} width={zone[2] - zone[0]} height={zone[3] - zone[1]}
                style={{ ...guide, fill: 'rgba(217,130,59,.06)', strokeDasharray: '7 5' }} />
            )}
            {bounds && selectionLocked && (
              <g>
                <rect x={bounds[0]} y={bounds[1]} width={bounds[2] - bounds[0]} height={bounds[3] - bounds[1]}
                  style={{ ...guide, stroke: LOCKED_INK, strokeDasharray: '3 4' }} />
                <LockBadge at={[bounds[2], bounds[1]]} unitsPerPx={unitsPerPx} />
              </g>
            )}
            {bounds && !selectionLocked && (
              <g ref={selBoxRef}>
                <rect x={bounds[0]} y={bounds[1]} width={bounds[2] - bounds[0]} height={bounds[3] - bounds[1]}
                  style={{ ...guide, strokeDasharray: '7 5' }} />
                <line x1={handles.rotate[0]} y1={bounds[1]} x2={handles.rotate[0]} y2={handles.rotate[1]} style={guide} />
                <circle cx={handles.rotate[0]} cy={handles.rotate[1]} r={HANDLE_PX * unitsPerPx} style={knob} />
                <rect x={handles.scale[0] - HANDLE_PX * unitsPerPx} y={handles.scale[1] - HANDLE_PX * unitsPerPx}
                  width={2 * HANDLE_PX * unitsPerPx} height={2 * HANDLE_PX * unitsPerPx} rx={3 * unitsPerPx} style={knob} />
                {vertices?.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={(HANDLE_PX - 1.5) * unitsPerPx}
                    style={{ fill: 'var(--accent)', stroke: '#fff', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }} />
                ))}
                {shapeCenter && <CenterCross at={shapeCenter} unitsPerPx={unitsPerPx} />}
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
          {bubbleAt && (
            <div style={{ position: 'absolute', ...bubbleAt, maxWidth: width - 12, zIndex: 2 }}>{bubble}</div>
          )}
        </>
      )}
    </div>
  );
});
