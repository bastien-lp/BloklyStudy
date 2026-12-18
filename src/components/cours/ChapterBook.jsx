/**
 * ChapterBook — one chapter, opened like a notebook: everything about it on
 * a double page.
 * --------------------------------------------------------------------------
 * Opening, in three beats: the chapter's cover flies from the shelf to the
 * middle of the screen (a shared layout animation, `coverId`); it swings
 * open on the wire binding (its inside face showing as it turns, the right
 * page coming out of its shadow); once it lies open, the left page — which
 * was not there before, under the cover's inside — shows its writing.
 * Closing plays it backwards — the writing goes, the left page with it, the
 * cover swings shut — then the notebook flies back to its place on the
 * shelf. With reduced motion the notebook simply appears.
 *
 * The headings of the right page (Notes, Documents, Flashcards) and
 * "Revisions" are links, marked "Open ↗": they open the full tool (the
 * notebooks tab, or the chapter's highlights where there are no notebooks;
 * the documents, the deck, the spaced reviews — onOpenX).
 *
 * Left page, the chapter's sheet:
 *   - its name (renamed in place), the status of its synthesis (to do / in
 *     progress / done) and how well it is mastered (1–5 stars);
 *   - its revisions: put it in the J+1 / J+7 / J+30 cycle (or see where it
 *     stands in it), and the manual "revised n times" counter (+ / −);
 *   - its note.
 * Right page, what it holds:
 *   - the notes: the handwritten notebooks linked to it (accounts that have
 *     notebooks) and the highlights & notes made in its documents;
 *   - its documents (drop or add files, open them);
 *   - its flashcards and QCM (a peek, clicking the card opens the review).
 *
 * Every write goes through lib/chapterActions (or setChapterConfidence) in
 * the shapes the other pages use; nothing new is stored. The page reads
 * `main` live (from PageCours), so what changes here shows at once.
 *
 * Rendered in a portal (the page wrapper animates a transform).
 *
 * Props: { user, subject, index, main, lib, can, notebooks|null, mcqItems?, coverId,
 *          onClose(), onOpenDeck(i), onOpenMcq?(i), onOpenDocs(i), onOpenReviews(i), onNavigate(tab) }
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  X, Pencil, Check, Circle, PenLine, CircleCheck, Star, Repeat, CalendarPlus, Minus, Plus, StickyNote,
  NotebookPen, Highlighter, FolderOpen, Layers, ListChecks, Upload, ArrowRight, ArrowUpRight, Trophy,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import ConfidenceStars from '../ConfidenceStars';
import GoalNumberInput from '../GoalNumberInput';
import DocCover from '../docs/DocCover';
import DocViewer from '../docs/DocViewer';
import ChapterNotesModal from '../docs/ChapterNotesModal';
import { HIGHLIGHT_SWATCH } from '../docs/docVisuals';
import ChapterCover from './ChapterCover';
import { SpiralBinding } from './Spiral';
import NotebookThumb from './NotebookThumb';
import ChapterPracticeModal from './ChapterPracticeModal';
import { DOC_ACCEPT, listChapterAnnotations } from '../../lib/docs';
import { chapterRating } from '../../lib/confidence';
import { setChapterConfidence, setNotebooksIntent, setNotebookPageIntent } from '../../lib/notebookLinks';
import {
  updateChapter, scheduleChapterReview, bumpChapterCount, setChapterGoalCount, saveChapterFlashcardResults,
} from '../../lib/chapterActions';
import { saveMcqSet } from '../../lib/mcq';
import { enterFullscreen, exitFullscreen } from '../../lib/fullscreen';
import { newChapterEase } from '../../lib/srRhythm';
import { SR_INTERVALS, isMastered } from '../../data/repetition';
import { chapterCountFor, chapterGoalFor } from '../../data/revTracker';
import { pendingReviews } from '../../lib/reviewDays';
import { reportSaveError } from '../../lib/notify';
import { useMediaQuery } from '../../lib/useMediaQuery';
import styles from './ChapterBook.module.css';

const STATUSES = [
  { v: 'todo', Icon: Circle, labelKey: 'syntheses.statusTodo' },
  { v: 'wip', Icon: PenLine, labelKey: 'syntheses.statusWip' },
  { v: 'done', Icon: CircleCheck, labelKey: 'syntheses.statusDone' },
];

/** How long the cover takes to reach the middle, then to swing open (s). */
const ZOOM_S = 0.46;
const FLIP_S = 0.72;
/** The swing: slow to lift, quick through the middle, settling softly. */
const FLIP_EASE = [.62, .04, .22, 1];

