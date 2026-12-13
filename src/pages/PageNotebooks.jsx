/**
 * PageNotebooks — handwritten notebooks.
 * --------------------------------------------------------------------------
 * In development: only administrators see this tab (`adminOnly` in AppPage,
 * lib/notebookLinks.canUseNotebooks).
 *
 * The library of the notebooks kept on this device: folders to file them in,
 * paper notebooks (blank, lined, grid or dots, with a cover page in a chosen
 * colour and — unlocked with the levels — motif), PDFs imported to write on
 * (from a file, or from the document library), backups restored (.blokly,
 * one notebook or several, see lib/notebookExport). A notebook can be linked
 * to a subject and a chapter of the account and carry tags; the library
 * filters by subject, date and tag, and the search also reads the typed text
 * of the pages. Deleting puts a notebook in the trash, restorable for 30 days.
 * Pages marked "to review" that are due today are listed at the top; a
 * weekly backup of every notebook is offered (downloaded by itself where the
 * browser allows it). Another page can ask to show the notes of a subject or
 * chapter (setNotebooksIntent): the library then opens filtered on it; or a
 * page of a notebook (setNotebookPageIntent, from the Repetition page): the
 * editor then opens there.
 *
 * Notebooks open in the full-screen editor, each in a tab: several can stay
 * open and the editor switches between them. Notebooks are stored locally
 * (lib/notebookStore); the account's subjects, level and chapter ratings are
 * read from Firestore (`users/{uid}/data/main`) — the only write is a chapter's
 * confidence rating, from the editor, as the Syntheses page does it.
 *
 * Props: { user }
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  NotebookPen, FileUp, Plus, Pencil, Trash2, FileText, Info, FolderPlus, Folder, FolderInput, Search, ChevronRight,
  ArchiveRestore, Check, Settings2, Library, RotateCcw, HardDriveDownload, Repeat, X,
} from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { Card, Button, EmptyState } from '../components/ui';
import { PAGE_MAX_W, SPACE, RADIUS } from '../components/ui/scale';
import {
  listNotebooks, createPaperNotebook, createPdfNotebook, deleteNotebook, saveNotebook, askPersistentStorage,
  listFolders, createFolder, saveFolder, deleteFolder, writeNotebookData, trashNotebook, restoreNotebook, purgeTrash,
  trashDaysLeft, loadPageContent, TRASH_DAYS,
} from '../lib/notebookStore';
import { PAPERS, PAPER_COLOR, paperPattern, COVER_COLORS } from '../lib/notebookPaper';
import {
  readBackups, makeLibraryBackup, downloadFile, fileName, weeklyBackupDue, backupSchedule, setWeeklyBackup,
  markBackupMade, snoozeBackup, prefersShare, shareFile, startBackupClock,
} from '../lib/notebookExport';
import { accountLevel, motifUnlocked } from '../lib/notebookCovers';
import { subjectOf, chapterName, takeNotebooksIntent } from '../lib/notebookLinks';
import { duePages } from '../lib/notebookReview';
import { isDocsAvailable } from '../lib/docs';
import { openPdf, closePdf } from '../lib/pdf';
import NotebookCover from '../components/notebooks/NotebookCover';
import { LinkFields, TagsField, CoverFields, TagPill } from '../components/notebooks/NotebookFields';
import { fieldStyle, smallHeading } from '../components/notebooks/notebookUi';
import { Switch } from '../components/notebooks/NotebookControls';

const NotebookEditor = lazy(() => import('../components/notebooks/NotebookEditor'));
const NotebookPropertiesModal = lazy(() => import('../components/notebooks/NotebookPropertiesModal'));
const DocPdfImportModal = lazy(() => import('../components/notebooks/DocPdfImportModal'));

const PAPER_KEYS = { blank: 'notebooks.paperBlank', lined: 'notebooks.paperLined', grid: 'notebooks.paperGrid', dots: 'notebooks.paperDots' };
const DAY_MS = 86400000;
const DATE_WINDOWS = { any: Infinity, week: 7 * DAY_MS, month: 30 * DAY_MS };
const UNDO_MS = 6000;

/** Lower case without accents, for the search. */
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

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
      <NotebookCover color={cover.color} motif={cover.motif} title={nb.title} />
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
  const [notice, setNotice] = useState('');
  const [main, setMain] = useState(null);           // the account's main document (subjects, level)
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(null);         // the new notebook's form (see startCreating)
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(null);   // { id, title, folder? }
  const [moving, setMoving] = useState(null);       // id of the notebook whose "move to" menu is open
  const [editingProps, setEditingProps] = useState(null); // the notebook whose properties are open
  const [docPicker, setDocPicker] = useState(false);
  const [folderId, setFolderId] = useState(null);   // the folder being looked at (null: the library)
  const [view, setView] = useState('library');      // 'library' | 'trash'
  const [query, setQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('any');
  const [tagFilter, setTagFilter] = useState(null);
  // A request from another page (lib/notebookLinks): show the notes of a
  // subject or chapter ({ subjectId, chapterIdx }), or open a page ({ notebookId, pageId }).
  const [intent] = useState(takeNotebooksIntent);
  const openAt = intent?.notebookId ? intent : null;
  const [focus, setFocus] = useState(openAt ? null : intent); // { subjectId, chapterIdx }
  const [subjectFilter, setSubjectFilter] = useState(() => (focus ? String(focus.subjectId) : '')); // '' all | subject id | 'none'
  const [textIndex, setTextIndex] = useState({});   // notebook id → folded typed text of its pages (for the search)
  const [trashed, setTrashed] = useState(null);     // the notebook just put in the trash (undo)
  const [backupState, setBackupState] = useState(() => backupSchedule(user.uid));
  const [backupBusy, setBackupBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [tabs, setTabs] = useState(openAt ? [openAt.notebookId] : []); // ids of the open notebooks, in tab order
  const [openId, setOpenId] = useState(openAt?.notebookId || null);     // the notebook shown in the editor
  // { id, pageId }: open that notebook at that page
  const [startPage, setStartPage] = useState(openAt ? { id: openAt.notebookId, pageId: openAt.pageId } : null);
  const fileRef = useRef(null);
  const backupRef = useRef(null);
  const autoBackupTried = useRef(false);
  const indexedAt = useRef({});                     // notebook id → updatedAt its text was read at
  const uid = user.uid;

  const subjects = useMemo(() => main?.subjects || [], [main]);
  const level = accountLevel(main);

  const refresh = useCallback(() => Promise.all([listNotebooks(uid), listFolders(uid)])
    .then(([list, dirs]) => { setNotebooks(list); setFolders(dirs); setError(''); setNow(Date.now()); })
    .catch(() => setError(t('notebooks.storageUnavailable'))), [uid, t]);

  useEffect(() => {
    askPersistentStorage();
    startBackupClock(uid);
    purgeTrash(uid).catch(() => {}).finally(refresh);
  }, [uid, refresh]);

  // The account's subjects and level (read only).
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'data', 'main'), snap => setMain(snap.data() || {}), () => setMain({})), [uid]);

  useEffect(() => {
    if (!trashed) return;
    const id = setTimeout(() => setTrashed(null), UNDO_MS);
    return () => clearTimeout(id);
  }, [trashed]);

  /** Opens a notebook in the editor, in a tab of its own (at `pageId` if given). */
  function open(id, pageId = null) {
    setTabs(list => (list.includes(id) ? list : [...list, id]));
    setStartPage(pageId ? { id, pageId } : null);
    setOpenId(id);
  }

  function closeTab(id) {
    const i = tabs.indexOf(id);
    const next = tabs.filter(x => x !== id);
    setTabs(next);
    if (id === openId) setOpenId(next.length ? next[Math.min(i, next.length - 1)] : null);
    refresh();
  }

  /** Opens the "new notebook" form, linked to `link` ({ subjectId, chapterIdx }) when given. */
  function startCreating(link = null) {
    const s = link && subjects.find(x => String(x.id) === String(link.subjectId));
    setDraft({
      title: '', paper: 'lined', withCover: true, color: s?.color || COVER_COLORS[0], motif: null, tags: [],
      subjectId: s ? String(s.id) : null, chapterIdx: s ? link.chapterIdx ?? null : null,
    });
    setCreating(true);
  }

  async function create() {
    const d = draft;
    try {
      const nb = await createPaperNotebook(uid, {
        title: d.title.trim() || t('notebooks.untitled'), paper: d.paper, color: d.color, cover: d.withCover, folderId,
      });
      const extra = { ...nb };
      if (d.subjectId != null) extra.subjectId = d.subjectId;
      if (d.subjectId != null && d.chapterIdx != null) extra.chapterIdx = d.chapterIdx;
      if (d.tags.length) extra.tags = d.tags;
      if (d.motif && motifUnlocked(d.motif, level)) {
        extra.coverMotif = d.motif;
        extra.pages = extra.pages.map(p => (p.cover ? { ...p, cover: { ...p.cover, motif: d.motif } } : p));
      }
      if (extra !== nb) await saveNotebook(uid, extra);
      setCreating(false);
      await refresh();
      open(nb.id);
    } catch {
      setError(t('notebooks.storageUnavailable'));
    }
  }

  /** Makes a notebook of a PDF (its bytes), linked to `link` when given. */
  async function pdfNotebook(bytes, name, link = null) {
    let pdf = null;
    try {
      pdf = await openPdf(bytes.slice(0)); // pdf.js takes the buffer it is given
      const sizes = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const vp = (await pdf.getPage(n)).getViewport({ scale: 1 });
        sizes.push([vp.width, vp.height]);
      }
      let nb = await createPdfNotebook(uid, { title: name || t('notebooks.untitled'), bytes, sizes, folderId });
      if (link?.subjectId != null && subjects.some(s => String(s.id) === String(link.subjectId))) {
        nb = await saveNotebook(uid, { ...nb, subjectId: String(link.subjectId), ...(link.chapterIdx != null ? { chapterIdx: Number(link.chapterIdx) } : null) });
      }
      await refresh();
      open(nb.id);
    } finally {
      closePdf(pdf);
    }
  }

  async function importPdf(file) {
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      await pdfNotebook(await file.arrayBuffer(), file.name.replace(/\.pdf$/i, '').trim());
    } catch {
      setError(t('notebooks.importFailed'));
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function importFromDocs({ bytes, name, subjectId, chapterIdx }) {
    await pdfNotebook(bytes, name, { subjectId, chapterIdx });
    setDocPicker(false);
  }

  async function restoreBackup(file) {
    if (!file) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const list = await readBackups(file);
      let last = null;
      for (const data of list) last = await writeNotebookData(uid, data, folderId);
      await refresh();
      if (list.length === 1) open(last.id);
      else setNotice(t('notebooks.restoredMany', { count: list.length }));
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

  async function saveProps(next) {
    setEditingProps(null);
    await saveNotebook(uid, next).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  /** Puts a notebook in the trash (closing its tab); "undo" brings it back. */
  async function remove(nb) {
    await trashNotebook(uid, nb).catch(() => setError(t('notebooks.storageUnavailable')));
    if (tabs.includes(nb.id)) setTabs(list => list.filter(x => x !== nb.id));
    setTrashed(nb);
    refresh();
  }

  async function restore(nb) {
    setTrashed(null);
    await restoreNotebook(uid, nb).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  async function deleteForever(nb) {
    if (!window.confirm(t('notebooks.deleteForeverConfirm', { title: nb.title }))) return;
    await deleteNotebook(uid, nb.id).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  async function emptyTrash(list) {
    if (!window.confirm(t('notebooks.emptyTrashConfirm', { count: list.length }))) return;
    for (const nb of list) await deleteNotebook(uid, nb.id).catch(() => setError(t('notebooks.storageUnavailable')));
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

  // ── The weekly backup ──
  const live = useMemo(() => (notebooks || []).filter(nb => !nb.trashedAt), [notebooks]);
  const backupDue = notebooks !== null && weeklyBackupDue(uid, live, now) && backupState.on;

  const runBackup = useCallback(async (auto = false) => {
    setBackupBusy(true);
    try {
      const blob = await makeLibraryBackup(uid, live.map(nb => nb.id));
      const name = fileName(t('notebooks.weeklyBackupFile', { date: new Date().toISOString().slice(0, 10) }), 'blokly');
      if (!auto && prefersShare(blob, name)) await shareFile(blob, name);
      else downloadFile(blob, name);
      markBackupMade(uid);
      setBackupState(backupSchedule(uid));
      if (auto) setNotice(t('notebooks.weeklyBackupDone'));
    } catch {
      setError(t('notebooks.exportFailed'));
    } finally {
      setBackupBusy(false);
    }
  }, [uid, live, t]);

  // Where a download needs no tap (a computer), the weekly backup makes itself.
  useEffect(() => {
    if (!backupDue || autoBackupTried.current || navigator.maxTouchPoints > 0) return;
    autoBackupTried.current = true;
    runBackup(true);
  }, [backupDue, runBackup]);

  // ── The search reads the typed text of the pages too (read once per change of a notebook) ──
  const searching = query.trim().length > 0;
  useEffect(() => {
    if (!searching || !notebooks) return;
    let alive = true;
    (async () => {
      const fresh = {};
      for (const nb of notebooks) {
        if (indexedAt.current[nb.id] === nb.updatedAt) continue;
        const parts = [];
        for (const p of nb.pages) {
          if (p.title) parts.push(p.title);
          const c = await loadPageContent(uid, nb.id, p.id).catch(() => null);
          for (const it of c?.items || []) if (it.type === 'text' || it.type === 'note') parts.push(it.text || '');
        }
        fresh[nb.id] = fold(parts.join(' '));
        indexedAt.current[nb.id] = nb.updatedAt;
      }
      if (alive && Object.keys(fresh).length) setTextIndex(idx => ({ ...idx, ...fresh }));
    })();
    return () => { alive = false; };
  }, [searching, notebooks, uid]);

  const iconBtn = { width: 30, height: 30, borderRadius: 9, border: 'none', cursor: 'pointer', background: 'transparent',
    color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 };
  const inputStyle = { padding: '6px 8px', borderRadius: RADIUS.sm, border: '1px solid var(--accent)', background: 'var(--bg-input)',
    color: 'var(--text-primary)', fontSize: '.82rem', fontWeight: 700, outline: 'none', minWidth: 0 };
  const menuItem = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: 'none',
    cursor: 'pointer', background: 'transparent', color: 'var(--text-primary)', fontSize: '.78rem', fontWeight: 600, textAlign: 'left' };
  const selectStyle = { ...fieldStyle, padding: '7px 10px', fontSize: '.78rem', borderRadius: 999 };

  // ── What is shown ──
  const trash = (notebooks || []).filter(nb => nb.trashedAt).sort((a, b) => b.trashedAt - a.trashedAt);
  const folder = folders.find(f => f.id === folderId) || null;
  const filtering = searching || subjectFilter !== '' || dateFilter !== 'any' || Boolean(tagFilter);
  const allTags = [...new Set(live.flatMap(nb => nb.tags || []))].sort((a, b) => a.localeCompare(b));
  const linkedSubjects = subjects.filter(s => live.some(nb => String(nb.subjectId) === String(s.id)));
  const q = fold(query.trim());
  const matches = nb => {
    if (subjectFilter === 'none' ? nb.subjectId != null : subjectFilter && String(nb.subjectId) !== subjectFilter) return false;
    if (focus?.chapterIdx != null && String(focus.subjectId) === subjectFilter && nb.chapterIdx != null && nb.chapterIdx !== focus.chapterIdx) return false;
    if (now - (nb.updatedAt || 0) > DATE_WINDOWS[dateFilter]) return false;
    if (tagFilter && !(nb.tags || []).includes(tagFilter)) return false;
    if (!q) return true;
    const subject = subjectOf(subjects, nb);
    const hay = [nb.title, subject?.name, ...(nb.tags || []), textIndex[nb.id]].map(fold).join(' ');
    return hay.includes(q);
  };
  const shownNotebooks = live.filter(nb => (filtering
    ? matches(nb)
    : (nb.folderId || null) === folderId && (!nb.folderId || folders.some(f => f.id === nb.folderId))));
  const shownFolders = filtering || folderId ? [] : folders;
  const countIn = id => live.filter(nb => nb.folderId === id).length;
  const due = duePages(live, now);
  const focusSubject = focus && subjects.find(s => String(s.id) === String(focus.subjectId));

  const chapterLabel = (s, i) => chapterName(s, i, n => t('notebooks.chapterN', { count: n }));
  const linkLabel = nb => {
    const s = subjectOf(subjects, nb);
    if (!s) return null;
    return { color: s.color || 'var(--accent)', text: nb.chapterIdx != null ? `${s.name} · ${chapterLabel(s, nb.chapterIdx)}` : s.name };
  };

  const renameInput = (
    <input value={renaming?.title || ''} autoFocus onClick={e => e.stopPropagation()}
      onChange={e => setRenaming({ ...renaming, title: e.target.value })}
      onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null); }}
      style={inputStyle} />
  );

  const banner = (tone, children) => (
    <div role={tone === 'danger' ? 'alert' : 'status'}
      style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderRadius: RADIUS.md, fontSize: '.8rem',
        background: tone === 'danger' ? 'rgba(231,76,60,.1)' : 'var(--accent-subtle)', color: tone === 'danger' ? 'var(--danger)' : 'var(--text-primary)' }}>
      {children}
    </div>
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
          {isDocsAvailable() && (
            <Button variant="ghost" icon={Library} onClick={() => setDocPicker(true)} disabled={importing}>
              {t('notebooks.fromDocs')}
            </Button>
          )}
          <Button variant="secondary" icon={FileUp} onClick={() => fileRef.current?.click()} disabled={importing}>
            {importing ? t('notebooks.importing') : t('notebooks.importPdf')}
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => (creating ? setCreating(false) : startCreating())}>{t('notebooks.newNotebook')}</Button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => importPdf(e.target.files?.[0])} />
          {/* No `accept`: some systems would grey out the unknown .blokly extension. The content is checked. */}
          <input ref={backupRef} type="file" hidden onChange={e => restoreBackup(e.target.files?.[0])} />
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: '.74rem', color: 'var(--text-muted)' }}>
        <Info size={14} strokeWidth={2} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 200 }}>{t('notebooks.localNotice')}</span>
        <div style={{ width: 260 }}>
          <Switch checked={backupState.on} label={t('notebooks.weeklyBackupOn')} hint={t('notebooks.weeklyBackupHint')}
            onChange={on => { setWeeklyBackup(uid, on); setBackupState(backupSchedule(uid)); }} />
        </div>
      </div>

      {error && banner('danger', error)}
      {notice && banner('info', <><Check size={15} strokeWidth={2.4} color="var(--success)" /> <span style={{ flex: 1 }}>{notice}</span>
        <button onClick={() => setNotice('')} aria-label={t('common.close')} style={iconBtn}><X size={14} /></button></>)}
      {backupDue && navigator.maxTouchPoints > 0 && banner('info', (
        <>
          <HardDriveDownload size={17} strokeWidth={2.2} color="var(--accent)" />
          <span style={{ flex: 1, minWidth: 200 }}>{t('notebooks.weeklyBackupDue')}</span>
          <Button variant="ghost" onClick={() => { snoozeBackup(uid); setBackupState(backupSchedule(uid)); setNow(Date.now()); }}>
            {t('notebooks.weeklyBackupLater')}
          </Button>
          <Button variant="primary" icon={HardDriveDownload} onClick={() => runBackup(false)} disabled={backupBusy}>
            {t('notebooks.weeklyBackupDownload')}
          </Button>
        </>
      ))}
      {trashed && banner('info', (
        <>
          <Trash2 size={15} strokeWidth={2.2} color="var(--text-muted)" />
          <span style={{ flex: 1 }}>{t('notebooks.movedToTrash', { title: trashed.title })}</span>
          <Button variant="ghost" icon={RotateCcw} onClick={() => restore(trashed)}>{t('notebooks.undo')}</Button>
        </>
      ))}

      {/* Notes of a subject or chapter, asked for by another page */}
      {focusSubject && view === 'library' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: RADIUS.lg,
          background: `color-mix(in srgb, ${focusSubject.color || 'var(--accent)'} 14%, transparent)` }}>
          <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: focusSubject.color || 'var(--accent)' }} />
          <span style={{ flex: 1, minWidth: 180, fontSize: '.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {t('notebooks.notesFor', { name: focus.chapterIdx != null ? `${focusSubject.name} · ${chapterLabel(focusSubject, focus.chapterIdx)}` : focusSubject.name })}
          </span>
          <Button variant="primary" icon={Plus} onClick={() => startCreating(focus)}>
            {focus.chapterIdx != null ? t('notebooks.newForChapter') : t('notebooks.newForSubject')}
          </Button>
          <Button variant="ghost" onClick={() => { setFocus(null); setSubjectFilter(''); }}>{t('notebooks.clearFilter')}</Button>
        </div>
      )}

      {/* New paper notebook */}
      <AnimatePresence>
        {creating && draft && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <Card style={{ display: 'flex', flexDirection: 'column', gap: SPACE.lg }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '.72rem', color: 'var(--text-muted)' }}>
                {t('notebooks.titleLabel')}
                <input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} autoFocus placeholder={t('notebooks.untitled')}
                  onKeyDown={e => { if (e.key === 'Enter') create(); }} style={fieldStyle} />
              </label>
              <LinkFields subjects={subjects} subjectId={draft.subjectId} chapterIdx={draft.chapterIdx}
                onChange={link => {
                  const s = link.subjectId != null && link.subjectId !== draft.subjectId && subjects.find(x => String(x.id) === String(link.subjectId));
                  setDraft({ ...draft, ...link, ...(s?.color ? { color: s.color } : null) });
                }} />
              <div role="radiogroup" aria-label={t('notebooks.paper')} style={{ display: 'flex', gap: SPACE.sm, flexWrap: 'wrap' }}>
                {PAPERS.map(p => (
                  <button key={p} role="radio" aria-checked={draft.paper === p} onClick={() => setDraft({ ...draft, paper: p })}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADIUS.md,
                      border: 'none', cursor: 'pointer', background: draft.paper === p ? 'var(--accent-subtle)' : 'transparent',
                      color: draft.paper === p ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
                    <Sheet paper={p} width={60} />
                    {t(PAPER_KEYS[p])}
                  </button>
                ))}
                <button role="checkbox" aria-checked={draft.withCover} onClick={() => setDraft({ ...draft, withCover: !draft.withCover })}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADIUS.md,
                    border: 'none', cursor: 'pointer', background: draft.withCover ? 'var(--accent-subtle)' : 'transparent',
                    color: draft.withCover ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
                  <span style={{ position: 'relative', width: 60, aspectRatio: '1 / 1.414', borderRadius: 4, overflow: 'hidden',
                    boxShadow: '0 4px 14px -6px rgba(0,0,0,.45)', opacity: draft.withCover ? 1 : 0.45 }}>
                    <NotebookCover color={draft.color} motif={draft.motif} title={draft.title.trim() || t('notebooks.untitled')} />
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {draft.withCover && <Check size={13} strokeWidth={2.6} />} {t('notebooks.coverPage')}
                  </span>
                </button>
              </div>
              {draft.withCover && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <span style={smallHeading}>{t('notebooks.cover')}</span>
                  <CoverFields color={draft.color} motif={draft.motif} level={level} title={draft.title}
                    subjectColor={subjects.find(s => String(s.id) === String(draft.subjectId))?.color}
                    onChange={({ color, motif }) => setDraft({ ...draft, color, motif })} />
                </div>
              )}
              <TagsField tags={draft.tags} onChange={tags => setDraft({ ...draft, tags })} suggestions={allTags} />
              <div style={{ display: 'flex', gap: SPACE.sm, justifyContent: 'flex-end' }}>
                <Button variant="ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</Button>
                <Button variant="primary" onClick={create}>{t('notebooks.create')}</Button>
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pages to review today */}
      {view === 'library' && due.length > 0 && (
        <section aria-label={t('notebooks.reviewDue')} style={{ display: 'flex', flexDirection: 'column', gap: SPACE.sm }}>
          <span style={{ ...smallHeading, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Repeat size={13} strokeWidth={2.4} color="var(--accent)" /> {t('notebooks.reviewDue')}
          </span>
          <div style={{ display: 'flex', gap: SPACE.sm, flexWrap: 'wrap' }}>
            {due.map(({ nb, page, index }) => (
              <button key={`${nb.id}:${page.id}`} onClick={() => open(nb.id, page.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 999, border: 'none',
                  cursor: 'pointer', background: 'var(--bg-card)', boxShadow: 'inset 0 0 0 1px var(--border)', fontFamily: 'inherit',
                  color: 'var(--text-primary)', fontSize: '.78rem', fontWeight: 600 }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: linkLabel(nb)?.color || 'var(--accent)' }} />
                {nb.title} · {page.title || t('notebooks.pageN', { count: index + 1 })}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Where we are, folders, the filters and the search */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: SPACE.md, flexWrap: 'wrap' }}>
          <nav aria-label={t('notebooks.location')} style={{ flex: 1, minWidth: 200, display: 'flex', alignItems: 'center', gap: 4,
            fontSize: '.86rem', fontWeight: 700 }}>
            <button onClick={() => { setFolderId(null); setQuery(''); setView('library'); }} disabled={!folderId && !searching && view === 'library'}
              style={{ border: 'none', background: 'transparent', padding: '4px 6px', borderRadius: 8, fontSize: 'inherit', fontWeight: 'inherit',
                cursor: folderId || searching || view !== 'library' ? 'pointer' : 'default',
                color: folderId || searching || view !== 'library' ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
              {t('notebooks.library')}
            </button>
            {view === 'trash' ? (
              <>
                <ChevronRight size={15} color="var(--text-muted)" />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                  <Trash2 size={15} strokeWidth={2.2} color="var(--accent)" /> {t('notebooks.trash')}
                </span>
              </>
            ) : folder && !filtering && (
              <>
                <ChevronRight size={15} color="var(--text-muted)" />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                  <Folder size={15} strokeWidth={2.2} color="var(--accent)" /> {folder.name}
                </span>
              </>
            )}
          </nav>
          {view === 'library' && !folderId && !filtering && (
            <Button variant="ghost" icon={FolderPlus} onClick={addFolder}>{t('notebooks.newFolder')}</Button>
          )}
          {view === 'library' && (
            <Button variant="ghost" icon={Trash2} onClick={() => { setView('trash'); setFolderId(null); }}>
              {trash.length ? t('notebooks.trashCount', { count: trash.length }) : t('notebooks.trash')}
            </Button>
          )}
          {view === 'library' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 999,
              border: '1px solid var(--border)', background: 'var(--bg-input)', minWidth: 220 }}>
              <Search size={15} strokeWidth={2.2} color="var(--text-muted)" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('notebooks.search')}
                aria-label={t('notebooks.search')}
                style={{ border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: '.82rem', width: '100%' }} />
            </label>
          )}
        </div>
        {view === 'library' && (live.length > 0 || filtering) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: SPACE.sm, flexWrap: 'wrap' }}>
            <select value={subjectFilter} onChange={e => { setSubjectFilter(e.target.value); if (focus) setFocus(null); }}
              aria-label={t('notebooks.filterSubject')} style={selectStyle}>
              <option value="">{t('notebooks.allSubjects')}</option>
              {(focusSubject && !linkedSubjects.includes(focusSubject) ? [focusSubject, ...linkedSubjects] : linkedSubjects)
                .map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              <option value="none">{t('notebooks.withoutSubject')}</option>
            </select>
            <select value={dateFilter} onChange={e => setDateFilter(e.target.value)} aria-label={t('notebooks.filterDate')} style={selectStyle}>
              <option value="any">{t('notebooks.anyDate')}</option>
              <option value="week">{t('notebooks.lastWeek')}</option>
              <option value="month">{t('notebooks.lastMonth')}</option>
            </select>
            {allTags.map(tag => (
              <TagPill key={tag} tag={tag} active={tagFilter === tag} onClick={() => setTagFilter(v => (v === tag ? null : tag))} />
            ))}
          </div>
        )}
      </div>

      {/* The trash */}
      {view === 'trash' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: SPACE.md, flexWrap: 'wrap' }}>
            <p style={{ flex: 1, margin: 0, fontSize: '.8rem', color: 'var(--text-secondary)' }}>{t('notebooks.trashHint', { days: TRASH_DAYS })}</p>
            {trash.length > 0 && <Button variant="ghost" icon={Trash2} onClick={() => emptyTrash(trash)}>{t('notebooks.emptyTrash')}</Button>}
          </div>
          {trash.length === 0 ? <EmptyState icon={Trash2} title={t('notebooks.trashEmpty')} /> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: SPACE.lg }}>
              {trash.map(nb => (
                <Card key={nb.id} padding="md" style={{ display: 'flex', flexDirection: 'column', gap: SPACE.md }}>
                  <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0', opacity: 0.6 }}>
                    <NotebookFace nb={nb} width={80} />
                  </div>
                  <div style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {nb.title}
                  </div>
                  <span style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{t('notebooks.daysLeft', { count: trashDaysLeft(nb, now) })}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <Button variant="secondary" icon={RotateCcw} onClick={() => restore(nb)} style={{ flex: 1 }}>{t('notebooks.restore')}</Button>
                    <button aria-label={t('notebooks.deleteForever')} title={t('notebooks.deleteForever')} onClick={() => deleteForever(nb)}
                      style={{ ...iconBtn, width: 38, height: 38, color: 'var(--danger)' }}>
                      <Trash2 size={15} strokeWidth={2.2} />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : notebooks === null && !error ? (
        <div style={{ color: 'var(--text-muted)', fontSize: '.85rem' }}>{t('common.loading')}</div>
      ) : shownFolders.length === 0 && shownNotebooks.length === 0 ? (
        <EmptyState icon={filtering ? Search : folderId ? Folder : NotebookPen}
          title={focusSubject ? t('notebooks.noNotesYet') : filtering ? t('notebooks.noResults') : folderId ? t('notebooks.emptyFolder') : t('notebooks.empty')}
          description={filtering ? '' : t('notebooks.emptyText')} />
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
          {shownNotebooks.map(nb => {
            const link = linkLabel(nb);
            const dueHere = due.filter(d => d.nb.id === nb.id).length;
            return (
              <Card key={nb.id} padding="md" interactive onClick={() => !renaming && !moving && open(nb.id)}
                style={{ display: 'flex', flexDirection: 'column', gap: SPACE.sm, position: 'relative' }}>
                {dueHere > 0 && (
                  <span title={t('notebooks.reviewDue')} style={{ position: 'absolute', top: 10, right: 10, display: 'inline-flex', alignItems: 'center',
                    gap: 4, padding: '3px 8px', borderRadius: 999, background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.66rem', fontWeight: 800 }}>
                    <Repeat size={11} strokeWidth={2.8} /> {dueHere}
                  </span>
                )}
                <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 4px' }}>
                  <NotebookFace nb={nb} width={92} />
                </div>
                {renaming?.id === nb.id ? renameInput : (
                  <div style={{ fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {nb.title}
                  </div>
                )}
                {link && (
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.7rem', fontWeight: 600, color: 'var(--text-secondary)', minWidth: 0 }}>
                    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: link.color, flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link.text}</span>
                  </span>
                )}
                {nb.tags?.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', minWidth: 0 }}>
                    {nb.tags.slice(0, 2).map(tag => <TagPill key={tag} tag={tag} />)}
                    {nb.tags.length > 2 && <span style={{ fontSize: '.68rem', color: 'var(--text-muted)', alignSelf: 'center' }}>+{nb.tags.length - 2}</span>}
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {t('notebooks.pages', { count: nb.pages.length })} · {formatDate(nb.updatedAt, { day: 'numeric', month: 'short' })}
                  </span>
                  <button aria-label={t('notebooks.rename')} title={t('notebooks.rename')} style={iconBtn}
                    onClick={e => { e.stopPropagation(); setRenaming({ id: nb.id, title: nb.title }); }}>
                    <Pencil size={14} strokeWidth={2.2} />
                  </button>
                  <button aria-label={t('notebooks.properties')} title={t('notebooks.properties')} style={iconBtn}
                    onClick={e => { e.stopPropagation(); setEditingProps(nb); }}>
                    <Settings2 size={14} strokeWidth={2.2} />
                  </button>
                  {folders.length > 0 && (
                    <button aria-label={t('notebooks.moveToFolder')} title={t('notebooks.moveToFolder')} aria-expanded={moving === nb.id}
                      style={iconBtn} onClick={e => { e.stopPropagation(); setMoving(v => (v === nb.id ? null : nb.id)); }}>
                      <FolderInput size={14} strokeWidth={2.2} />
                    </button>
                  )}
                  <button aria-label={t('notebooks.toTrash')} title={t('notebooks.toTrash')} style={iconBtn}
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
            );
          })}
        </div>
      )}

      <Suspense fallback={null}>
        {editingProps && (
          <NotebookPropertiesModal notebook={editingProps} subjects={subjects} level={level} tagSuggestions={allTags}
            onSave={saveProps} onClose={() => setEditingProps(null)} />
        )}
        {docPicker && <DocPdfImportModal user={user} subjects={subjects} onPick={importFromDocs} onClose={() => setDocPicker(false)} />}
      </Suspense>

      {openId && (
        <Suspense fallback={null}>
          <NotebookEditor key={openId} user={user} notebookId={openId} subjects={subjects} profile={main?.profile || null}
            startPageId={startPage?.id === openId ? startPage.pageId : null}
            tabs={tabs.map(id => ({ id, title: notebooks?.find(n => n.id === id)?.title || t('notebooks.untitled') }))}
            onSwitchTab={id => { setOpenId(id); refresh(); }} onCloseTab={closeTab}
            onClose={() => { setOpenId(null); refresh(); }} />
        </Suspense>
      )}
    </div>
  );
}
