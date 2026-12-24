/**
 * PageTodo — Task manager, drawn as a cork board
 * --------------------------------------------------------------------------
 * Tasks are stored in `users/{uid}/data/main` under `todos` (shape unchanged):
 *   todo = { id, title, priority, subjId, due, recur, done, doneAt, createdAt, subtasks? }
 *   - priority : 'high' | 'medium' | 'low'  → the colour of the sticky note
 *   - recur    : '' | 'daily' | 'weekly'     (completing spawns the next occurrence)
 *   - done/doneAt : completion flag + ISO timestamp (drives auto-delete)
 *
 * Every open task is a sticky note pinned on the board: its tilt and offsets
 * come from its id (stable across renders), the pin takes the subject colour
 * (red when overdue). The student completes a task by ticking its checkbox or
 * by pulling the note down: the note tears off and falls into the "Done"
 * basket at the bottom edge of the board. The basket lists the done tasks
 * with an undo, and holds the auto-delete setting.
 *
 * Auto-delete: done tasks are removed once `doneAt` is older than the chosen
 * delay. The sweep runs on every snapshot (so on load), every minute while the
 * page is open and whenever the tab becomes visible again. A done task with no
 * valid `doneAt` (older data) is stamped with "now" the first time it is seen,
 * so it expires normally. The preference lives in localStorage
 * ('todo-autodelete': 'off' | '1h' | '24h' | '48h').
 *
 * A recurring task's next occurrence is created in the same update — and the
 * same Firestore write — as the completion, with a fresh unique id.
 *
 * `embedded`: the board is drawn inside the planning's blind
 * (components/TodoCord). The wooden frame is then the whole panel: the title
 * and the figures sit on its top rail in cream, and the cork scrolls inside
 * the frame while the basket stays in view on its lower edge.
 *
 * Props: { user, embedded? }
 */

import { useState, useEffect, useRef, useCallback, useId, useMemo } from 'react';
import { motion, AnimatePresence, useDragControls, useReducedMotion, useAnimate } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import {
  X, Plus, Trash2, Repeat, CalendarDays, Search, Flame, Pin, Check, RotateCcw, Timer,
} from 'lucide-react';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { Button } from '../components/ui';
import { reportSaveError } from '../lib/notify';
import { dayKey, localDayStart } from '../lib/dayKeys';
import { isArchived } from '../lib/subjectArchive';
import { PAGE_MAX_W } from '../components/ui/scale';
import styles from './PageTodo.module.css';

/* ─────────────────────────────── constants ─────────────────────────────── */

/** Paper colour of a note by priority (fixed: physical paper, dark ink on top). */
const PAPER = {
  high:   { paper: '#F7B9AA', edge: '#EC9F8C', labelKey: 'todo.prioHigh' },
  medium: { paper: '#F8E28C', edge: '#E9CF6C', labelKey: 'todo.prioMedium' },
  low:    { paper: '#CDE6B8', edge: '#B4D39C', labelKey: 'todo.prioLow' },
};
const PRIORITIES = ['high', 'medium', 'low'];
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

/** Pin colours: overdue notes get a red pin, notes without a subject a steel one. */
const LATE_PIN = '#D2382F';
const PLAIN_PIN = '#8E939B';

/** Auto-delete delays (ms) by preference value. */
const AUTO_DELETE_MS = { off: Infinity, '1h': 3600000, '24h': 86400000, '48h': 172800000 };
const AUTO_DELETE_OPTIONS = [
  { v: 'off', key: 'todo.autoNever' },
  { v: '1h',  key: 'todo.auto1h' },
  { v: '24h', key: 'todo.auto24h' },
  { v: '48h', key: 'todo.auto48h' },
];
const DEFAULT_AUTO_DELETE = '24h';

const DAY_MS = 86_400_000;
const SWEEP_EVERY_MS = 60_000;

/** Pulling a note down further than this (px), or flicking it, tears it off. */
const TEAR_DISTANCE = 70;
const TEAR_VELOCITY = 600;

/** Subtasks shown on a note before a "+N" link to the editor. */
const MAX_SUBTASKS_SHOWN = 4;

/** Width of the editor note, used to grow it from the pad or the clicked note. */
const EDITOR_W = 440;

/**
 * How each note leaves the board, keyed by task id. Written when a task is
 * completed (falls into the basket) and read by the note's exit animation
 * through AnimatePresence `custom`. Notes without an entry simply fade out.
 */
const exitPaths = new Map();

/**
 * Notes that should drop in with the "pinned" animation, keyed by id, with
 * the delay to wait before dropping (new, restored or recurring notes).
 * Other notes that appear (filter changes) only fade in.
 */
const freshNotes = new Map();

/* ──────────────────────────────── helpers ──────────────────────────────── */

/** Deterministic pseudo-random layout values for a note, derived from its id. */
function noteSeed(id) {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  const part = k => ((h >>> (k * 5)) & 31) / 31; // 0..1
  return {
    rotate: (part(0) - 0.5) * 9,   // −4.5°..4.5°
    jx: (part(1) - 0.5) * 14,      // horizontal jitter (px)
    jy: (part(2) - 0.5) * 20,      // vertical jitter (px)
    wv: (part(3) - 0.5) * 16,      // width variation (px)
    pinX: (part(4) - 0.5) * 24,    // pin position along the top edge (px)
  };
}

