/**
 * PageRepetition — Spaced repetition (J+1 / J+7 / J+30)
 * --------------------------------------------------------------------------
 * Each chapter the user "schedules" enters a spaced-repetition cycle: review
 * 1 day, then 7 days, then 30 days after the previous step. After three
 * reviews the chapter is mastered.
 *
 * State lives in the Firestore document `users/{uid}/data/main` under `srData`:
 *   srData = { "<subjectId>_<chapterIndex>": { firstStudy, reviews: number[] } }
 *   - firstStudy : timestamp (ms) of the initial study
 *   - reviews    : timestamps (ms) of each completed review
 *
 * Each chapter under review is drawn as a small journey: a line with its three
 * stations (J+1, J+7, J+30, in the subject's colour), the stations reached
 * filled, and the next one telling when it is due ("in 3 d", "today",
 * "overdue"). The chapters due now come first, set apart, with a "Review"
 * action that asks how it went (Hard / OK / Easy). The upcoming reviews by day
 * are shown in the planner (one marker per day, lib/reviewDays), not here.
 *
 * What it is for is shown, not just stated: a forgetting curve with and
 * without the reviews (open on a first visit, folded once the student has
 * chapters scheduled — the choice is kept on this device).
 *
 * The rhythm is the student's: the chapters they schedule start "more often",
 * "normal" or "more spaced" (the entry's optional `ease`: 0.7, 1, 1.35 — the
 * choice for new chapters is kept on this device), and each scheduled chapter
 * can change its own rhythm (its options); Hard / OK / Easy still nudge it
 * after a review. The upcoming list can be ordered by date or grouped by subject.
 *
 * Notebook pages marked "to review" follow the same J+1 / J+7 / J+30 cycle
 * (lib/notebookReview), stored with the notebooks on this device: for the
 * accounts that have notebooks, the ones due are listed here and open the
 * notebook at that page.
 *
 * ONE SUBJECT (`subjectId`, the subject page of the Cours tab): only that
 * subject's chapters, to schedule and to review; the notebook pages are left
 * to the Cours overview, which lists everything due across subjects.
 *
 * Props: { user, onNavigate(tab), subjectId? }
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { SR_INTERVALS, nextEase } from '../data/repetition';
import { bumpChapter, askMode } from '../data/revTracker';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { EmptyState, Button } from '../components/ui';
import { PartyPopper, Repeat, Trash2, Pin, NotebookPen, Lightbulb, ChevronDown, Check, ArrowDownUp, SlidersHorizontal } from 'lucide-react';
import { ForgettingCurve } from '../components/RepetitionVisuals';
import { pendingReviews } from '../lib/reviewDays';
import { inkOn } from '../lib/contrast';
import { canUseNotebooks, setNotebookPageIntent } from '../lib/notebookLinks';
import { listNotebooks } from '../lib/notebookStore';
import { duePages } from '../lib/notebookReview';
import { reportSaveError } from '../lib/notify';
import { RHYTHMS, nearestRhythm, rhythmKey, newReviewEntry } from '../lib/srRhythm';
import { activeSubjects } from '../lib/subjectArchive';
import { PAGE_MAX_W } from '../components/ui/scale';
import styles from './PageRepetition.module.css';

/** A coloured dot, where the filters used to show an emoji circle. */
function Dot({ color }) {
  return <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />;
}

/** The colour a subject's journey is drawn in (a hex, so inkOn can read it). */
const subjectColor = s => s.color || '#4A90D9';

/** Ask the clock again every minute, so a review becomes "due" while the page is open. */
const CLOCK_TICK_MS = 60_000;

/** An interval in days under an ease, as the schedule counts it (rounded for display). */
const scaledDays = (interval, ease) => Math.max(1, Math.round(interval * (ease ?? 1)));

// Display choices kept on this device only (not account data).
const EXPLAIN_KEY = 'blokly-sr-explain';            // 'open' | 'closed'
const SORT_KEY = 'blokly-sr-sort';                  // 'date' | 'subject'
const readLocal = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const writeLocal = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

