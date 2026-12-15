/**
 * SubjectView — one subject of the Cours tab: its chapters on a shelf, and
 * the tools a chapter opens.
 * --------------------------------------------------------------------------
 * The header names the subject (its colour as the spine), says when the exam
 * is, how far the chapters are and what the subject holds (cards, documents,
 * reviews due); "Edit" opens the subject dialog (name, colour, exam date,
 * chapters).
 *
 * Below, the chapters stand on a shelf (cours/ChapterShelf); one opens as a
 * notebook (cours/ChapterBook) holding everything about it. There are no
 * sub-tabs any more: the headings of the notebook open the full tools, in
 * place of the shelf —
 *   - Documents  components/docs/DocLibrary, on that chapter
 *   - Flashcards pages/PageFlashcards, on that chapter's deck
 *   - Revisions  pages/PageRepetition, the subject's spaced reviews
 *   - Notes      the notebooks tab on that chapter (accounts that have
 *                notebooks), else the chapter's highlights (ChapterBook)
 * and "back" returns to the shelf with that chapter's notebook open again.
 * A tool whose feature is closed (lib/features.js, `can`) is left out.
 *
 * FILES DROPPED ON A CHAPTER (from Cours → Progression) are uploaded to that
 * chapter once the storage use is known — a full storage refuses them as a
 * drop on the library would — and its documents open.
 *
 * Reads `main` (users/{uid}/data/main, from PageCours), the notebooks (local,
 * accounts that have them) and the documents' highlight counts; the tools
 * keep their own subscriptions and writes.
 *
 * Props: { user, main, subjectId, initial?: { section?, chapterIdx?, files? },
 *          can: { docs, flashcards, reviews }, onBack(), onManageSubjects(), onNavigate(tab) }
 *   initial.section: 'docs' | 'flashcards' | 'reviews' opens that tool first;
 *   'chapter' opens the book of chapter `initial.chapterIdx` on the shelf.
 */

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, CalendarDays, FolderOpen, Layers, Repeat, Pencil, SearchX } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useDocs } from '../../hooks/useDocs';
import ChapterShelf from './ChapterShelf';
import DocLibrary from '../docs/DocLibrary';
import { annotationSummary } from '../../lib/docs';
import { canUseNotebooks } from '../../lib/notebookLinks';
import { listNotebooks } from '../../lib/notebookStore';
import { pendingReviews } from '../../lib/reviewDays';
import { daysToDate } from '../../lib/workStats';
import { localDayStart } from '../../lib/dayKeys';
import { chapterStatuses, cardsBySubject, examUrgency } from '../../lib/coursFigures';
import { Button, EmptyState } from '../ui';
import styles from './SubjectView.module.css';

// Loaded the first time they open.
const PageFlashcards = lazy(() => import('../../pages/PageFlashcards'));
const PageRepetition = lazy(() => import('../../pages/PageRepetition'));

/** The tools a chapter's notebook opens, and the feature each needs. */
const TOOLS = {
  docs: { icon: FolderOpen, labelKey: 'cours.docsTitle', needs: 'docs' },
  flashcards: { icon: Layers, labelKey: 'cours.flashTitle', needs: 'flashcards' },
  reviews: { icon: Repeat, labelKey: 'cours.srTitle', needs: 'reviews' },
};

