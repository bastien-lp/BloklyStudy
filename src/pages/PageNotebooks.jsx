/**
 * PageNotebooks — handwritten notebooks.
 * --------------------------------------------------------------------------
 * In development: only administrators see this tab (`adminOnly` in AppPage).
 *
 * Lists the notebooks kept on this device, creates paper ones (blank, lined
 * or grid), imports a PDF to write on (one notebook page per PDF page),
 * renames and deletes them, and opens one in the full-screen editor.
 * V1 stores everything locally (lib/notebookStore): nothing reaches Firestore.
 *
 * Props: { user }
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { NotebookPen, FileUp, Plus, Pencil, Trash2, FileText, Info } from 'lucide-react';
import { useTranslation } from '../i18n';
import { Card, Button, EmptyState } from '../components/ui';
import { PAGE_MAX_W, SPACE, RADIUS } from '../components/ui/scale';
import {
  listNotebooks, createPaperNotebook, createPdfNotebook, deleteNotebook, saveNotebook, askPersistentStorage,
} from '../lib/notebookStore';
import { PAPERS, PAPER_COLOR, paperPattern } from '../lib/notebookPaper';
import { openPdf, closePdf } from '../lib/pdf';

const NotebookEditor = lazy(() => import('../components/notebooks/NotebookEditor'));

const PAPER_KEYS = { blank: 'notebooks.paperBlank', lined: 'notebooks.paperLined', grid: 'notebooks.paperGrid' };

/** A small sheet of the given paper (cover and paper picker). */
function Sheet({ paper, pdf, width }) {
  return (
    <div style={{ width, aspectRatio: '1 / 1.414', borderRadius: 4, background: PAPER_COLOR, flexShrink: 0,
      boxShadow: '0 4px 14px -6px rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      ...paperPattern(paper, width / 1000 * 2.2) }}>
      {pdf && <FileText size={Math.round(width * 0.3)} strokeWidth={1.6} color="#C0392B" />}
    </div>
  );
}

export default function PageNotebooks({ user }) {
  const { t, formatDate } = useTranslation();
  const [notebooks, setNotebooks] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [paper, setPaper] = useState('lined');
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(null); // { id, title }
  const [openId, setOpenId] = useState(null);
  const fileRef = useRef(null);
  const uid = user.uid;

  const refresh = useCallback(() => listNotebooks(uid)
    .then(list => { setNotebooks(list); setError(''); })
    .catch(() => setError(t('notebooks.storageUnavailable'))), [uid, t]);

  useEffect(() => {
    askPersistentStorage();
    refresh();
  }, [refresh]);

  async function create() {
    try {
      const nb = await createPaperNotebook(uid, { title: title.trim() || t('notebooks.untitled'), paper });
      setCreating(false);
      setTitle('');
      await refresh();
      setOpenId(nb.id);
    } catch {
      setError(t('notebooks.storageUnavailable'));
    }
  }

  async function importPdf(file) {
    if (!file) return;
    setImporting(true);
    setError('');
    let pdf = null;
    try {
      const bytes = await file.arrayBuffer();
      pdf = await openPdf(bytes.slice(0)); // pdf.js takes the buffer it is given
      const sizes = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const vp = (await pdf.getPage(n)).getViewport({ scale: 1 });
        sizes.push([vp.width, vp.height]);
      }
      const name = file.name.replace(/\.pdf$/i, '').trim() || t('notebooks.untitled');
      const nb = await createPdfNotebook(uid, { title: name, bytes, sizes });
      await refresh();
      setOpenId(nb.id);
    } catch {
      setError(t('notebooks.importFailed'));
    } finally {
      closePdf(pdf);
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function rename() {
    const nb = notebooks.find(n => n.id === renaming.id);
    const next = renaming.title.trim();
    setRenaming(null);
    if (!nb || !next || next === nb.title) return;
    await saveNotebook(uid, { ...nb, title: next }).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  async function remove(nb) {
    if (!window.confirm(t('notebooks.deleteConfirm', { title: nb.title }))) return;
    await deleteNotebook(uid, nb.id).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  const iconBtn = { width: 30, height: 30, borderRadius: 9, border: 'none', cursor: 'pointer', background: 'transparent',
    color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: SPACE.xl }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: SPACE.lg, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10, fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            <NotebookPen size={22} strokeWidth={2.2} color="var(--accent)" /> {t('notebooks.title')}
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: '.82rem', color: 'var(--text-secondary)' }}>{t('notebooks.intro')}</p>
        </div>
        <div style={{ display: 'flex', gap: SPACE.sm, flexWrap: 'wrap' }}>
          <Button variant="secondary" icon={FileUp} onClick={() => fileRef.current?.click()} disabled={importing}>
            {importing ? t('notebooks.importing') : t('notebooks.importPdf')}
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setCreating(v => !v)}>{t('notebooks.newNotebook')}</Button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => importPdf(e.target.files?.[0])} />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.74rem', color: 'var(--text-muted)' }}>
        <Info size={14} strokeWidth={2} style={{ flexShrink: 0 }} /> {t('notebooks.localNotice')}
      </div>

      {error && (
        <div role="alert" style={{ padding: '10px 14px', borderRadius: RADIUS.md, background: 'rgba(231,76,60,.1)', color: 'var(--danger)', fontSize: '.8rem' }}>
          {error}
        </div>
      )}

      {/* New paper notebook */}
      <AnimatePresence>
        {creating && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card style={{ display: 'flex', flexDirection: 'column', gap: SPACE.lg }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '.72rem', color: 'var(--text-muted)' }}>
                {t('notebooks.titleLabel')}
                <input value={title} onChange={e => setTitle(e.target.value)} autoFocus placeholder={t('notebooks.untitled')}
                  onKeyDown={e => { if (e.key === 'Enter') create(); }}
                  style={{ padding: '9px 12px', borderRadius: RADIUS.sm, border: '1px solid var(--border-strong)',
                    background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.88rem', outline: 'none' }} />
              </label>
              <div role="radiogroup" aria-label={t('notebooks.paper')} style={{ display: 'flex', gap: SPACE.lg, flexWrap: 'wrap' }}>
                {PAPERS.map(p => (
                  <button key={p} role="radio" aria-checked={paper === p} onClick={() => setPaper(p)}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADIUS.md,
                      border: 'none', cursor: 'pointer', background: paper === p ? 'var(--accent-subtle)' : 'transparent',
                      color: paper === p ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
                    <Sheet paper={p} width={64} />
                    {t(PAPER_KEYS[p])}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: SPACE.sm, justifyContent: 'flex-end' }}>
                <Button variant="ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</Button>
                <Button variant="primary" onClick={create}>{t('notebooks.create')}</Button>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Notebooks */}
      {notebooks === null && !error ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '.85rem' }}>{t('common.loading')}</div>
      ) : notebooks?.length === 0 ? (
        <EmptyState icon={NotebookPen} title={t('notebooks.empty')} description={t('notebooks.emptyText')} />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: SPACE.lg }}>
          {(notebooks || []).map(nb => (
            <Card key={nb.id} padding="md" interactive onClick={() => !renaming && setOpenId(nb.id)}
              style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md, position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0' }}>
                <Sheet paper={nb.kind === 'pdf' ? 'blank' : nb.paper} pdf={nb.kind === 'pdf'} width={92} />
              </div>
              {renaming?.id === nb.id ? (
                <input value={renaming.title} autoFocus onClick={e => e.stopPropagation()}
                  onChange={e => setRenaming({ ...renaming, title: e.target.value })}
                  onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null); }}
                  style={{ padding: '6px 8px', borderRadius: RADIUS.sm, border: '1px solid var(--accent)', background: 'var(--bg-input)',
                    color: 'var(--text-primary)', fontSize: '.82rem', fontWeight: 700, outline: 'none' }} />
              ) : (
                <div style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {nb.title}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ flex: 1, fontSize: '.68rem', color: 'var(--text-muted)' }}>
                  {t('notebooks.pages', { count: nb.pages.length })} · {formatDate(nb.updatedAt, { day: 'numeric', month: 'short' })}
                </span>
                <button aria-label={t('notebooks.rename')} title={t('notebooks.rename')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); setRenaming({ id: nb.id, title: nb.title }); }}>
                  <Pencil size={14} strokeWidth={2.2} />
                </button>
                <button aria-label={t('common.delete')} title={t('common.delete')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); remove(nb); }}>
                  <Trash2 size={14} strokeWidth={2.2} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {openId && (
        <Suspense fallback={null}>
          <NotebookEditor user={user} notebookId={openId} onClose={() => { setOpenId(null); refresh(); }} />
        </Suspense>
      )}
    </div>
  );
}
