/**
 * SubjectView — one subject of the Cours tab: its chapters on a shelf, and
 * the tools a chapter opens.
 * --------------------------------------------------------------------------
 * The header names the subject (its colour as the spine), says when the exam
 * is, how far the chapters are and what the subject holds (cards, documents,
 * reviews due); "Edit" opens the subject dialog (name, colour, exam date,
 * chapters). "Archive" puts a finished subject away (lib/subjectArchive),
 * after a short confirmation that says what leaves and what stays; an
 * archived subject says so in a banner, with "Restore". Its tools work as
 * usual. The arrows, the pills and the swipe go round the subjects in the
 * same state as this one: the active ones, or the archived ones.
 *
 * Below, the chapters stand on a shelf (cours/ChapterShelf); one opens as a
 * notebook (cours/ChapterBook) holding everything about it. There are no
 * sub-tabs any more: the headings of the notebook open the full tools, in
 * place of the shelf —
 *   - Documents  components/docs/DocLibrary, on that chapter
 *   - Flashcards pages/PageFlashcards, on that chapter's deck
 *   - QCM        pages/PageFlashcards, on that chapter's multiple-choice set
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
 *          can: { docs, flashcards, mcq, reviews }, onBack(), onSelectSubject?(id),
 *          onManageSubjects(), onNavigate(tab) }
 *   initial.section: 'docs' | 'flashcards' | 'mcq' | 'reviews' opens that tool first;
 *   'chapter' opens the book of chapter `initial.chapterIdx` on the shelf.
 */

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, FolderOpen, Layers, ListChecks, Repeat, Pencil, SearchX,
  Archive, ArchiveRestore,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useDocs } from '../../hooks/useDocs';
import ChapterShelf from './ChapterShelf';
import DocLibrary from '../docs/DocLibrary';
import { annotationSummary } from '../../lib/docs';
import { subscribeMcqSets } from '../../lib/mcq';
import { canUseNotebooks } from '../../lib/notebookLinks';
import { listNotebooks } from '../../lib/notebookStore';
import { pendingReviews } from '../../lib/reviewDays';
import { daysToDate } from '../../lib/workStats';
import { localDayStart } from '../../lib/dayKeys';
import { chapterStatuses, cardsBySubject, examUrgency } from '../../lib/coursFigures';
import { activeSubjects, archivedSubjects, blocksAhead, isArchived, setSubjectArchived } from '../../lib/subjectArchive';
import { reportSaveError } from '../../lib/notify';
import { Button, EmptyState } from '../ui';
import styles from './SubjectView.module.css';

// Loaded the first time they open.
const PageFlashcards = lazy(() => import('../../pages/PageFlashcards'));
const PageRepetition = lazy(() => import('../../pages/PageRepetition'));

/** The tools a chapter's notebook opens, and the feature each needs. */
const TOOLS = {
  docs: { icon: FolderOpen, labelKey: 'cours.docsTitle', needs: 'docs' },
  flashcards: { icon: Layers, labelKey: 'cours.flashTitle', needs: 'flashcards' },
  mcq: { icon: ListChecks, labelKey: 'mcq.modeMcq', needs: 'mcq' },
  reviews: { icon: Repeat, labelKey: 'cours.srTitle', needs: 'reviews' },
};

/**
 * Sliding from one subject to the next. The shelves beside the current one
 * stay mounted (hidden), so a swipe, an arrow or a pill only moves a track:
 * nothing is built or loaded while it glides. See the stage below.
 */
const GLIDE_MS = 340;
const GLIDE_EASE = 'cubic-bezier(.22, .8, .26, 1)';
/** Share of the width, or speed (px/ms), that carries a swipe to the next subject. */
const SWIPE_SHARE = 0.2;
const SWIPE_SPEED = 0.45;
/** The track's offset for a side (-1, 0, 1), the gap between two shelves included. */
const offsetFor = side => `translateX(calc(${side} * (100% + 28px)))`;