export default function SubjectView({ user, main, subjectId, initial = null, can, onBack, onManageSubjects, onNavigate }) {
  const { t, formatDate } = useTranslation();
  const [now] = useState(() => Date.now());

  // The tool shown in place of the shelf: { id, chapterIdx } or null.
  const [ownTool, setTool] = useState(() => (TOOLS[initial?.section]
    ? { id: initial.section, chapterIdx: initial.chapterIdx ?? null }
    : null));
  const tool = ownTool && can[TOOLS[ownTool.id].needs] ? ownTool : null;

  // Documents: owned here, so files dropped on a chapter can upload before the
  // library is on screen. useDocs loads nothing when documents are unavailable.
  const lib = useDocs(user);
  const [docFocus, setDocFocus] = useState(() => (initial?.chapterIdx != null
    ? { subjectId: String(subjectId), chapterIdx: initial.chapterIdx }
    : null));
  const pendingFiles = useRef(initial?.files?.length && initial.chapterIdx != null
    ? { chapterIdx: initial.chapterIdx, files: initial.files }
    : null);

  const { loading: docsLoading, usage: docsUsage, upload: uploadDocs } = lib;
  const docsReady = can.docs && !docsLoading;

  // Files that arrived before the storage use was known.
  useEffect(() => {
    if (!pendingFiles.current || !docsReady) return;
    const { chapterIdx, files } = pendingFiles.current;
    pendingFiles.current = null;
    if (docsUsage?.storageFull) return;
    uploadDocs(files, { subjectId: String(subjectId), chapterIdx });
  }, [docsReady, docsUsage, uploadDocs, subjectId]);

  // Handwritten notebooks (accounts that have them): read once.
  const withNotebooks = canUseNotebooks(user);
  const [notebooks, setNotebooks] = useState(null);
  useEffect(() => {
    if (!withNotebooks || !user?.uid) return undefined;
    let alive = true;
    listNotebooks(user.uid)
      .then(list => { if (alive) setNotebooks(list || []); })
      .catch(() => { if (alive) setNotebooks([]); });
    return () => { alive = false; };
  }, [withNotebooks, user?.uid]);

  // Highlights & notes in the documents, counted by chapter; read again each
  // time the shelf comes back on screen.
  const [highlightCounts, setHighlightCounts] = useState({});
  const countsWanted = docsReady && !tool;
  useEffect(() => {
    if (!countsWanted) return undefined;
    let alive = true;
    annotationSummary(user)
      .then(({ counts }) => {
        if (!alive) return;
        const map = {};
        (counts || []).forEach(c => { map[`${c.subjectId}_${c.chapterIdx}`] = c.count; });
        setHighlightCounts(map);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [countsWanted, user]);

  // ── Between the shelf and the tools ──
  // { index, seq }: a chapter to open on the shelf (at first, the one asked for by `initial`).
  const [bookRequest, setBookRequest] = useState(() => (initial?.section === 'chapter' && initial.chapterIdx != null
    ? { index: initial.chapterIdx, seq: 0 } : null));
  function openTool(id, chapterIdx = null) {
    if (id === 'docs') setDocFocus(chapterIdx != null ? { subjectId: String(subjectId), chapterIdx } : null);
    setTool({ id, chapterIdx });
    window.scrollTo({ top: 0 });
  }
  /** Back to the shelf, with the notebook the tool was opened from open again. */
  function backToShelf() {
    const from = tool?.chapterIdx;
    setTool(null);
    if (from != null) setBookRequest(r => ({ index: from, seq: (r?.seq || 0) + 1 }));
  }

  const subjects = main?.subjects || [];
  const subject = subjects.find(s => String(s.id) === String(subjectId));

  if (!subject) {
    return (
      <div className={styles.root}>
        <button type="button" className={styles.back} onClick={onBack}>
          <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {t('cours.backToSubjects')}
        </button>
        <EmptyState icon={SearchX} title={t('cours.subjectGone')}
          action={<Button onClick={onBack}>{t('cours.backToSubjects')}</Button>} />
      </div>
    );
  }

  const statuses = chapterStatuses(subject);
  const done = statuses.filter(s => s === 'done').length;
  const wip = statuses.filter(s => s === 'wip').length;
  const share = n => (statuses.length ? `${(n / statuses.length) * 100}%` : '0%');
  const pct = statuses.length ? Math.round(done / statuses.length * 100) : 0;
  const cards = cardsBySubject(main?.flashcards)[String(subject.id)] || 0;
  const due = can.reviews
    ? pendingReviews([subject], main?.srData, i => t('repetition.chapterFull', { count: i + 1 }), now).items.filter(i => i.due).length
    : 0;
  const docCount = can.docs ? lib.docs.filter(d => String(d.subjectId) === String(subject.id)).length : 0;
  const days = daysToDate(subject.date, now);
  const examLine = days == null
    ? t('cours.noExamDate')
    : days < 0
      ? t('cours.examPast', { date: formatDate(localDayStart(subject.date), { day: 'numeric', month: 'long' }) })
      : t('cours.examOn', { date: formatDate(localDayStart(subject.date), { weekday: 'long', day: 'numeric', month: 'long' }) });
  const countdown = days == null || days < 0 ? null
    : days === 0 ? t('exams.countdownToday') : t('exams.countdown', { count: days });
  const pseudo = main?.profile?.pseudo || user?.displayName || user?.email?.split('@')[0] || '';

  const chapterName = i => subject.chapters?.[i]?.name || t('syntheses.chapterFull', { count: i + 1 });
  const toolMeta = tool && TOOLS[tool.id];
  const ToolIcon = toolMeta?.icon;

  return (
    <div className={styles.root} style={{ '--c': subject.color || 'var(--accent)' }}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {t('cours.backToSubjects')}
      </button>

      <header className={styles.head}>
        <div className={styles.headMain}>
          <h2 className={styles.name}>{subject.name}</h2>
          <p className={styles.exam}>
            <CalendarDays size={14} strokeWidth={2.3} aria-hidden="true" />
            <span>{examLine}</span>
            {countdown && <span className={styles.countdown} data-urgency={examUrgency(days)}>{countdown}</span>}
          </p>
          {statuses.length > 0 && (
            <div className={styles.progress}>
              <div className={styles.bar} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
                aria-label={t('cours.chaptersDone', { done, count: statuses.length })}>
                <motion.span data-status="done" initial={{ width: 0 }} animate={{ width: share(done) }} transition={{ duration: .6, ease: 'easeOut' }} />
                <motion.span data-status="wip" initial={{ width: 0 }} animate={{ width: share(wip) }} transition={{ duration: .6, ease: 'easeOut' }} />
              </div>
              <span className={styles.barText}>
                {t('cours.chaptersDone', { done, count: statuses.length })}
                {wip > 0 && <> · {t('syntheses.wipCount', { count: wip })}</>}
              </span>
            </div>
          )}
          {(cards > 0 || docCount > 0 || due > 0) && (
            <p className={styles.holds}>
              {cards > 0 && <span><Layers size={13} strokeWidth={2.3} aria-hidden="true" /> {t('cours.cards', { count: cards })}</span>}
              {docCount > 0 && <span><FolderOpen size={13} strokeWidth={2.3} aria-hidden="true" /> {t('cours.docsCount', { count: docCount })}</span>}
              {due > 0 && (
                <span data-tone="due"><Repeat size={13} strokeWidth={2.4} aria-hidden="true" /> {t('cours.reviewsDue', { count: due })}</span>
              )}
            </p>
          )}
        </div>
        {onManageSubjects && (
          <Button size="sm" icon={Pencil} onClick={onManageSubjects}>{t('cours.editSubject')}</Button>
        )}
      </header>

      {tool ? (
        <section className={styles.tool} aria-labelledby="subject-tool-title">
          <div className={styles.toolBar}>
            <button type="button" className={styles.toolBack} onClick={backToShelf}>
              <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" />
              {tool.chapterIdx != null
                ? t('cours.backToChapter', { name: chapterName(tool.chapterIdx) })
                : t('cours.backToShelf')}
            </button>
            <h3 id="subject-tool-title" className={styles.toolTitle}>
              <ToolIcon size={17} strokeWidth={2.3} aria-hidden="true" />
              {t(toolMeta.labelKey)}
            </h3>
          </div>
          <Suspense fallback={<p className={styles.loading}>{t('common.loading')}</p>}>
            {tool.id === 'docs' && (
              <DocLibrary user={user} subjects={subjects} pseudo={pseudo} profile={main?.profile || null} lib={lib}
                focus={docFocus} onFocusChange={setDocFocus} scopeSubjectId={subject.id} />
            )}
            {tool.id === 'flashcards' && (
              <PageFlashcards key={`${subject.id}:${tool.chapterIdx ?? ''}`} user={user} subjectId={subject.id}
                initialChapter={tool.chapterIdx} onNavigate={onNavigate} />
            )}
            {tool.id === 'reviews' && (
              <PageRepetition user={user} subjectId={subject.id} onNavigate={onNavigate} />
            )}
          </Suspense>
        </section>
      ) : (
        <ChapterShelf key={bookRequest?.seq || 0} user={user} subject={subject} main={main} lib={lib} can={can}
          notebooks={withNotebooks ? notebooks : null} highlightCounts={highlightCounts}
          initialOpen={bookRequest?.index ?? null}
          onOpenDeck={i => openTool('flashcards', i)}
          onOpenDocs={i => openTool('docs', i)}
          onOpenReviews={i => openTool('reviews', i)}
          onNavigate={onNavigate} />
      )}
    </div>
  );
}