const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
/** An interval in days under an ease, as the schedule counts it. */
const scaledDays = (interval, ease) => Math.max(1, Math.round(interval * (ease ?? 1)));

/**
 * A heading inside a page: an icon in the subject's colour and a small title.
 * With `onOpen` it is a link to the full tool, marked "Open ↗" so it reads
 * as one; `openLabel` says where it leads.
 */
function BlockTitle({ icon: Icon, children, aside = null, onOpen = null, openLabel = '' }) {
  const { t } = useTranslation();
  return (
    <div className={styles.blockHead}>
      <h3 className={styles.blockTitle}>
        {onOpen ? (
          <button type="button" className={styles.blockLink} onClick={onOpen} aria-label={openLabel} title={openLabel}>
            <Icon size={15} strokeWidth={2.3} aria-hidden="true" />
            <span>{children}</span>
            <span className={styles.blockGo} aria-hidden="true">
              {t('cours.open')} <ArrowUpRight size={12} strokeWidth={2.8} />
            </span>
          </button>
        ) : (
          <><Icon size={15} strokeWidth={2.3} aria-hidden="true" /> {children}</>
        )}
      </h3>
      {aside}
    </div>
  );
}

export default function ChapterBook({
  user, subject, index, main, lib, can, notebooks, mcqItems = [], coverId,
  onClose, onOpenDeck, onOpenMcq, onOpenDocs, onOpenReviews, onNavigate,
}) {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const stacked = useMediaQuery('(max-width: 899px)'); // a phone: the pages one under the other
  const [opened, setOpened] = useState(false);  // the cover has reached the middle: it swings open
  const [landed, setLanded] = useState(reduce);  // the cover lies open: the left page's writing shows
  const [closing, setClosing] = useState(false); // the writing goes, the cover swings shut
  const [now] = useState(() => Date.now());
  const closeRef = useRef(null);
  const fileRef = useRef(null);

  const fallbackName = i => t('syntheses.chapterFull', { count: i + 1 });
  const chapter = Array.isArray(subject.chapters)
    ? subject.chapters[index] || {}
    : { name: fallbackName(index), status: index < (Number(subject.chapsDone) || 0) ? 'done' : 'todo', note: '' };
  const name = chapter.name || fallbackName(index);
  const status = ['todo', 'wip', 'done'].includes(chapter.status) ? chapter.status : 'todo';
  const color = subject.color || '#4A90D9';
  const key = `${subject.id}_${index}`;

  // ── Opening and closing ──
  useEffect(() => {
    const id = setTimeout(() => setOpened(true), reduce ? 0 : ZOOM_S * 1000);
    return () => clearTimeout(id);
  }, [reduce]);
  useEffect(() => { closeRef.current?.focus({ preventScroll: true }); }, []);

  function close() {
    if (reduce || !opened) { onClose(); return; }
    setClosing(true);
  }
  /** The cover's swing ended: open, the writing shows; shut, back to the shelf. */
  function onSwingEnd() {
    if (closing) onClose();
    else if (opened) setLanded(true);
  }
  // Escape closes (the viewers opened from here handle their own first).
  const [viewer, setViewer] = useState(null);     // { docs, index } shown in DocViewer
  const [notesOpen, setNotesOpen] = useState(false);
  const [practice, setPractice] = useState(null); // { mode: 'cards'|'mcq', items }
  useEffect(() => {
    if (viewer || notesOpen || practice) return undefined;
    const onKey = e => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Writes ──
  const save = (promise, what) => promise.catch(e => reportSaveError(e, `Chapter book — ${what}`));
  const setStatus = v => save(updateChapter(user.uid, subject.id, index, { status: v }, fallbackName), 'status');
  const rate = v => save(setChapterConfidence(user.uid, subject.id, index, v), 'confidence');
  const schedule = () => save(scheduleChapterReview(user.uid, subject.id, index, newChapterEase(user.uid)), 'schedule review');
  const bump = delta => save(bumpChapterCount(user.uid, subject.id, index, delta), 'revision counter');
  const setGoal = target => save(setChapterGoalCount(user.uid, subject.id, index, target), 'revision goal');

  // Name, edited in place.
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(name);
  function saveName() {
    const next = draftName.trim();
    setEditingName(false);
    if (next && next !== name) save(updateChapter(user.uid, subject.id, index, { name: next }, fallbackName), 'name');
    else setDraftName(name);
  }

  // The note: follows remote changes, never overwrites what is being typed.
  const [note, setNote] = useState(chapter.note || '');
  const [typing, setTyping] = useState(false);
  const [seenNote, setSeenNote] = useState(chapter.note);
  if (chapter.note !== seenNote) {
    setSeenNote(chapter.note);
    if (!typing) setNote(chapter.note || '');
  }
  function saveNote() {
    setTyping(false);
    if (note !== (chapter.note || '')) save(updateChapter(user.uid, subject.id, index, { note }, fallbackName), 'note');
  }

  // ── Spaced reviews and the counter ──
  const sr = main?.srData?.[key];
  const mastered = sr ? isMastered(sr) : false;
  const journey = sr && !mastered
    ? pendingReviews([subject], main.srData, fallbackName, now).items.find(i => i.ci === index)
    : null;
  const revCount = chapterCountFor(main?.revCounts, subject.id, index);
  const revGoal = chapterGoalFor(main?.revCounts, subject.id, index);
  const whenText = journey && (journey.due
    ? (journey.dayDiff < 0 ? t('repetition.whenLate') : t('repetition.whenToday'))
    : journey.dayDiff <= 0 ? t('repetition.whenToday') : t('repetition.inDays', { count: journey.dayDiff }));

  // ── Notes: notebooks and highlights ──
  const myNotebooks = (notebooks || []).filter(nb => !nb.trashedAt
    && String(nb.subjectId) === String(subject.id) && nb.chapterIdx === index);
  const [highlights, setHighlights] = useState(null); // null while loading
  useEffect(() => {
    if (!can.docs || notesOpen || viewer) return undefined;
    let alive = true;
    listChapterAnnotations(user, subject.id, index)
      .then(data => { if (alive) setHighlights(data.annotations || []); })
      .catch(() => { if (alive) setHighlights([]); });
    return () => { alive = false; };
  }, [can.docs, user, subject.id, index, notesOpen, viewer]);

  function openNotebook(nb) {
    setNotebookPageIntent(nb.id, nb.pages?.[0]?.id);
    onNavigate('notebooks');
  }
  function newNotebook() {
    setNotebooksIntent(subject.id, index);
    onNavigate('notebooks');
  }
  // "Notes" opens the notebooks tab on this chapter; without notebooks, the
  // chapter's highlights.
  const openNotes = notebooks ? newNotebook : can.docs ? () => setNotesOpen(true) : null;

  // ── Documents ──
  const docs = can.docs ? lib.docs.filter(d => String(d.subjectId) === String(subject.id) && d.chapterIdx === index) : [];
  const storageFull = Boolean(lib.usage?.storageFull);
  const uploading = lib.queue.filter(q => q.status === 'uploading');
  const [fileOver, setFileOver] = useState(false);
  function upload(files) {
    if (!files?.length || storageFull) return;
    lib.upload(files, { subjectId: String(subject.id), chapterIdx: index });
  }
  const dropProps = can.docs ? {
    onDragOver: e => { if (hasFiles(e)) { e.preventDefault(); setFileOver(true); } },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setFileOver(false); },
    onDrop: e => { if (!hasFiles(e)) return; e.preventDefault(); setFileOver(false); upload(e.dataTransfer.files); },
  } : {};

  // ── Flashcards & QCM ──
  const cards = Array.isArray(main?.flashcards?.[key]) ? main.flashcards[key] : [];
  const cardsMastered = cards.filter(c => c.ok === true).length;
  const mcqMastered = mcqItems.filter(c => c.ok === true).length;

  function startPractice(mode) {
    const source = mode === 'mcq' ? mcqItems : cards;
    if (!source.length) return;
    enterFullscreen({ landscape: false });
    setPractice({
      mode,
      items: mode === 'cards' ? [...source].sort(() => Math.random() - 0.5) : source,
    });
  }

  function closePractice() {
    setPractice(null);
    exitFullscreen();
  }

  function finishPractice(results) {
    const mode = practice?.mode;
    closePractice();
    if (!mode || !results?.length) return;
    if (mode === 'cards') {
      save(saveChapterFlashcardResults(user.uid, subject.id, index, results), 'flashcards practice');
    } else {
      const next = mcqItems.map(it => {
        const r = results.find(x => x.q === it.q);
        return r ? { ...it, ok: r.ok } : it;
      });
      save(saveMcqSet(user.uid, key, next), 'mcq practice');
    }
    if (results.some(r => r.ok === false) && !sr) schedule();
  }

  const open = opened && !closing;
  const titleId = `chapter-book-${key}`;

  return createPortal(
    <motion.div className={styles.backdrop} role="dialog" aria-modal="true" aria-labelledby={titleId}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: .2 } }} transition={{ duration: .25 }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className={styles.book} style={{ '--c': color }}>
        {/* First in the book: on a phone, where the pages scroll, it stays pinned on top. */}
        <button ref={closeRef} type="button" className={styles.close} onClick={close} aria-label={t('cours.bookClose')}>
          <X size={18} strokeWidth={2.4} aria-hidden="true" />
        </button>

        {/* ── Left page: the chapter's sheet ── */}
        {/* Only there once the cover lies open on it (its inside hides the
            switch), and gone as soon as the cover is back over it to close:
            no bare page ever shows beside the closed cover. On a phone, where
            the cover swings off screen, it fades in instead. */}
        <motion.section className={`${styles.page} ${styles.left}`}
          initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: landed && !closing ? 1 : 0 }}
          exit={{ opacity: 0, transition: { duration: .14 } }}
          transition={closing ? { duration: 0, delay: .11 } : { duration: stacked ? .25 : 0 }}>
          <motion.div className={styles.writing} initial={false}
            animate={{ opacity: landed && !closing ? 1 : 0, y: landed && !closing ? 0 : 6 }}
            transition={{ duration: closing ? .14 : .32, ease: 'easeOut' }}>
          <p className={styles.kicker}>
            <span className={styles.kickerDot} aria-hidden="true" />
            {subject.name} · {t('cours.chapterNumber', { count: index + 1 })}
          </p>
          {editingName ? (
            <div className={styles.rename}>
              <input value={draftName} onChange={e => setDraftName(e.target.value)} autoFocus
                onKeyDown={e => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') { e.stopPropagation(); setEditingName(false); setDraftName(name); } }}
                onBlur={saveName} aria-label={t('cours.rename')} />
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={saveName} aria-label={t('common.save')}>
                <Check size={16} strokeWidth={2.6} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <h2 id={titleId} className={styles.title}>
              {name}
              <button type="button" className={styles.iconBtn} onClick={() => { setDraftName(name); setEditingName(true); }}
                aria-label={t('cours.rename')} title={t('cours.rename')}>
                <Pencil size={14} strokeWidth={2.3} aria-hidden="true" />
              </button>
            </h2>
          )}

          <div className={styles.block}>
            <BlockTitle icon={PenLine}>{t('cours.synthesisTitle')}</BlockTitle>
            <div role="radiogroup" aria-label={t('cours.synthesisTitle')} className={styles.status}>
              {STATUSES.map(s => (
                <button key={s.v} type="button" role="radio" aria-checked={status === s.v} data-status={s.v}
                  onClick={() => status !== s.v && setStatus(s.v)}>
                  <s.Icon size={15} strokeWidth={2.4} aria-hidden="true" /> {t(s.labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.block}>
            <BlockTitle icon={Star}>{t('cours.masteryTitle')}</BlockTitle>
            <div className={styles.mastery}>
              <ConfidenceStars value={chapterRating(subject, index)} color={color} onChange={rate} size={26}
                label={t('syntheses.confidenceOf', { name })} showLevel />
              {!chapterRating(subject, index) && <span className={styles.hint}>{t('cours.masteryHint')}</span>}
            </div>
          </div>

          <div className={styles.block}>
            <BlockTitle icon={Repeat} onOpen={can.reviews ? () => onOpenReviews(index) : null}
              openLabel={t('cours.openReviews')}>{t('cours.reviewsTitle')}</BlockTitle>
            <div className={styles.reviews}>
              {can.reviews && (
                <div className={styles.srCard} data-due={journey?.due ? '' : undefined}>
                  <span className={styles.srLabel}>{t('cours.srTitle')}</span>
                  {!sr ? (
                    <>
                      <span className={styles.hint}>{t('cours.srAddHint')}</span>
                      <button type="button" className={styles.primary} onClick={schedule}>
                        <CalendarPlus size={15} strokeWidth={2.4} aria-hidden="true" /> {t('cours.srAdd')}
                      </button>
                    </>
                  ) : mastered ? (
                    <span className={styles.srState}><Trophy size={15} strokeWidth={2.4} aria-hidden="true" /> {t('cours.srMastered')}</span>
                  ) : journey ? (
                    <>
                      <ol className={styles.stations} aria-label={t('cours.srTitle')}>
                        {SR_INTERVALS.map((d, i) => (
                          <li key={d} data-reached={i < journey.ni ? '' : undefined} data-next={i === journey.ni ? '' : undefined}>
                            <span className={styles.station} aria-hidden="true" />
                            {t('repetition.dayPlus', { count: scaledDays(d, journey.ease) })}
                          </li>
                        ))}
                      </ol>
                      <span className={styles.srState}>{journey.due ? t('cours.srDueNow') : t('cours.srNext', { when: whenText })}</span>
                      {journey.due && (
                        <button type="button" className={styles.primary} onClick={() => onOpenReviews(index)}>
                          {t('cours.srReview')} <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              )}
              <div className={styles.counter}>
                <span className={styles.srLabel}>{t('cours.counterTitle')}</span>
                <span className={styles.counterValue}>
                  <strong>{revCount}</strong>
                  <span className={styles.counterSlash} aria-hidden="true">/</span>
                  <GoalNumberInput
                    value={revGoal}
                    onChange={setGoal}
                    className={styles.goalInput}
                    label={t('revTracker.chapterGoalLabel', { name, count: revGoal })}
                    title={t('revTracker.chapterGoalTitle', { count: revGoal })}
                  />
                  <span>{t('cours.counterTimes', { count: revCount })}</span>
                </span>
                <span className={styles.counterBtns}>
                  <button type="button" onClick={() => bump(-1)} disabled={revCount === 0} aria-label={t('cours.counterRemove')}>
                    <Minus size={16} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                  <button type="button" data-plus="" onClick={() => bump(1)} aria-label={t('cours.counterAdd')}>
                    <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                </span>
              </div>
            </div>
          </div>

          <div className={styles.block}>
            <BlockTitle icon={StickyNote}>{t('cours.noteTitle')}</BlockTitle>
            <textarea className={styles.note} value={note} rows={4} placeholder={t('cours.notePlaceholder')}
              onChange={e => { setTyping(true); setNote(e.target.value); }} onBlur={saveNote}
              aria-label={t('cours.noteTitle')} />
          </div>
          </motion.div>
        </motion.section>

        {/* ── Right page: what the chapter holds ── */}
        <motion.section className={`${styles.page} ${styles.right}`} data-over={fileOver ? '' : undefined} {...dropProps}
          initial={{ opacity: 0 }} animate={{ opacity: opened ? 1 : 0 }} exit={{ opacity: 0, transition: { duration: .14 } }}
          transition={{ duration: 0 }}>
          {/* The cover's shadow on this page, fading as it lifts away */}
          <motion.span className={styles.shade} aria-hidden="true" initial={false}
            animate={{ opacity: open ? 0 : .5 }} transition={{ duration: FLIP_S * .8, ease: 'easeOut' }} />

          {(notebooks || can.docs) && (
            <div className={styles.block} data-first="">
              <BlockTitle icon={NotebookPen} onOpen={openNotes}
                openLabel={notebooks ? t('cours.openNotebooks') : t('cours.openHighlights')}>{t('cours.notesTitle')}</BlockTitle>
              {notebooks && (
                <div className={styles.sub}>
                  <span className={styles.subTitle}>{t('cours.notebooksTitle')}</span>
                  <div className={styles.thumbs}>
                    {myNotebooks.map(nb => <NotebookThumb key={nb.id} nb={nb} onOpen={openNotebook} />)}
                    <button type="button" className={styles.newThumb} onClick={newNotebook}>
                      <span aria-hidden="true"><Plus size={18} strokeWidth={2.4} /></span>
                      {t('cours.notebookNew')}
                    </button>
                  </div>
                </div>
              )}
              {can.docs && (
                <div className={styles.sub}>
                  <span className={styles.subTitle}>
                    <Highlighter size={13} strokeWidth={2.3} aria-hidden="true" /> {t('cours.highlightsTitle')}
                    {highlights?.length > 0 && (
                      <button type="button" className={styles.link} onClick={() => setNotesOpen(true)}>
                        {t('cours.highlightsAll', { count: highlights.length })}
                      </button>
                    )}
                  </span>
                  {highlights === null ? (
                    <span className={styles.hint}>{t('common.loading')}</span>
                  ) : highlights.length === 0 ? (
                    <span className={styles.hint}>{t('cours.highlightsEmpty')}</span>
                  ) : (
                    <ul className={styles.quotes}>
                      {highlights.slice(0, 3).map(a => (
                        <li key={a.id}>
                          <button type="button" style={{ '--hl': HIGHLIGHT_SWATCH[a.color] || HIGHLIGHT_SWATCH.yellow }}
                            onClick={() => setViewer({ docs: [a.doc], index: 0, page: a.page })}>
                            <span className={styles.quote}>« {a.quote} »</span>
                            {a.note && <span className={styles.quoteNote}>{a.note}</span>}
                            <span className={styles.quoteFrom}>{a.doc?.name} · {t('notes.page', { page: a.page })}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {can.docs && (
            <div className={styles.block}>
              <BlockTitle icon={FolderOpen} aside={(
                <span className={styles.actions}>
                  {!storageFull && (
                    <button type="button" className={styles.small} onClick={() => fileRef.current?.click()}>
                      <Upload size={13} strokeWidth={2.4} aria-hidden="true" /> {t('cours.docsAdd')}
                    </button>
                  )}
                </span>
              )} onOpen={() => onOpenDocs(index)} openLabel={t('cours.openDocs')}>{t('cours.docsTitle')}</BlockTitle>
              <input ref={fileRef} type="file" multiple accept={DOC_ACCEPT} hidden
                onChange={e => { upload(e.target.files); e.target.value = ''; }} />
              {storageFull && <span className={styles.hint}>{t('docs.storageFullGlobal')}</span>}
              {docs.length > 0 ? (
                <ul className={styles.docs}>
                  {docs.slice(0, 6).map((d, i) => (
                    <li key={d.id}>
                      <button type="button" onClick={() => setViewer({ docs, index: i })} title={d.name}>
                        <DocCover user={user} doc={d} height={78} radius={10} />
                        <span>{d.name}</span>
                      </button>
                    </li>
                  ))}
                  {docs.length > 6 && (
                    <li>
                      <button type="button" className={styles.more} onClick={() => onOpenDocs(index)}>
                        {t('cours.docsMore', { count: docs.length - 6 })}
                      </button>
                    </li>
                  )}
                </ul>
              ) : (
                <span className={styles.drop}>{t('cours.docsEmpty')}</span>
              )}
              {uploading.length > 0 && (
                <ul className={styles.queue} aria-live="polite">
                  {uploading.map(q => (
                    <li key={q.qid}>
                      <span>{q.name}</span>
                      <span className={styles.queueBar}><span style={{ width: `${Math.round((q.progress || 0) * 100)}%` }} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {(can.flashcards || can.mcq) && (
            <div className={`${styles.block} ${styles.practice}`}>
              {can.flashcards && (
                <div className={styles.practiceCol}>
                  <BlockTitle icon={Layers} onOpen={() => onOpenDeck(index)} openLabel={t('cours.openDeck')}>
                    {t('cours.flashTitle')}
                  </BlockTitle>
                  {cards.length > 0 ? (
                    <button type="button" className={styles.deckBtn} onClick={() => startPractice('cards')}
                      aria-label={`${t('cours.flashReview')} — ${t('cours.cards', { count: cards.length })}`}
                      title={t('cours.flashReview')}>
                      <span className={styles.fan} aria-hidden="true">
                        {cards.slice(0, 3).map((c, i) => (
                          <span key={i} className={styles.card} style={{ '--i': i }}>{c.q}</span>
                        ))}
                      </span>
                      <span className={styles.flashText}>
                        <strong>{t('cours.cards', { count: cards.length })}</strong>
                        <span className={styles.hint}>{t('cours.flashMastered', { count: cardsMastered })}</span>
                      </span>
                    </button>
                  ) : (
                    <div className={styles.flashEmpty}>
                      <span className={styles.hint}>{t('cours.flashEmpty')}</span>
                      <button type="button" className={styles.small} onClick={() => onOpenDeck(index)}>
                        <Plus size={13} strokeWidth={2.4} aria-hidden="true" /> {t('cours.flashCreate')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {can.mcq && (
                <div className={styles.practiceCol}>
                  <BlockTitle icon={ListChecks} onOpen={() => onOpenMcq?.(index)} openLabel={t('cours.openMcq')}>
                    {t('mcq.modeMcq')}
                  </BlockTitle>
                  {mcqItems.length > 0 ? (
                    <button type="button" className={styles.deckBtn} onClick={() => startPractice('mcq')}
                      aria-label={`${t('mcq.practice')} — ${t('mcq.count', { count: mcqItems.length })}`}
                      title={t('mcq.practice')}>
                      <span className={styles.mcqStack} aria-hidden="true">
                        {mcqItems.length > 1 && <span className={styles.mcqBack} />}
                        <span className={styles.mcqCard}>
                          <span className={styles.mcqQ}>{mcqItems[0].q}</span>
                          <span className={styles.mcqOpts}>
                            {['A', 'B', 'C'].map(letter => (
                              <span key={letter} className={styles.mcqOpt}>
                                <span className={styles.mcqDot}>{letter}</span>
                                <span className={styles.mcqBar} />
                              </span>
                            ))}
                          </span>
                        </span>
                      </span>
                      <span className={styles.flashText}>
                        <strong>{t('mcq.count', { count: mcqItems.length })}</strong>
                        <span className={styles.hint}>{t('cours.flashMastered', { count: mcqMastered })}</span>
                      </span>
                    </button>
                  ) : (
                    <div className={styles.flashEmpty}>
                      <span className={styles.hint}>{t('cours.mcqEmpty')}</span>
                      <button type="button" className={styles.small} onClick={() => onOpenMcq?.(index)}>
                        <Plus size={13} strokeWidth={2.4} aria-hidden="true" /> {t('cours.mcqCreate')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </motion.section>

        {/* The wire binding between the two pages */}
        <motion.span className={styles.spineWrap} aria-hidden="true"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: .14 } }}
          transition={{ duration: .25, delay: reduce ? 0 : ZOOM_S * .6 }}>
          <SpiralBinding className={styles.spine} />
        </motion.span>

        {/* The cover: flies in from the shelf, then swings open on the binding.
            Its inside face shows once it has turned past the middle. The hinge
            (originX 0) goes through motion: a CSS transform-origin would be
            overwritten by the layout animation, which defaults to the centre. */}
        <motion.div layoutId={coverId} className={styles.coverWrap} aria-hidden="true"
          style={{ originX: 0, originY: 0.5 }}
          initial={false}
          animate={{ rotateY: open ? -180 : 0 }}
          transition={{
            layout: { duration: ZOOM_S, ease: [.2, .8, .25, 1] },
            rotateY: { duration: FLIP_S, ease: FLIP_EASE, delay: closing ? .12 : 0 },
          }}
          onAnimationComplete={onSwingEnd}>
          <span className={styles.coverFront}>
            <ChapterCover color={color} status={status} number={index + 1} name={name} size="book" />
          </span>
          <motion.span className={styles.coverInside} initial={false}
            animate={{ opacity: landed && !closing ? 0 : 1 }} transition={{ duration: closing ? .1 : .3 }} />
        </motion.div>
      </div>

      <AnimatePresence>
        {viewer && (
          <DocViewer user={user} docs={viewer.docs} index={viewer.index} initialPage={viewer.page}
            onIndexChange={i => setViewer(v => ({ ...v, index: i, page: undefined }))} onClose={() => setViewer(null)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {notesOpen && <ChapterNotesModal user={user} subject={subject} chapterIdx={index} onClose={() => setNotesOpen(false)} />}
      </AnimatePresence>
      <AnimatePresence>
        {practice && (
          <ChapterPracticeModal
            mode={practice.mode}
            items={practice.items}
            chapterName={name}
            subjectColor={color}
            onDone={finishPractice}
            onClose={closePractice}
          />
        )}
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}
