/**
 * ChapterProgress — every subject's chapters: their status and the student's
 * confidence in them (Cours → "Progression", titled "Synthesis overview";
 * shown beside the revision tally on wide screens).
 * --------------------------------------------------------------------------
 * This was the Syntheses page's first view; it moved to the Progression page
 * so that "where do I stand" lives in one place (the Syntheses page keeps the
 * documents, and shows this view itself only when documents are closed).
 *
 * Each subject has a list of chapters, each with a status (todo / wip / done)
 * and an optional note, stored in `users/{uid}/data/main` under `subjects`:
 *   subject.chapters = [{ name, status, note }]
 * The note is not shown here (2026-12-14): it is written in the chapter's
 * book (Cours). New chapters still carry `note: ''`, as before.
 * Each chapter also carries a confidence rating, 1–5 stars, in the subject's
 * `conf` array (lib/confidence).
 *
 * Legacy fields kept for backward compatibility: older data and other pages
 * still read `subject.chaps` (count) and `subject.chapsDone` (count), so they
 * are written alongside `chapters`, which is the source of truth here.
 *
 * Layout: an overview (overall share done, the done / in progress / to do
 * split, the average confidence), the filters, then one card per subject — a
 * row of beads (one per chapter, in its status colour) and, opened, its
 * chapters as a plain list. One level of surface only: the subject card; the
 * chapter rows inside it are separated by hairlines, not boxed.
 *
 * Documents (when the worker is configured and the "documents" tool is open):
 * files dropped on a chapter are handed to `onChapterFiles` — the Cours tab
 * uploads them there. A chapter's notes, highlights and notebooks live in its
 * book (Cours), not in this overview.
 *
 * ONE SUBJECT (`subjectId`, the subject page of the Cours tab): only that
 * subject's chapters, as a bare list (no card, no title, no overview, no
 * per-subject confidence filters: the page around it names the subject and
 * shows how far it is); its badges (complete, confidence, to rework) stay
 * above the list. Saving still writes the whole `subjects` array, as always.
 *
 * NOTE: the `data-tour="tour-synth-*"` attributes anchor the "syntheses"
 * guided tour — keep them.
 *
 * Props: { user, subjectId?, onChapterFiles(subjectId, chapterIdx, files)? }
 */

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Circle, PenLine, CircleCheck, Plus, PartyPopper, Inbox, Star, TriangleAlert,
  ChevronDown, Check, ListChecks,
} from 'lucide-react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { reportSaveError } from '../lib/notify';
import ConfidenceStars from './ConfidenceStars';
import {
  isRated, needsWork, subjectConfidence, chapterRating, withRating, confidenceColor, average,
} from '../lib/confidence';
import { EmptyState } from './ui';
import { isDocsAvailable } from '../lib/docs';
import { useFeature } from '../lib/appConfig';
import { activeSubjects } from '../lib/subjectArchive';
import styles from './ChapterProgress.module.css';

const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');

// Status definitions. `labelKey` is resolved to text at render time; the
// colours themselves live in the CSS (data-status).
const STATUS = {
  todo: { labelKey: 'syntheses.statusTodo', Icon: Circle },
  wip:  { labelKey: 'syntheses.statusWip',  Icon: PenLine },
  done: { labelKey: 'syntheses.statusDone', Icon: CircleCheck },
};

/** A subject's chapters, from `chapters` or, for older data, from its counts. */
function chaptersOf(subject, t) {
  return subject.chapters || Array.from({ length: Number(subject.chaps) || 0 }, (_, i) => ({
    name: t('syntheses.chapterFull', { count: i + 1 }), status: i < (Number(subject.chapsDone) || 0) ? 'done' : 'todo', note: '',
  }));
}

// ── Status switch (todo / wip / done) ────────────────────────────────────────
function StatusToggle({ current, onChange }) {
  const { t } = useTranslation();
  return (
    <div className={styles.status} role="group">
      {Object.entries(STATUS).map(([key, s]) => (
        <button key={key} type="button" data-status={key} aria-pressed={current === key}
          onClick={e => { e.stopPropagation(); onChange(key); }}>
          <s.Icon size={12} strokeWidth={2.4} aria-hidden="true" /> {t(s.labelKey)}
        </button>
      ))}
    </div>
  );
}

