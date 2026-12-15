/**
 * PageNotebooks — handwritten notebooks.
 * --------------------------------------------------------------------------
 * In development: only administrators see it (lib/notebookLinks.
 * canUseNotebooks). It is not in the navigation: it opens from Cours — a
 * chapter's notebook ("Notes" in the chapter's book), the subject "Sans
 * matière", a notebook page due for review — and a link at the top leads back.
 *
 * The library of the notebooks kept on this device, in two columns:
 *   - the places (a list beside the library, a row of chips on a phone):
 *     the library, its folders (to file notebooks in), the subjects the
 *     notebooks are linked to and "Sans matière" (no subject, or one deleted
 *     since), the trash (restorable for 30 days); below them, the weekly
 *     backup of every notebook (downloaded by itself where the browser
 *     allows it);
 *   - the place itself: its notebooks as cards (cover or paper, title, pages,
 *     date, subject · chapter, tags, pages due), each with a menu: rename,
 *     properties (subject, chapter, tags, cover), file in a folder, trash.
 *     A search (titles, subjects, tags and the typed text of the pages) and
 *     filters by date and tag narrow it.
 * Above: "New notebook" (paper — blank, lined, grid or dots — with a cover
 * page in a chosen colour and, unlocked with the levels, motif) and
 * "Import" (a PDF to write on, from a file or from the document library; a
 * backup, .blokly, one notebook or several, see lib/notebookExport); the pages
 * marked "to review" that are due today.
 *
 * Another page can ask (lib/notebookLinks) to show the notes of a subject or
 * chapter (setNotebooksIntent): the library then puts that chapter's
 * notebooks first, with a tile to start one, then the subject's others —
 * the rest of the library stays below; or to open a page of a notebook
 * (setNotebookPageIntent): the editor then opens there.
 *
 * Notebooks open in the full-screen editor, each in a tab: several can stay
 * open and the editor switches between them. Notebooks are stored locally
 * (lib/notebookStore); the account's subjects, level and chapter ratings are
 * read from Firestore (`users/{uid}/data/main`) — the only write is a chapter's
 * confidence rating, from the editor, as the Syntheses page does it.
 *
 * Props: { user, onNavigate?(tab) }
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  NotebookPen, FileUp, FileText, Plus, Pencil, Trash2, Info, Folder, FolderPlus, Search, ArchiveRestore, Check, Settings2,
  Library, RotateCcw, HardDriveDownload, Repeat, X, ArrowLeft, ChevronDown, Ellipsis, Inbox, BookOpen,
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
import { setPageIntent } from '../lib/pageIntent';
import { isDocsAvailable } from '../lib/docs';
import { openPdf, closePdf } from '../lib/pdf';
import NotebookCover from '../components/notebooks/NotebookCover';
import { LinkFields, TagsField, CoverFields, TagPill } from '../components/notebooks/NotebookFields';
import { fieldStyle, smallHeading } from '../components/notebooks/notebookUi';
import { Switch } from '../components/notebooks/NotebookControls';
import styles from './PageNotebooks.module.css';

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

/**
 * A small menu under the button that opened it (`anchorRef`): closes on a
 * press outside it or on Escape, and takes the focus when it opens.
 */
function PopMenu({ children, onClose, anchorRef, className }) {
  const boxRef = useRef(null);
  // The latest onClose, so the listeners below are set once, when the menu opens.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    const onDown = e => {
      if (boxRef.current?.contains(e.target) || anchorRef?.current?.contains(e.target)) return;
      closeRef.current();
    };
    const onKey = e => {
      if (e.key !== 'Escape') return;
      closeRef.current();
      anchorRef?.current?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    boxRef.current?.querySelector('button')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchorRef]);
  return (
    <div ref={boxRef} role="menu" className={`${styles.menu} ${className || ''}`} onClick={e => e.stopPropagation()}>
      {children}
    </div>
  );
}

