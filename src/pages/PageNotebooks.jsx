/**
 * PageNotebooks — handwritten notebooks.
 * --------------------------------------------------------------------------
 * In development: only administrators see this tab (`adminOnly` in AppPage).
 *
 * The library of the notebooks kept on this device: folders to file them in,
 * a search, paper notebooks (blank, lined, grid or dots, with a cover page in
 * a chosen colour if wanted), PDFs imported to write on (one notebook page
 * per PDF page), backups restored (.blokly, see lib/notebookExport); rename,
 * move to a folder, delete. Notebooks open in the full-screen editor, each in
 * a tab: several can stay open and the editor switches between them.
 * Everything is stored locally (lib/notebookStore): nothing reaches Firestore.
 *
 * Props: { user }
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  NotebookPen, FileUp, Plus, Pencil, Trash2, FileText, Info, FolderPlus, Folder, FolderInput, Search, ChevronRight,
  ArchiveRestore, Check,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { Card, Button, EmptyState } from '../components/ui';
import { PAGE_MAX_W, SPACE, RADIUS } from '../components/ui/scale';
import {
  listNotebooks, createPaperNotebook, createPdfNotebook, deleteNotebook, saveNotebook, askPersistentStorage,
  listFolders, createFolder, saveFolder, deleteFolder, writeNotebookData,
} from '../lib/notebookStore';
import { PAPERS, PAPER_COLOR, paperPattern, COVER_COLORS } from '../lib/notebookPaper';
import { readBackup } from '../lib/notebookExport';
import { openPdf, closePdf } from '../lib/pdf';
import NotebookCover from '../components/notebooks/NotebookCover';

const NotebookEditor = lazy(() => import('../components/notebooks/NotebookEditor'));

const PAPER_KEYS = { blank: 'notebooks.paperBlank', lined: 'notebooks.paperLined', grid: 'notebooks.paperGrid', dots: 'notebooks.paperDots' };

/** Lower case without accents, for the search. */
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A small sheet of the given paper (cards and paper picker). */
function Sheet({ paper, pdf, width }) {
  return (
    <div style={{ width, aspectRatio: '1 / 1.414', borderRadius: 4, background: PAPER_COLOR, flexShrink: 0,
      boxShadow: '0 4px 14px -6px rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      ...paperPattern(paper, width / 1000 * 2.2) }}>
      {pdf && <FileText size={Math.round(width * 0.3)} strokeWidth={1.6} color="#C0392B" />}
    </div>
  );
}

/** A notebook's face in the library: its cover page if it has one, else its paper. */
function NotebookFace({ nb, width }) {
  const cover = nb.pages[0]?.cover;
  if (!cover) return <Sheet paper={nb.kind === 'pdf' ? 'blank' : nb.paper} pdf={nb.kind === 'pdf'} width={width} />;
  return (
    <div style={{ position: 'relative', width, aspectRatio: '1 / 1.414', borderRadius: 4, overflow: 'hidden', flexShrink: 0,
      boxShadow: '0 4px 14px -6px rgba(0,0,0,.45)' }}>
      <NotebookCover color={cover.color} title={nb.title} />
    </div>
  );
}

/** A small menu next to a card (move to a folder). */
function CardMenu({ children, onClose }) {
  const boxRef = useRef(null);
  useEffect(() => {
    const onDown = e => { if (!boxRef.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onClose]);
  return (
    <div ref={boxRef} role="menu" onClick={e => e.stopPropagation()}
      style={{ position: 'absolute', right: 8, bottom: 44, zIndex: 5, minWidth: 190, padding: 6, borderRadius: 14,
        background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 16px 40px -12px rgba(0,0,0,.55)',
        display: 'flex', flexDirection: 'column', gap: 2 }}>
      {children}
    </div>
  );
}

export default function PageNotebooks({ user }) {
  const { t, formatDate } = useTranslation();
  const [notebooks, setNotebooks] = useState(null);
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [paper, setPaper] = useState('lined');
  const [withCover, setWithCover] = useState(true);
  const [coverColor, setCoverColor] = useState(COVER_COLORS[0]);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(null);   // { id, title, folder? }
  const [moving, setMoving] = useState(null);       // id of the notebook whose "move to" menu is open
  const [folderId, setFolderId] = useState(null);   // the folder being looked at (null: the library)
  const [query, setQuery] = useState('');
  const [tabs, setTabs] = useState([]);             // ids of the open notebooks, in tab order
  const [openId, setOpenId] = useState(null);       // the notebook shown in the editor
  const fileRef = useRef(null);
  const backupRef = useRef(null);
  const uid = user.uid;

  const refresh = useCallback(() => Promise.all([listNotebooks(uid), listFolders(uid)])
    .then(([list, dirs]) => { setNotebooks(list); setFolders(dirs); setError(''); })
    .catch(() => setError(t('notebooks.storageUnavailable'))), [uid, t]);

  useEffect(() => {
    askPersistentStorage();
    refresh();
  }, [refresh]);

  /** Opens a notebook in the editor, in a tab of its own. */
  function open(id) {
    setTabs(list => (list.includes(id) ? list : [...list, id]));
    setOpenId(id);
  }

  function closeTab(id) {
    const i = tabs.indexOf(id);
    const next = tabs.filter(x => x !== id);
    setTabs(next);
    if (id === openId) setOpenId(next.length ? next[Math.min(i, next.length - 1)] : null);
    refresh();
  }

  async function create() {
    try {
      const nb = await createPaperNotebook(uid, {
        title: title.trim() || t('notebooks.untitled'), paper, color: coverColor, cover: withCover, folderId,
      });
      setCreating(false);
      setTitle('');
      await refresh();
      open(nb.id);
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
      const nb = await createPdfNotebook(uid, { title: name, bytes, sizes, folderId });
      await refresh();
      open(nb.id);
    } catch {
      setError(t('notebooks.importFailed'));
    } finally {
      closePdf(pdf);
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function restoreBackup(file) {
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      const nb = await writeNotebookData(uid, await readBackup(file), folderId);
      await refresh();
      open(nb.id);
    } catch (e) {
      setError(t(e?.message === 'not-a-backup' ? 'notebooks.notABackup' : 'notebooks.importFailed'));
    } finally {
      setImporting(false);
      if (backupRef.current) backupRef.current.value = '';
    }
  }

  async function rename() {
    const r = renaming;
    setRenaming(null);
    const next = r?.title.trim();
    if (!next) return;
    try {
      if (r.folder) {
        const f = folders.find(x => x.id === r.id);
        if (f && f.name !== next) await saveFolder(uid, { ...f, name: next });
      } else {
        const nb = notebooks.find(n => n.id === r.id);
        if (nb && nb.title !== next) await saveNotebook(uid, { ...nb, title: next });
      }
    } catch {
      setError(t('notebooks.storageUnavailable'));
    }
    refresh();
  }

  async function remove(nb) {
    if (!window.confirm(t('notebooks.deleteConfirm', { title: nb.title }))) return;
    await deleteNotebook(uid, nb.id).catch(() => setError(t('notebooks.storageUnavailable')));
    if (tabs.includes(nb.id)) setTabs(list => list.filter(x => x !== nb.id));
    refresh();
  }

  async function addFolder() {
    try {
      const f = await createFolder(uid, t('notebooks.newFolderName'));
      await refresh();
      setRenaming({ id: f.id, title: f.name, folder: true });
    } catch {
      setError(t('notebooks.storageUnavailable'));
    }
  }

  async function removeFolder(f) {
    if (!window.confirm(t('notebooks.deleteFolderConfirm', { name: f.name }))) return;
    await deleteFolder(uid, f.id).catch(() => setError(t('notebooks.storageUnavailable')));
    if (folderId === f.id) setFolderId(null);
    refresh();
  }

  async function moveTo(nb, target) {
    setMoving(null);
    const next = { ...nb };
    if (target) next.folderId = target; else delete next.folderId;
    await saveNotebook(uid, next).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  const iconBtn = { width: 30, height: 30, borderRadius: 9, border: 'none', cursor: 'pointer', background: 'transparent',
    color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' };
  const inputStyle = { padding: '6px 8px', borderRadius: RADIUS.sm, border: '1px solid var(--accent)', background: 'var(--bg-input)',
    color: 'var(--text-primary)', fontSize: '.82rem', fontWeight: 700, outline: 'none', minWidth: 0 };
  const menuItem = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: 'none',
    cursor: 'pointer', background: 'transparent', color: 'var(--text-primary)', fontSize: '.78rem', fontWeight: 600, textAlign: 'left' };

  const folder = folders.find(f => f.id === folderId) || null;
  const searching = query.trim().length > 0;
  const shownNotebooks = (notebooks || []).filter(nb => (searching
    ? fold(nb.title).includes(fold(query.trim()))
    : (nb.folderId || null) === folderId && (!nb.folderId || folders.some(f => f.id === nb.folderId))));
  const shownFolders = searching || folderId ? [] : folders;
  const countIn = id => (notebooks || []).filter(nb => nb.folderId === id).length;

  const renameInput = (
    <input value={renaming?.title || ''} autoFocus onClick={e => e.stopPropagation()}
      onChange={e => setRenaming({ ...renaming, title: e.target.value })}
      onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null); }}
      style={inputStyle} />
  );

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
          <Button variant="ghost" icon={ArchiveRestore} onClick={() => backupRef.current?.click()} disabled={importing}>
            {t('notebooks.restoreBackup')}
          </Button>
          <Button variant="secondary" icon={FileUp} onClick={() => fileRef.current?.click()} disabled={importing}>
            {importing ? t('notebooks.importing') : t('notebooks.importPdf')}
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setCreating(v => !v)}>{t('notebooks.newNotebook')}</Button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => importPdf(e.target.files?.[0])} />
          {/* No `accept`: some systems would grey out the unknown .blokly extension. The content is checked. */}
          <input ref={backupRef} type="file" hidden onChange={e => restoreBackup(e.target.files?.[0])} />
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
              <div style={{ display: 'flex', gap: SPACE.xl, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div role="radiogroup" aria-label={t('notebooks.paper')} style={{ display: 'flex', gap: SPACE.sm, flexWrap: 'wrap' }}>
                  {PAPERS.map(p => (
                    <button key={p} role="radio" aria-checked={paper === p} onClick={() => setPaper(p)}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADIUS.md,
                        border: 'none', cursor: 'pointer', background: paper === p ? 'var(--accent-subtle)' : 'transparent',
                        color: paper === p ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
                      <Sheet paper={p} width={60} />
                      {t(PAPER_KEYS[p])}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: SPACE.md, alignItems: 'center' }}>
                  <button role="checkbox" aria-checked={withCover} onClick={() => setWithCover(v => !v)}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADIUS.md,
                      border: 'none', cursor: 'pointer', background: withCover ? 'var(--accent-subtle)' : 'transparent',
                      color: withCover ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
                    <span style={{ position: 'relative', width: 60, aspectRatio: '1 / 1.414', borderRadius: 4, overflow: 'hidden',
                      boxShadow: '0 4px 14px -6px rgba(0,0,0,.45)', opacity: withCover ? 1 : 0.45 }}>
                      <NotebookCover color={coverColor} title={title.trim() || t('notebooks.untitled')} />
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {withCover && <Check size={13} strokeWidth={2.6} />} {t('notebooks.coverPage')}
                    </span>
                  </button>
                  {withCover && (
                    <div role="radiogroup" aria-label={t('notebooks.coverColor')}
                      style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 24px)', gap: 8 }}>
                      {COVER_COLORS.map(c => (
                        <button key={c} role="radio" aria-checked={coverColor === c} aria-label={c} onClick={() => setCoverColor(c)}
                          style={{ width: 24, height: 24, borderRadius: '50%', border: 'none', cursor: 'pointer', background: c,
                            boxShadow: coverColor === c ? '0 0 0 2px var(--bg-base), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.2)' }} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: SPACE.sm, justifyContent: 'flex-end' }}>
                <Button variant="ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</Button>
                <Button variant="primary" onClick={create}>{t('notebooks.create')}</Button>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Where we are, folders and the search */}
      <div style={{ display: 'flex', alignItems: 'center', gap: SPACE.md, flexWrap: 'wrap' }}>
        <nav aria-label={t('notebooks.location')} style={{ flex: 1, minWidth: 200, display: 'flex', alignItems: 'center', gap: 4,
          fontSize: '.86rem', fontWeight: 700 }}>
          <button onClick={() => { setFolderId(null); setQuery(''); }} disabled={!folderId && !searching}
            style={{ border: 'none', background: 'transparent', padding: '4px 6px', borderRadius: 8, fontSize: 'inherit', fontWeight: 'inherit',
              cursor: folderId || searching ? 'pointer' : 'default', color: folderId || searching ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
            {t('notebooks.library')}
          </button>
          {folder && !searching && (
            <>
              <ChevronRight size={15} color="var(--text-muted)" />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                <Folder size={15} strokeWidth={2.2} color="var(--accent)" /> {folder.name}
              </span>
            </>
          )}
        </nav>
        {!folderId && !searching && (
          <Button variant="ghost" icon={FolderPlus} onClick={addFolder}>{t('notebooks.newFolder')}</Button>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 999,
          border: '1px solid var(--border)', background: 'var(--bg-input)', minWidth: 200 }}>
          <Search size={15} strokeWidth={2.2} color="var(--text-muted)" />
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('notebooks.search')}
            aria-label={t('notebooks.search')}
            style={{ border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: '.82rem', width: '100%' }} />
        </label>
      </div>

      {/* Folders and notebooks */}
      {notebooks === null && !error ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '.85rem' }}>{t('common.loading')}</div>
      ) : shownFolders.length === 0 && shownNotebooks.length === 0 ? (
        <EmptyState icon={searching ? Search : folderId ? Folder : NotebookPen}
          title={searching ? t('notebooks.noResults') : folderId ? t('notebooks.emptyFolder') : t('notebooks.empty')}
          description={searching ? '' : t('notebooks.emptyText')} />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: SPACE.lg }}>
          {shownFolders.map(f => (
            <Card key={f.id} padding="md" interactive onClick={() => !renaming && setFolderId(f.id)}
              style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md }}>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 130 }}>
                <Folder size={84} strokeWidth={1.3} color="var(--accent)" fill="var(--accent-subtle)" />
              </div>
              {renaming?.id === f.id ? renameInput : (
                <div style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {f.name}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ flex: 1, fontSize: '.68rem', color: 'var(--text-muted)' }}>{t('notebooks.notebookCount', { count: countIn(f.id) })}</span>
                <button aria-label={t('notebooks.rename')} title={t('notebooks.rename')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); setRenaming({ id: f.id, title: f.name, folder: true }); }}>
                  <Pencil size={14} strokeWidth={2.2} />
                </button>
                <button aria-label={t('notebooks.deleteFolder')} title={t('notebooks.deleteFolder')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); removeFolder(f); }}>
                  <Trash2 size={14} strokeWidth={2.2} />
                </button>
              </div>
            </Card>
          ))}
          {shownNotebooks.map(nb => (
            <Card key={nb.id} padding="md" interactive onClick={() => !renaming && !moving && open(nb.id)}
              style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md, position: 'relative' }}>
              <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0' }}>
                <NotebookFace nb={nb} width={92} />
              </div>
              {renaming?.id === nb.id ? renameInput : (
                <div style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {nb.title}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: '.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {t('notebooks.pages', { count: nb.pages.length })} · {formatDate(nb.updatedAt, { day: 'numeric', month: 'short' })}
                </span>
                <button aria-label={t('notebooks.rename')} title={t('notebooks.rename')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); setRenaming({ id: nb.id, title: nb.title }); }}>
                  <Pencil size={14} strokeWidth={2.2} />
                </button>
                {folders.length > 0 && (
                  <button aria-label={t('notebooks.moveToFolder')} title={t('notebooks.moveToFolder')} aria-expanded={moving === nb.id}
                    style={iconBtn} onClick={e => { e.stopPropagation(); setMoving(v => (v === nb.id ? null : nb.id)); }}>
                    <FolderInput size={14} strokeWidth={2.2} />
                  </button>
                )}
                <button aria-label={t('common.delete')} title={t('common.delete')} style={iconBtn}
                  onClick={e => { e.stopPropagation(); remove(nb); }}>
                  <Trash2 size={14} strokeWidth={2.2} />
                </button>
              </div>
              {moving === nb.id && (
                <CardMenu onClose={() => setMoving(null)}>
                  <button role="menuitemradio" aria-checked={!nb.folderId} onClick={() => moveTo(nb, null)} style={menuItem}>
                    <NotebookPen size={15} strokeWidth={2} /> {t('notebooks.library')}
                  </button>
                  {folders.map(f => (
                    <button key={f.id} role="menuitemradio" aria-checked={nb.folderId === f.id} onClick={() => moveTo(nb, f.id)}
                      style={{ ...menuItem, color: nb.folderId === f.id ? 'var(--accent)' : 'var(--text-primary)' }}>
                      <Folder size={15} strokeWidth={2} /> {f.name}
                    </button>
                  ))}
                </CardMenu>
              )}
            </Card>
          ))}
        </div>
      )}

      {openId && (
        <Suspense fallback={null}>
          <NotebookEditor key={openId} user={user} notebookId={openId}
            tabs={tabs.map(id => ({ id, title: notebooks?.find(n => n.id === id)?.title || t('notebooks.untitled') }))}
            onSwitchTab={id => { setOpenId(id); refresh(); }} onCloseTab={closeTab}
            onClose={() => { setOpenId(null); refresh(); }} />
        </Suspense>
      )}
    </div>
  );
}