// ── One chapter ──────────────────────────────────────────────────────────────
function ChapterRow({ chap, idx, onSetStatus, onEditName, conf = 0, confColor, onSetConf, onDropFiles }) {
  const { t } = useTranslation();
  const [fileOver, setFileOver] = useState(false);
  const status = STATUS[chap.status] ? chap.status : 'todo';

  return (
    <li className={styles.chapter} data-status={status} data-over={fileOver ? '' : undefined}
      {...(onDropFiles ? {
        onDragOver: e => { if (hasFiles(e)) { e.preventDefault(); setFileOver(true); } },
        onDragLeave: () => setFileOver(false),
        onDrop: e => { if (!hasFiles(e)) return; e.preventDefault(); setFileOver(false); onDropFiles(e.dataTransfer.files); },
      } : {})}>

      <div className={styles.chapterLine}>
        <span className={styles.chapterDot} aria-hidden="true" />
        <span className={styles.chapterNum}>{t('syntheses.chapAbbr', { count: idx + 1 })}</span>
        <span className={styles.chapterName} onDoubleClick={() => onEditName(idx)}>{chap.name}</span>
        <ConfidenceStars value={conf} color={confColor} onChange={v => onSetConf(idx, v)} size={17}
          label={t('syntheses.confidenceOf', { name: chap.name })} />
        <StatusToggle current={status} onChange={st => onSetStatus(idx, st)} />
      </div>
    </li>
  );
}

// ── One subject (collapsible, with its chapters) ─────────────────────────────
/**
 * One subject: its head (name, share done, badges, beads) opens its chapters.
 * `bare` (the subject's own page): no head and no card, the chapters always
 * shown, the badges alone above them.
 */