/** Same id rule as before (a timestamp), but never equal to an existing id. */
function freshId(list) {
  const maxId = list.reduce((m, x) => (typeof x.id === 'number' && x.id > m ? x.id : m), 0);
  return Math.max(Date.now(), maxId + 1);
}

/** The auto-delete delay for a preference value. */
function delayFor(pref) {
  return AUTO_DELETE_MS[pref] ?? AUTO_DELETE_MS[DEFAULT_AUTO_DELETE];
}

/**
 * Auto-delete pass. Stamps done tasks lacking a valid `doneAt` with `now`,
 * drops done tasks older than `delayMs`. Returns the same array when nothing
 * changed, so callers can skip the write.
 */
function sweepDone(list, delayMs, now) {
  let changed = false;
  const nowIso = new Date(now).toISOString();
  const out = [];
  for (const task of list) {
    if (!task.done) { out.push(task); continue; }
    const at = Date.parse(task.doneAt);
    if (!Number.isFinite(at)) { out.push({ ...task, doneAt: nowIso }); changed = true; continue; }
    if (now - at >= delayMs) { changed = true; continue; }
    out.push(task);
  }
  return changed ? out : list;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' moved by `days` local calendar days. */
function shiftDay(due, days) {
  const [y, m, d] = due.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + days));
}

/** The next occurrence of a recurring task: unchecked, subtasks reset, due date advanced. */
function nextOccurrence(task, id, nowIso) {
  const step = task.recur === 'weekly' ? 7 : task.recur === 'daily' ? 1 : 0;
  return {
    ...task,
    id,
    done: false,
    doneAt: null,
    createdAt: nowIso,
    subtasks: (task.subtasks || []).map(st => ({ ...st, done: false })),
    due: task.due && step && DATE_RE.test(task.due) ? shiftDay(task.due, step) : task.due,
  };
}

function isOverdue(task, today) {
  return !task.done && typeof task.due === 'string' && DATE_RE.test(task.due) && task.due < today;
}

/** Human-readable due-date label, localized, counted in local calendar days. */
function formatDueDate(due, today, t, formatDate) {
  if (!due) return null;
  const diff = Math.round((localDayStart(due) - localDayStart(today)) / DAY_MS);
  if (!Number.isFinite(diff)) return null;
  if (diff === 0) return t('common.today');
  if (diff === 1) return t('common.tomorrow');
  if (diff < 0)  return t('todo.daysOverdue', { count: Math.abs(diff) });
  if (diff < 7)  return t('todo.inDays', { count: diff });
  return formatDate(due, { day: 'numeric', month: 'short' });
}

/** Local day a done task was completed on ('' when unknown). */
function doneDay(task) {
  const at = Date.parse(task.doneAt);
  return Number.isFinite(at) ? dayKey(new Date(at)) : '';
}

/**
 * Where a completed note has to travel to land in the basket. Measured once,
 * when the task is completed: from the note's layout centre (its rect minus
 * any translation it currently has, e.g. while being pulled down) to the
 * basket's opening.
 */
function fallPath(noteEl, basketEl) {
  if (!noteEl || !basketEl) return { kind: 'fall', x0: 0, y0: 0, dx: 0, dy: 260 };
  let x0 = 0, y0 = 0;
  try {
    const m = new DOMMatrixReadOnly(getComputedStyle(noteEl).transform);
    x0 = m.m41; y0 = m.m42;
  } catch { /* no transform: identity */ }
  const n = noteEl.getBoundingClientRect();
  const b = basketEl.getBoundingClientRect();
  return {
    kind: 'fall',
    x0, y0,
    dx: b.left + b.width / 2 - (n.left + n.width / 2 - x0),
    dy: b.top + b.height * 0.45 - (n.top + n.height / 2 - y0),
  };
}

/** Exit keyframes: pop off the pin, tumble, shrink into the basket (≈700 ms). */
function fallExit(p, rotate) {
  const spin = p.dx >= 0 ? 1 : -1;
  return {
    x: [p.x0, p.x0 + p.dx * 0.06, p.dx * 0.55, p.dx],
    y: [p.y0, p.y0 - 16, p.dy * 0.5, p.dy],
    rotate: [rotate, rotate + 8 * spin, rotate + 34 * spin, rotate + 80 * spin],
    scale: [1, 1.05, 0.78, 0.3],
    opacity: [1, 1, 1, 0],
    zIndex: 4,
    transition: { duration: 0.7, times: [0, 0.16, 0.58, 1], ease: ['easeOut', 'easeIn', 'easeIn'] },
  };
}

/* ─────────────────────────────── the note ─────────────────────────────── */

/**
 * One sticky note. `ref` goes to the list item so AnimatePresence
 * (popLayout) can lift it out of the flow while it leaves.
 */
