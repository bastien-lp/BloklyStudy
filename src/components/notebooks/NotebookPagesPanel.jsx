/**
 * NotebookPagesPanel — the pages of the open notebook, in a side drawer.
 * --------------------------------------------------------------------------
 * A thumbnail per page, drawn from the same data as the page itself (paper or
 * cover, PDF page, images, highlighter, ink, text), only once it scrolls into
 * view. Per page: go to it (tap the thumbnail), move it earlier or later,
 * duplicate it, delete it, or insert a page after it — blank, lined, grid,
 * dots, or a cover page. A page can also be inserted before the first one.
 *
 * Props: { notebook, content, pdf, assetUrl, current, onGo(index),
 *          onInsert(afterIndex, kind), onDuplicate(index), onDelete(index),
 *          onMove(index, delta), onClose }
 */

import { memo, useEffect, useRef, useState } from 'react';
import { X, ArrowUp, ArrowDown, CopyPlus, Trash2, Plus, BookMarked } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PAPERS, PAPER_COLOR, paperPattern } from '../../lib/notebookPaper';
import { paperOf } from '../../lib/notebookExport';
import { textBoxStyle } from '../../lib/notebookItems';
import NotebookCover from './NotebookCover';
import { StrokePath, ImageItem } from './NotebookInk';
import { iconBtn } from './notebookUi';

const THUMB_W = 96;
const EMPTY = { strokes: [], items: [] };
const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const PAPER_KEYS = { blank: 'notebooks.paperBlank', lined: 'notebooks.paperLined', grid: 'notebooks.paperGrid', dots: 'notebooks.paperDots' };

/** A page in miniature; drawn once it comes near the visible part of the list. */
const PageThumb = memo(function PageThumb({ page, paper, content, pdf, assetUrl, title, rootRef }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const [near, setNear] = useState(false);
  const w = THUMB_W;
  const h = (w * page.h) / page.w;
  const k = w / page.w;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const isPdf = Boolean(pdf && page.pdfPage);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: rootRef.current, rootMargin: '300px 0px' });
    io.observe(boxRef.current);
    return () => io.disconnect();
  }, [rootRef]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!near || !isPdf || !c) return;
    let task = null;
    let cancelled = false;
    (async () => {
      const p = await pdf.getPage(page.pdfPage);
      if (cancelled) return;
      const base = p.getViewport({ scale: 1 });
      task = p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: c.width / base.width }) });
      await task.promise;
    })().catch(() => { /* cancelled, or an unreadable page */ });
    return () => { cancelled = true; task?.cancel(); };
  }, [near, isPdf, pdf, page.pdfPage]);

  const { strokes, items } = content;
  return (
    <div ref={boxRef} style={{ position: 'relative', width: w, height: h, background: PAPER_COLOR, overflow: 'hidden', borderRadius: 3,
      boxShadow: '0 3px 10px -5px rgba(0,0,0,.5)', flexShrink: 0, ...paperPattern(paper, k) }}>
      {page.cover && <NotebookCover color={page.cover.color} title={title} w={page.w} h={page.h} />}
      {near && isPdf && <canvas ref={canvasRef} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={fill} />}
      {near && (strokes.length > 0 || items.length > 0) && (
        <>
          <svg viewBox={`0 0 ${page.w} ${page.h}`} preserveAspectRatio="none" aria-hidden="true" style={fill}>
            {items.filter(it => it.type === 'image').map(it => <ImageItem key={it.id} item={it} url={assetUrl(it.assetId)} />)}
            <g style={{ mixBlendMode: 'multiply' }}>
              {strokes.filter(s => s.tool === 'highlighter').map(s => <StrokePath key={s.id} stroke={s} />)}
            </g>
            {strokes.filter(s => s.tool !== 'highlighter').map(s => <StrokePath key={s.id} stroke={s} />)}
          </svg>
          <div aria-hidden="true" style={fill}>
            {items.filter(it => it.type === 'text').map(it => <p key={it.id} style={textBoxStyle(it, k)}>{it.text}</p>)}
          </div>
        </>
      )}
    </div>
  );
});

