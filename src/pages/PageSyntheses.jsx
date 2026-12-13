/**
 * PageSyntheses — Chapter progress per subject: status and confidence
 * --------------------------------------------------------------------------
 * Each subject has a list of chapters, each with a status (todo / wip / done)
 * and an optional note. Stored in `users/{uid}/data/main` under `subjects`:
 *   subject.chapters = [{ name, status, note }]
 *
 * CONFIDENCE (once a page of its own): each chapter row also carries the
 * student's confidence rating, 1–5 stars, stored in the subject's `conf`
 * array (lib/confidence). The subject header shows its average, the global
 * card the overall one, and a filter isolates the subjects to rework.
 *
 * NOTE — legacy fields kept for backward compatibility:
 *   Older data / other pages still read `subject.chaps` (count) and
 *   `subject.chapsDone` (count). We keep writing them alongside `chapters`
 *   so nothing downstream breaks. `chapters` is the source of truth here.
 *
 * DOCUMENTS (when the Cloudflare worker is configured): a second view lists
 * the files the student attached to subjects / chapters (R2, see
 * src/lib/docs.js and components/docs/). Chapter rows have no attach button
 * (files are added from that view) but still accept files dropped straight
 * onto them. Nothing about documents is written to users/{uid}/data/main.
 *
 * NOTEBOOKS (administrators only, lib/notebookLinks): each chapter row has a
 * "My notes" button that switches to the notebooks tab, filtered on that
 * chapter. Other accounts never see it.
 *
 * Props: { user, onNavigate(tab) }
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError } from '../lib/notify';
import {
  ListChecks, FolderOpen, Library, StickyNote, Circle, PenLine, CircleCheck, Pin, Plus,
  PartyPopper, Inbox, NotebookPen, Star, TriangleAlert,
} from 'lucide-react';
import ConfidenceStars from '../components/ConfidenceStars';
import {
  isRated, needsWork, subjectConfidence, chapterRating, withRating, confidenceColor, average,
} from '../lib/confidence';
import { canUseNotebooks, setNotebooksIntent } from '../lib/notebookLinks';
import { EmptyState } from '../components/ui';
import { useDocs } from '../hooks/useDocs';
import DocLibrary from '../components/docs/DocLibrary';
import ChapterNotesModal from '../components/docs/ChapterNotesModal';
import { annotationSummary } from '../lib/docs';
import LibraryBrowser from '../components/docs/LibraryBrowser';
import { useFeature } from '../lib/appConfig';
import { PAGE_MAX_W } from '../components/ui/scale';

const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');

// Status definitions. `labelKey` is resolved to text at render time.
const STATUS = {
  todo: { labelKey: 'syntheses.statusTodo', Icon: Circle,      color: 'var(--text-muted)', bg: 'var(--bg-card-hover)' },
  wip:  { labelKey: 'syntheses.statusWip',  Icon: PenLine,     color: '#F1C40F',             bg: 'rgba(241,196,15,.12)' },
  done: { labelKey: 'syntheses.statusDone', Icon: CircleCheck, color: '#27AE60',             bg: 'rgba(39,174,96,.12)' },
};

/** Icon + text on one line, where the labels used to lead with an emoji. */
const WITH_ICON = { display: 'inline-flex', alignItems: 'center', gap: 5 };

// ── Mini heatmap (one square per chapter) ────────────────────────────────────
function ChapterHeatmap({ chapters, color }) {
  return (
    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', maxWidth: 180 }}>
      {chapters.map((c, i) => (
        <div key={i} title={c.name}
          style={{ width: 10, height: 10, borderRadius: 2,
            background: c.status === 'done' ? color : c.status === 'wip' ? '#F1C40F' : 'var(--border)',
            transition: 'background .2s' }} />
      ))}
    </div>
  );
}

// ── Status toggle (todo / wip / done) ────────────────────────────────────────
function StatusToggle({ current, onChange }) {
  const { t } = useTranslation();
  return (
    <div style={{ display: 'flex', background: 'var(--bg-card-hover)', borderRadius: 10, padding: 3, gap: 2 }}>
      {Object.entries(STATUS).map(([key, s]) => (
        <button key={key} onClick={e => { e.stopPropagation(); onChange(key); }}
          style={{ ...WITH_ICON, padding: '4px 10px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: '.68rem', fontWeight: 600,
            background: current === key ? s.bg : 'transparent',
            color: current === key ? s.color : 'var(--text-muted)',
            transition: 'all .15s' }}>
          <s.Icon size={12} strokeWidth={2.4} aria-hidden="true" /> {t(s.labelKey)}
        </button>
      ))}
    </div>
  );
}