function Note({ ref, todo, subject, today, reduceMotion, onComplete, onEdit, onToggleSubtask }) {
  const { t, formatDate } = useTranslation();
  const controls = useDragControls();
  const seed = useMemo(() => noteSeed(todo.id), [todo.id]);
  const metaId = useId();

  const overdue = isOverdue(todo, today);
  const paper = PAPER[todo.priority] || PAPER.medium;
  const pin = overdue ? LATE_PIN : (subject?.color || PLAIN_PIN);
  const dueLabel = formatDueDate(todo.due, today, t, formatDate);
  const subtasks = Array.isArray(todo.subtasks) ? todo.subtasks : [];
  const shown = subtasks.slice(0, MAX_SUBTASKS_SHOWN);
  const hidden = subtasks.length - shown.length;
  const fresh = freshNotes.get(todo.id);

  const variants = {
    enter: reduceMotion
      ? { opacity: 0 }
      : fresh != null
        ? { opacity: 0, y: -48, scale: 1.1, rotate: seed.rotate - 10 }
        : { opacity: 0, scale: 0.94, rotate: seed.rotate },
    rest: {
      opacity: 1, x: 0, y: 0, scale: 1, rotate: seed.rotate,
      transition: reduceMotion
        ? { duration: 0.2 }
        : fresh != null
          ? { type: 'spring', stiffness: 300, damping: 17, delay: fresh }
          : { duration: 0.22 },
    },
    exit: paths => {
      const p = paths?.get(todo.id);
      if (p?.kind === 'fall' && !reduceMotion) return fallExit(p, seed.rotate);
      return reduceMotion
        ? { opacity: 0, transition: { duration: 0.2 } }
        : { opacity: 0, scale: 0.92, transition: { duration: 0.18 } };
    },
  };

  // The pin pops off first when the note is torn, and is pushed in when it lands.
  const pinVariants = {
    enter: fresh != null && !reduceMotion ? { opacity: 0, scale: 1.8, y: -10 } : {},
    rest: {
      opacity: 1, scale: 1, y: 0,
      transition: { delay: (fresh || 0) + 0.18, type: 'spring', stiffness: 500, damping: 20 },
    },
    exit: paths => (paths?.get(todo.id)?.kind === 'fall' && !reduceMotion
      ? { opacity: 0, y: -24, x: 8, scale: 1.4, transition: { duration: 0.18, ease: 'easeOut' } }
      : {}),
  };

  // Mouse/pen can pull the note from anywhere that is not a control;
  // touch only from the top strip, so the page still scrolls under a finger.
  function startTear(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const onStrip = e.target.closest('[data-tear]');
    if (e.pointerType === 'touch' && !onStrip) return;
    if (!onStrip && e.target.closest('button, input, label, select, textarea, a')) return;
    controls.start(e);
  }

  function endTear(_, info) {
    if (info.offset.y > TEAR_DISTANCE || info.velocity.y > TEAR_VELOCITY) onComplete(todo.id);
  }

  return (
    <motion.li
      ref={ref}
      data-note-id={todo.id}
      data-late={overdue || undefined}
      className={styles.note}
      style={{
        '--paper': paper.paper, '--paper-edge': paper.edge, '--pin': pin,
        '--jx': `${seed.jx}px`, '--jy': `${seed.jy}px`, '--wv': `${seed.wv}px`, '--pin-x': `${seed.pinX}px`,
      }}
      layout={reduceMotion ? false : 'position'}
      custom={exitPaths}
      variants={variants}
      initial="enter"
      animate="rest"
      exit="exit"
      onAnimationComplete={def => { if (def === 'rest') freshNotes.delete(todo.id); }}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.9 }}
      whileDrag={reduceMotion ? undefined : { scale: 1.03, zIndex: 20 }}
      onPointerDown={startTear}
      onDragEnd={endTear}
    >
      <div className={styles.tear} data-tear title={t('todo.dragHint')} aria-hidden="true">
        <motion.span className={styles.pin} custom={exitPaths} variants={pinVariants} />
      </div>

      <div className={styles.noteHead}>
        <label className={styles.check}>
          <input type="checkbox" checked={false} onChange={() => onComplete(todo.id)}
            aria-label={t('todo.markDone', { title: todo.title })} aria-describedby={metaId} />
          <svg className={styles.checkMark} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 12.5l4 4 8-9" />
          </svg>
        </label>
        <button type="button" className={styles.titleBtn}
          onClick={e => onEdit(todo, e.currentTarget.closest('li'))}
          aria-label={t('todo.editNamed', { title: todo.title })}>
          {todo.title}
        </button>
      </div>

      <div id={metaId} className={styles.meta}>
        {subject && (
          <span className={styles.subject} style={{ '--subj': subject.color || PLAIN_PIN }}>
            <span className={styles.subjectDot} aria-hidden="true" />{subject.name}
          </span>
        )}
        {dueLabel && <span className={styles.due} data-late={overdue || undefined}>{dueLabel}</span>}
        {todo.recur && (
          <span className={styles.recur}>
            {todo.recur === 'weekly'
              ? <CalendarDays size={12} strokeWidth={2.2} aria-hidden="true" />
              : <Repeat size={12} strokeWidth={2.2} aria-hidden="true" />}
            {t(todo.recur === 'weekly' ? 'todo.recurWeekly' : 'todo.recurDaily')}
          </span>
        )}
      </div>

      {shown.length > 0 && (
        <ul className={styles.subtasks}>
          {shown.map((st, i) => (
            <li key={i}>
              <label className={styles.subtask}>
                <input type="checkbox" checked={!!st.done} onChange={() => onToggleSubtask(todo.id, i)} />
                <span>{st.text}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button type="button" className={styles.moreSubs}
          onClick={e => onEdit(todo, e.currentTarget.closest('li'))}>
          {t('todo.moreSubtasks', { count: hidden })}
        </button>
      )}

      {overdue && <span className={styles.stamp} aria-hidden="true">{t('todo.statOverdue')}</span>}
    </motion.li>
  );
}

/* ───────────────────────────── the "Done" basket ───────────────────────────── */

/** A small woven basket, drawn for the bottom edge of the board. */
function BasketArt() {
  const slats = [30, 44, 58, 72, 86, 100];
  const bands = [36, 48, 60];
  return (
    <svg className={styles.basketArt} viewBox="0 0 128 74" aria-hidden="true">
      <path d="M12 24 H116 L104 69 Q103 72 99 72 H29 Q25 72 24 69 Z" fill="#9C6430" />
      {bands.map(y => {
        const inset = (y - 24) * 0.26;
        return <path key={y} d={`M${12 + inset + 3} ${y} H${116 - inset - 3}`} stroke="#BC8442" strokeWidth="6" strokeLinecap="round" opacity=".55" />;
      })}
      {slats.map(x => <path key={x} d={`M${x} 26 L${64 + (x - 64) * 0.84} 70`} stroke="#6F4219" strokeWidth="1.4" opacity=".55" />)}
      <rect x="6" y="15" width="116" height="12" rx="6" fill="#B07438" />
      <rect x="9" y="16" width="110" height="3.5" rx="1.75" fill="#D29A57" opacity=".75" />
    </svg>
  );
}

/**
 * The basket at the bottom edge of the board: count of done tasks, and a
 * panel listing them (today first) with undo/delete and the auto-delete setting.
 */
function DoneTray({
  basketRef, buttonRef, done, subjectsById, today, open, onToggle, onClose,
  onUndo, onDelete, autoDelete, onAutoDelete, reduceMotion,
}) {
  const { t } = useTranslation();
  const wrapRef = useRef(null);
  const panelId = useId();
  const autoName = useId();

  const sorted = [...done].sort((a, b) => (Date.parse(b.doneAt) || 0) - (Date.parse(a.doneAt) || 0));
  const todayList = sorted.filter(x => doneDay(x) === today);
  const earlier = sorted.filter(x => doneDay(x) !== today);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => {
      if (e.key !== 'Escape') return;
      onClose();
      buttonRef.current?.focus();
    };
    const onDown = e => { if (!wrapRef.current?.contains(e.target)) onClose(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, onClose, buttonRef]);

  const row = x => {
    const subject = subjectsById.get(x.subjId);
    return (
      <li key={x.id} className={styles.doneItem}>
        <span className={styles.doneDot} style={{ '--pin': subject?.color || PLAIN_PIN }} aria-hidden="true" />
        <span className={styles.doneTitle}>{x.title}</span>
        <button type="button" className={styles.undoBtn} onClick={() => onUndo(x.id)}
          aria-label={t('todo.undoNamed', { title: x.title })}>
          <RotateCcw size={13} strokeWidth={2.3} aria-hidden="true" /> {t('todo.undo')}
        </button>
        <button type="button" className={styles.trashBtn} onClick={() => onDelete(x.id)}
          aria-label={t('todo.deleteNamed', { title: x.title })} title={t('common.delete')}>
          <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </li>
    );
  };

  return (
    <div ref={wrapRef} className={styles.tray}>
      <AnimatePresence>
        {open && (
          <motion.div id={panelId} className={styles.trayPanel} role="dialog" aria-label={t('todo.tray')}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18 }}>
            {done.length === 0 && <p className={styles.trayEmpty}>{t('todo.trayEmpty')}</p>}
            {todayList.length > 0 && (
              <>
                <h2 className={styles.panelTitle}>{t('common.today')}</h2>
                <ul className={styles.doneList}>{todayList.map(row)}</ul>
              </>
            )}
            {earlier.length > 0 && (
              <>
                <h2 className={styles.panelTitle}>{t('todo.trayEarlier')}</h2>
                <ul className={styles.doneList}>{earlier.map(row)}</ul>
              </>
            )}
            <fieldset className={styles.autoClear}>
              <legend>
                <Timer size={13} strokeWidth={2.2} aria-hidden="true" /> {t('todo.trayAutoClear')}
              </legend>
              <div className={styles.pills}>
                {AUTO_DELETE_OPTIONS.map(o => (
                  <label key={o.v} className={styles.pill}>
                    <input type="radio" name={autoName} value={o.v}
                      checked={autoDelete === o.v} onChange={() => onAutoDelete(o.v)} />
                    <span>{t(o.key)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </motion.div>
        )}
      </AnimatePresence>

      <button ref={buttonRef} type="button" className={styles.trayBtn} onClick={onToggle}
        aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={t('todo.trayLabel', { count: done.length })}>
        <span ref={basketRef} className={styles.basket}>
          <BasketArt />
          <span className={styles.trayText}>
            {t('todo.tray')}
            <motion.span key={done.length} className={styles.trayCount}
              initial={reduceMotion ? false : { scale: 1.6 }} animate={{ scale: 1 }}
              transition={{ delay: 0.6, type: 'spring', stiffness: 500, damping: 14 }}>
              {done.length}
            </motion.span>
          </span>
        </span>
      </button>
    </div>
  );
}

/* ───────────────────────────── the note editor ───────────────────────────── */

/** Every element Tab can reach inside the editor, for the focus loop. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Create / edit a task on a big sticky note that grows out of the pad (or the
 * clicked note). Field order: title, priority (= note colour), subject, due
 * date, recurrence, subtasks. Enter in the title pins it with the defaults.
 * `draft` = { todo: task | null, origin: { dx, dy, scale } | null }.
 */
function NoteEditor({ draft, subjects, reduceMotion, onSave, onDelete, onClose }) {
  const { t } = useTranslation();
  const todo = draft.todo;
  const [title, setTitle]       = useState(todo?.title || '');
  const [priority, setPriority] = useState(todo?.priority || 'medium');
  const [subjId, setSubjId]     = useState(todo?.subjId ? String(todo.subjId) : '');
  const [due, setDue]           = useState(todo?.due || '');
  const [recur, setRecur]       = useState(todo?.recur || '');
  const [subtasks, setSubtasks] = useState(() => (todo?.subtasks || []).map(st => ({ ...st })));
  const formRef = useRef(null);
  const titleRef = useRef(null);
  const ids = { heading: useId(), title: useId(), subject: useId(), due: useId(), prio: useId(), recur: useId() };

  useEffect(() => {
    const id = setTimeout(() => titleRef.current?.focus(), 80);
    return () => clearTimeout(id);
  }, []);

  function addSubtask()         { setSubtasks(list => [...list, { text: '', done: false }]); }
  function setSubtaskText(i, v) { setSubtasks(list => list.map((st, j) => (j === i ? { ...st, text: v } : st))); }
  function removeSubtask(i)     { setSubtasks(list => list.filter((_, j) => j !== i)); }

  function submit(e) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) { titleRef.current?.focus(); return; }
    const cleanSubs = subtasks.map(st => ({ text: st.text.trim(), done: !!st.done })).filter(st => st.text);
    onSave({ title: clean, priority, subjId: subjId ? parseInt(subjId, 10) : '', due, recur, subtasks: cleanSubs });
  }

  // Escape closes; Tab loops inside the dialog.
  function onKeyDown(e) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !formRef.current) return;
    const items = [...formRef.current.querySelectorAll(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  const paper = PAPER[priority] || PAPER.medium;
  const subject = subjects.find(s => String(s.id) === subjId);
  const origin = draft.origin;
  const from = reduceMotion || !origin
    ? { opacity: 0, scale: 0.97 }
    : { opacity: 0.5, x: origin.dx, y: origin.dy, scale: origin.scale, rotate: -6 };

  const recurOptions = [
    { v: '',       key: 'todo.recurNever' },
    { v: 'daily',  key: 'todo.recurDaily',  Icon: Repeat },
    { v: 'weekly', key: 'todo.recurWeekly', Icon: CalendarDays },
  ];

  return (
    <motion.div className={styles.backdrop}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.form ref={formRef} className={styles.editor} noValidate
        role="dialog" aria-modal="true" aria-labelledby={ids.heading}
        style={{ '--paper': paper.paper, '--paper-edge': paper.edge, '--pin': subject?.color || PLAIN_PIN }}
        initial={from}
        animate={{ opacity: 1, x: 0, y: 0, scale: 1, rotate: reduceMotion ? 0 : -0.8 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 24, transition: { duration: 0.18 } }}
        transition={reduceMotion ? { duration: 0.15 } : { type: 'spring', stiffness: 320, damping: 30 }}
        onSubmit={submit} onKeyDown={onKeyDown}>
        <span className={styles.editorPin} aria-hidden="true" />
        <div className={styles.editorTop}>
          <h2 id={ids.heading} className={styles.editorHeading}>
            {todo ? t('common.edit') : t('todo.modalNew')}
          </h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label={t('common.close')}>
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <label className={styles.fieldLabel} htmlFor={ids.title}>{t('todo.titleLabel')}</label>
        <input id={ids.title} ref={titleRef} className={styles.titleInput} value={title}
          onChange={e => setTitle(e.target.value)} placeholder={t('todo.titlePlaceholder')}
          enterKeyHint="done" autoComplete="off" />

        <fieldset className={styles.field}>
          <legend className={styles.fieldLabel}>{t('todo.priority')}</legend>
          <div className={styles.swatches}>
            {PRIORITIES.map(k => (
              <label key={k} className={styles.swatch}>
                <input type="radio" name={ids.prio} value={k} checked={priority === k} onChange={() => setPriority(k)} />
                <span><i style={{ '--sw': PAPER[k].paper }} aria-hidden="true" />{t(PAPER[k].labelKey)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={styles.fieldRow}>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={ids.subject}>{t('common.subject')}</label>
            <select id={ids.subject} className={styles.control} value={subjId} onChange={e => setSubjId(e.target.value)}>
              <option value="">{t('todo.noneSubject')}</option>
              {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel} htmlFor={ids.due}>{t('todo.dueDate')}</label>
            <input id={ids.due} type="date" className={styles.control} value={due} onChange={e => setDue(e.target.value)} />
          </div>
        </div>

        <fieldset className={styles.field}>
          <legend className={styles.fieldLabel}>{t('todo.recurrence')}</legend>
          <div className={styles.pills}>
            {recurOptions.map(o => (
              <label key={o.v || 'never'} className={styles.pill}>
                <input type="radio" name={ids.recur} value={o.v} checked={recur === o.v} onChange={() => setRecur(o.v)} />
                <span>{o.Icon && <o.Icon size={12} strokeWidth={2.2} aria-hidden="true" />}{t(o.key)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className={styles.field}>
          <legend className={styles.fieldLabel}>{t('todo.subtasks')}</legend>
          <div className={styles.subRows}>
            {subtasks.map((st, i) => (
              <div key={i} className={styles.subRow}>
                <input className={styles.control} value={st.text} onChange={e => setSubtaskText(i, e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSubtask(); } }}
                  placeholder={t('todo.subtaskPlaceholder')} aria-label={t('todo.subtaskPlaceholder')} />
                <button type="button" className={styles.subRemove} onClick={() => removeSubtask(i)}
                  aria-label={t('todo.removeSubtask')}>
                  <X size={14} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
            ))}
            <button type="button" className={styles.addSub} onClick={addSubtask}>
              <Plus size={14} strokeWidth={2.2} aria-hidden="true" /> {t('todo.addSubtask')}
            </button>
          </div>
        </fieldset>

        <div className={styles.editorActions}>
          {todo && (
            <button type="button" className={styles.dangerBtn} onClick={() => onDelete(todo.id)}>
              <Trash2 size={15} strokeWidth={2.2} aria-hidden="true" /> {t('common.delete')}
            </button>
          )}
          <span className={styles.spacer} />
          <button type="button" className={styles.ghostBtn} onClick={onClose}>{t('common.cancel')}</button>
          <Button type="submit" variant="primary" icon={todo ? Check : Pin} disabled={!title.trim()}>
            {todo ? t('common.save') : t('todo.pin')}
          </Button>
        </div>
      </motion.form>
    </motion.div>
  );
}

/* ──────────────────────────────── the page ──────────────────────────────── */

export default function PageTodo({ user, embedded = false }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('todo');
  const reduceMotion = useReducedMotion();

  const [todos, setTodos]           = useState([]);
  const [subjects, setSubjects]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState('all');
  const [filterSubj, setFilterSubj] = useState('');
  const [search, setSearch]         = useState('');
  const [editor, setEditor]         = useState(null);
  const [trayOpen, setTrayOpen]     = useState(false);
  const [announce, setAnnounce]     = useState('');
  const [today, setToday]           = useState(() => dayKey());
  const [autoDelete, setAutoDelete] = useState(() => {
    const v = localStorage.getItem('todo-autodelete');
    return v === null ? DEFAULT_AUTO_DELETE : v;
  });

  const todosRef = useRef([]);
  const autoDeleteRef = useRef(autoDelete);
  const spawnedRef = useRef(new Map()); // completed id → { id, json } of the occurrence it spawned
  const boardRef = useRef(null);
  const padRef = useRef(null);
  const trayBtnRef = useRef(null);
  const openerRef = useRef(null);
  const [basketRef, animateBasket] = useAnimate();

  useEffect(() => { localStorage.setItem('todo-autodelete', autoDelete); }, [autoDelete]);

  /** Write the whole list, as before (one field of the main document). */
  const save = useCallback(list => {
    if (!user) return;
    updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { todos: list })
      .catch(e => reportSaveError(e, 'Todo — save'));
  }, [user]);

  /** Apply one change to the latest list: one state update, one write, none if unchanged. */
  const mutate = useCallback(fn => {
    const prev = todosRef.current;
    const next = fn(prev);
    if (next === prev) return;
    todosRef.current = next;
    setTodos(next);
    save(next);
  }, [save]);

  const sweep = useCallback(() => {
    mutate(list => sweepDone(list, delayFor(autoDeleteRef.current), Date.now()));
  }, [mutate]);

  // ── Firestore subscription (todos + subjects), with an auto-delete pass ──
  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      const list = d.todos || [];
      todosRef.current = list;
      setTodos(list);
      setSubjects(d.subjects || []);
      setLoading(false);
      sweep();
    });
  }, [user, sweep]);

  // ── Keep sweeping while the page stays open, and when the tab comes back ──
  useEffect(() => {
    if (loading) return undefined;
    const tick = () => { setToday(dayKey()); sweep(); };
    const iv = setInterval(tick, SWEEP_EVERY_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loading, sweep]);

  function changeAutoDelete(v) {
    autoDeleteRef.current = v;
    setAutoDelete(v);
    sweep();
  }

  /** Tear a note off: it falls into the basket; a recurring task respawns in the same write. */
  function complete(id) {
    const task = todosRef.current.find(x => x.id === id);
    if (!task || task.done) return;

    const noteEl = boardRef.current?.querySelector(`[data-note-id="${id}"]`);
    exitPaths.set(id, reduceMotion ? { kind: 'fade' } : fallPath(noteEl, basketRef.current));

    // Keyboard users keep their place: focus moves to the next note (or the basket).
    const hadFocus = !!noteEl?.contains(document.activeElement);
    let focusNext = null;
    if (hadFocus) {
      const ids = [...(boardRef.current?.querySelectorAll('[data-note-id]') || [])].map(el => el.dataset.noteId);
      const at = ids.indexOf(String(id));
      focusNext = ids[at + 1] ?? ids[at - 1] ?? null;
    }

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let spawned = null;
    mutate(list => {
      const out = list.map(x => (x.id === id ? { ...x, done: true, doneAt: nowIso } : x));
      if (task.recur) {
        spawned = nextOccurrence(task, freshId(out), nowIso);
        out.push(spawned);
      }
      return sweepDone(out, delayFor(autoDeleteRef.current), now);
    });
    if (spawned) {
      spawnedRef.current.set(id, { id: spawned.id, json: JSON.stringify(spawned) });
      freshNotes.set(spawned.id, reduceMotion ? 0 : 0.45);
    }

    if (!reduceMotion && basketRef.current) {
      animateBasket(basketRef.current, { rotate: [0, -5, 4, -2, 0], y: [0, 3, 0] }, { duration: 0.45, delay: 0.6 });
    }
    setAnnounce(t('todo.movedToTray', { title: task.title }));

    if (hadFocus) {
      requestAnimationFrame(() => {
        const target = focusNext !== null
          ? boardRef.current?.querySelector(`[data-note-id="${focusNext}"] input[type="checkbox"]`)
          : trayBtnRef.current;
        (target || trayBtnRef.current)?.focus();
      });
    }
  }

  /** Put a done task back on the board (and drop its untouched spawned occurrence). */
  function undo(id) {
    const task = todosRef.current.find(x => x.id === id);
    if (!task) return;
    const spawned = spawnedRef.current.get(id);
    spawnedRef.current.delete(id);
    exitPaths.delete(id);
    freshNotes.set(id, 0);
    mutate(list => {
      let out = list.map(x => (x.id === id ? { ...x, done: false, doneAt: null } : x));
      if (spawned) {
        const copy = out.find(x => x.id === spawned.id);
        if (copy && JSON.stringify(copy) === spawned.json) {
          exitPaths.delete(spawned.id);
          out = out.filter(x => x.id !== spawned.id);
        }
      }
      return out;
    });
    setAnnounce(t('todo.putBack', { title: task.title }));
  }

  function handleDelete(id) {
    exitPaths.delete(id);
    mutate(list => list.filter(x => x.id !== id));
  }

  function handleToggleSubtask(todoId, subIdx) {
    mutate(list => list.map(x => {
      if (x.id !== todoId || !Array.isArray(x.subtasks)) return x;
      return { ...x, subtasks: x.subtasks.map((st, i) => (i === subIdx ? { ...st, done: !st.done } : st)) };
    }));
  }

  /** Open the editor, growing out of `fromEl` (the pad or the clicked note). */
  function openEditor(todo, fromEl) {
    let origin = null;
    if (fromEl) {
      const r = fromEl.getBoundingClientRect();
      origin = {
        dx: r.left + r.width / 2 - window.innerWidth / 2,
        dy: r.top + r.height / 2 - window.innerHeight / 2,
        scale: Math.min(1, Math.max(0.25, r.width / EDITOR_W)),
      };
    }
    openerRef.current = document.activeElement;
    setEditor({ todo, origin });
  }

  const closeEditor = useCallback(() => {
    setEditor(null);
    requestAnimationFrame(() => {
      const el = openerRef.current;
      (el?.isConnected ? el : padRef.current)?.focus();
    });
  }, []);

  function handleSave(data) {
    const editing = editor?.todo;
    if (editing) {
      mutate(list => list.map(x => (x.id === editing.id ? { ...x, ...data } : x)));
    } else {
      mutate(list => {
        const id = freshId(list);
        freshNotes.set(id, 0);
        return [...list, { id, ...data, done: false, createdAt: new Date().toISOString(), doneAt: null }];
      });
    }
    closeEditor();
  }

  function deleteFromEditor(id) {
    handleDelete(id);
    openerRef.current = padRef.current;
    closeEditor();
  }

  const closeTray = useCallback(() => setTrayOpen(false), []);

  // ── Derived data ──
  const subjectsById = useMemo(() => new Map(subjects.map(s => [s.id, s])), [subjects]);
  const openTasks = todos.filter(x => !x.done);
  const doneTasks = todos.filter(x => x.done);
  const total = todos.length;
  const overdueCount = openTasks.filter(x => isOverdue(x, today)).length;
  const todayDone = doneTasks.filter(x => doneDay(x) === today).length;
  const pct = total > 0 ? Math.round(doneTasks.length / total * 100) : 0;

  let visible = openTasks.filter(x => {
    if (filter === 'high') return x.priority === 'high';
    if (filter === 'overdue') return isOverdue(x, today);
    return true;
  });
  if (filterSubj) visible = visible.filter(x => String(x.subjId) === filterSubj);
  if (search) {
    const q = search.toLowerCase();
    visible = visible.filter(x => String(x.title || '').toLowerCase().includes(q));
  }
  visible.sort((a, b) => {
    const ao = isOverdue(a, today), bo = isOverdue(b, today);
    if (ao !== bo) return ao ? -1 : 1;
    const pd = (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1);
    if (pd !== 0) return pd;
    if (a.due && b.due) return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
    return 0;
  });

  if (loading) {
    return (
      <div className={styles.loading} data-embedded={embedded ? '' : undefined}>
        <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.5, repeat: Infinity }}>
          {t('common.loading')}
        </motion.div>
      </div>
    );
  }

  const filterTags = [
    { v: 'all',  label: t('todo.filterAll') },
    { v: 'high', label: t('todo.filterHigh') },
    ...(overdueCount > 0 || filter === 'overdue' ? [{ v: 'overdue', label: t('todo.filterOverdue') }] : []),
  ];

  const header = (
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('todo.pageTitle')}</h1>
          <p className={styles.summary} data-tour="tour-todo-stats">
            <span>{t('todo.summaryTodo', { count: openTasks.length })}</span>
            {overdueCount > 0 && <span data-tone="late">{t('todo.summaryOverdue', { count: overdueCount })}</span>}
            <span>{t('todo.summaryDone', { pct })}</span>
            {todayDone > 0 && (
              <span data-tone="good">
                <Flame size={13} strokeWidth={2.2} aria-hidden="true" /> {t('todo.doneToday', { count: todayDone })}
              </span>
            )}
          </p>
          <div className={styles.progress} style={{ '--pct': `${pct}%` }} aria-hidden="true"><span /></div>
        </div>
        <TourButton onClick={tour.start} label={t('common.guidedTour')} />
      </header>
  );

  return (
    <div className={styles.page} data-embedded={embedded ? '' : undefined}
      style={embedded ? undefined : { maxWidth: PAGE_MAX_W }}>
      {!embedded && header}

      <div className={styles.frame}>
        {embedded && header}
        <section ref={boardRef} className={styles.board} aria-label={t('todo.boardLabel')} data-tour="tour-todo-list">
          <div className={styles.strip}>
            <button ref={padRef} type="button" className={styles.pad} aria-haspopup="dialog"
              onClick={e => openEditor(null, e.currentTarget)}>
              <span className={styles.padSheet} aria-hidden="true" />
              <span className={styles.padSheet} aria-hidden="true" />
              <span className={styles.padTop}>
                <Plus size={22} strokeWidth={2.4} aria-hidden="true" />
                <span>{t('todo.modalNew')}</span>
              </span>
            </button>

            <div className={styles.filters} data-tour="tour-todo-filters" role="group" aria-label={t('todo.filtersLabel')}>
              {filterTags.map(f => (
                <button key={f.v} type="button" className={styles.tag} aria-pressed={filter === f.v}
                  data-kind={f.v} onClick={() => setFilter(f.v)}>
                  {f.label}
                </button>
              ))}
              {subjects.length > 0 && (
                <select className={styles.tagSelect} value={filterSubj} onChange={e => setFilterSubj(e.target.value)}
                  aria-label={t('todo.allSubjects')}>
                  <option value="">{t('todo.allSubjects')}</option>
                  {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
                </select>
              )}
              <label className={styles.search}>
                <Search size={13} strokeWidth={2.2} aria-hidden="true" />
                <input value={search} onChange={e => setSearch(e.target.value)} type="search"
                  placeholder={t('common.search')} aria-label={t('common.search')} />
              </label>
            </div>
          </div>

          <ul className={styles.notes} role="list">
            <AnimatePresence mode="popLayout" initial={false} custom={exitPaths}>
              {visible.map(x => (
                <Note key={x.id} todo={x} subject={subjectsById.get(x.subjId)} today={today}
                  reduceMotion={reduceMotion} onComplete={complete} onEdit={openEditor}
                  onToggleSubtask={handleToggleSubtask} />
              ))}
            </AnimatePresence>
          </ul>

          {visible.length === 0 && (
            <p className={styles.emptyNote}>
              <span className={styles.emptyPin} aria-hidden="true" />
              {openTasks.length === 0 ? t('todo.emptyAll') : t('todo.emptyFiltered')}
            </p>
          )}

          <DoneTray basketRef={basketRef} buttonRef={trayBtnRef} done={doneTasks} subjectsById={subjectsById}
            today={today} open={trayOpen} onToggle={() => setTrayOpen(o => !o)} onClose={closeTray}
            onUndo={undo} onDelete={handleDelete} autoDelete={autoDelete} onAutoDelete={changeAutoDelete}
            reduceMotion={reduceMotion} />
        </section>
      </div>

      <p className={styles.srOnly} role="status" aria-live="polite">{announce}</p>

      <AnimatePresence>
        {editor && (
          /* new tasks go to active subjects; a task keeps its archived subject */
          <NoteEditor draft={editor} reduceMotion={reduceMotion}
            subjects={subjects.filter(s => !isArchived(s) || String(s.id) === String(editor.todo?.subjId ?? ''))}
            onSave={handleSave} onDelete={deleteFromEditor} onClose={closeEditor} />
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}