/** The kinds of page that can be inserted. */
function PaperChooser({ onPick, coverColor }) {
  const { t } = useTranslation();
  const option = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: 6, borderRadius: 10, border: 'none',
    cursor: 'pointer', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.64rem', fontWeight: 600 };
  const sheet = { position: 'relative', width: 30, height: 42, borderRadius: 2, background: PAPER_COLOR, overflow: 'hidden',
    boxShadow: '0 2px 6px -3px rgba(0,0,0,.5)' };
  return (
    <div role="menu" aria-label={t('notebooks.insertPage')}
      style={{ display: 'flex', gap: 2, flexWrap: 'wrap', padding: 4, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
      {PAPERS.map(p => (
        <button key={p} role="menuitem" onClick={() => onPick(p)} style={option}>
          <span style={{ ...sheet, ...paperPattern(p, 0.03 * 2.2) }} />
          {t(PAPER_KEYS[p])}
        </button>
      ))}
      <button role="menuitem" onClick={() => onPick('cover')} style={option}>
        <span style={sheet}><NotebookCover color={coverColor} title="" /></span>
        {t('notebooks.coverPage')}
      </button>
    </div>
  );
}

export default function NotebookPagesPanel({
  notebook, content, pdf, assetUrl, current, onGo, onInsert, onDuplicate, onDelete, onMove, onClose,
}) {
  const { t } = useTranslation();
  const listRef = useRef(null);
  const [inserting, setInserting] = useState(null); // index a page will be inserted after (-1: before the first)
  const pages = notebook.pages;
  const coverColor = notebook.color || '#B5532C';

  // Bring the current page into view when the panel opens.
  useEffect(() => {
    listRef.current?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: 'center' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on opening

  const insert = (after, kind) => { onInsert(after, kind); setInserting(null); };
  const small = { ...iconBtn(false), width: 32, height: 32, borderRadius: 9 };

  return (
    <aside role="dialog" aria-label={t('notebooks.pagesPanel')}
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(340px, 100%)', zIndex: 7, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-modal)', borderLeft: '1px solid var(--border-strong)', boxShadow: '-18px 0 40px -24px rgba(0,0,0,.6)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 12px 10px 18px', borderBottom: '1px solid var(--border)' }}>
        <h2 style={{ margin: 0, flex: 1, fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
          {t('notebooks.pagesPanel')}
          <span style={{ marginLeft: 8, fontSize: '.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>{pages.length}</span>
        </h2>
        <button onClick={onClose} aria-label={t('common.close')} title={t('common.close')} style={iconBtn(false)}>
          <X size={18} strokeWidth={2} />
        </button>
      </div>
      <div ref={listRef} style={{ flex: 1, overflowY: 'auto', padding: '10px 12px 24px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button onClick={() => setInserting(v => (v === -1 ? null : -1))} aria-expanded={inserting === -1}
          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: '1px dashed var(--border-strong)',
            background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '.74rem', fontWeight: 600 }}>
          <BookMarked size={15} strokeWidth={2} /> {t('notebooks.insertAtStart')}
        </button>
        {inserting === -1 && <PaperChooser coverColor={coverColor} onPick={kind => insert(-1, kind)} />}

        {pages.map((page, i) => (
          <div key={page.id} data-thumb={i}
            style={{ display: 'flex', gap: 12, padding: 8, borderRadius: 14,
              background: i === current ? 'var(--accent-subtle)' : 'transparent' }}>
            <button onClick={() => onGo(i)} aria-label={t('notebooks.goToPage', { page: i + 1 })} aria-current={i === current ? 'page' : undefined}
              style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', borderRadius: 4,
                outline: i === current ? '2px solid var(--accent)' : 'none', outlineOffset: 3 }}>
              <PageThumb page={page} paper={paperOf(notebook, page)} content={content[page.id] || EMPTY} pdf={pdf}
                assetUrl={assetUrl} title={notebook.title} rootRef={listRef} />
            </button>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: '.8rem', fontWeight: 700, color: i === current ? 'var(--accent)' : 'var(--text-primary)' }}>
                {page.cover ? t('notebooks.coverPage') : t('notebooks.pageNumber', { page: i + 1 })}
              </span>
              <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <button onClick={() => onMove(i, -1)} disabled={i === 0} aria-label={t('notebooks.moveUp')} title={t('notebooks.moveUp')}
                  style={{ ...small, opacity: i === 0 ? 0.3 : 1 }}>
                  <ArrowUp size={16} strokeWidth={2} />
                </button>
                <button onClick={() => onMove(i, 1)} disabled={i === pages.length - 1} aria-label={t('notebooks.moveDown')} title={t('notebooks.moveDown')}
                  style={{ ...small, opacity: i === pages.length - 1 ? 0.3 : 1 }}>
                  <ArrowDown size={16} strokeWidth={2} />
                </button>
                <button onClick={() => onDuplicate(i)} aria-label={t('notebooks.duplicatePage')} title={t('notebooks.duplicatePage')} style={small}>
                  <CopyPlus size={16} strokeWidth={2} />
                </button>
                <button onClick={() => setInserting(v => (v === i ? null : i))} aria-expanded={inserting === i}
                  aria-label={t('notebooks.insertPageAfter')} title={t('notebooks.insertPageAfter')} style={{ ...small, ...iconBtn(inserting === i), width: 32, height: 32 }}>
                  <Plus size={16} strokeWidth={2.2} />
                </button>
                <button onClick={() => onDelete(i)} disabled={pages.length === 1} aria-label={t('notebooks.deletePage')} title={t('notebooks.deletePage')}
                  style={{ ...small, color: 'var(--danger)', opacity: pages.length === 1 ? 0.3 : 1 }}>
                  <Trash2 size={16} strokeWidth={2} />
                </button>
              </div>
              {inserting === i && <PaperChooser coverColor={coverColor} onPick={kind => insert(i, kind)} />}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}