export default function SubjectView({
  user, main, subjectId, initial = null, can, onBack, onSelectSubject, onManageSubjects, onNavigate,
}) {
  const { t, formatDate } = useTranslation();
  const reduce = useReducedMotion();
  const [now] = useState(() => Date.now());
  const [bookOpen, setBookOpen] = useState(false);
  // Archiving: the confirmation is open, a write is on its way.
  const [archiveAsk, setArchiveAsk] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const activePillRef = useRef(null);
  // The glide: { dir, targetId } while the track moves to a neighbouring shelf;
  // a pill far away first places its shelf beside this one ({ id, dir }).
  const [glide, setGlide] = useState(null);
  const [jump, setJump] = useState(null);
  const stageRef = useRef(null);
  const trackRef = useRef(null);
  const gestureRef = useRef(null);
  const suppressClickRef = useRef(false);
  const wheelLockRef = useRef(0);
  const committedRef = useRef(false);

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

  // Multiple-choice sets (users/{uid}/data/mcq) shown inside each chapter book.
  const [mcqSets, setMcqSets] = useState({});
  useEffect(() => {
    if (!can.mcq || !user?.uid) return undefined;
    return subscribeMcqSets(user.uid, setMcqSets);
  }, [can.mcq, user?.uid]);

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

  // Every subject (lookups, documents); the ring the shelf goes round holds
  // the subjects in the same state as this one, active or archived.
  const allSubjects = main?.subjects || [];
  const subjectById = id => allSubjects.find(s => String(s.id) === String(id)) || null;
  const shown = subjectById(subjectId);
  const subjects = isArchived(shown) ? archivedSubjects(allSubjects) : activeSubjects(allSubjects);
  const currentIdx = subjects.findIndex(s => String(s.id) === String(subjectId));
  // While gliding, the header and the pills already show where the track goes.
  const current = currentIdx >= 0 ? subjects[currentIdx] : null;
  const subject = (glide && subjectById(glide.targetId)) || current;

  // The shelves mounted beside the current one: the previous and the next
  // subject (round the list), or the far subject a pill asked for. With two
  // subjects there is one neighbour, placed on the side the track goes.
  const count = subjects.length;
  const neighbours = [];
  if (currentIdx >= 0 && count > 1 && !tool) {
    const prev = jump?.dir < 0 ? subjectById(jump.id) : subjects[(currentIdx - 1 + count) % count];
    const next = jump?.dir > 0 ? subjectById(jump.id) : subjects[(currentIdx + 1) % count];
    if (next) neighbours.push({ subject: next, side: 1 });
    if (prev && String(prev.id) !== String(next?.id)) neighbours.push({ subject: prev, side: -1 });
    else if (prev && glide) neighbours[0].side = glide.dir;
  }
  const neighbourOn = side => neighbours.find(n => n.side === side) || (count === 2 ? neighbours[0] : null);

  useEffect(() => {
    activePillRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [subject?.id, reduce]);

  /** The track has arrived: the neighbour becomes the current shelf, in the same frame. */
  function commitGlide(target) {
    if (committedRef.current) return;
    committedRef.current = true;
    setGlide(null);
    setJump(null);
    setBookRequest(null);
    setDocFocus(null);
    onSelectSubject?.(target);
  }

  /** Glides the track one shelf to `dir` (1: next, -1: previous), to `targetId`. */
  function glideTo(targetId, dir) {
    if (!onSelectSubject || glide || String(targetId) === String(subjectId)) return;
    committedRef.current = false;
    if (reduce) { commitGlide(targetId); return; }
    setGlide({ dir, targetId });
  }

  // A glide ends on the track's transitionend; this timer is the safety net
  // (a hidden tab, an interrupted transition).
  useEffect(() => {
    if (!glide) return undefined;
    const timer = setTimeout(() => commitGlide(glide.targetId), GLIDE_MS + 160);
    return () => clearTimeout(timer);
  }, [glide]); // eslint-disable-line react-hooks/exhaustive-deps

  // A far subject: its shelf is placed beside this one first, then the track glides.
  useEffect(() => {
    if (!jump) return undefined;
    const frame = requestAnimationFrame(() => glideTo(jump.id, jump.dir));
    return () => cancelAnimationFrame(frame);
  }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  function stepSubject(delta) {
    const target = neighbourOn(delta > 0 ? 1 : -1);
    if (target) glideTo(target.subject.id, delta > 0 ? 1 : -1);
  }

  function pickSubject(id, idx) {
    if (glide || String(id) === String(subjectId)) return;
    const dir = idx > currentIdx ? 1 : -1;
    const beside = neighbourOn(dir);
    if (beside && String(beside.subject.id) === String(id)) glideTo(id, dir);
    else { committedRef.current = false; setJump({ id, dir }); }
  }

  // ── Swipe: the track follows the finger, then glides or springs back ──
  const canSwipe = count > 1 && !bookOpen && !tool && !glide && !jump;

  function showNeighbours(on, side = 0) {
    const stage = stageRef.current;
    if (!stage) return;
    if (on) stage.dataset.moving = '';
    else delete stage.dataset.moving;
    // With two subjects, the only neighbour goes where the finger reveals it.
    if (count === 2 && side) stage.querySelector('[data-side]')?.style.setProperty('--side', side);
  }

  function onSwipeStart(e) {
    if (!canSwipe) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Event time stamps, not the clock: these handlers never run during a render.
    gestureRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp, axis: null, dx: 0 };
  }

  function onSwipeMove(e) {
    const g = gestureRef.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { gestureRef.current = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.axis = 'x';
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
      showNeighbours(true, dx < 0 ? 1 : -1);
    }
    g.dx = dx;
    if (count === 2) showNeighbours(true, dx < 0 ? 1 : -1);
    const track = trackRef.current;
    if (track) track.style.transform = `translateX(${dx}px)`;
  }

  function onSwipeEnd(e) {
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g || g.id !== e.pointerId || g.axis !== 'x') return;
    const width = stageRef.current?.clientWidth || 1;
    const speed = g.dx / Math.max(1, e.timeStamp - g.t);
    const far = Math.abs(g.dx) > width * SWIPE_SHARE || (Math.abs(speed) > SWIPE_SPEED && Math.abs(g.dx) > 30);
    suppressClickRef.current = true;
    setTimeout(() => { suppressClickRef.current = false; }, 160);
    const dir = g.dx < 0 ? 1 : -1;
    const target = far ? neighbourOn(dir) : null;
    if (target) { glideTo(target.subject.id, dir); return; }
    // Not far enough: back to this shelf.
    const track = trackRef.current;
    if (!track) return;
    track.style.transition = `transform 260ms ${GLIDE_EASE}`;
    track.style.transform = offsetFor(0);
    const done = () => {
      track.style.transition = 'none';
      showNeighbours(false);
      if (count === 2) stageRef.current?.querySelector('[data-side]')?.style.setProperty('--side', 1);
    };
    track.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 320);
  }

  function onSwipeCancel() {
    if (gestureRef.current?.axis === 'x' && trackRef.current) {
      trackRef.current.style.transform = offsetFor(0);
      showNeighbours(false);
    }
    gestureRef.current = null;
  }

  function onShelfClickCapture(e) {
    if (!suppressClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClickRef.current = false;
  }

  function onShelfWheel(e) {
    if (!canSwipe) return;
    if (Math.abs(e.deltaX) > 42 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.6) {
      if (e.timeStamp - wheelLockRef.current < 600) return;
      wheelLockRef.current = e.timeStamp;
      stepSubject(e.deltaX > 0 ? 1 : -1);
    }
  }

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
  const archived = isArchived(subject);
  const sessionsAhead = archiveAsk ? blocksAhead(main?.blocks, subject.id).length : 0;

  /** Archives this subject (on) or restores it; the page stays on it either way. */
  async function setArchived(on) {
    setArchiveBusy(true);
    try {
      await setSubjectArchived(user.uid, subject.id, on);
      setArchiveAsk(false);
    } catch (e) { reportSaveError(e, on ? 'Cours — archive subject' : 'Cours — restore subject'); }
    setArchiveBusy(false);
  }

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
        <div className={styles.headActions}>
          {onManageSubjects && !archived && (
            <Button size="sm" icon={Pencil} onClick={onManageSubjects}>{t('cours.editSubject')}</Button>
          )}
          {!archived && (
            <Button size="sm" variant="ghost" icon={Archive} onClick={() => setArchiveAsk(v => !v)} aria-expanded={archiveAsk}>
              {t('subjectArchive.archive')}
            </Button>
          )}
        </div>
      </header>

      {/* Archive: what leaves, what stays, then the choice */}
      {archiveAsk && !archived && (
        <motion.div className={styles.archiveAsk} role="group" aria-labelledby="subject-archive-title"
          initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          <Archive size={18} strokeWidth={2.3} aria-hidden="true" className={styles.archiveIcon} />
          <div className={styles.archiveBody}>
            <strong id="subject-archive-title">{t('subjectArchive.confirmTitle', { name: subject.name })}</strong>
            <p>{t('subjectArchive.confirmText')}</p>
            {sessionsAhead > 0 && <p>{t('subjectArchive.confirmSessions', { count: sessionsAhead })}</p>}
            <div className={styles.archiveButtons}>
              <Button size="sm" variant="ghost" onClick={() => setArchiveAsk(false)} disabled={archiveBusy}>{t('common.cancel')}</Button>
              <Button size="sm" icon={Archive} onClick={() => setArchived(true)} disabled={archiveBusy}>{t('subjectArchive.archive')}</Button>
            </div>
          </div>
        </motion.div>
      )}

      {/* An archived subject says so, and can come back */}
      {archived && (
        <div className={styles.archivedBanner} role="status">
          <Archive size={16} strokeWidth={2.3} aria-hidden="true" />
          <span>{t('subjectArchive.banner', { date: formatDate(new Date(subject.archivedAt), { day: 'numeric', month: 'long', year: 'numeric' }) })}</span>
          <Button size="sm" icon={ArchiveRestore} onClick={() => setArchived(false)} disabled={archiveBusy}>{t('subjectArchive.restore')}</Button>
        </div>
      )}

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
              <DocLibrary user={user} subjects={allSubjects} pseudo={pseudo} profile={main?.profile || null} lib={lib}
                focus={docFocus} onFocusChange={setDocFocus} scopeSubjectId={subject.id} />
            )}
            {(tool.id === 'flashcards' || tool.id === 'mcq') && (
              <PageFlashcards key={`${subject.id}:${tool.chapterIdx ?? ''}:${tool.id}`} user={user} subjectId={subject.id}
                initialChapter={tool.chapterIdx} initialMode={tool.id === 'mcq' ? 'mcq' : 'cards'} onNavigate={onNavigate} />
            )}
            {tool.id === 'reviews' && (
              <PageRepetition user={user} subjectId={subject.id} onNavigate={onNavigate} />
            )}
          </Suspense>
        </section>
      ) : (
        <>
          {subjects.length > 0 && (
            <nav className={styles.subjectNav} aria-label={t('cours.subjectNavLabel')}>
              {subjects.length > 1 && (
                <button type="button" className={styles.navArrow}
                  onClick={() => stepSubject(-1)}
                  aria-label={t('cours.prevSubject')} title={t('cours.prevSubject')}>
                  <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
              <div className={styles.navPills}>
                {subjects.map((s, idx) => {
                  const active = String(s.id) === String(subject.id);
                  return (
                    <button key={s.id} type="button"
                      ref={active ? activePillRef : undefined}
                      className={styles.navPill}
                      data-active={active ? '' : undefined}
                      style={{ '--sc': s.color || 'var(--accent)' }}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => pickSubject(s.id, idx)}>
                      <span className={styles.navDot} aria-hidden="true" />
                      <span>{s.name}</span>
                    </button>
                  );
                })}
              </div>
              {subjects.length > 1 && (
                <button type="button" className={styles.navArrow}
                  onClick={() => stepSubject(1)}
                  aria-label={t('cours.nextSubject')} title={t('cours.nextSubject')}>
                  <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
            </nav>
          )}

          <div ref={stageRef} className={styles.shelfStage}
            data-moving={glide || jump ? '' : undefined}
            onPointerDown={onSwipeStart}
            onPointerMove={onSwipeMove}
            onPointerUp={onSwipeEnd}
            onPointerCancel={onSwipeCancel}
            onClickCapture={onShelfClickCapture}
            onWheel={onShelfWheel}>
            <div ref={trackRef} className={styles.track}
              style={{
                transform: offsetFor(glide ? -glide.dir : 0),
                transition: glide ? `transform ${GLIDE_MS}ms ${GLIDE_EASE}` : 'none',
              }}
              onTransitionEnd={e => { if (glide && e.target === e.currentTarget) commitGlide(glide.targetId); }}>
              {[...(current ? [{ subject: current, side: 0 }] : []), ...neighbours].map(({ subject: s, side }) => (
                <div key={s.id} className={styles.pane} data-side={side || undefined}
                  style={side ? { '--side': side } : undefined}
                  aria-hidden={side ? true : undefined} inert={side ? true : undefined}>
                  <ChapterShelf key={side ? `${s.id}:0` : `${s.id}:${bookRequest?.seq || 0}`}
                    user={user} subject={s} main={main} lib={lib} can={can}
                    notebooks={withNotebooks ? notebooks : null} highlightCounts={highlightCounts} mcqSets={mcqSets}
                    initialOpen={side ? null : bookRequest?.index ?? null}
                    onOpenDeck={i => openTool('flashcards', i)}
                    onOpenMcq={i => openTool('mcq', i)}
                    onOpenDocs={i => openTool('docs', i)}
                    onOpenReviews={i => openTool('reviews', i)}
                    onBookOpenChange={side ? undefined : setBookOpen}
                    onNavigate={onNavigate} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
