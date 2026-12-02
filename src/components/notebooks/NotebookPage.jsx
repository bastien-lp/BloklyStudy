/**
 * NotebookPage — one page of a notebook.
 * --------------------------------------------------------------------------
 * Paper (blank, lined or grid, drawn in CSS so it costs no bitmap) or a PDF
 * page underneath, the finished ink above it, and — on the page being written
 * on — a canvas for the stroke in progress.
 *
 * Canvases only exist while the page is near the viewport, and their
 * resolution is capped: an iPad gives a tab a limited amount of canvas memory,
 * and a 200-page PDF must not hold 200 bitmaps. `resWidth` is the width the
 * bitmaps are drawn for; during a pinch it lags behind `width` (CSS stretches
 * them meanwhile) and catches up once the gesture rests.
 *
 * Props: { page, paper, width, resWidth, strokes, pdf, active,
 *          scrollRootRef, onLiveCanvas(pageId, canvas, unitsToPx) }
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { drawStrokes } from '../../lib/ink';
import { PAPER_COLOR, paperPattern } from '../../lib/notebookPaper';

const MAX_CANVAS_PX = 4_000_000; // per canvas (16 MB): keeps an iPad well inside its canvas budget
const MAX_PIXEL_RATIO = 2;

const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

export default function NotebookPage({ page, paper, width, resWidth, strokes, pdf, active, scrollRootRef, onLiveCanvas }) {
  const boxRef = useRef(null);
  const inkRef = useRef(null);
  const bgRef = useRef(null);
  const [near, setNear] = useState(false);

  const height = (width * page.h) / page.w;
  // Bitmap size: the CSS width at the device's pixel ratio, capped in area.
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  let pxW = resWidth * dpr;
  let pxH = (pxW * page.h) / page.w;
  const shrink = Math.sqrt(MAX_CANVAS_PX / (pxW * pxH));
  if (shrink < 1) { pxW *= shrink; pxH *= shrink; }
  pxW = Math.max(1, Math.round(pxW));
  pxH = Math.max(1, Math.round(pxH));
  const unitsToPx = pxW / page.w;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting),
      { root: scrollRootRef.current, rootMargin: '500px 0px' });
    io.observe(boxRef.current);
    return () => io.disconnect();
  }, [scrollRootRef]);

  // Finished ink — before paint, so a stroke handed over from the live canvas
  // never blinks.
  useLayoutEffect(() => {
    const c = inkRef.current;
    if (!near || !c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    drawStrokes(ctx, strokes, unitsToPx);
  }, [near, strokes, unitsToPx, pxW, pxH]);

  // The PDF page underneath.
  useEffect(() => {
    const c = bgRef.current;
    if (!near || !pdf || !page.pdfPage || !c) return;
    let cancelled = false;
    let task = null;
    (async () => {
      try {
        const p = await pdf.getPage(page.pdfPage);
        if (cancelled) return;
        const base = p.getViewport({ scale: 1 });
        task = p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: pxW / base.width }) });
        await task.promise;
      } catch { /* cancelled by a newer render, or an unreadable page: the paper stays */ }
    })();
    return () => { cancelled = true; task?.cancel(); };
  }, [near, pdf, page.pdfPage, pxW, pxH]);

  return (
    <div ref={boxRef} data-page-id={page.id}
      style={{ position: 'relative', width, height, flexShrink: 0, background: PAPER_COLOR, borderRadius: 3,
        boxShadow: '0 6px 24px -10px rgba(0,0,0,.45)', overflow: 'hidden', ...paperPattern(paper, width / page.w) }}>
      {near && page.pdfPage && <canvas ref={bgRef} width={pxW} height={pxH} style={fill} />}
      {near && <canvas ref={inkRef} width={pxW} height={pxH} style={fill} />}
      {near && active && (
        <canvas width={pxW} height={pxH} style={fill}
          ref={c => onLiveCanvas(page.id, c, unitsToPx)} />
      )}
    </div>
  );
}