function SubjectCard({ subject, filter, onUpdate, index, onDropFiles, bare = false }) {
  const { t, formatNumber } = useTranslation();
  const [open, setExpanded] = useState(false);
  const expanded = bare || open;
  const [editingChap, setEditingChap] = useState(null);
  const [editName, setEditName] = useState('');

  // Older subjects only carry a chapter count (`chaps`, `chapsDone`): their
  // chapters are shown from it, and written as `chapters` at the first edit.
  const chapters = chaptersOf(subject, t);
  const total = chapters.length;
  const done  = chapters.filter(c => c.status === 'done').length;
  const wip   = chapters.filter(c => c.status === 'wip').length;
  const pct   = total > 0 ? Math.round(done / total * 100) : 0;
  const color = subject.color || '#4A90D9';

  const filtered = filter === 'all' ? chapters : chapters.filter(c => (c.status || 'todo') === filter);
  if (filter !== 'all' && filtered.length === 0) return null;

  function handleSetStatus(idx, status) {
    const updated = chapters.map((c, i) => i === idx ? { ...c, status } : c);
    onUpdate(subject.id, { chapters: updated, chapsDone: updated.filter(c => c.status === 'done').length });
  }

  function handleSetConf(idx, value) {
    onUpdate(subject.id, { conf: withRating(subject.conf, total, idx, value) });
  }
  const confAvg = subjectConfidence(subject);

  function saveChapName() {
    if (editingChap === null) return;
    onUpdate(subject.id, { chapters: chapters.map((c, i) => i === editingChap ? { ...c, name: editName } : c) });
    setEditingChap(null);
  }

  function addChapter() {
    const newChap = { name: t('syntheses.chapterFull', { count: total + 1 }), status: 'todo', note: '' };
    onUpdate(subject.id, { chapters: [...chapters, newChap], chaps: total + 1 });
  }

  const badges = (
    <>
      {pct === 100 && (
        <span className={styles.badge} data-tone="done">
          <PartyPopper size={12} strokeWidth={2.4} aria-hidden="true" /> {t('syntheses.complete')}
        </span>
      )}
      {isRated(subject) && (
        <span className={styles.badge} title={t('syntheses.confidenceAvgHint')} style={{ '--tone': confidenceColor(confAvg) }} data-tone="conf">
          <Star size={11} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
          {formatNumber(confAvg, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}/5
        </span>
      )}
      {needsWork(subject) && (
        <span className={styles.badge} data-tone="rework">
          <TriangleAlert size={11} strokeWidth={2.4} aria-hidden="true" /> {t('syntheses.toRework')}
        </span>
      )}
    </>
  );
  const hasBadges = pct === 100 || isRated(subject) || needsWork(subject);

  return (
    <motion.article className={styles.subject} style={{ '--c': color }} data-complete={pct === 100 && !bare ? '' : undefined}
      data-bare={bare ? '' : undefined}
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * .05 }}>

      {bare ? (
        hasBadges && <div className={styles.bareBadges}>{badges}</div>
      ) : (
        <button type="button" className={styles.subjectHead} onClick={() => setExpanded(e => !e)} aria-expanded={expanded}>
          <span className={styles.subjectTop}>
            <span className={styles.subjectName}>{subject.name}</span>
            <span className={styles.pct}>{pct}%</span>
            {badges}
            <ChevronDown size={16} strokeWidth={2.2} className={styles.chevron} aria-hidden="true" />
          </span>

          {/* One bead per chapter, in its status colour */}
          <span className={styles.beads} aria-hidden="true">
            {chapters.map((c, i) => <span key={i} data-status={c.status || 'todo'} title={c.name} />)}
          </span>
          <span className={styles.subjectMeta}>
            {t('progress.chaptersDone', { done, total })}
            {wip > 0 && <> · {t('syntheses.wipCount', { count: wip })}</>}
          </span>
        </button>
      )}

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: .25 }} style={{ overflow: 'hidden' }}>
            <ul className={styles.chapters}>
              {filtered.length === 0 && <li className={styles.emptyLine}>{t('syntheses.emptyChapters')}</li>}
              {filtered.map(chap => {
                const realIdx = chapters.indexOf(chap);
                return editingChap === realIdx ? (
                  <li key={realIdx} className={styles.rename}>
                    <input value={editName} onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && saveChapName()} autoFocus aria-label={t('common.chapter')} />
                    <button type="button" onClick={saveChapName} aria-label={t('common.save')}>
                      <Check size={15} strokeWidth={2.6} aria-hidden="true" />
                    </button>
                  </li>
                ) : (
                  <ChapterRow key={realIdx} chap={chap} idx={realIdx}
                    conf={chapterRating(subject, realIdx)} confColor={color} onSetConf={handleSetConf}
                    onDropFiles={onDropFiles && (files => onDropFiles(subject.id, realIdx, files))}
                    onSetStatus={handleSetStatus}
                    onEditName={idx => { setEditingChap(idx); setEditName(chapters[idx]?.name || ''); }} />
                );
              })}
            </ul>
            <button type="button" className={styles.addChapter} onClick={addChapter}>
              <Plus size={13} strokeWidth={2.4} aria-hidden="true" /> {t('common.chapter')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

// ── The view ─────────────────────────────────────────────────────────────────
export default function ChapterProgress({ user, subjectId = null, onChapterFiles }) {
  const { t, formatNumber } = useTranslation();
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [filter, setFilter]     = useState('all'); // 'all' | 'todo' | 'wip' | 'done'
  const [confFilter, setConfFilter] = useState('all'); // 'all' | 'weak' (to rework) | 'strong' (rated, not weak)
  const documentsOpen = useFeature('documents');
  const withDocs = isDocsAvailable() && documentsOpen;

  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) setSubjects(snap.data().subjects || []);
      setLoading(false);
    });
  }, [user]);

  async function handleUpdate(subjId, changes) {
    const updated = subjects.map(s => s.id === subjId ? { ...s, ...changes } : s);
    setSubjects(updated);
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: updated }); }
    catch (e) { reportSaveError(e, 'Chapters — save'); }
  }

  // Files dropped on a chapter: the Cours tab uploads them there.
  const dropOnChapter = withDocs && onChapterFiles
    ? (sid, chapterIdx, files) => onChapterFiles(String(sid), chapterIdx, files)
    : null;

  if (loading) return <p className={styles.loading}>{t('common.loading')}</p>;

  // One subject, or all the active ones (an archived subject shows on its own
  // page only). Figures and cards use this list; saving (handleUpdate) keeps
  // working on the whole array.
  const scoped = subjectId != null;
  const list = scoped ? subjects.filter(s => String(s.id) === String(subjectId)) : activeSubjects(subjects);

  // Overall figures; legacy subjects count from chaps / chapsDone.
  const totalChaps = list.reduce((a, s) => a + (s.chapters?.length || s.chaps || 0), 0);
  const doneChaps  = list.reduce((a, s) => a + (s.chapters?.filter(c => c.status === 'done').length || s.chapsDone || 0), 0);
  const wipChaps   = list.reduce((a, s) => a + (s.chapters?.filter(c => c.status === 'wip').length || 0), 0);
  const todoChaps  = Math.max(0, totalChaps - doneChaps - wipChaps);
  const globalPct  = totalChaps > 0 ? Math.round(doneChaps / totalChaps * 100) : 0;
  const share = n => (totalChaps ? `${(n / totalChaps) * 100}%` : '0%');

  // Confidence: the overall average over the rated subjects, and the counts
  // the filter below shows (same predicates).
  const ratedSubjects = list.filter(isRated);
  const confGlobal = average(ratedSubjects.map(subjectConfidence));
  const weakCount = list.filter(needsWork).length;
  const strongCount = ratedSubjects.length - weakCount;
  const shownSubjects = list.filter(s => (confFilter === 'weak' ? needsWork(s)
    : confFilter === 'strong' ? isRated(s) && !needsWork(s) : true));

  const filters = [
    { v: 'all',  l: t('syntheses.filterAll') },
    { v: 'todo', l: t('syntheses.statusTodo'), Icon: STATUS.todo.Icon },
    { v: 'wip',  l: t('syntheses.statusWip'), Icon: STATUS.wip.Icon },
    { v: 'done', l: t('syntheses.donePlural'), Icon: STATUS.done.Icon },
  ];
  const confFilters = [
    { v: 'weak', l: t('syntheses.toRework'), count: weakCount, Icon: TriangleAlert, tone: 'rework' },
    { v: 'strong', l: t('syntheses.confident'), count: strongCount, Icon: CircleCheck, tone: 'done' },
  ];
  const R = 38;
  const C = 2 * Math.PI * R;

  return (
    <div className={styles.root}>
      {!scoped && (
        <div className={styles.head}>
          <h2 className={styles.title}><ListChecks size={19} strokeWidth={2.2} aria-hidden="true" /> {t('progress.chaptersTitle')}</h2>
          <p className={styles.sub}>{t('progress.chaptersSub')}</p>
        </div>
      )}

      {/* Overview: overall share done, the split, the confidence */}
      {!scoped && (
      <div data-tour="tour-synth-global" className={styles.overview}>
        <div className={styles.donut}>
          <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
            <circle cx="48" cy="48" r={R} fill="none" stroke="var(--border)" strokeWidth="9" />
            <motion.circle cx="48" cy="48" r={R} fill="none" stroke="var(--success)" strokeWidth="9" strokeLinecap="round"
              strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - globalPct / 100) }}
              transition={{ duration: 1, ease: 'easeOut' }} />
          </svg>
          <span className={styles.donutText}><strong>{globalPct}%</strong><small>{t('syntheses.global')}</small></span>
        </div>

        <div className={styles.split}>
          <div className={styles.splitBar} aria-hidden="true">
            <span data-status="done" style={{ width: share(doneChaps) }} />
            <span data-status="wip" style={{ width: share(wipChaps) }} />
          </div>
          <dl className={styles.splitLegend}>
            <div data-status="done"><dt>{t('syntheses.donePlural')}</dt><dd>{doneChaps}</dd></div>
            <div data-status="wip"><dt>{t('syntheses.statusWip')}</dt><dd>{wipChaps}</dd></div>
            <div data-status="todo"><dt>{t('syntheses.statusTodo')}</dt><dd>{todoChaps}</dd></div>
            <div data-status="total"><dt>{t('syntheses.total')}</dt><dd>{totalChaps}</dd></div>
          </dl>
        </div>

        <div className={styles.conf}>
          {ratedSubjects.length ? (
            <>
              <span className={styles.confValue} style={{ color: confidenceColor(confGlobal) }}>
                <Star size={18} strokeWidth={2.2} fill="currentColor" aria-hidden="true" />
                {formatNumber(confGlobal, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}<small>/5</small>
              </span>
              <span className={styles.confLabel}>{t('syntheses.confidenceGlobal')}</span>
            </>
          ) : (
            <span className={styles.confLabel}>{t('syntheses.confidenceNone')}</span>
          )}
        </div>
      </div>
      )}

      {/* Filters: by status, then by confidence */}
      <div data-tour="tour-synth-filters" className={styles.filters}>
        <div className={styles.chips}>
          {filters.map(f => (
            <button key={f.v} type="button" aria-pressed={filter === f.v} onClick={() => setFilter(f.v)}>
              {f.Icon && <f.Icon size={12} strokeWidth={2.4} aria-hidden="true" />}
              {f.l}
            </button>
          ))}
        </div>
        {!scoped && (
        <div data-tour="tour-synth-confidence" className={styles.chips}>
          {confFilters.map(f => {
            const on = confFilter === f.v;
            return (
              <button key={f.v} type="button" aria-pressed={on} data-tone={f.tone} onClick={() => setConfFilter(on ? 'all' : f.v)}>
                <f.Icon size={12} strokeWidth={2.4} aria-hidden="true" />
                {f.l}
                <span className={styles.count}>{f.count}</span>
              </button>
            );
          })}
        </div>
        )}
      </div>

      {/* The subjects */}
      <div data-tour="tour-synth-subjects">
        {list.length === 0 ? (
          <EmptyState icon={Inbox} description={t('syntheses.noSubjects')} />
        ) : shownSubjects.length === 0 ? (
          <p className={styles.emptyLine}>{t('syntheses.confidenceEmpty')}</p>
        ) : (
          <div className={styles.subjects}>
            {shownSubjects.map((s, i) => (
              <SubjectCard key={s.id} subject={s} filter={filter} onUpdate={handleUpdate} index={i}
                bare={scoped} onDropFiles={dropOnChapter} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
