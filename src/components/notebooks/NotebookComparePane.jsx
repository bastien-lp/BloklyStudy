/**
 * NotebookComparePane — side by side: the notes on the left, a reference on
 * the right (another notebook — an imported course PDF is one — or a PDF of
 * the document library).
 * --------------------------------------------------------------------------
 * Read only: the pages scroll on their own, fitted to the pane's width, drawn
 * by NotebookPage like the editor's (masks covered). Nothing is changed in the
 * reference. The pane remembers nothing: it starts on the chooser each time.
 *
 * Props: { user, currentId, subjects, onClose }
 */

import { useEffect, useRef, useState } from 'react';
import { X, BookOpen, FileText, Library, ArrowLeftRight } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { listNotebooks, getNotebook, loadPageContent, loadPdfBytes, loadAsset, PAGE_W } from '../../lib/notebookStore';
import { openPdf, closePdf } from '../../lib/pdf';
import { isDocsAvailable } from '../../lib/docs';
import { paperOf } from '../../lib/notebookExport';
import NotebookPage from './NotebookPage';
import DocPdfImportModal from './DocPdfImportModal';
import { iconBtn, menuItem, smallHeading } from './notebookUi';

const EMPTY = { strokes: [], items: [] };
const PAD = 14;
const noop = () => {};
const NO_REVEAL = new Set();

/** A PDF opened as read-only pages: { title, pages, contents: {}, pdf }. */
async function pdfReference(bytes, title) {
  const pdf = await openPdf(bytes);
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const vp = (await pdf.getPage(i)).getViewport({ scale: 1 });
    pages.push({ id: `ref-${i}`, w: PAGE_W, h: Math.round((PAGE_W * vp.height) / vp.width), pdfPage: i });
  }
  return { title, notebook: { id: 'ref', title, paper: 'blank', pages }, contents: {}, pdf };
}

export default function NotebookComparePane({ user, currentId, subjects, onClose }) {
  const { t } = useTranslation();
  const uid = user.uid;
  const [notebooks, setNotebooks] = useState(null);
  const [ref, setRef] = useState(null);       // { title, notebook, contents, pdf }
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pickDoc, setPickDoc] = useState(false);
  const [urls, setUrls] = useState({});
  const [width, setWidth] = useState(320);
  const scrollRef = useRef(null);

  useEffect(() => {
    let live = true;
    listNotebooks(uid).then(list => { if (live) setNotebooks(list.filter(nb => !nb.trashedAt && nb.id !== currentId)); })
      .catch(() => { if (live) setNotebooks([]); });
    return () => { live = false; };
  }, [uid, currentId]);

  // The reference's PDF and image URLs go when it is replaced or the pane closes.
  useEffect(() => () => closePdf(ref?.pdf), [ref]);
  useEffect(() => () => Object.values(urls).forEach(u => URL.revokeObjectURL(u)), [urls]);

  // Pages fit the pane's width.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(160, el.clientWidth - 2 * PAD)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  async function openNotebook(id) {
    setLoading(true);
    setFailed(false);
    try {
      const nb = await getNotebook(uid, id);
      const pages = await Promise.all(nb.pages.map(p => loadPageContent(uid, nb.id, p.id)));
      const contents = Object.fromEntries(nb.pages.map((p, i) => [p.id, pages[i]]));
      const bytes = nb.kind === 'pdf' ? await loadPdfBytes(uid, nb.id) : null;
      const pdf = bytes ? await openPdf(bytes.slice(0)) : null;
      const next = {};
      for (const c of pages) {
        for (const it of c.items) {
          if (it.type !== 'image' || next[it.assetId]) continue;
          const blob = await loadAsset(uid, nb.id, it.assetId).catch(() => null);
          if (blob) next[it.assetId] = URL.createObjectURL(blob);
        }
      }
      setUrls(next);
      setRef({ title: nb.title, notebook: nb, contents, pdf });
    } catch {
      setFailed(true);
    }
    setLoading(false);
  }

  async function openDoc({ bytes, name }) {
    setPickDoc(false);
    setLoading(true);
    setFailed(false);
    try {
      setUrls({});
      setRef(await pdfReference(bytes, name));
    } catch {
      setFailed(true);
    }
    setLoading(false);
  }

  const assetUrl = id => urls[id];

  return (
    <aside aria-label={t('notebooks.compareTitle')}
      style={{ width: '46%', minWidth: 260, display: 'flex', flexDirection: 'column', borderLeft: '1px solid var(--border-strong)',
        background: 'color-mix(in srgb, var(--bg-base) 88%, var(--bg-card))' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 8px 8px 14px', borderBottom: '1px solid var(--border)' }}>
        <ArrowLeftRight size={16} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
        <span style={{ flex: 1, minWidth: 0, fontSize: '.84rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden',
          textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {ref ? ref.title : t('notebooks.compareTitle')}
        </span>
        {ref && (
          <button onClick={() => setRef(null)} style={{ ...iconBtn(false), width: 'auto', padding: '0 10px', fontSize: '.74rem', fontWeight: 600 }}>
            {t('notebooks.compareChange')}
          </button>
        )}
        <button onClick={onClose} aria-label={t('notebooks.compareClose')} title={t('notebooks.compareClose')} style={iconBtn(false)}>
          <X size={18} strokeWidth={2} />
        </button>
      </div>

      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {ref ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: PAD }}>
            {ref.notebook.pages.map(page => (
              <NotebookPage key={page.id} page={page} paper={paperOf(ref.notebook, page)} coverTitle={ref.notebook.title}
                width={width} resWidth={width} content={ref.contents[page.id] || EMPTY} pdf={ref.pdf} active={false}
                scrollRootRef={scrollRef} onLive={noop} selectedIds={null} assetUrl={assetUrl} selectionLocked={false}
                vertices={null} shapeCenter={null} editing={null} instrument={null}
                pages={ref.notebook.pages} revealed={NO_REVEAL} maskEdit={false} openNoteId={null} />
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14 }}>
            <p style={{ margin: 0, fontSize: '.8rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>{t('notebooks.compareHint')}</p>
            {failed && <p role="alert" style={{ margin: 0, fontSize: '.78rem', color: 'var(--danger)' }}>{t('notebooks.openFailed')}</p>}
            {loading && <p style={{ margin: 0, fontSize: '.8rem', color: 'var(--text-muted)' }}>{t('common.loading')}</p>}
            {isDocsAvailable() && (
              <button onClick={() => setPickDoc(true)} disabled={loading} style={{ ...menuItem(false), background: 'var(--bg-card-hover)' }}>
                <Library size={17} strokeWidth={2} /> {t('notebooks.compareFromDocs')}
              </button>
            )}
            <span style={smallHeading}>{t('notebooks.compareNotebooks')}</span>
            {notebooks?.length === 0 && <p style={{ margin: 0, fontSize: '.78rem', color: 'var(--text-muted)' }}>{t('notebooks.compareNone')}</p>}
            {notebooks?.map(nb => (
              <button key={nb.id} onClick={() => openNotebook(nb.id)} disabled={loading} style={menuItem(false)}>
                {nb.kind === 'pdf' ? <FileText size={17} strokeWidth={2} color="#C0392B" /> : <BookOpen size={17} strokeWidth={2} color={nb.color || 'var(--accent)'} />}
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nb.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {pickDoc && (
        <DocPdfImportModal user={user} subjects={subjects} onPick={openDoc} onClose={() => setPickDoc(false)}
          title={t('notebooks.compareFromDocs')} hint={t('notebooks.compareDocsHint')} />
      )}
    </aside>
  );
}