// ── Single chapter row ───────────────────────────────────────────────────────
function ChapterRow({ chap, idx, onSetStatus, onEditName, onEditNote, conf = 0, confColor, onSetConf, onDropFiles, noteCount = 0, onOpenNotes, onOpenNotebooks }) {
  const { t } = useTranslation();
  const [fileOver, setFileOver] = useState(false);
  const [showNote, setShowNote] = useState(!!chap.note);
  const [editNote, setEditNote] = useState(false);
  const [note, setNote] = useState(chap.note || '');
  const s = STATUS[chap.status] || STATUS.todo;

  // Keep the local note in sync with remote changes (e.g. another device),
  // but never overwrite what the user is actively typing.
  useEffect(() => {
    if (!editNote) setNote(chap.note || '');
  }, [chap.note]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * .03 }}
      {...(onDropFiles ? {
        onDragOver: e => { if (hasFiles(e)) { e.preventDefault(); setFileOver(true); } },
        onDragLeave: () => setFileOver(false),
        onDrop: e => { if (!hasFiles(e)) return; e.preventDefault(); setFileOver(false); onDropFiles(e.dataTransfer.files); },
      } : {})}
      style={{ background: fileOver ? 'var(--accent-subtle)' : 'var(--bg-card)', border: `1px solid ${fileOver ? 'var(--accent)' : 'var(--border)'}`,
        borderLeft: `2px solid ${s.color}`, borderRadius: 10, overflow: 'hidden', transition: 'border-color .2s, background .2s' }}>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '.68rem', color: 'var(--text-muted)', minWidth: 32, flexShrink: 0 }}>{t('syntheses.chapAbbr', { count: idx + 1 })}</span>
        <span style={{ flex: 1, fontSize: '.83rem', color: 'var(--text-primary)', fontWeight: 500, minWidth: 80,
          cursor: 'text', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          onDoubleClick={() => onEditName(idx)}>
          {chap.name}
        </span>
        <ConfidenceStars value={conf} color={confColor} onChange={v => onSetConf(idx, v)} size={14}
          label={t('syntheses.confidenceOf', { name: chap.name })} />
        <StatusToggle current={chap.status || 'todo'} onChange={st => onSetStatus(idx, st)} />

        {onOpenNotes && noteCount > 0 && (
          <button onClick={() => onOpenNotes(idx)}
            aria-label={t('notes.chapterNotes', { count: noteCount })} title={t('notes.chapterNotes', { count: noteCount })}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 7, flexShrink: 0, cursor: 'pointer',
              border: 'none', fontSize: '.65rem', fontWeight: 700, background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
            <StickyNote size={12} aria-hidden="true" />{noteCount}
          </button>
        )}
        {onOpenNotebooks && (
          <button onClick={() => onOpenNotebooks(idx)} title={t('syntheses.myNotesHint')}
            style={{ ...WITH_ICON, gap: 4, padding: '4px 8px', borderRadius: 7, border: '1px solid var(--border)', background: 'transparent',
              color: 'var(--text-secondary)', fontSize: '.65rem', fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
            <NotebookPen size={11} strokeWidth={2.4} aria-hidden="true" />
            {t('syntheses.myNotes')}
          </button>
        )}
        <button onClick={() => setShowNote(n => !n)}
          style={{ ...WITH_ICON, gap: 4, padding: '4px 8px', borderRadius: 7, border: `1px solid ${chap.note ? 'var(--accent)' : 'var(--border)'}`,
            background: chap.note ? 'var(--accent-subtle)' : 'transparent',
            color: chap.note ? 'var(--accent)' : 'var(--text-muted)', fontSize: '.65rem', cursor: 'pointer', flexShrink: 0 }}>
          {chap.note ? <Pin size={11} strokeWidth={2.4} aria-hidden="true" /> : <Plus size={11} strokeWidth={2.4} aria-hidden="true" />}
          {t('syntheses.note')}
        </button>
      </div>

      <AnimatePresence>
        {showNote && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}>
            <div style={{ padding: '0 12px 10px', paddingLeft: 48 }}>
              {editNote ? (
                <textarea value={note} onChange={e => setNote(e.target.value)}
                  onBlur={() => { onEditNote(idx, note); setEditNote(false); }}
                  autoFocus rows={2}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border-strong)',
                    background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.75rem', resize: 'vertical',
                    fontFamily: 'var(--font-family)', boxSizing: 'border-box' }} />
              ) : (
                <p onClick={() => setEditNote(true)}
                  style={{ fontSize: '.72rem', color: note ? 'var(--text-secondary)' : 'var(--text-muted)',
                    lineHeight: 1.5, cursor: 'text', margin: 0, whiteSpace: 'pre-wrap',
                    fontStyle: note ? 'normal' : 'italic' }}>
                  {note || t('syntheses.notePlaceholder')}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Subject card (collapsible, with its chapters) ────────────────────────────
function SubjectCard({ subject, filter, onUpdate, index, onDropFiles, noteCounts, onOpenNotes, onOpenNotebooks }) {
  const { t, formatNumber } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [editingChap, setEditingChap] = useState(null);
  const [editName, setEditName] = useState('');

  // Older subjects only carry a chapter count (`chaps`, `chapsDone`): their
  // chapters are shown from it, and written as `chapters` at the first edit.
  const chapters = subject.chapters || Array.from({ length: Number(subject.chaps) || 0 }, (_, i) => ({
    name: t('syntheses.chapterFull', { count: i + 1 }), status: i < (Number(subject.chapsDone) || 0) ? 'done' : 'todo', note: '',
  }));
  const total = chapters.length;
  const done  = chapters.filter(c => c.status === 'done').length;
  const wip   = chapters.filter(c => c.status === 'wip').length;
  const pct   = total > 0 ? Math.round(done / total * 100) : 0;
  const color = subject.color || '#4A90D9';

  const filtered = filter === 'all' ? chapters : chapters.filter(c => c.status === filter);
  if (filter !== 'all' && filtered.length === 0) return null;

  function handleSetStatus(idx, status) {
    const updated = chapters.map((c, i) => i === idx ? { ...c, status } : c);
    onUpdate(subject.id, { chapters: updated, chapsDone: updated.filter(c => c.status === 'done').length });
  }

  function handleSetConf(idx, value) {
    onUpdate(subject.id, { conf: withRating(subject.conf, total, idx, value) });
  }
  const confAvg = subjectConfidence(subject);

  function handleEditNote(idx, note) {
    onUpdate(subject.id, { chapters: chapters.map((c, i) => i === idx ? { ...c, note } : c) });
  }

  function saveChapName() {
    if (editingChap === null) return;
    onUpdate(subject.id, { chapters: chapters.map((c, i) => i === editingChap ? { ...c, name: editName } : c) });
    setEditingChap(null);
  }

  function addChapter() {
    const newChap = { name: t('syntheses.chapterFull', { count: total + 1 }), status: 'todo', note: '' };
    onUpdate(subject.id, { chapters: [...chapters, newChap], chaps: total + 1 });
  }

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .06 }}
      style={{ background: 'var(--bg-card)', border: `1px solid var(--border)`,
        borderRadius: 16, overflow: 'hidden',
        boxShadow: pct === 100 ? `0 0 24px ${color}15` : 'none', transition: 'box-shadow .4s' }}>

      {/* Header */}
      <div onClick={() => setExpanded(e => !e)}
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', cursor: 'pointer' }}
        onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,.025)'}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>

        <div style={{ width: 4, height: 42, borderRadius: 4, background: color, flexShrink: 0,
          boxShadow: pct > 0 ? `0 0 10px ${color}60` : 'none', transition: 'box-shadow .4s' }} />

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: '.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>{subject.name}</span>
            <span style={{ fontSize: '.65rem', padding: '2px 8px', borderRadius: 10,
              background: `${color}20`, color, fontWeight: 700 }}>{pct}%</span>
            {pct === 100 && (
              <span style={{ ...WITH_ICON, gap: 4, fontSize: '.65rem', color: '#27AE60', fontWeight: 700 }}>
                <PartyPopper size={12} strokeWidth={2.4} aria-hidden="true" /> {t('syntheses.complete')}
              </span>
            )}
            {isRated(subject) && (
              <span title={t('syntheses.confidenceAvgHint')}
                style={{ ...WITH_ICON, gap: 3, fontSize: '.65rem', padding: '2px 8px', borderRadius: 10, fontWeight: 700,
                  background: 'var(--bg-card-hover)', color: confidenceColor(confAvg) }}>
                <Star size={11} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
                {formatNumber(confAvg, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}/5
              </span>
            )}
            {needsWork(subject) && (
              <span style={{ ...WITH_ICON, gap: 3, fontSize: '.65rem', padding: '2px 8px', borderRadius: 10, fontWeight: 700,
                background: 'rgba(217,83,79,.12)', color: '#D9534F' }}>
                <TriangleAlert size={11} strokeWidth={2.4} aria-hidden="true" /> {t('syntheses.toRework')}
              </span>
            )}
          </div>

          {/* Progress bar */}
          <div style={{ height: 6, background: 'var(--border)', borderRadius: 10, overflow: 'hidden', marginBottom: 6 }}>
            <motion.div animate={{ width: `${pct}%` }} transition={{ duration: .7, ease: 'easeOut' }}
              style={{ height: '100%', background: color, borderRadius: 10,
                boxShadow: pct > 0 ? `0 0 8px ${color}` : 'none' }} />
          </div>

          {/* Heatmap */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ChapterHeatmap chapters={chapters} color={color} />
            <span style={{ fontSize: '.6rem', color: 'var(--text-muted)' }}>
              {done}/{total} · {wip > 0 ? t('syntheses.wipCount', { count: wip }) : ''}
            </span>
          </div>
        </div>

        <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: .2 }}
          style={{ fontSize: '.65rem', color: 'var(--text-muted)', flexShrink: 0 }}>▼</motion.span>
      </div>

      {/* Chapters */}
      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: .25 }} style={{ overflow: 'hidden' }}>
            <div style={{ borderTop: '1px solid var(--border)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>

              {filtered.length === 0 ? (
                <p style={{ fontSize: '.75rem', color: 'var(--text-muted)', textAlign: 'center', padding: '8px 0' }}>
                  {t('syntheses.emptyChapters')}
                </p>
              ) : filtered.map(chap => {
                const realIdx = chapters.indexOf(chap);
                return editingChap === realIdx ? (
                  <div key={realIdx} style={{ display: 'flex', gap: 6 }}>
                    <input value={editName} onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && saveChapName()} autoFocus
                      style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong)',
                        background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.82rem' }} />
                    <button onClick={saveChapName}
                      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: '#4A90D9', color: '#fff', fontSize: '.78rem', cursor: 'pointer', fontWeight: 700 }}>✓</button>
                  </div>
                ) : (
                  <ChapterRow key={realIdx} chap={chap} idx={realIdx}
                    conf={chapterRating(subject, realIdx)} confColor={color} onSetConf={handleSetConf}

                    noteCount={noteCounts?.[`${subject.id}_${realIdx}`] || 0}
                    onOpenNotes={onOpenNotes && (i => onOpenNotes(subject, i))}
                    onOpenNotebooks={onOpenNotebooks && (i => onOpenNotebooks(subject.id, i))}
                    onDropFiles={onDropFiles && (files => onDropFiles(subject.id, realIdx, files))}
                    onSetStatus={handleSetStatus}
                    onEditName={idx => { setEditingChap(idx); setEditName(chapters[idx]?.name || ''); }}
                    onEditNote={handleEditNote} />
                );
              })}

              <button onClick={addChapter}
                style={{ alignSelf: 'flex-start', padding: '5px 14px', borderRadius: 8,
                  border: '1px dashed var(--border)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '.73rem', cursor: 'pointer', marginTop: 4 }}>
                + {t('common.chapter')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function PageSyntheses({ user, onNavigate }) {
  const { t, formatNumber } = useTranslation();
  const tour = useGuidedTour('syntheses');
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [filter, setFilter]     = useState('all'); // 'all' | 'todo' | 'wip' | 'done'
  const [confFilter, setConfFilter] = useState('all'); // 'all' | 'weak' (to rework) | 'strong' (rated, not weak)
  const [pseudo, setPseudo]     = useState(user?.displayName || user?.email?.split('@')[0] || '');
  const [view, setView]         = useState('progress'); // 'progress' | 'docs' | 'library'
  // Tools an administrator can close from the console (lib/features.js).
  const documentsOpen = useFeature('documents');
  const libraryOpen = useFeature('library');
  const [profile, setProfile]   = useState(null);       // main.profile (school, year) for the library
  const [docFocus, setDocFocus] = useState(null);       // { subjectId, chapterIdx } | null
  const docs = useDocs(user);
  const [noteCounts, setNoteCounts] = useState({});  // "subjectId_chapterIdx" → highlights & notes linked there
  const [notesFor, setNotesFor] = useState(null);    // { subject, chapterIdx } whose notes are open
  // "My notes" on a chapter: the notebooks tab, filtered on that chapter.
  const openNotebooks = onNavigate && canUseNotebooks(user)
    ? (subjectId, chapterIdx) => { setNotebooksIntent(subjectId, chapterIdx); onNavigate('notebooks'); }
    : null;

  // Chapter note badges; refreshed whenever the notes dialog closes.
  useEffect(() => {
    if (!docs.available || !user || notesFor) return undefined;
    let alive = true;
    annotationSummary(user)
      .then(({ counts }) => {
        if (!alive) return;
        const map = {};
        counts.forEach(c => { map[`${c.subjectId}_${c.chapterIdx}`] = c.count; });
        setNoteCounts(map);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [docs.available, user, notesFor]);

  function openChapterDocs(subjectId, chapterIdx) {
    setDocFocus({ subjectId: String(subjectId), chapterIdx });
    setView('docs');
  }

  // Files dropped on a chapter row: upload there and show the progress.
  function dropOnChapter(subjectId, chapterIdx, files) {
    if (docs.usage?.storageFull) return;
    docs.upload(files, { subjectId: String(subjectId), chapterIdx });
    openChapterDocs(subjectId, chapterIdx);
  }

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        setSubjects(snap.data().subjects || []);
        if (snap.data().profile?.pseudo) setPseudo(snap.data().profile.pseudo);
        setProfile(snap.data().profile || null);
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  async function handleUpdate(subjId, changes) {
    const updated = subjects.map(s => s.id === subjId ? { ...s, ...changes } : s);
    setSubjects(updated);
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: updated }); }
    catch (e) { reportSaveError(e, 'Syntheses — save'); }
  }

  // Stats fall back to the legacy chaps/chapsDone counters when a subject has
  // no `chapters` array yet.
  const totalChaps = subjects.reduce((a, s) => a + (s.chapters?.length || s.chaps || 0), 0);
  const doneChaps  = subjects.reduce((a, s) => a + (s.chapters?.filter(c => c.status === 'done').length || s.chapsDone || 0), 0);
  const wipChaps   = subjects.reduce((a, s) => a + (s.chapters?.filter(c => c.status === 'wip').length || 0), 0);
  const globalPct  = totalChaps > 0 ? Math.round(doneChaps / totalChaps * 100) : 0;

  const stats = [
    { v: totalChaps, l: t('syntheses.total'), c: 'var(--text-secondary)' },
    { v: doneChaps,  l: t('syntheses.donePlural'), c: '#27AE60', Icon: STATUS.done.Icon },
    { v: wipChaps,   l: t('syntheses.statusWip'), c: '#F1C40F', Icon: STATUS.wip.Icon },
    { v: totalChaps - doneChaps - wipChaps, l: t('syntheses.statusTodo'), c: 'var(--text-muted)', Icon: STATUS.todo.Icon },
  ];
  // Confidence: the overall average over the rated subjects, and the counts
  // the filter below shows (same predicates).
  const ratedSubjects = subjects.filter(isRated);
  const confGlobal = average(ratedSubjects.map(subjectConfidence));
  const weakCount = subjects.filter(needsWork).length;
  const strongCount = ratedSubjects.length - weakCount;
  const shownSubjects = subjects.filter(s => (confFilter === 'weak' ? needsWork(s)
    : confFilter === 'strong' ? isRated(s) && !needsWork(s) : true));
  const confFilters = [
    { v: 'weak', l: t('syntheses.toRework'), count: weakCount, Icon: TriangleAlert, color: '#D9534F' },
    { v: 'strong', l: t('syntheses.confident'), count: strongCount, Icon: CircleCheck, color: '#3E9B5F' },
  ];

  const filters = [
    { v: 'all',  l: t('syntheses.filterAll') },
    { v: 'todo', l: t('syntheses.statusTodo'), Icon: STATUS.todo.Icon },
    { v: 'wip',  l: t('syntheses.statusWip'), Icon: STATUS.wip.Icon },
    { v: 'done', l: t('syntheses.donePlural'), Icon: STATUS.done.Icon },
  ];

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>

      <TourButton onClick={tour.start} label={t('common.guidedTour')} />

      {/* View switch: chapter progress / attached documents */}
      {docs.available && (
        <div role="tablist" aria-label={t('docs.viewSwitch')}
          style={{ display: 'flex', alignSelf: 'flex-start', gap: 4, padding: 4, borderRadius: 99, background: 'var(--bg-card)' }}>
          {[
            { v: 'progress', icon: ListChecks, label: t('docs.tabProgress') },
            ...(documentsOpen ? [{ v: 'docs', icon: FolderOpen, label: t('docs.tabDocs'), count: docs.docs.length }] : []),
            ...(libraryOpen ? [{ v: 'library', icon: Library, label: t('library.tab') }] : []),
          ].map(tab => (
            <button key={tab.v} role="tab" aria-selected={view === tab.v}
              onClick={() => { setView(tab.v); if (tab.v === 'docs') setDocFocus(null); }}
              style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 16px', borderRadius: 99,
                border: 'none', cursor: 'pointer', fontSize: '.78rem', fontWeight: 700, background: 'transparent',
                color: view === tab.v ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {view === tab.v && (
                <motion.span layoutId="synth-view-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  style={{ position: 'absolute', inset: 0, borderRadius: 99, background: 'var(--accent-subtle)' }} />
              )}
              <tab.icon size={14} aria-hidden="true" style={{ position: 'relative' }} />
              <span style={{ position: 'relative' }}>{tab.label}</span>
              {tab.count > 0 && <span style={{ position: 'relative', fontSize: '.64rem', opacity: .7 }}>{tab.count}</span>}
            </button>
          ))}
        </div>
      )}

      {view === 'library' && docs.available ? (
        <LibraryBrowser user={user} profile={profile}
          onPublishOwn={() => { setDocFocus(null); setView('docs'); }} />
      ) : view === 'docs' && docs.available ? (
        <DocLibrary user={user} subjects={subjects} pseudo={pseudo} profile={profile} lib={docs}
          focus={docFocus} onFocusChange={setDocFocus} />
      ) : (<>

      {/* Global ring + stats */}
      <div data-tour="tour-synth-global" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 16, alignItems: 'center',
        background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.2rem' }}>

        {/* Ring */}
        <div style={{ position: 'relative', width: 80, height: 80 }}>
          <svg width="80" height="80" viewBox="0 0 80 80" style={{ transform: 'rotate(-90deg)', position: 'absolute', inset: 0 }}>
            <circle cx="40" cy="40" r="32" fill="none" stroke="var(--border)" strokeWidth="7" />
            <motion.circle cx="40" cy="40" r="32" fill="none" stroke="#27AE60" strokeWidth="7"
              strokeDasharray={2 * Math.PI * 32}
              initial={{ strokeDashoffset: 2 * Math.PI * 32 }}
              animate={{ strokeDashoffset: 2 * Math.PI * 32 * (1 - globalPct / 100) }}
              transition={{ duration: 1, ease: 'easeOut' }}
              strokeLinecap="round"
              style={{ filter: 'drop-shadow(0 0 6px #27AE60)' }} />
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: '1.1rem', fontWeight: 900, color: '#27AE60', lineHeight: 1 }}>{globalPct}%</span>
            <span style={{ fontSize: '.45rem', color: 'var(--text-muted)' }}>{t('syntheses.global')}</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ height: 6, background: 'var(--border)', borderRadius: 10, overflow: 'hidden' }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${globalPct}%` }} transition={{ duration: 1, ease: 'easeOut' }}
              style={{ height: '100%', background: 'linear-gradient(90deg,#27AE60,#1abc9c)', borderRadius: 10,
                boxShadow: '0 0 8px rgba(39,174,96,.5)' }} />
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            {stats.map((s, i) => (
              <div key={i} style={{ ...WITH_ICON, gap: 4 }}>
                <span style={{ fontSize: '1.1rem', fontWeight: 900, color: s.c }}>{s.v}</span>
                {s.Icon && <s.Icon size={11} strokeWidth={2.4} color={s.c} aria-hidden="true" />}
                <span style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>{s.l}</span>
              </div>
            ))}
          </div>
          {/* Confidence, over the rated chapters */}
          <div style={{ ...WITH_ICON, gap: 8, flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <Star size={14} strokeWidth={2.2} fill={ratedSubjects.length ? confidenceColor(confGlobal) : 'none'}
              color={ratedSubjects.length ? confidenceColor(confGlobal) : 'var(--text-muted)'} aria-hidden="true" />
            {ratedSubjects.length ? (
              <>
                <span style={{ fontSize: '1.1rem', fontWeight: 900, color: confidenceColor(confGlobal) }}>
                  {formatNumber(confGlobal, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}
                </span>
                <span style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>{t('syntheses.confidenceGlobal')}</span>
              </>
            ) : (
              <span style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{t('syntheses.confidenceNone')}</span>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div data-tour="tour-synth-filters" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {filters.map(f => (
          <button key={f.v} onClick={() => setFilter(f.v)}
            style={{ ...WITH_ICON, padding: '5px 14px', borderRadius: 20,
              border: `1px solid ${filter === f.v ? 'var(--accent)' : 'var(--border)'}`,
              background: filter === f.v ? 'var(--accent-subtle)' : 'transparent',
              color: filter === f.v ? 'var(--accent)' : 'var(--text-muted)',
              fontSize: '.75rem', cursor: 'pointer', fontWeight: filter === f.v ? 600 : 400 }}>
            {f.Icon && <f.Icon size={12} strokeWidth={2.4} aria-hidden="true" />}
            {f.l}
          </button>
        ))}
        {/* Confidence: the subjects to rework, or the ones the student is sure of */}
        <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)', margin: '2px 4px' }} />
        <div data-tour="tour-synth-confidence" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {confFilters.map(f => {
            const on = confFilter === f.v;
            return (
              <button key={f.v} onClick={() => setConfFilter(on ? 'all' : f.v)} aria-pressed={on}
                style={{ ...WITH_ICON, padding: '5px 14px', borderRadius: 20,
                  border: `1px solid ${on ? f.color : 'var(--border)'}`,
                  background: on ? `color-mix(in srgb, ${f.color} 14%, transparent)` : 'transparent',
                  color: on ? f.color : 'var(--text-muted)', fontSize: '.75rem', cursor: 'pointer', fontWeight: on ? 600 : 400 }}>
                <f.Icon size={12} strokeWidth={2.4} aria-hidden="true" />
                {f.l}
                <span style={{ fontSize: '.65rem', opacity: .7 }}>{f.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subject cards */}
      <div data-tour="tour-synth-subjects">
      {subjects.length === 0 ? (
        <div style={{ background: 'var(--bg-card)', borderRadius: 14 }}>
          <EmptyState icon={Inbox} description={t('syntheses.noSubjects')} />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {shownSubjects.length === 0 && (
            <p style={{ margin: 0, padding: '1.4rem', textAlign: 'center', fontSize: '.8rem', color: 'var(--text-muted)',
              background: 'var(--bg-card)', borderRadius: 14 }}>
              {t('syntheses.confidenceEmpty')}
            </p>
          )}
          {shownSubjects.map((s, i) => (
            <SubjectCard key={s.id} subject={s} filter={filter} onUpdate={handleUpdate} index={i} onOpenNotebooks={openNotebooks}
              {...(docs.available ? {
                onDropFiles: dropOnChapter,
                noteCounts, onOpenNotes: (subject, chapterIdx) => setNotesFor({ subject, chapterIdx }),
              } : {})} />
          ))}
        </div>
      )}
      </div>
      </>)}

      <AnimatePresence>
        {notesFor && (
          <ChapterNotesModal user={user} subject={notesFor.subject} chapterIdx={notesFor.chapterIdx}
            onClose={() => setNotesFor(null)} />
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}