// ── Rhythm picker (more often / normal / more spaced) ───────────────────────
function RhythmPicker({ value, onChange, size = 'sm' }) {
  const { t } = useTranslation();
  const current = nearestRhythm(value).id;
  return (
    <div role="radiogroup" aria-label={t('repetition.rhythm')}
      style={{ display: 'inline-flex', gap: 2, padding: 2, borderRadius: 9, background: 'var(--bg-card-hover)' }}>
      {RHYTHMS.map(r => (
        <button key={r.id} type="button" role="radio" aria-checked={current === r.id} onClick={() => onChange(r.ease)}
          title={t(`repetition.rhythm_${r.id}_hint`, { a: scaledDays(1, r.ease), b: scaledDays(7, r.ease), c: scaledDays(30, r.ease) })}
          style={{ padding: size === 'sm' ? '3px 8px' : '6px 12px', borderRadius: 7, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
            fontSize: size === 'sm' ? '.62rem' : '.72rem', fontWeight: current === r.id ? 700 : 500,
            background: current === r.id ? 'var(--bg-card)' : 'transparent',
            color: current === r.id ? 'var(--text-primary)' : 'var(--text-muted)',
            boxShadow: current === r.id ? '0 1px 3px rgba(0,0,0,.12)' : 'none' }}>
          {t(`repetition.rhythm_${r.id}`)}
        </button>
      ))}
    </div>
  );
}

// ── One chapter under review: a journey with three stations ──────────────────
/**
 * The chapter's line: J+1, J+7 and J+30 (scaled by its rhythm), the stations
 * reached filled in the subject's colour, the next one saying when it is due.
 * A chapter due now gets the "Review" action, which asks how it went before
 * validating (the Hard / OK / Easy flow). Its rhythm and its removal sit in a
 * small options row, folded by default.
 */
