/**
 * NotebookPagesPanel — the pages of the open notebook, in a side drawer.
 * --------------------------------------------------------------------------
 * Four tabs:
 *   - Pages: a thumbnail per page, drawn from the same data as the page itself
 *     (paper or cover, PDF page, images, highlighter, ink, text, masks, links,
 *     contents), only once it scrolls into view. Per page: go to it (tap the
 *     thumbnail), move it earlier or later, insert a page after it (a paper, a
 *     cover, a contents page or a template), and from its menu: give it a
 *     title, duplicate it, put a link to it on the page in view, mark it
 *     "to review" (J1 / J7 / J30, lib/notebookReview), delete it. A page can
 *     also be inserted before the first one. A page due for review says so,
 *     with a button to mark the review done.
 *   - Contents: the titled pages, in order (the same list a contents page
 *     shows); a tap goes to the page.
 *   - Notes: the comments and questions pinned on the pages, open questions
 *     first; a tap opens the note on its page.
 *   - Versions: the versions kept of the page in view (notebookStore page
 *     history), to bring one back (undoable).
 *
 * Props: { notebook, content, pdf, assetUrl, current, onGo(index),
 *          onInsert(afterIndex, kind), onDuplicate(index), onDelete(index),
 *          onMove(index, delta), onRename(index, title), onToggleReview(index),
 *          onReviewDone(index), onLink(index), onOpenNote(pageId, noteId),
 *          loadVersions(pageId) → Promise<[{ at, strokes, items }]>,
 *          onRestoreVersion(pageId, version), onClose }
 */

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  X, ArrowUp, ArrowDown, CopyPlus, Trash2, Plus, BookMarked, MoreHorizontal, PencilLine, Link2, Repeat, Check,
  ListOrdered, MessageSquare, HelpCircle, History, RotateCcw,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PAPERS, PAPER_COLOR, paperPattern } from '../../lib/notebookPaper';
import { paperOf } from '../../lib/notebookExport';
import { textBoxStyle } from '../../lib/notebookItems';
import { titledPages, notebookNotes, NOTE_COLORS } from '../../lib/notebookObjects';
import { TEMPLATE_IDS, buildTemplate, templateLabel } from '../../lib/notebookTemplates';
import { reviewStatus } from '../../lib/notebookReview';
import NotebookCover from './NotebookCover';
import { StrokePath, ImageItem } from './NotebookInk';
import { PageObjects, TocLines } from './NotebookObjects';
import { iconBtn, menuItem, fieldStyle, smallHeading } from './notebookUi';

const THUMB_W = 96;
const EMPTY = { strokes: [], items: [] };
const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const PAPER_KEYS = { blank: 'notebooks.paperBlank', lined: 'notebooks.paperLined', grid: 'notebooks.paperGrid', dots: 'notebooks.paperDots' };
const TITLE_MAX = 80;

/** Where a contents page goes: after the cover pages at the front (index to insert after). */
function afterCovers(pages) {
  const first = pages.findIndex(p => !p.cover);
  return first < 0 ? pages.length - 1 : first - 1;
}

/** A page in miniature; drawn once it comes near the visible part of the list. */
const PageThumb = memo(function PageThumb({ page, paper, content, pdf, assetUrl, title, pages, rootRef, width = THUMB_W }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const [near, setNear] = useState(false);
  const w = width;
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
      {page.cover && <NotebookCover color={page.cover.color} motif={page.cover.motif} title={title} w={page.w} h={page.h} />}
      {near && isPdf && <canvas ref={canvasRef} width={Math.round(w * dpr)} height={Math.round(h * dpr)} style={fill} />}
      {near && page.toc && <div aria-hidden="true" style={fill}><TocLines page={page} pages={pages} k={k} /></div>}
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
            <PageObjects items={items} pages={pages} k={k} />
          </div>
        </>
      )}
    </div>
  );
});