/** One place of the library (the list beside it, the chips on a phone). */
function Place({ icon: Icon, color, label, count, current, onClick }) {
  return (
    <button type="button" className={styles.place} aria-current={current ? 'true' : undefined} onClick={onClick}
      style={color ? { '--c': color } : undefined}>
      {color ? <span className={styles.placeDot} aria-hidden="true" /> : <Icon size={16} strokeWidth={2.2} aria-hidden="true" />}
      <span className={styles.placeLabel}>{label}</span>
      {count > 0 && <span className={styles.placeCount}>{count}</span>}
    </button>
  );
}

export default function PageNotebooks({ user, onNavigate }) {
  const { t, formatDate } = useTranslation();
  const [notebooks, setNotebooks] = useState(null);
  const [folders, setFolders] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [main, setMain] = useState(null);           // the account's main document (subjects, level)
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(null);         // the new notebook's form (see startCreating)
  const [importing, setImporting] = useState(false);
  const [importMenu, setImportMenu] = useState(false);
  const [renaming, setRenaming] = useState(null);   // { id, title, folder? }
  const [menuFor, setMenuFor] = useState(null);     // id of the notebook whose menu is open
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
  const origin = intent && !openAt && intent.subjectId != null ? intent : null; // the chapter it was opened from
  const [focus, setFocus] = useState(origin);       // { subjectId, chapterIdx }: its notebooks come first
  const [subjectFilter, setSubjectFilter] = useState(''); // the subject being looked at: '' none | subject id | 'none'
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
  const importRef = useRef(null);                   // the "Import" button (anchor of its menu)
  const menuAnchor = useRef(null);                  // the "…" button of the card whose menu is open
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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

  /** A new folder: the library goes into it, its name ready to be typed. */
  async function addFolder() {
    try {
      const f = await createFolder(uid, t('notebooks.newFolderName'));
      await refresh();
      goPlace(`f:${f.id}`);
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
    setMenuFor(null);
    const next = { ...nb };
    if (target) next.folderId = target; else delete next.folderId;
    await saveNotebook(uid, next).catch(() => setError(t('notebooks.storageUnavailable')));
    refresh();
  }

  /**
   * Goes to a place: 'library', 'trash', `f:<folder id>`, `s:<subject id>` or
   * `s:none` (no subject). Leaving the library ends the chapter's spotlight.
   */
  function goPlace(next) {
    setView(next === 'trash' ? 'trash' : 'library');
    setFolderId(next.startsWith('f:') ? next.slice(2) : null);
    setSubjectFilter(next.startsWith('s:') ? next.slice(2) : '');
    setMenuFor(null);
    if (next !== 'library') setFocus(null);
  }

  /** Back to Cours: to the chapter (or subject) the page was opened from, if it still exists. */
  function goBack() {
    const s = origin && subjects.find(x => String(x.id) === String(origin.subjectId));
    if (s) {
      setPageIntent('cours', {
        subjectId: String(s.id), ...(origin.chapterIdx != null ? { subjectSection: 'chapter', chapterIdx: origin.chapterIdx } : null),
      });
    }
    onNavigate('cours');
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

  // ── What is shown ──
  const trash = (notebooks || []).filter(nb => nb.trashedAt).sort((a, b) => b.trashedAt - a.trashedAt);
  const folder = folders.find(f => f.id === folderId) || null;
  const filtering = searching || dateFilter !== 'any' || Boolean(tagFilter);
  const allTags = [...new Set(live.flatMap(nb => nb.tags || []))].sort((a, b) => a.localeCompare(b));
  const q = fold(query.trim());
  const subjectsLoaded = main !== null;
  const loose = subjectsLoaded ? live.filter(nb => !subjectOf(subjects, nb)) : [];
  const focusSubject = focus && subjects.find(s => String(s.id) === String(focus.subjectId));
  const linkedSubjects = subjects.filter(s => live.some(nb => String(nb.subjectId) === String(s.id))
    || String(s.id) === String(focusSubject?.id));
  const countIn = id => live.filter(nb => nb.folderId === id).length;
  const countFor = s => live.filter(nb => String(nb.subjectId) === String(s.id)).length;
  const due = duePages(live, now);

  /** Whether a notebook belongs to the place being looked at. */
  const inPlace = nb => {
    if (subjectFilter) return subjectFilter === 'none' ? !subjectOf(subjects, nb) : String(nb.subjectId) === subjectFilter;
    if (folderId) return nb.folderId === folderId;
    // The library: the notebooks in no (existing) folder — or, filtering, all of them.
    return filtering || !nb.folderId || !folders.some(f => f.id === nb.folderId);
  };
  /** Whether a notebook passes the search and the date / tag filters. */
  const matches = nb => {
    if (now - (nb.updatedAt || 0) > DATE_WINDOWS[dateFilter]) return false;
    if (tagFilter && !(nb.tags || []).includes(tagFilter)) return false;
    if (!q) return true;
    const subject = subjectOf(subjects, nb);
    const hay = [nb.title, subject?.name, ...(nb.tags || []), textIndex[nb.id]].map(fold).join(' ');
    return hay.includes(q);
  };
  const shownNotebooks = live.filter(nb => inPlace(nb) && matches(nb));

  // The chapter (or subject) it was opened for: its notebooks first, the subject's others next.
  const spotlight = view === 'library' && !folderId && !subjectFilter && !filtering && focusSubject;
  const sameSubject = nb => String(nb.subjectId) === String(focusSubject?.id);
  const featured = spotlight ? live.filter(nb => sameSubject(nb) && (focus.chapterIdx == null || nb.chapterIdx === focus.chapterIdx)) : [];
  const nearby = spotlight && focus.chapterIdx != null ? live.filter(nb => sameSubject(nb) && nb.chapterIdx !== focus.chapterIdx) : [];
  const spotIds = new Set([...featured, ...nearby].map(nb => nb.id));
  const rest = spotlight ? shownNotebooks.filter(nb => !spotIds.has(nb.id)) : shownNotebooks;

  const chapterLabel = (s, i) => chapterName(s, i, n => t('notebooks.chapterN', { count: n }));
  const linkLabel = nb => {
    const s = subjectOf(subjects, nb);
    if (!s) return null;
    return { color: s.color || 'var(--accent)', text: nb.chapterIdx != null ? `${s.name} · ${chapterLabel(s, nb.chapterIdx)}` : s.name };
  };
  const focusName = focusSubject
    ? (focus.chapterIdx != null ? `${focusSubject.name} · ${chapterLabel(focusSubject, focus.chapterIdx)}` : focusSubject.name)
    : '';
  const originSubject = origin && subjects.find(s => String(s.id) === String(origin.subjectId));
  const backLabel = originSubject
    ? t('notebooks.backTo', { name: origin.chapterIdx != null ? `${originSubject.name} · ${chapterLabel(originSubject, origin.chapterIdx)}` : originSubject.name })
    : t('notebooks.backToCours');

  // Where we are.
  const place = view === 'trash' ? 'trash' : subjectFilter ? `s:${subjectFilter}` : folderId ? `f:${folderId}` : 'library';
  const placeSubject = subjectFilter && subjectFilter !== 'none' ? subjects.find(s => String(s.id) === subjectFilter) : null;
  const placeTitle = view === 'trash' ? t('notebooks.trash')
    : subjectFilter === 'none' ? t('notebooks.withoutSubject')
      : placeSubject ? placeSubject.name
        : folder ? folder.name
          : filtering ? t('notebooks.results') : t('notebooks.library');
  const PlaceIcon = view === 'trash' ? Trash2 : subjectFilter === 'none' ? Inbox : placeSubject ? BookOpen : folder ? Folder : filtering ? Search : Library;

  const renameInput = (
    <input value={renaming?.title || ''} autoFocus onFocus={e => e.target.select()} onClick={e => e.stopPropagation()}
      className={styles.renameInput}
      aria-label={t('notebooks.rename')}
      onChange={e => setRenaming({ ...renaming, title: e.target.value })}
      onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setRenaming(null); }} />
  );

  const banner = (tone, children) => (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={styles.banner} data-tone={tone}>{children}</div>
  );

  /** One notebook: its face, title, pages and date, link, tags — and its menu. */
  function renderNotebook(nb) {
    const link = linkLabel(nb);
    const dueHere = due.filter(d => d.nb.id === nb.id).length;
    const menuOpen = menuFor === nb.id;
    const lost = subjectsLoaded && nb.subjectId != null && !link;
    return (
      <li key={nb.id} className={styles.card} data-menu={menuOpen || undefined}
        style={{ '--c': link?.color || nb.color || 'var(--accent)' }}>
        <span className={styles.stage} aria-hidden="true"><NotebookFace nb={nb} width={92} /></span>
        {dueHere > 0 && (
          <span className={styles.due} title={t('notebooks.reviewDue')}>
            <Repeat size={11} strokeWidth={2.8} aria-hidden="true" /> {dueHere}
          </span>
        )}
        <div className={styles.cardBody}>
          {renaming?.id === nb.id ? renameInput : (
            <button type="button" className={styles.cardTitle} title={nb.title} onClick={() => open(nb.id)}>{nb.title}</button>
          )}
          <span className={styles.cardMeta}>
            {t('notebooks.pages', { count: nb.pages.length })} · {formatDate(nb.updatedAt, { day: 'numeric', month: 'short' })}
          </span>
          {link && (
            <span className={styles.cardLink}>
              <span className={styles.placeDot} aria-hidden="true" />
              <span>{link.text}</span>
            </span>
          )}
          {lost && <span className={styles.cardLost}>{t('docs.orphanSubject')}</span>}
          {nb.tags?.length > 0 && (
            <span className={styles.cardTags}>
              {nb.tags.slice(0, 2).map(tag => <TagPill key={tag} tag={tag} />)}
              {nb.tags.length > 2 && <span className={styles.cardMeta}>+{nb.tags.length - 2}</span>}
            </span>
          )}
        </div>
        <button type="button" className={styles.more} ref={menuOpen ? menuAnchor : undefined}
          aria-label={t('notebooks.cardActions', { title: nb.title })} aria-haspopup="menu" aria-expanded={menuOpen}
          onClick={() => setMenuFor(v => (v === nb.id ? null : nb.id))}>
          <Ellipsis size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
        {menuOpen && (
          <PopMenu anchorRef={menuAnchor} className={styles.cardMenu} onClose={() => setMenuFor(null)}>
            <button type="button" role="menuitem" className={styles.menuItem}
              onClick={() => { setMenuFor(null); setRenaming({ id: nb.id, title: nb.title }); }}>
              <Pencil size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.rename')}
            </button>
            <button type="button" role="menuitem" className={styles.menuItem}
              onClick={() => { setMenuFor(null); setEditingProps(nb); }}>
              <Settings2 size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.properties')}
            </button>
            {folders.length > 0 && (
              <>
                <span className={styles.menuLabel}>{t('notebooks.moveToFolder')}</span>
                <button type="button" role="menuitemradio" aria-checked={!nb.folderId} className={styles.menuItem}
                  onClick={() => moveTo(nb, null)}>
                  <Library size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.library')}
                  {!nb.folderId && <Check size={14} strokeWidth={2.6} className={styles.menuCheck} aria-hidden="true" />}
                </button>
                {folders.map(f => (
                  <button key={f.id} type="button" role="menuitemradio" aria-checked={nb.folderId === f.id} className={styles.menuItem}
                    onClick={() => moveTo(nb, f.id)}>
                    <Folder size={15} strokeWidth={2.2} aria-hidden="true" /> {f.name}
                    {nb.folderId === f.id && <Check size={14} strokeWidth={2.6} className={styles.menuCheck} aria-hidden="true" />}
                  </button>
                ))}
              </>
            )}
            <span className={styles.menuSep} aria-hidden="true" />
            <button type="button" role="menuitem" className={styles.menuItem} data-tone="danger"
              onClick={() => { setMenuFor(null); remove(nb); }}>
              <Trash2 size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.toTrash')}
            </button>
          </PopMenu>
        )}
      </li>
    );
  }

  return (
    <div className={styles.page} style={{ maxWidth: PAGE_MAX_W }}>
      {onNavigate && (
        <button type="button" className={styles.back} onClick={goBack}>
          <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {backLabel}
        </button>
      )}

      {/* Header */}
      <header className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>
            <span className={styles.titleIcon} aria-hidden="true"><NotebookPen size={20} strokeWidth={2.2} /></span>
            {t('notebooks.title')}
          </h1>
          <p className={styles.intro}>{t('notebooks.intro')}</p>
        </div>
        <div className={styles.headActions}>
          <div className={styles.importWrap}>
            <button type="button" ref={importRef} className={styles.importBtn} disabled={importing}
              aria-haspopup="menu" aria-expanded={importMenu} onClick={() => setImportMenu(v => !v)}>
              <FileUp size={16} strokeWidth={2.2} aria-hidden="true" />
              {importing ? t('notebooks.importing') : t('notebooks.import')}
              <ChevronDown size={15} strokeWidth={2.4} aria-hidden="true" className={styles.chevron} />
            </button>
            {importMenu && (
              <PopMenu anchorRef={importRef} className={styles.importMenu} onClose={() => setImportMenu(false)}>
                <button type="button" role="menuitem" className={styles.menuItem}
                  onClick={() => { setImportMenu(false); fileRef.current?.click(); }}>
                  <FileUp size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.importPdf')}
                </button>
                {isDocsAvailable() && (
                  <button type="button" role="menuitem" className={styles.menuItem}
                    onClick={() => { setImportMenu(false); setDocPicker(true); }}>
                    <Library size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.fromDocs')}
                  </button>
                )}
                <button type="button" role="menuitem" className={styles.menuItem}
                  onClick={() => { setImportMenu(false); backupRef.current?.click(); }}>
                  <ArchiveRestore size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.restoreBackup')}
                </button>
              </PopMenu>
            )}
          </div>
          <Button variant="primary" icon={Plus} onClick={() => (creating ? setCreating(false) : startCreating(focus))}>
            {t('notebooks.newNotebook')}
          </Button>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={e => importPdf(e.target.files?.[0])} />
          {/* No `accept`: some systems would grey out the unknown .blokly extension. The content is checked. */}
          <input ref={backupRef} type="file" hidden onChange={e => restoreBackup(e.target.files?.[0])} />
        </div>
      </header>

      {error && banner('danger', error)}
      {notice && banner('info', <><Check size={15} strokeWidth={2.4} color="var(--success)" /> <span className={styles.grow}>{notice}</span>
        <button type="button" onClick={() => setNotice('')} aria-label={t('common.close')} className={styles.iconBtn}><X size={14} /></button></>)}
      {backupDue && navigator.maxTouchPoints > 0 && banner('info', (
        <>
          <HardDriveDownload size={17} strokeWidth={2.2} color="var(--accent)" />
          <span className={styles.grow}>{t('notebooks.weeklyBackupDue')}</span>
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
          <span className={styles.grow}>{t('notebooks.movedToTrash', { title: trashed.title })}</span>
          <Button variant="ghost" icon={RotateCcw} onClick={() => restore(trashed)}>{t('notebooks.undo')}</Button>
        </>
      ))}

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

      <div className={styles.layout}>
        {/* The places, and the backup below them */}
        <aside className={styles.side}>
          <nav aria-label={t('notebooks.location')} className={styles.places}>
            <Place icon={Library} label={t('notebooks.library')} count={live.length} current={place === 'library'}
              onClick={() => goPlace('library')} />
            <span className={styles.groupLabel}>{t('notebooks.folders')}</span>
            {folders.map(f => (
              <Place key={f.id} icon={Folder} label={f.name} count={countIn(f.id)} current={place === `f:${f.id}`}
                onClick={() => goPlace(`f:${f.id}`)} />
            ))}
            <button type="button" className={styles.addPlace} onClick={addFolder}>
              <FolderPlus size={15} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.newFolder')}
            </button>
            {(linkedSubjects.length > 0 || loose.length > 0) && <span className={styles.groupLabel}>{t('notebooks.subjectsGroup')}</span>}
            {linkedSubjects.map(s => (
              <Place key={s.id} color={s.color || 'var(--accent)'} label={s.name} count={countFor(s)} current={place === `s:${s.id}`}
                onClick={() => goPlace(`s:${s.id}`)} />
            ))}
            {(loose.length > 0 || place === 's:none') && (
              <Place icon={Inbox} label={t('notebooks.withoutSubject')} count={loose.length} current={place === 's:none'}
                onClick={() => goPlace('s:none')} />
            )}
            <span className={styles.placeGap} aria-hidden="true" />
            <Place icon={Trash2} label={t('notebooks.trash')} count={trash.length} current={place === 'trash'}
              onClick={() => goPlace('trash')} />
          </nav>
          <div className={styles.backup}>
            <Switch checked={backupState.on} label={t('notebooks.weeklyBackupOn')} hint={t('notebooks.weeklyBackupHint')}
              onChange={on => { setWeeklyBackup(uid, on); setBackupState(backupSchedule(uid)); }} />
            <p className={styles.localNotice}><Info size={13} strokeWidth={2.2} aria-hidden="true" /> {t('notebooks.localNotice')}</p>
          </div>
        </aside>

        {/* The place itself */}
        <div className={styles.main}>
          <div className={styles.mainHead}>
            {folder && view === 'library' && !subjectFilter && renaming?.id === folder.id ? (
              <span className={styles.placeTitle}><Folder size={18} strokeWidth={2.2} aria-hidden="true" /> {renameInput}</span>
            ) : (
              <h2 className={styles.placeTitle} style={placeSubject ? { '--c': placeSubject.color || 'var(--accent)' } : undefined}>
                {placeSubject ? <span className={styles.placeDot} aria-hidden="true" /> : <PlaceIcon size={18} strokeWidth={2.2} aria-hidden="true" />}
                {placeTitle}
                {view === 'library' && notebooks !== null && (
                  <span className={styles.placeCount}>{t('notebooks.notebookCount', { count: shownNotebooks.length })}</span>
                )}
              </h2>
            )}
            {folder && view === 'library' && !subjectFilter && renaming?.id !== folder.id && (
              <div className={styles.placeActions}>
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setRenaming({ id: folder.id, title: folder.name, folder: true })}>
                  {t('notebooks.rename')}
                </Button>
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => removeFolder(folder)}>{t('notebooks.deleteFolder')}</Button>
              </div>
            )}
            {view === 'trash' && trash.length > 0 && (
              <div className={styles.placeActions}>
                <Button size="sm" variant="ghost" icon={Trash2} onClick={() => emptyTrash(trash)}>{t('notebooks.emptyTrash')}</Button>
              </div>
            )}
          </div>

          {/* The search and the filters */}
          {view === 'library' && (
            <div className={styles.tools}>
              <label className={styles.search}>
                <Search size={15} strokeWidth={2.2} aria-hidden="true" />
                <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('notebooks.search')}
                  aria-label={t('notebooks.search')} />
              </label>
              {(live.length > 0 || filtering) && (
                <select value={dateFilter} onChange={e => setDateFilter(e.target.value)} aria-label={t('notebooks.filterDate')}
                  className={styles.select}>
                  <option value="any">{t('notebooks.anyDate')}</option>
                  <option value="week">{t('notebooks.lastWeek')}</option>
                  <option value="month">{t('notebooks.lastMonth')}</option>
                </select>
              )}
              {allTags.length > 0 && (
                <div className={styles.tags}>
                  {allTags.map(tag => (
                    <TagPill key={tag} tag={tag} active={tagFilter === tag} onClick={() => setTagFilter(v => (v === tag ? null : tag))} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Pages to review today */}
          {place === 'library' && !filtering && due.length > 0 && (
            <section aria-labelledby="nb-due" className={styles.dueBlock}>
              <h3 id="nb-due" className={styles.subHead}>
                <Repeat size={14} strokeWidth={2.4} aria-hidden="true" /> {t('notebooks.reviewDue')}
              </h3>
              <div className={styles.dueList}>
                {due.map(({ nb, page, index }) => (
                  <button key={`${nb.id}:${page.id}`} type="button" className={styles.dueChip}
                    style={{ '--c': linkLabel(nb)?.color || 'var(--accent)' }} onClick={() => open(nb.id, page.id)}>
                    <span className={styles.placeDot} aria-hidden="true" />
                    <strong>{nb.title}</strong>
                    <span>{page.title || t('notebooks.pageN', { count: index + 1 })}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* The chapter (or subject) it was opened for */}
          {spotlight && (
            <section aria-labelledby="nb-spot" className={styles.spot} style={{ '--c': focusSubject.color || 'var(--accent)' }}>
              <div className={styles.spotHead}>
                <div className={styles.spotText}>
                  <span className={styles.spotEyebrow}>{focus.chapterIdx != null ? t('notebooks.thisChapter') : t('notebooks.thisSubject')}</span>
                  <h3 id="nb-spot" className={styles.spotTitle}>{focusName}</h3>
                </div>
                <button type="button" className={styles.iconBtn} onClick={() => setFocus(null)}
                  aria-label={t('notebooks.spotClose')} title={t('notebooks.spotClose')}>
                  <X size={16} strokeWidth={2.4} />
                </button>
              </div>
              <ul className={styles.grid}>
                {featured.map(renderNotebook)}
                <li className={styles.card}>
                  <button type="button" className={styles.newTile} onClick={() => startCreating(focus)}>
                    <span className={styles.newIcon}><Plus size={20} strokeWidth={2.4} aria-hidden="true" /></span>
                    {focus.chapterIdx != null ? t('notebooks.newForChapter') : t('notebooks.newForSubject')}
                  </button>
                </li>
              </ul>
              {nearby.length > 0 && (
                <>
                  <h4 className={styles.subHead}>{t('notebooks.elsewhereIn', { name: focusSubject.name })}</h4>
                  <ul className={styles.grid}>{nearby.map(renderNotebook)}</ul>
                </>
              )}
            </section>
          )}
          {spotlight && rest.length > 0 && <h3 className={styles.subHead}>{t('notebooks.restOfLibrary')}</h3>}

          {/* The trash, or the notebooks of the place */}
          {view === 'trash' ? (
            <>
              <p className={styles.hint}>{t('notebooks.trashHint', { days: TRASH_DAYS })}</p>
              {trash.length === 0 ? <EmptyState icon={Trash2} title={t('notebooks.trashEmpty')} /> : (
                <ul className={styles.grid}>
                  {trash.map(nb => (
                    <li key={nb.id} className={styles.card} data-trashed="true" style={{ '--c': nb.color || 'var(--text-muted)' }}>
                      <span className={styles.stage} aria-hidden="true"><NotebookFace nb={nb} width={80} /></span>
                      <div className={styles.cardBody}>
                        <span className={styles.cardTitle} title={nb.title}>{nb.title}</span>
                        <span className={styles.cardMeta}>{t('notebooks.daysLeft', { count: trashDaysLeft(nb, now) })}</span>
                      </div>
                      <div className={styles.trashActions}>
                        <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => restore(nb)} style={{ flex: 1 }}>
                          {t('notebooks.restore')}
                        </Button>
                        <button type="button" className={styles.iconBtn} data-tone="danger" onClick={() => deleteForever(nb)}
                          aria-label={t('notebooks.deleteForever')} title={t('notebooks.deleteForever')}>
                          <Trash2 size={15} strokeWidth={2.2} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : notebooks === null && !error ? (
            <p className={styles.hint}>{t('common.loading')}</p>
          ) : rest.length === 0 ? (
            !spotlight && (
              <EmptyState icon={filtering ? Search : folderId ? Folder : NotebookPen}
                title={subjectFilter ? t('notebooks.noNotesYet') : filtering ? t('notebooks.noResults') : folderId ? t('notebooks.emptyFolder') : t('notebooks.empty')}
                description={filtering ? '' : t('notebooks.emptyText')}
                action={!filtering && !subjectFilter
                  ? <Button variant="primary" icon={Plus} onClick={() => startCreating()}>{t('notebooks.newNotebook')}</Button>
                  : undefined} />
            )
          ) : (
            <ul className={styles.grid}>{rest.map(renderNotebook)}</ul>
          )}
        </div>
      </div>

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