function ReviewJourney({ item, onValidate, onDelete, onRhythm }) {
  const { t, formatDate } = useTranslation();
  const [rating, setRating] = useState(false);     // the Hard / OK / Easy choice is showing
  const [busy, setBusy] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const color = subjectColor(item.s);
  const when = item.dayDiff < 0 ? 'late' : item.dayDiff === 0 ? 'today' : 'later';
  const whenText = when === 'late'
    ? t('repetition.whenLate')
    : when === 'today'
      ? (item.due ? t('repetition.whenToday') : t('repetition.whenLaterToday', { time: formatDate(item.dueMs, { hour: '2-digit', minute: '2-digit' }) }))
      : t('repetition.inDays', { count: item.dayDiff });
  const dueDate = formatDate(item.dueMs, { weekday: 'long', day: 'numeric', month: 'long' });

  async function rate(difficulty) {
    setBusy(true);
    await onValidate(item, difficulty);
    setBusy(false);
    setRating(false);
  }

  const ratings = [
    { d: 'hard', label: t('repetition.hard') },
    { d: 'normal', label: t('repetition.normal') },
    { d: 'easy', label: t('repetition.easy') },
  ];

  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -16 }}
      className={styles.journey} data-due={item.due ? 'true' : undefined}
      style={{ '--c': color, '--ink-on-c': inkOn(color) }}
      aria-label={`${item.s.name} — ${item.chapName}`}>

      <div className={styles.head}>
        <span className={styles.names}>
          <span className={styles.subject}><span className={styles.subjectDot} aria-hidden="true" />{item.s.name}</span>
          <span className={styles.chapter}>{item.chapName}</span>
        </span>
        <button type="button" className={styles.iconBtn} onClick={() => setOptionsOpen(o => !o)}
          aria-expanded={optionsOpen} aria-label={t('repetition.options')} title={t('repetition.options')}>
          <SlidersHorizontal size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      <ol className={styles.track} aria-label={t('repetition.steps')}>
        {SR_INTERVALS.map((interval, i) => {
          const state = i < item.ni ? 'done' : i === item.ni ? 'next' : 'later';
          return (
            <li key={i} className={styles.station} data-state={state} aria-current={state === 'next' ? 'step' : undefined}>
              <span className={styles.stop} aria-hidden="true">
                {state === 'done' && <Check size={10} strokeWidth={3.4} />}
              </span>
              <span className={styles.stopLabel}>{t('repetition.dayPlus', { count: scaledDays(interval, item.ease) })}</span>
              {state === 'next'
                ? <span className={styles.when} data-when={when} title={dueDate}>{whenText}</span>
                : <span className={styles.srOnly}>{t(state === 'done' ? 'repetition.stationDone' : 'repetition.stationLater')}</span>}
            </li>
          );
        })}
      </ol>

      {item.due && (
        <div className={styles.actions}>
          {!rating ? (
            <Button variant="primary" size="sm" icon={Repeat} onClick={() => setRating(true)}>{t('repetition.review')}</Button>
          ) : (
            <div role="group" aria-label={t('repetition.howWasIt')} className={styles.rate}>
              <span className={styles.rateQuestion}>{t('repetition.howWasIt')}</span>
              {ratings.map(r => (
                <button key={r.d} type="button" className={styles.rateBtn} data-d={r.d} disabled={busy} onClick={() => rate(r.d)}>
                  {busy ? '…' : r.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <AnimatePresence initial={false}>
        {optionsOpen && (
          <motion.div className={styles.options}
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ duration: .18 }}>
            <span className={styles.optionsLabel}>{t('repetition.rhythm')}</span>
            <RhythmPicker value={item.ease} onChange={ease => onRhythm(item, ease)} />
            <button type="button" className={styles.deleteBtn} onClick={() => onDelete(item.key)}>
              <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" /> {t('common.delete')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

// ── Chapter grid (schedule a first study) ────────────────────────────────────
function ChapterGrid({ subjects, srData, onMark, rhythm, onRhythm }) {
  const { t } = useTranslation();
  const [selSubj, setSelSubj] = useState(subjects[0]?.id ? String(subjects[0].id) : '');
  const subj = subjects.find(s => String(s.id) === selSubj);
  const chaps = subj?.chapters || Array.from({ length: subj?.chaps || 0 }, (_, i) => ({ name: t('repetition.chapterFull', { count: i + 1 }) }));

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '.85rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
        <Pin size={15} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" /> {t('repetition.planTitle')}
      </h3>
      <p style={{ margin: 0, fontSize: '.72rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{t('repetition.planHint')}</p>

      {/* The rhythm the chapters scheduled from here will follow */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: '.7rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{t('repetition.rhythmNew')}</span>
        <RhythmPicker value={rhythm} onChange={onRhythm} size="md" />
        <span style={{ fontSize: '.66rem', color: 'var(--text-muted)' }}>
          {SR_INTERVALS.map(d => t('repetition.dayPlus', { count: scaledDays(d, rhythm) })).join(' · ')}
        </span>
      </div>

      {/* Subject pills */}
      {/* Wraps rather than scrolling, for the same reason as the planner row. */}
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', paddingBottom: 2 }}>
        {subjects.map(s => {
          const active = String(s.id) === selSubj;
          return (
            <motion.button key={s.id} onClick={() => setSelSubj(String(s.id))}
              whileHover={{ scale: 1.04 }} whileTap={{ scale: .97 }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 16, flexShrink: 0,
                border: `1px solid ${active ? s.color : 'var(--border)'}`,
                background: active ? `${s.color}15` : 'var(--bg-card-hover)',
                color: active ? s.color : 'var(--text-muted)', fontSize: '.75rem', fontWeight: active ? 700 : 400,
                cursor: 'pointer', whiteSpace: 'nowrap' }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: s.color }} />
              {s.name}
            </motion.button>
          );
        })}
      </div>

      {/* Chapter grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 6 }}>
        {chaps.map((c, i) => {
          const key = `${selSubj}_${i}`;
          const sr = srData[key];
          const done = sr?.firstStudy;
          const reviews = sr?.reviews?.length || 0;
          const finished = reviews >= SR_INTERVALS.length;
          const color = subj?.color || '#4A90D9';

          return (
            <motion.button key={i} whileHover={{ scale: 1.03, y: -1 }} whileTap={{ scale: .97 }}
              onClick={() => !done && onMark(parseInt(selSubj, 10), i)}
              style={{ padding: '10px 8px', borderRadius: 10, border: `1px solid ${
                finished ? `${color}50` : done ? `${color}30` : 'var(--border)'}`,
                background: finished ? `${color}15` : done ? `${color}08` : 'var(--bg-card-hover)',
                cursor: done ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <div style={{ fontSize: '.7rem', fontWeight: 600, color: finished ? color : done ? `${color}80` : 'var(--text-secondary)',
                textAlign: 'center', lineHeight: 1.3 }}>
                {c.name || t('repetition.chapterShort', { count: i + 1 })}
              </div>
              <div style={{ fontSize: '.6rem', fontWeight: 700,
                color: finished ? color : done ? '#B8861B' : 'var(--accent)' }}>
                {finished ? `✓ ${t('repetition.finished')}` : done ? t('repetition.dayPlus', { count: SR_INTERVALS[reviews] }) : `+ ${t('repetition.plan')}`}
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

// ── "Log this revision?" prompt ──────────────────────────────────────────────
// Shown after a spaced review is validated, when `main.revAskAfterReview` is
// 'ask'. Its only job is to offer +1 on that chapter's manual counter in the
// revision tracker (PageProgress). Ticking "always do this" turns the answer
// into the standing setting — 'always' on confirm, 'never' on dismiss — which
// stays editable in the tracker itself.
function LogRevisionModal({ subjectName, chapterName, color, onAnswer }) {
  const { t } = useTranslation();
  const [remember, setRemember] = useState(false);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={() => onAnswer(false, remember)}
      style={{ position: 'fixed', inset: 0, zIndex: 1200, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: 16, background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(3px)' }}>

      <motion.div initial={{ scale: .94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .96, opacity: 0 }}
        transition={{ duration: .18, ease: 'easeOut' }}
        onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={t('revTracker.askTitle')}
        style={{ width: '100%', maxWidth: 340, background: 'var(--bg-modal)', borderRadius: 16,
          border: '1px solid var(--border-strong)', padding: 'clamp(1rem,4vw,1.3rem)',
          display: 'flex', flexDirection: 'column', gap: 12, boxShadow: 'var(--card-shadow)' }}>

        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '.9rem', fontWeight: 800,
            color: 'var(--text-primary)' }}>
            <Repeat size={15} strokeWidth={2.2} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            {t('revTracker.askTitle')}
          </div>
          <div style={{ fontSize: '.74rem', color: 'var(--text-secondary)', marginTop: 7, lineHeight: 1.5 }}>
            {t('revTracker.askBody', { chapter: chapterName })}
          </div>
          {/* The subject keeps its colour as a dot, never as text: a pale
              subject colour on a pale theme is unreadable. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />
            <span style={{ fontSize: '.66rem', color: 'var(--text-muted)' }}>{subjectName}</span>
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '.66rem',
          color: 'var(--text-secondary)', cursor: 'pointer' }}>
          <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}
            style={{ accentColor: 'var(--accent)', width: 14, height: 14, cursor: 'pointer' }} />
          {t('revTracker.askRemember')}
        </label>

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => onAnswer(false, remember)}
            style={{ flex: 1, padding: '9px 10px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
              fontSize: '.72rem', fontWeight: 600, background: 'var(--bg-card-hover)',
              border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
            {t('revTracker.askDismiss')}
          </button>
          <button onClick={() => onAnswer(true, remember)}
            style={{ flex: 1, padding: '9px 10px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
              fontSize: '.72rem', fontWeight: 800, background: 'var(--accent)',
              border: '1px solid var(--accent)', color: 'var(--bg-base)' }}>
            {t('revTracker.askConfirm')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}


// ── Page ─────────────────────────────────────────────────────────────────────
export default function PageRepetition({ user, onNavigate, subjectId = null }) {
  const scoped = subjectId != null;
  const { t } = useTranslation();
  const tour = useGuidedTour('repetition');
  const [subjects, setSubjects] = useState([]);
  const [srData, setSrData]     = useState({});
  const [loading, setLoading]   = useState(true);
  const [filter, setFilter]     = useState('all'); // upcoming list: 'all' | 'soon'
  const [revCounts, setRevCounts]    = useState({});   // manual revision counters (see PageProgress)
  const [ask, setAsk]                = useState('ask'); // what a finished review does to them
  const [pendingLog, setPendingLog]  = useState(null); // chapter awaiting the +1 answer
  const [notePages, setNotePages]    = useState([]);   // notebook pages due: [{ nb, page, index }]
  const [explain, setExplain]        = useState(() => readLocal(EXPLAIN_KEY, ''));  // '' (not chosen) | 'open' | 'closed'
  const [sortBy, setSortBy]          = useState(() => readLocal(SORT_KEY, 'date')); // 'date' | 'subject'
  const [rhythmEase, setRhythmEase]  = useState(() => RHYTHMS.find(r => r.id === readLocal(rhythmKey(user?.uid), 'normal'))?.ease ?? 1);
  const [now, setNow]                = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Notebook pages due for review (local to this device, lib/notebookStore).
  const notebooksOn = !scoped && Boolean(onNavigate) && canUseNotebooks(user);
  useEffect(() => {
    if (!notebooksOn) return undefined;
    let live = true;
    listNotebooks(user.uid)
      .then(list => { if (live) setNotePages(duePages(list)); })
      .catch(() => { /* no notebooks on this device */ });
    return () => { live = false; };
  }, [notebooksOn, user?.uid]);

  function openNotebookPage(nb, page) {
    setNotebookPageIntent(nb.id, page.id);
    onNavigate('notebooks');
  }

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setSubjects(d.subjects || []);
        setSrData(d.srData || {});
        setRevCounts(d.revCounts || {});
        setAsk(askMode(d.revAskAfterReview));
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  async function save(newSr, patch = {}) {
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { srData: newSr, ...patch }); }
    catch (e) { reportSaveError(e, 'Repetition — save'); }
  }

  function markFirst(sid, ci) {
    const key = `${sid}_${ci}`;
    if (srData[key]?.firstStudy) return;
    // `ease` only when the rhythm is not the normal one (lib/srRhythm).
    const entry = newReviewEntry(rhythmEase);
    const updated = { ...srData, [key]: entry };
    setSrData(updated); save(updated);
  }

  /** The rhythm of the chapters scheduled next (kept on this device). */
  function chooseNewRhythm(ease) {
    setRhythmEase(ease);
    writeLocal(rhythmKey(user.uid), nearestRhythm(ease).id);
  }

  /** A scheduled chapter's own rhythm. */
  function setRhythm(item, ease) {
    const sr = srData[item.key];
    if (!sr) return;
    const updated = { ...srData, [item.key]: { ...sr, ease } };
    setSrData(updated); save(updated);
  }

  function toggleExplain(open) {
    setExplain(open ? 'open' : 'closed');
    writeLocal(EXPLAIN_KEY, open ? 'open' : 'closed');
  }

  function chooseSort(v) {
    setSortBy(v);
    writeLocal(SORT_KEY, v);
  }

  function validate(item, difficulty = 'normal') {
    const { key, s: subj, ci, chapName } = item;
    const sr = srData[key];
    if (!sr) return;
    const updated = { ...srData, [key]: {
      ...sr,
      reviews: [...(sr.reviews || []), Date.now()],
      ease: nextEase(sr.ease, difficulty),
    } };
    setSrData(updated);

    // The revision tracker is a manual tally (src/data/revTracker.js). A
    // finished review can feed it, but only as the student asked to be treated:
    // straight away, after a prompt, or never.
    const mode = askMode(ask);
    if (mode === 'always') {
      const counts = bumpChapter(revCounts, subj.id, ci, 1);
      if (counts) {
        setRevCounts(counts);
        save(updated, { revCounts: counts });
        return;
      }
    }
    save(updated);
    if (mode === 'ask') {
      setPendingLog({ subjectId: subj.id, ci, chapName, subjName: subj.name, color: subj.color || '#4A90D9' });
    }
  }

  /**
   * Answer of the prompt above: whether to add the +1, and whether that answer
   * becomes the standing setting (editable later in the tracker).
   */
  async function answerLog(confirmed, remember) {
    const pending = pendingLog;
    setPendingLog(null);
    if (!pending) return;

    const patch = {};
    if (confirmed) {
      const counts = bumpChapter(revCounts, pending.subjectId, pending.ci, 1);
      if (counts) {
        setRevCounts(counts);
        patch.revCounts = counts;
      }
    }
    if (remember) {
      const mode = confirmed ? 'always' : 'never';
      setAsk(mode);
      patch.revAskAfterReview = mode;
    }
    if (!Object.keys(patch).length) return;
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), patch); }
    catch (e) { reportSaveError(e, 'Repetition — revision counter'); }
  }

  function deleteEntry(key) {
    const updated = { ...srData };
    delete updated[key];
    setSrData(updated); save(updated);
  }

  // The chapters in their cycle (lib/reviewDays, the reading the planner's day
  // markers use too). Entries whose subject or chapter was deleted are skipped.
  // One subject (archived or not, opened from its page), or all the active
  // ones: an archived subject has no review due (saving always writes the
  // whole srData).
  const shown = scoped ? subjects.filter(s => String(s.id) === String(subjectId)) : activeSubjects(subjects);
  const { items } = pendingReviews(shown, srData, i => t('repetition.chapterFull', { count: i + 1 }), now);
  const bySubject = list => [...list].sort((a, b) => a.s.name.localeCompare(b.s.name) || a.dueMs - b.dueMs);
  const order = list => (sortBy === 'subject' ? bySubject(list) : list);

  const due = order(items.filter(i => i.due));
  const upcomingAll = items.filter(i => !i.due);
  const soon = upcomingAll.filter(i => i.dayDiff <= 7);
  const upcoming = order(filter === 'soon' ? soon : upcomingAll);
  const explainOpen = explain === 'open' || (explain === '' && items.length === 0);

  const filters = [
    { v: 'all',  l: t('repetition.filterAll',  { count: upcomingAll.length }) },
    { v: 'soon', l: t('repetition.filterSoon', { count: soon.length }), dot: '#F1C40F' },
  ];

  /** A list of journeys; grouped by subject, each subject's name heads its first chapter. */
  const journeys = list => list.flatMap((item, i) => {
    const line = <ReviewJourney key={item.key} item={item} onValidate={validate} onDelete={deleteEntry} onRhythm={setRhythm} />;
    if (sortBy !== 'subject' || list[i - 1]?.s.id === item.s.id) return [line];
    return [
      <motion.li key={`subject-${item.s.id}`} layout className={styles.subjectHeading}>
        <Dot color={subjectColor(item.s)} /> {item.s.name}
      </motion.li>,
      line,
    ];
  });

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>

      <TourButton onClick={tour.start} label={t('common.guidedTour')} />

      {/* What spaced repetition is for: the forgetting curve, and how to use it */}
      <section aria-labelledby="sr-explain-title"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 14, padding: '.9rem 1.2rem' }}>
        <h2 id="sr-explain-title" style={{ margin: 0 }}>
          <button type="button" onClick={() => toggleExplain(!explainOpen)} aria-expanded={explainOpen}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'transparent',
              cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: 'var(--text-primary)', fontSize: '.86rem', fontWeight: 800 }}>
            <Lightbulb size={16} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
            <span style={{ flex: 1 }}>{t('repetition.explainTitle')}</span>
            <ChevronDown size={16} color="var(--text-muted)" aria-hidden="true"
              style={{ transform: explainOpen ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
        </h2>
        <AnimatePresence initial={false}>
          {explainOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
              transition={{ duration: .22 }} style={{ overflow: 'hidden' }}>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', paddingTop: 12 }}>
                <div style={{ flex: '1 1 280px', minWidth: 0 }}><ForgettingCurve /></div>
                <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <p style={{ margin: 0, fontSize: '.76rem', lineHeight: 1.6, color: 'var(--text-secondary)' }}>{t('repetition.explainText')}</p>
                  <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {[t('repetition.explainStep1'), t('repetition.explainStep2'), t('repetition.explainStep3')].map((step, i) => (
                      <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '.72rem', lineHeight: 1.45, color: 'var(--text-primary)' }}>
                        <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, background: 'var(--accent-subtle)',
                          color: 'var(--accent)', fontSize: '.62rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Notebook pages due for review */}
      {notePages.length > 0 && (
        <section aria-label={t('repetition.notebookPages', { count: notePages.length })}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 16px',
            background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.65rem', fontWeight: 700, color: 'var(--text-muted)',
            textTransform: 'uppercase', letterSpacing: '.08em' }}>
            <NotebookPen size={13} strokeWidth={2.4} color="var(--accent)" aria-hidden="true" />
            {t('repetition.notebookPages', { count: notePages.length })}
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {notePages.map(({ nb, page, index }) => (
              <button key={`${nb.id}:${page.id}`} onClick={() => openNotebookPage(nb, page)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '7px 13px', borderRadius: 999, border: 'none',
                  cursor: 'pointer', background: 'var(--bg-card-hover)', fontFamily: 'inherit',
                  color: 'var(--text-primary)', fontSize: '.76rem', fontWeight: 600 }}>
                <Dot color={nb.color || 'var(--accent)'} />
                {nb.title} · {page.title || t('repetition.notebookPage', { count: index + 1 })}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Due now: first, set apart, each with its "Review" action */}
      {due.length > 0 && (
        <section data-tour="tour-rep-due" aria-labelledby="sr-due-title" className={styles.dueSection}>
          <h2 id="sr-due-title" className={styles.sectionTitle} data-tone="due">
            <Repeat size={14} strokeWidth={2.4} aria-hidden="true" /> {t('repetition.dueToday')}
            <span className={styles.count}>{due.length}</span>
          </h2>
          <ul className={styles.journeys}>
            <AnimatePresence initial={false}>{journeys(due)}</AnimatePresence>
          </ul>
        </section>
      )}

      {/* Schedule a first study */}
      {shown.length > 0 && (
        <div data-tour="tour-rep-mark">
          <ChapterGrid subjects={shown} srData={srData} onMark={markFirst} rhythm={rhythmEase} onRhythm={chooseNewRhythm} />
        </div>
      )}

      {/* Upcoming: filter and order */}
      <section aria-labelledby="sr-upcoming-title" data-tour="tour-rep-list" className={styles.upcomingSection}>
        <div className={styles.listBar}>
          <h2 id="sr-upcoming-title" className={styles.sectionTitle}>{t('repetition.upcoming')}</h2>
          {filters.map(f => (
            <button key={f.v} type="button" onClick={() => setFilter(f.v)} aria-pressed={filter === f.v}
              className={styles.filter}>
              {f.dot && <Dot color={f.dot} />}
              {f.l}
            </button>
          ))}
          {/* Order: by date, or grouped by subject */}
          <div role="radiogroup" aria-label={t('repetition.sortLabel')} className={styles.sort}>
            <ArrowDownUp size={12} strokeWidth={2.2} color="var(--text-muted)" aria-hidden="true" style={{ margin: '0 4px 0 6px' }} />
            {[{ v: 'date', l: t('repetition.sortDate') }, { v: 'subject', l: t('repetition.sortSubject') }].map(o => (
              <button key={o.v} type="button" role="radio" aria-checked={sortBy === o.v} onClick={() => chooseSort(o.v)}
                className={styles.sortBtn}>
                {o.l}
              </button>
            ))}
          </div>
        </div>

        {upcoming.length === 0 ? (
          due.length === 0 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <EmptyState icon={PartyPopper}
                description={items.length === 0 ? t('repetition.emptyAll') : t('repetition.emptyFiltered')} />
            </motion.div>
          )
        ) : (
          <ul className={styles.journeys}>
            <AnimatePresence initial={false}>{journeys(upcoming)}</AnimatePresence>
          </ul>
        )}
      </section>

      <AnimatePresence>
        {pendingLog && (
          <LogRevisionModal subjectName={pendingLog.subjName} chapterName={pendingLog.chapName}
            color={pendingLog.color} onAnswer={answerLog} />
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}