/** The kinds of page that can be inserted: papers, a cover, a contents page, templates. */
function PaperChooser({ onPick, coverColor }) {
  const { t } = useTranslation();
  // The templates' lines, drawn small (their texts are left out at this size).
  const previews = useMemo(() => Object.fromEntries(TEMPLATE_IDS.map(id => [id, buildTemplate(id, t)])), [t]);
  const option = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: 6, borderRadius: 10, border: 'none',
    cursor: 'pointer', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.64rem', fontWeight: 600, width: 74,
    textAlign: 'center', lineHeight: 1.25 };
  const sheet = { position: 'relative', width: 30, height: 42, borderRadius: 2, background: PAPER_COLOR, overflow: 'hidden',
    boxShadow: '0 2px 6px -3px rgba(0,0,0,.5)', flexShrink: 0 };
  const row = { display: 'flex', gap: 2, flexWrap: 'wrap' };
  return (
    <div role="menu" aria-label={t('notebooks.insertPage')}
      style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 6, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
      <span style={{ ...smallHeading, padding: '2px 4px' }}>{t('notebooks.insertPaper')}</span>
      <div style={row}>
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
        <button role="menuitem" onClick={() => onPick('toc')} style={option}>
          <span style={{ ...sheet, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#B5532C' }}>
            <ListOrdered size={16} strokeWidth={2.2} />
          </span>
          {t('notebooks.tocPage')}
        </button>
      </div>
      <span style={{ ...smallHeading, padding: '2px 4px' }}>{t('notebooks.templates')}</span>
      <div style={row}>
        {TEMPLATE_IDS.map(id => (
          <button key={id} role="menuitem" onClick={() => onPick(`tpl:${id}`)} style={option}>
            <span style={{ ...sheet, ...paperPattern(previews[id].paper, 0.03 * 2.2) }}>
              <svg viewBox="0 0 1000 1414" preserveAspectRatio="none" aria-hidden="true" style={fill}>
                {previews[id].content.strokes.map(s => <StrokePath key={s.id} stroke={{ ...s, size: s.size * 3 }} />)}
              </svg>
            </span>
            {templateLabel(id, t)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Where a page's review stands, under its title; with "Done" when it is due. */
function ReviewLine({ review, onDone }) {
  const { t } = useTranslation();
  const st = reviewStatus(review);
  if (!st) return null;
  const tone = st.due ? 'var(--accent)' : 'var(--text-muted)';
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '.68rem', fontWeight: 600, color: tone }}>
      <Repeat size={12} strokeWidth={2.4} />
      {st.mastered ? t('notebooks.reviewMastered') : st.due ? t('notebooks.reviewDue') : t('notebooks.reviewIn', { count: st.days })}
      {st.due && (
        <button onClick={onDone}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 8px', borderRadius: 999, border: 'none', cursor: 'pointer',
            background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.66rem', fontWeight: 700, fontFamily: 'inherit' }}>
          <Check size={11} strokeWidth={2.8} /> {t('notebooks.reviewDone')}
        </button>
      )}
    </span>
  );
}

/** A page's title, typed in place (Enter or leaving the field keeps it, Escape drops the change). */
function TitleField({ value, onDone }) {
  const { t } = useTranslation();
  const [text, setText] = useState(value || '');
  const done = useRef(false);
  const finish = keep => {
    if (done.current) return;
    done.current = true;
    onDone(keep ? text.trim().slice(0, TITLE_MAX) : null);
  };
  return (
    <input autoFocus value={text} maxLength={TITLE_MAX} placeholder={t('notebooks.pageTitlePlaceholder')}
      aria-label={t('notebooks.pageTitle')} onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); }}
      onBlur={() => finish(true)} style={{ ...fieldStyle, padding: '7px 10px', fontSize: '.8rem', width: '100%', boxSizing: 'border-box' }} />
  );
}

const TABS = [
  { id: 'pages', key: 'notebooks.tabPages' },
  { id: 'toc', key: 'notebooks.tabToc' },
  { id: 'notes', key: 'notebooks.tabNotes' },
  { id: 'versions', key: 'notebooks.tabVersions' },
];

export default function NotebookPagesPanel({
  notebook, content, pdf, assetUrl, current, onGo, onInsert, onDuplicate, onDelete, onMove, onClose,
  onRename, onToggleReview, onReviewDone, onLink, onOpenNote, loadVersions, onRestoreVersion,
}) {
  const { t, formatDate } = useTranslation();
  const listRef = useRef(null);
  const [tab, setTab] = useState('pages');
  const [inserting, setInserting] = useState(null); // index a page will be inserted after (-1: before the first)
  const [menuFor, setMenuFor] = useState(null);     // page id whose menu is open
  const [renaming, setRenaming] = useState(null);   // page id whose title is being typed
  const [versions, setVersions] = useState(null);   // { pageId, list } of the page in view
  const pages = notebook.pages;
  const coverColor = notebook.color || '#B5532C';
  const currentPage = pages[Math.min(current, pages.length - 1)];

  // Bring the current page into view when the panel opens.
  useEffect(() => {
    listRef.current?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: 'center' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on opening

  // The versions of the page in view, while that tab is shown.
  const versionsPageId = tab === 'versions' ? currentPage?.id : null;
  useEffect(() => {
    if (!versionsPageId) return;
    let live = true;
    loadVersions(versionsPageId).then(list => { if (live) setVersions({ pageId: versionsPageId, list }); }).catch(() => {
      if (live) setVersions({ pageId: versionsPageId, list: [] });
    });
    return () => { live = false; };
  }, [versionsPageId, loadVersions]);

  const insert = (after, kind) => { onInsert(after, kind); setInserting(null); };
  const small = { ...iconBtn(false), width: 32, height: 32, borderRadius: 9 };
  const toc = titledPages(pages);
  const notes = tab === 'notes' ? notebookNotes(pages, content) : [];
  const hasTocPage = pages.some(p => p.toc);
  const listItem = on => ({ ...menuItem(on), padding: '10px 12px', alignItems: 'center' });
  const empty = { margin: '8px 6px', fontSize: '.78rem', color: 'var(--text-muted)', lineHeight: 1.5 };

  const pageRow = (page, i) => {
    const menuOpen = menuFor === page.id;
    const act = fn => () => { setMenuFor(null); fn(); };
    return (
      <div key={page.id} data-thumb={i}
        style={{ display: 'flex', gap: 12, padding: 8, borderRadius: 14, background: i === current ? 'var(--accent-subtle)' : 'transparent' }}>
        <button onClick={() => onGo(i)} aria-label={t('notebooks.goToPage', { page: i + 1 })} aria-current={i === current ? 'page' : undefined}
          style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', borderRadius: 4, alignSelf: 'flex-start',
            outline: i === current ? '2px solid var(--accent)' : 'none', outlineOffset: 3 }}>
          <PageThumb page={page} paper={paperOf(notebook, page)} content={content[page.id] || EMPTY} pdf={pdf}
            assetUrl={assetUrl} title={notebook.title} pages={pages} rootRef={listRef} />
        </button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
            <span style={{ fontSize: '.7rem', fontWeight: 700, color: i === current ? 'var(--accent)' : 'var(--text-muted)' }}>
              {page.cover ? t('notebooks.coverPage') : page.toc ? t('notebooks.tocPage') : t('notebooks.pageNumber', { page: i + 1 })}
            </span>
            {renaming === page.id ? (
              <TitleField value={page.title} onDone={title => { setRenaming(null); if (title !== null) onRename(i, title); }} />
            ) : page.title ? (
              <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis',
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                {page.title}
              </span>
            ) : null}
          </span>
          <ReviewLine review={page.review} onDone={() => onReviewDone(i)} />
          <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <button onClick={() => onMove(i, -1)} disabled={i === 0} aria-label={t('notebooks.moveUp')} title={t('notebooks.moveUp')}
              style={{ ...small, opacity: i === 0 ? 0.3 : 1 }}>
              <ArrowUp size={16} strokeWidth={2} />
            </button>
            <button onClick={() => onMove(i, 1)} disabled={i === pages.length - 1} aria-label={t('notebooks.moveDown')} title={t('notebooks.moveDown')}
              style={{ ...small, opacity: i === pages.length - 1 ? 0.3 : 1 }}>
              <ArrowDown size={16} strokeWidth={2} />
            </button>
            <button onClick={() => { setMenuFor(null); setInserting(v => (v === i ? null : i)); }} aria-expanded={inserting === i}
              aria-label={t('notebooks.insertPageAfter')} title={t('notebooks.insertPageAfter')} style={{ ...small, ...iconBtn(inserting === i), width: 32, height: 32 }}>
              <Plus size={16} strokeWidth={2.2} />
            </button>
            <button onClick={() => { setInserting(null); setMenuFor(v => (v === page.id ? null : page.id)); }} aria-expanded={menuOpen}
              aria-label={t('notebooks.pageMenu')} title={t('notebooks.pageMenu')} style={{ ...small, ...iconBtn(menuOpen), width: 32, height: 32 }}>
              <MoreHorizontal size={16} strokeWidth={2.2} />
            </button>
          </div>
          {menuOpen && (
            <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 1, padding: 4, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
              <button role="menuitem" onClick={act(() => setRenaming(page.id))} style={menuItem(false)}>
                <PencilLine size={15} strokeWidth={2} /> {page.title ? t('notebooks.renamePage') : t('notebooks.addPageTitle')}
              </button>
              <button role="menuitemcheckbox" aria-checked={Boolean(page.review)} onClick={act(() => onToggleReview(i))} style={menuItem(Boolean(page.review))}>
                <Repeat size={15} strokeWidth={2} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  {page.review ? t('notebooks.reviewStop') : t('notebooks.reviewStart')}
                  <span style={{ fontSize: '.66rem', fontWeight: 500, color: 'var(--text-muted)' }}>{t('notebooks.reviewHint')}</span>
                </span>
              </button>
              <button role="menuitem" onClick={act(() => onLink(i))} style={menuItem(false)}>
                <Link2 size={15} strokeWidth={2} /> {t('notebooks.linkHere')}
              </button>
              <button role="menuitem" onClick={act(() => onDuplicate(i))} style={menuItem(false)}>
                <CopyPlus size={15} strokeWidth={2} /> {t('notebooks.duplicatePage')}
              </button>
              <button role="menuitem" onClick={act(() => onDelete(i))} disabled={pages.length === 1}
                style={{ ...menuItem(false), color: 'var(--danger)', opacity: pages.length === 1 ? 0.4 : 1 }}>
                <Trash2 size={15} strokeWidth={2} /> {t('notebooks.deletePage')}
              </button>
            </div>
          )}
          {inserting === i && <PaperChooser coverColor={coverColor} onPick={kind => insert(i, kind)} />}
        </div>
      </div>
    );
  };

  return (
    <aside role="dialog" aria-label={t('notebooks.pagesPanel')}
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(360px, 100%)', zIndex: 7, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-modal)', borderLeft: '1px solid var(--border-strong)', boxShadow: '-18px 0 40px -24px rgba(0,0,0,.6)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 12px 10px 16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 style={{ margin: 0, flex: 1, fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {t('notebooks.pagesPanel')}
            <span style={{ marginLeft: 8, fontSize: '.74rem', fontWeight: 600, color: 'var(--text-muted)' }}>{pages.length}</span>
          </h2>
          <button onClick={onClose} aria-label={t('common.close')} title={t('common.close')} style={iconBtn(false)}>
            <X size={18} strokeWidth={2} />
          </button>
        </div>
        <div role="tablist" style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 11, background: 'var(--bg-card-hover)' }}>
          {TABS.map(({ id, key }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              style={{ flex: 1, padding: '7px 4px', borderRadius: 9, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                fontSize: '.72rem', fontWeight: 700, background: tab === id ? 'var(--bg-modal)' : 'transparent',
                color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
                boxShadow: tab === id ? '0 1px 4px rgba(0,0,0,.18)' : 'none' }}>
              {t(key)}
            </button>
          ))}
        </div>
      </div>

      <div ref={listRef} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: '10px 12px 24px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {tab === 'pages' && (
          <>
            <button onClick={() => setInserting(v => (v === -1 ? null : -1))} aria-expanded={inserting === -1}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: '1px dashed var(--border-strong)',
                background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '.74rem', fontWeight: 600, fontFamily: 'inherit' }}>
              <BookMarked size={15} strokeWidth={2} /> {t('notebooks.insertAtStart')}
            </button>
            {inserting === -1 && <PaperChooser coverColor={coverColor} onPick={kind => insert(-1, kind)} />}
            {pages.map(pageRow)}
          </>
        )}

        {tab === 'toc' && (
          <>
            {toc.length === 0 && <p style={empty}>{t('notebooks.tocHint')}</p>}
            {toc.map(({ page, index }) => (
              <button key={page.id} onClick={() => onGo(index)} style={listItem(index === current)}>
                <span style={{ width: 28, flexShrink: 0, fontVariantNumeric: 'tabular-nums', color: 'var(--accent)', fontWeight: 800 }}>{index + 1}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page.title}</span>
              </button>
            ))}
            <button onClick={() => (hasTocPage ? onGo(pages.findIndex(p => p.toc)) : onInsert(afterCovers(pages), 'toc'))}
              style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '9px 12px', borderRadius: 10, border: '1px dashed var(--border-strong)',
                background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '.76rem', fontWeight: 600, fontFamily: 'inherit' }}>
              <ListOrdered size={15} strokeWidth={2} /> {hasTocPage ? t('notebooks.tocGoTo') : t('notebooks.tocInsert')}
            </button>
          </>
        )}

        {tab === 'notes' && (
          <>
            {notes.length === 0 && <p style={empty}>{t('notebooks.notesEmpty')}</p>}
            {notes.map(({ page, index, note }) => {
              const Icon = note.done ? Check : note.kind === 'question' ? HelpCircle : MessageSquare;
              const color = note.done ? NOTE_COLORS.done : NOTE_COLORS[note.kind] || NOTE_COLORS.comment;
              return (
                <button key={note.id} onClick={() => onOpenNote(page.id, note.id)} style={{ ...listItem(false), alignItems: 'flex-start' }}>
                  <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: '50% 50% 50% 12%', flexShrink: 0, display: 'inline-flex',
                    alignItems: 'center', justifyContent: 'center', background: color, color: '#fff' }}>
                    <Icon size={14} strokeWidth={2.4} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontWeight: 600, color: note.text ? 'var(--text-primary)' : 'var(--text-muted)', overflow: 'hidden',
                      textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                      textDecoration: note.done ? 'line-through' : 'none' }}>
                      {note.text || t('notebooks.noteEmpty')}
                    </span>
                    <span style={{ fontSize: '.66rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                      {note.kind === 'question' ? t('notebooks.noteQuestion') : t('notebooks.noteComment')} · {t('notebooks.pageNumber', { page: index + 1 })}
                    </span>
                  </span>
                </button>
              );
            })}
          </>
        )}

        {tab === 'versions' && currentPage && (
          <>
            <span style={{ ...smallHeading, padding: '2px 4px' }}>
              <History size={12} strokeWidth={2.4} style={{ verticalAlign: -2, marginRight: 6 }} />
              {t('notebooks.versionsOf', { page: current + 1 })}
            </span>
            <p style={{ ...empty, marginTop: 0 }}>{t('notebooks.versionsHint')}</p>
            {versions?.pageId === currentPage.id && versions.list.length === 0 && <p style={empty}>{t('notebooks.versionsEmpty')}</p>}
            {versions?.pageId === currentPage.id && versions.list.map(v => (
              <div key={v.at} style={{ display: 'flex', gap: 12, padding: 8, borderRadius: 14, alignItems: 'center' }}>
                <PageThumb page={currentPage} paper={paperOf(notebook, currentPage)} content={v} pdf={pdf} assetUrl={assetUrl}
                  title={notebook.title} pages={pages} rootRef={listRef} width={72} />
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {formatDate(v.at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <button onClick={() => onRestoreVersion(currentPage.id, v)}
                    style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 9,
                      border: 'none', cursor: 'pointer', background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.74rem',
                      fontWeight: 700, fontFamily: 'inherit' }}>
                    <RotateCcw size={13} strokeWidth={2.4} /> {t('notebooks.versionRestore')}
                  </button>
                </span>
              </div>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}
