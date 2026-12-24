/**
 * PagePlanning — Weekly drag & drop study planner (+ month view).
 * --------------------------------------------------------------------------
 * Blocks live in `users/{uid}/data/main` under `blocks` (and a `nid` counter);
 * week templates live in `users/{uid}/data/templates`. A block is either a
 * revision block (tied to a subject) or a custom block (label + color). Blocks
 * carry { day(0-6), hour, dur, status, weekOffset, dateStr, ... } and are
 * positioned on a time grid (PX_H px per hour). A block is pinned to its
 * calendar date (`dateStr`); `weekOffset` is relative to the week the block was
 * written in, so it is only read for legacy blocks that have no `dateStr`
 * (see isInWeek). Supports drag from the subject
 * sidebar, drag-move, resize, undo/redo, templates, print and a guided tour.
 * Imported .ics calendars (`users/{uid}/data/calendars`, fetched through the
 * calendar worker on each open) are overlaid read-only on the week and month views.
 *
 * Toolbar: two rows with one job each — where you are (arrows, period title,
 * Today, Week/Month) then what you can do (import a calendar, auto plan,
 * print, undo/redo, and a "more" menu for templates and time range). Printing
 * renders the week sheet on demand, outside the app (printWeekSheet). The same
 * arrows drive the week and the month view. While the user has no calendar, a
 * dismissible invitation to import one sits above the grid (dismissal is kept
 * in localStorage under PROMO_KEY, device-local, never in Firestore).
 *
 * Below the subjects, an "Add a subject" tile opens the subject manager
 * (`onManageSubjects`, AppPage's subject dialog).
 *
 * A revision block's menu (right click or long press) offers "My notes" to
 * the accounts that have notebooks (lib/notebookLinks): the notebooks tab,
 * filtered on the block's subject — and its chapter when it covers just one.
 *
 * Spaced reviews (lib/reviewDays): a day that has reviews due shows one
 * discreet marker in its header — week, mobile day and month views — with the
 * count; tapping it lists them, with a link to the Rév. J page. Nothing is
 * added to the grid and nothing is scheduled.
 *
 * The to-do list hangs above the planning on a cord (components/TodoCord):
 * pulled or clicked, it comes down over the page. The cord shows the number of
 * open tasks, read from the same `main` document. Gated by the "todo" flag.
 *
 * Under the planning, the exam timeline (components/ExamTimeline): the dated
 * exams on a line, with the spaced reviews of the same days kept discreet (a
 * dot per day, a marker per week), the subjects without a date named below
 * it. Gated by the "exams" flag.
 *
 * Props: { user, onNavigate(tab), onManageSubjects() }
 */

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc, getDoc, setDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import MonthView from '../components/MonthView';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import {
  Plus, Pencil, BookOpen, Target, CheckSquare, Square, ArrowDown, Trash2,
  ClipboardList, Save, Printer, GraduationCap, Check, RotateCcw, Undo2, Redo2, Wand2,
  CalendarPlus, Gauge, ChevronLeft, ChevronRight, MoreHorizontal, Clock, X, NotebookPen, BookPlus,
  CalendarRange,
} from 'lucide-react';
import { canUseNotebooks, setNotebooksIntent } from '../lib/notebookLinks';
import { Button } from '../components/ui';
import { RADIUS } from '../components/ui/scale';
import { useTranslation } from '../i18n';
import { formatDuration } from '../lib/duration';
import { inkOn } from '../lib/contrast';
import { shortDayName, fullDayName } from '../lib/dayNames';
import { pendingAutoBlocks } from '../lib/autoPlan';
import { activeSubjects } from '../lib/subjectArchive';
import { weekDateStrings } from '../lib/weeklyRecap';
import AutoPlanModal from '../components/AutoPlanModal';
import ReviewDayMarker from '../components/ReviewDayMarker';
import ExamTimeline from '../components/ExamTimeline';
import TodoCord from '../components/TodoCord';
import { pendingReviews, reviewsByDay } from '../lib/reviewDays';
import { dayKey } from '../lib/dayKeys';
import { useFeature } from '../lib/appConfig';
import { useMediaQuery } from '../lib/useMediaQuery';
import { reportSaveError } from '../lib/notify';
import { CalendarsModal, CalendarPromo, ExternalEventBlock, AllDayEventChips } from '../components/ExternalCalendars';
import {
  subscribeCalendars, saveCalendars, fetchExternalEvents, eventsForDay, DEFAULT_CALENDAR_COLOR, isCalendarWorkerAvailable,
} from '../lib/externalCalendars';

// ── Constants ──
const PX_H     = 56;
const HEAD_H   = 46;   // sticky day-header row of the desktop grid
const HEAD_H_REVIEWS = 68; // the same row in a week with review chips under the dates
const LOAD_H   = 22;   // sticky week-load row, right under the day headers
const SLOT_H   = 0.25; // planner granularity: blocks snap to quarter hours
const UNDO_MAX = 50;

// ── Toolbar look ──
// One height and one shape for every toolbar control: the old header was a
// row of 30 px icon squares that all looked alike and said nothing.
const TOOL_H      = 34;
/** The toolbar column the to-do cord hangs in (TodoCord's cord box is 72 px). */
const CORD_SLOT   = 72;
const ICON_BTN    = { width: TOOL_H, height: TOOL_H, padding: 0 };
const TEXT_BTN    = { height: TOOL_H, padding: '0 14px' };
const ACCENT_TINT = { background: 'var(--accent-subtle)', color: 'var(--accent)' };

/** Device-local flag: the user dismissed the "import your schedule" invitation. */
const PROMO_KEY = 'blokly-planning-calendar-promo';

/**
 * Exam-day text colour. Raw `--warning` is a pale yellow/orange on the light
 * themes (≈2:1 on cream), so it is pulled toward the theme's text colour:
 * darker on light themes, lighter on dark ones, readable on both.
 */
const EXAM_INK  = 'color-mix(in srgb, var(--warning) 55%, var(--text-primary))';
/** Tinted header backgrounds, mixed into the opaque nav colour so the sticky
 *  header still hides the blocks scrolling underneath it. */
const EXAM_HEAD  = 'color-mix(in srgb, var(--warning) 16%, var(--bg-nav))';
const TODAY_HEAD = 'color-mix(in srgb, var(--accent) 14%, var(--bg-nav))';

function readPromoDismissed() {
  try { return localStorage.getItem(PROMO_KEY) === 'dismissed'; } catch { return false; }
}

function getWeekStart(offset = 0) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dow = today.getDay();
  const mon = new Date(today);
  mon.setDate(today.getDate() - (dow === 0 ? 6 : dow - 1) + offset * 7);
  return mon;
}

/**
 * Compact hour label, locale-aware: FR "8h" / "8h15", else "8:00" / "8:15".
 * The ONE clock formatter of the planner — the axis, the blocks, the pickers
 * and the printed sheet all go through it, so they cannot drift apart again.
 * The hour is deliberately not zero-padded: "08h" next to "8:00" was the
 * clearest sign that two different formatters were at work.
 */
/** Solid light version of a hex colour (blended 85% with white) — used for the
 *  print grid so blocks have an opaque tint instead of a transparent overlay. */
function printTint(hex) {
  const h = (hex || '').replace('#', '');
  if (h.length !== 6) return '#f0f0f0';
  const mix = c => Math.round(c + (255 - c) * 0.85);
  const to2 = c => c.toString(16).padStart(2, '0');
  return `#${to2(mix(parseInt(h.slice(0, 2), 16)))}${to2(mix(parseInt(h.slice(2, 4), 16)))}${to2(mix(parseInt(h.slice(4, 6), 16)))}`;
}

function fmtH(h, lang) {
  const hh = Math.floor(h);
  const mm = String(Math.round((h % 1) * 60)).padStart(2, '0');
  if (lang === 'fr') return mm === '00' ? `${hh}h` : `${hh}h${mm}`;
  return `${hh}:${mm}`;
}

/**
 * The printed week: a landscape time grid, hours down the left, days across
 * the top, the blocks in their slots with the subjects' colours. Rendered
 * only when printing (printWeekSheet), never with the page.
 * Props: { title, days: [{ name, date }], blocks (the week's), subjects (all,
 *   for names and colours), startH, totalH, lang }
 */
function PrintSheet({ title, days, blocks, subjects, startH, totalH, lang }) {
  // Height per hour (mm) chosen so the whole window roughly fills a
  // landscape page, whatever the user's start/end hour window.
  const printHourMm = Math.max(6, Math.min(24, 176 / Math.max(1, totalH)));
  const bodyH = `${totalH * printHourMm}mm`;
  const dayCol = dayIdx => blocks.filter(b => b.day === dayIdx).sort((a, b) => a.hour - b.hour);
  return (
    <div className="blokly-planning-print">
      <div style={{ fontSize: 13, fontWeight: 700, color: '#000', marginBottom: '2mm' }}>{title}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '11mm repeat(7, 1fr)', width: '100%', border: '1px solid #999' }}>
        {/* Header row: corner + 7 day headers */}
        <div style={{ borderRight: '1px solid #999', borderBottom: '1px solid #999', height: '9mm' }} />
        {days.map((d, i) => (
          <div key={'h' + i} style={{ borderRight: i < 6 ? '1px solid #999' : 'none', borderBottom: '1px solid #999',
            height: '9mm', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            background: '#eee', color: '#000', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
            <span style={{ fontSize: '9pt', fontWeight: 700 }}>{d.name}</span>
            <span style={{ fontSize: '7pt', color: '#555' }}>{d.date}</span>
          </div>
        ))}

        {/* Hour column */}
        <div style={{ position: 'relative', height: bodyH, borderRight: '1px solid #999' }}>
          {Array.from({ length: totalH }, (_, i) => (
            <div key={i} style={{ position: 'absolute', top: `${i * printHourMm}mm`, right: '1mm', fontSize: '7pt', color: '#444', lineHeight: 1 }}>
              {startH + i}h
            </div>
          ))}
        </div>

        {/* 7 day columns with hour ruling + blocks */}
        {days.map((_, dayIdx) => (
          <div key={'d' + dayIdx} style={{ position: 'relative', height: bodyH, borderRight: dayIdx < 6 ? '1px solid #ccc' : 'none' }}>
            {/* Hour lines (solid) + half-hours (dotted) */}
            {Array.from({ length: totalH }, (_, i) => (
              <div key={i}>
                <div style={{ position: 'absolute', top: `${i * printHourMm}mm`, left: 0, right: 0, borderTop: '1px solid #ccc' }} />
                <div style={{ position: 'absolute', top: `${(i + 0.5) * printHourMm}mm`, left: 0, right: 0, borderTop: '1px dotted #e5e5e5' }} />
              </div>
            ))}
            {/* Blocks */}
            {dayCol(dayIdx).map(b => {
              const subj = subjects.find(s => s.id === b.subj);
              const name = b.type === 'custom' ? (b.label || '—') : (subj?.name || '?');
              const col = b.type === 'custom' ? (b.color || '#9B59B6') : (subj?.color || '#4A90D9');
              const h = b.dur * printHourMm;
              return (
                <div key={b.id} style={{ position: 'absolute', top: `${(b.hour - startH) * printHourMm}mm`, height: `${Math.max(h, 4)}mm`,
                  left: '0.5mm', right: '0.5mm', overflow: 'hidden', borderRadius: '2px', padding: '0.5mm 1mm',
                  background: b.status === 'done' ? '#f3f3f3' : printTint(col), borderLeft: `3px solid ${col}`,
                  printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
                  <div style={{ fontSize: '7.5pt', fontWeight: 700, color: '#000', lineHeight: 1.1,
                    textDecoration: b.status === 'done' ? 'line-through' : 'none' }}>{name}{b.status === 'done' ? ' ✓' : ''}</div>
                  {h > 8 && <div style={{ fontSize: '6.5pt', color: '#555' }}>{fmtH(b.hour, lang)}–{fmtH(b.hour + b.dur, lang)}</div>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Id of the node that holds the sheet while it prints. */
const PRINT_HOST_ID = 'blokly-print-host';

/**
 * Prints the week sheet. The sheet is rendered once, into a node added to
 * <body> outside the app, with its own print rules: the app (#root, open
 * dialogs) is display:none on paper, so the browser lays out one page instead
 * of the whole app. That was the slow part, along with blank pages from
 * visibility:hidden. The node does not depend on the page that asked for it:
 * changing tab while the print dialog is open (asynchronous on iPad and
 * Safari) still prints the planning. The node goes on `afterprint`, or at the
 * next print if a browser never sends that event.
 */
function printWeekSheet(sheetProps) {
  document.getElementById(PRINT_HOST_ID)?.dispatchEvent(new Event('blokly-print-done'));

  const host = document.createElement('div');
  host.id = PRINT_HOST_ID;
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => root.render(
    <>
      <style>{`
        @media screen { #${PRINT_HOST_ID} { display: none; } }
        @media print {
          @page { size: landscape; margin: 8mm; }
          body > :not(#${PRINT_HOST_ID}) { display: none !important; }
          #${PRINT_HOST_ID} { display: block; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>
      <PrintSheet {...sheetProps} />
    </>,
  ));

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.removeEventListener('afterprint', cleanup);
    host.remove(); // at once: a new sheet may be about to print
    setTimeout(() => root.unmount(), 0); // outside the event that ended the print
  };
  window.addEventListener('afterprint', cleanup);
  host.addEventListener('blokly-print-done', cleanup);
  window.print();
}

/**
 * Quarter-hour ticks for the hour gutter. The grid itself only draws hour and
 * half-hour lines; these short marks at :15 / :30 / :45 show the snap steps
 * without adding lines across the columns.
 */
function QuarterTicks({ hours }) {
  return Array.from({ length: hours }, (_, i) => [0.25, 0.5, 0.75].map(q => (
    <div key={`${i}-${q}`} aria-hidden="true"
      style={{ position: 'absolute', top: (i + q) * PX_H, right: 0, width: q === 0.5 ? 7 : 4,
        borderTop: '1px solid var(--border-strong)', pointerEvents: 'none' }} />
  )));
}

/**
 * Colour scale of a day's planned load (hours still to do): the bar is full at
 * 10 h, amber past 5 h, red past 8 h. Shared by the desktop load row and the
 * mobile load card so both always read the same.
 */
function loadTone(hours) {
  const pct = Math.min(hours / 10, 1);
  const color = pct > .8 ? '#E74C3C' : pct > .5 ? '#F1C40F' : '#27AE60';
  return { pct, color };
}

/** Round a decimal hour to the nearest planner slot (quarter hour). */
const snapToSlot = h => Math.round(h / SLOT_H) * SLOT_H;

function snapHour(y, top, startH, pxH) {
  const raw = (y - top) / pxH + startH;
  return Math.max(startH, Math.min(24 - SLOT_H, snapToSlot(raw)));
}

/**
 * Whether a block belongs to the displayed week. The block's own date decides:
 * `weekOffset` counts from the week it was written in, so reading it against
 * today's week made last week's Monday block reappear on every Monday. It is
 * only a fallback for legacy blocks written before `dateStr` existed.
 * `weekDates` is the Set of the week's seven `dateStr` values (weekDateStrings).
 */
function isInWeek(b, weekDates, wkOff) {
  return b.dateStr ? weekDates.has(b.dateStr) : b.weekOffset === wkOff;
}

/** Whether two blocks sit on the same calendar day (same fallback rule as isInWeek). */
function isSameDay(a, b) {
  if (a.dateStr && b.dateStr) return a.dateStr === b.dateStr;
  return a.day === b.day && a.weekOffset === b.weekOffset;
}

function findFreeSlot(blocks, newBlock) {
  const same = blocks.filter(b => isSameDay(b, newBlock) && b.id !== newBlock.id);
  let h = newBlock.hour;
  let tries = 0;
  while (tries < 48) {
    const overlap = same.find(b => h < b.hour + b.dur && h + newBlock.dur > b.hour);
    if (!overlap) return h;
    h = overlap.hour + overlap.dur;
    tries++;
  }
  return newBlock.hour;
}

/** Localized weekday arrays (0=Mon … 6=Sun), from the shared lib/dayNames. */
function useDayNames() {
  const { formatDate } = useTranslation();
  const daysShort = useMemo(() => Array.from({ length: 7 }, (_, i) => shortDayName(formatDate, i)), [formatDate]);
  const daysFull  = useMemo(() => Array.from({ length: 7 }, (_, i) => fullDayName(formatDate, i)), [formatDate]);
  return { daysShort, daysFull };
}

// ── Block modal (add + edit) ──
function BlockModal({ block, weekStart, subjects, onSave, onClose, mode = 'add' }) {
  const { t, lang } = useTranslation();
  const { daysFull } = useDayNames();
  const [subjId, setSubjId]   = useState(block?.subj || subjects[0]?.id || '');
  const [day, setDay]         = useState(block?.day ?? 0);
  const [hour, setHour]       = useState(block?.hour ?? 8);
  const [dur, setDur]         = useState(block?.dur ?? 2);
  const [task, setTask]       = useState(block?.task || '');
  const [notes, setNotes]     = useState(block?.notes || '');
  const [status, setStatus]   = useState(block?.status || 'todo');
  const [chapSel, setChapSel] = useState(block?.chapters || []);
  const [isCustom, setIsCustom] = useState(block?.type === 'custom');
  const [customLabel, setCustomLabel] = useState(block?.label || '');
  const [customColor, setCustomColor] = useState(block?.color || '#9B59B6');

  const subj = subjects.find(s => s.id === subjId);
  const dateForDay = useMemo(() => {
    const d = new Date(weekStart); d.setDate(weekStart.getDate() + day); return d;
  }, [weekStart, day]);

  // Quarter hours, plus the block's own start when it is off that grid (the
  // automatic plan places sessions to the 5 minutes), so it shows as it is.
  const hours = [...new Set([...Array.from({ length: 24 / SLOT_H }, (_, i) => i * SLOT_H), hour])].sort((a, b) => a - b);
  const durations = [...new Set([0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, dur])].sort((a, b) => a - b);

  const inp = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong)',
    background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box', outline: 'none' };

  function handleSave() {
    const b = {
      ...block,
      type: isCustom ? 'custom' : 'rev',
      subj: isCustom ? null : subjId,
      label: isCustom ? customLabel : '',
      color: isCustom ? customColor : (subj?.color || '#4A90D9'),
      day, hour, dur, task, notes, status,
      chapters: chapSel,
      weekOffset: block?.weekOffset ?? 0,
      dateStr: dateForDay.toISOString().slice(0, 10),
    };
    onSave(b);
    onClose();
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(5,5,12,.7)', backdropFilter: 'blur(12px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .94, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .94, y: 16 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18,
          padding: '1.5rem', width: 440, maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto',
          display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--card-shadow)' }}>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ color: 'var(--text-primary)', fontWeight: 800, fontSize: '1rem', margin: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              {mode === 'add' ? <Plus size={15} strokeWidth={2.4} /> : <Pencil size={14} strokeWidth={2.2} />}
              {mode === 'add' ? t('planning.newBlock') : t('planning.editBlock')}
            </span>
          </h3>
          <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>×</button>
        </div>

        {/* Type toggle */}
        <div style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 3, borderRadius: 10, border: '1px solid var(--border)' }}>
          {[{ v: false, Icon: BookOpen, l: t('planning.typeRev') }, { v: true, Icon: Target, l: t('planning.typeCustom') }].map(({ v, Icon, l }) => (
            <button key={String(v)} onClick={() => setIsCustom(v)}
              style={{ flex: 1, padding: '6px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: '.78rem', fontWeight: 500,
                background: isCustom === v ? 'var(--accent-subtle)' : 'transparent',
                color: isCustom === v ? 'var(--accent)' : 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                <Icon size={13} strokeWidth={2.2} /> {l}
              </span>
            </button>
          ))}
        </div>

        {isCustom ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.label')} *</label>
              <input value={customLabel} onChange={e => setCustomLabel(e.target.value)} placeholder={t('planning.labelPlaceholder')} style={inp} autoFocus />
            </div>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.color')}</label>
              <input type="color" value={customColor} onChange={e => setCustomColor(e.target.value)}
                style={{ width: 40, height: 32, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'transparent' }} />
            </div>
          </div>
        ) : (
          <div>
            <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('common.subject')}</label>
            <select value={subjId} onChange={e => setSubjId(parseInt(e.target.value, 10))} style={inp}>
              {subjects.map(s => <option key={s.id} value={s.id} style={{ background: 'var(--bg-modal)' }}>{s.name}</option>)}
            </select>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.day')}</label>
            <select value={day} onChange={e => setDay(parseInt(e.target.value, 10))} style={inp}>
              {daysFull.map((d, i) => <option key={i} value={i} style={{ background: 'var(--bg-modal)' }}>{d}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.startHour')}</label>
            <select value={hour} onChange={e => setHour(parseFloat(e.target.value))} style={inp}>
              {hours.map(h => <option key={h} value={h} style={{ background: 'var(--bg-modal)' }}>{fmtH(h, lang)}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.duration')}</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {durations.map(d => (
              <button key={d} onClick={() => setDur(d)}
                style={{ padding: '6px 10px', borderRadius: 8,
                  border: `1px solid ${dur === d ? 'var(--accent)' : 'var(--border)'}`,
                  background: dur === d ? 'var(--accent-subtle)' : 'transparent',
                  color: dur === d ? 'var(--accent)' : 'var(--text-muted)', fontSize: '.75rem', cursor: 'pointer' }}>
                {d < 1 ? t('planning.durationMinutes', { count: Math.round(d * 60) }) : formatDuration(d, lang)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.status')}</label>
          <div style={{ display: 'flex', gap: 6 }}>
            {[{ v: 'todo', l: t('planning.todo') }, { v: 'done', l: `✓ ${t('planning.done')}` }].map(({ v, l }) => (
              <button key={v} onClick={() => setStatus(v)}
                style={{ flex: 1, padding: '7px', borderRadius: 8,
                  border: `1px solid ${status === v ? (v === 'done' ? 'rgba(39,174,96,.4)' : 'var(--accent-glow)') : 'var(--border)'}`,
                  background: status === v ? (v === 'done' ? 'rgba(39,174,96,.12)' : 'var(--accent-subtle)') : 'transparent',
                  color: status === v ? (v === 'done' ? 'var(--success)' : 'var(--accent)') : 'var(--text-muted)', fontSize: '.78rem', cursor: 'pointer' }}>
                {l}
              </button>
            ))}
          </div>
        </div>

        {!isCustom && subj?.chapters?.length > 0 && (
          <div>
            <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>{t('planning.chaptersToStudy')}</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {subj.chapters.map((ch, i) => {
                const sel = chapSel.includes(i);
                return (
                  <button key={i} onClick={() => setChapSel(s => sel ? s.filter(x => x !== i) : [...s, i])}
                    style={{ padding: '5px 8px', borderRadius: 7,
                      border: `1px solid ${sel ? `${subj.color}70` : 'var(--border)'}`,
                      background: sel ? `${subj.color}22` : 'transparent',
                      color: sel ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: '.72rem', cursor: 'pointer', textAlign: 'left' }}>
                    {sel
                      ? <CheckSquare size={13} strokeWidth={2.2} style={{ verticalAlign: '-2px' }} />
                      : <Square size={13} strokeWidth={2.2} style={{ verticalAlign: '-2px' }} />} {t('planning.chapAbbrev', { count: i + 1 })} — {ch.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
            {t('planning.objective')} <span style={{ color: 'var(--text-placeholder)' }}>{t('planning.optionalParen')}</span>
          </label>
          <input value={task} onChange={e => setTask(e.target.value)} placeholder={t('planning.objectivePlaceholder')} style={inp} />
        </div>

        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('planning.notes')}</label>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2}
            style={{ ...inp, resize: 'vertical' }} placeholder={t('planning.notesPlaceholder')} />
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button onClick={onClose}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--border)',
              background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '.85rem' }}>
            {t('common.cancel')}
          </button>
          <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .98 }} onClick={handleSave}
            disabled={!isCustom && !subjId}
            style={{ flex: 2, padding: '10px', borderRadius: 10, border: 'none', background: '#4A90D9',
              color: '#fff', cursor: 'pointer', fontSize: '.85rem', fontWeight: 700 }}>
            {mode === 'add' ? t('planning.add') : t('common.save')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Context menu ──
function ContextMenu({ x, y, block, subject, onToggle, onEdit, onDelete, onMove, onOpenNotes, onClose }) {
  const { t, lang } = useTranslation();
  const ref = useRef(null);
  useEffect(() => {
    function h(e) { if (ref.current && !ref.current.contains(e.target)) onClose(); }
    document.addEventListener('mousedown', h);
    document.addEventListener('touchstart', h);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h); };
  }, [onClose]);

  const color = block.type === 'custom' ? (block.color || '#9B59B6') : (subject?.color || '#4A90D9');
  const done = block.status === 'done';

  const items = [
    { Icon: done ? RotateCcw : Check, label: done ? t('planning.markTodo') : t('planning.markDone'), action: () => { onToggle(block.id); onClose(); }, color: '#27AE60' },
    { Icon: Pencil, label: t('common.edit'), action: () => { onEdit(block); onClose(); }, color: '#4A90D9' },
    { Icon: ArrowDown, label: t('planning.moveToFree'), action: () => { onMove(block.id); onClose(); }, color: 'var(--text-secondary)' },
    ...(onOpenNotes && block.type !== 'custom' && subject
      ? [{ Icon: NotebookPen, label: t('planning.myNotes'), action: () => { onClose(); onOpenNotes(block); }, color: 'var(--accent)' }]
      : []),
    { Icon: Trash2, label: t('planning.delete'), action: () => { onDelete(block.id); onClose(); }, color: 'var(--danger)' },
  ];

  return (
    <motion.div ref={ref} initial={{ opacity: 0, scale: .92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .92 }}
      style={{ position: 'fixed', left: Math.min(x, window.innerWidth - 200), top: Math.min(y, window.innerHeight - 200),
        zIndex: 2000, background: 'var(--bg-modal)', backdropFilter: 'blur(16px)',
        border: '1px solid var(--border-strong)', borderRadius: 12, padding: '6px', minWidth: 190, boxShadow: 'var(--card-shadow)' }}>
      <div style={{ padding: '6px 10px', borderBottom: '1px solid var(--border)', marginBottom: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
          <span style={{ fontSize: '.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{block.type === 'custom' ? block.label : (subject?.name || '?')}</span>
        </div>
        <div style={{ fontSize: '.62rem', color: 'var(--text-muted)', marginTop: 2 }}>{fmtH(block.hour, lang)} · {formatDuration(block.dur, lang)}</div>
      </div>
      {items.map((item, i) => (
        <button key={i} onClick={item.action}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 10px',
            borderRadius: 8, border: 'none', background: 'transparent', color: item.color, fontSize: '.8rem', cursor: 'pointer', textAlign: 'left' }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,.06)'}
          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
          <item.Icon size={14} strokeWidth={2.2} style={{ flexShrink: 0 }} />
          {item.label}
        </button>
      ))}
    </motion.div>
  );
}

// ── Course block ──
/** Double-tap tolerance: how long between the two taps, and how far apart. */
const DOUBLE_TAP_MS = 450;
const DOUBLE_TAP_PX = 32;

function CourseBlock({ block, subject, onDelete, onToggle, onEdit, onMoveToFree, onOpenNotes, onResizeStart, isDragging, onDragStart, gridStartH = 0 }) {
  const { t, lang } = useTranslation();
  const tapRef  = useRef(null); // { t, x, y } of the previous tap
  const longRef = useRef(null);
  const touchToggleRef = useRef(0); // when touch last toggled, to ignore the synthetic dblclick
  const dragStartRef = useRef(null);
  const [ctxMenu, setCtxMenu] = useState(null);

  const color = block.type === 'custom' ? (block.color || '#9B59B6') : (subject?.color || '#4A90D9');
  const done = block.status === 'done';

  function handleContextMenu(e) {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({ x: e.clientX || e.touches?.[0]?.clientX || 200, y: e.clientY || e.touches?.[0]?.clientY || 200 });
  }

  function handleDoubleClick(e) {
    e.preventDefault(); e.stopPropagation();
    // A touch double-tap makes the browser synthesise a dblclick a moment
    // later. Without this guard it toggled a second time and undid the first,
    // which is why validating a block on mobile looked unreliable.
    if (Date.now() - touchToggleRef.current < 900) return;
    onToggle(block.id);
  }

  // Touch: double-tap = toggle, long press = context menu.
  //
  // The window is measured between the two touchstarts and used to be 300 ms,
  // which is shorter than a comfortable double tap — hence the misses. It is
  // now 450 ms, and the two taps must land close together so that a drag or
  // two deliberate taps on different blocks never count as one gesture.
  function handleTouchStart(e) {
    const now = Date.now();
    const touch = e.touches[0];
    const here = { x: touch.clientX, y: touch.clientY };

    longRef.current = setTimeout(() => {
      setCtxMenu({ x: here.x, y: here.y });
      longRef.current = null;
    }, 500);

    const prev = tapRef.current;
    const quick = prev && now - prev.t < DOUBLE_TAP_MS;
    const close = prev && Math.hypot(here.x - prev.x, here.y - prev.y) < DOUBLE_TAP_PX;

    if (quick && close) {
      clearTimeout(longRef.current);
      longRef.current = null;
      tapRef.current = null;
      touchToggleRef.current = now;
      // Confirm the toggle physically: on a small block the visual change is
      // easy to miss, and a silent miss is what makes a gesture feel broken.
      navigator.vibrate?.(15);
      onToggle(block.id);
    } else {
      tapRef.current = { t: now, ...here };
    }
  }
  function handleTouchEnd() { if (longRef.current) { clearTimeout(longRef.current); longRef.current = null; } }

  // The block is painted in a colour the student picked, so its label colour
  // has to be derived from that colour instead of being assumed white: on a
  // pale subject (yellow, mint) white text was unreadable.
  const ink = inkOn(color);
  // Which chapters this revision covers. BlockModal stores them as indices on
  // the block; numbers are the only form that fits a one-hour block.
  const chapterNums = (block.chapters || [])
    .filter(i => Number.isInteger(i))
    .sort((x, y) => x - y)
    .map(i => i + 1);
  const blockH = Math.max(PX_H * SLOT_H, block.dur * PX_H);
  const showChapters = chapterNums.length > 0 && blockH > 50;
  const top = (block.hour - gridStartH) * PX_H;

  return (
    <>
      <div
        onPointerDown={e => { dragStartRef.current = { x: e.clientX, y: e.clientY }; onDragStart(e, block); }}
        onPointerMove={e => {
          const s = dragStartRef.current;
          if (s && longRef.current && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) { clearTimeout(longRef.current); longRef.current = null; }
        }}
        onContextMenu={handleContextMenu}
        onDoubleClick={handleDoubleClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        style={{
          position: 'absolute', top: top + 1, left: 2, right: 2, height: blockH - 2,
          background: done ? `${color}28` : `${color}dd`,
          borderRadius: 8, padding: '4px 7px',
          cursor: isDragging ? 'grabbing' : 'grab',
          overflow: 'hidden', opacity: isDragging ? 0.35 : 1,
          border: `1px solid ${done ? `${color}50` : `${color}bb`}`,
          boxShadow: done ? 'none' : `0 2px 8px ${color}30`,
          transition: 'box-shadow .2s,opacity .15s,background .2s',
          zIndex: 2, userSelect: 'none', touchAction: 'none',
        }}
      >
        <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: '2px 4px' }}>
          <div style={{ fontSize: blockH > 40 ? '.82rem' : blockH > 25 ? '.72rem' : '.62rem', fontWeight: 800,
            color: done ? 'var(--text-muted)' : ink,
            textDecoration: done ? 'line-through' : 'none',
            textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis',
            display: '-webkit-box', WebkitLineClamp: blockH > 50 && !showChapters ? 2 : 1, WebkitBoxOrient: 'vertical' }}>
            {block.type === 'custom' ? block.label : (subject?.name || '?')}
          </div>
          {blockH > 42 && (
            <div style={{ fontSize: '.6rem', fontWeight: 500,
              color: done ? 'var(--text-muted)' : ink, opacity: done ? 1 : .78 }}>
              {fmtH(block.hour, lang)}–{fmtH(block.hour + block.dur, lang)}
            </div>
          )}
          {showChapters && (
            <div title={chapterNums.map(n => t('planning.chapAbbrev', { count: n })).join(', ')}
              style={{ maxWidth: '100%', fontSize: '.58rem', fontWeight: 700,
                color: done ? 'var(--text-muted)' : ink, opacity: done ? 1 : .88,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t('planning.chapAbbrev', { count: chapterNums[0] })}
              {chapterNums.length > 1 && `, ${chapterNums.slice(1).join(', ')}`}
            </div>
          )}
        </div>
        {/* Resize handle — stops pointerdown so it doesn't start a block drag */}
        <div onPointerDown={e => e.stopPropagation()}
          onMouseDown={e => { e.stopPropagation(); onResizeStart(e, block); }}
          style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 7,
            cursor: 'ns-resize', background: 'rgba(0,0,0,.1)', borderRadius: '0 0 8px 8px', touchAction: 'none' }} />
      </div>

      <AnimatePresence>
        {ctxMenu && (
          <ContextMenu x={ctxMenu.x} y={ctxMenu.y} block={block} subject={subject}
            onToggle={onToggle} onEdit={onEdit} onDelete={onDelete}
            onMove={onMoveToFree} onOpenNotes={onOpenNotes} onClose={() => setCtxMenu(null)} />
        )}
      </AnimatePresence>
    </>
  );
}

// ── Templates modal ──
function TemplatesModal({ weekBlocks, onApply, onClose, user }) {
  const { t, formatDate } = useTranslation();
  const [templates, setTemplates] = useState([]);
  const [tplName, setTplName]     = useState('');
  const [saving, setSaving]       = useState(false);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'users', user.uid, 'data', 'templates')).then(snap => {
      if (snap.exists()) setTemplates(snap.data().savedTemplates || []);
    });
  }, [user]);

  async function saveTemplate() {
    if (!tplName.trim()) return;
    setSaving(true);
    const tpl ={ id: Date.now(), name: tplName.trim(), blocks: weekBlocks, createdAt: new Date().toISOString() };
    const updated = [...templates, tpl];
    setTemplates(updated);
    await setDoc(doc(db, 'users', user.uid, 'data', 'templates'), { savedTemplates: updated });
    setTplName('');
    setSaving(false);
  }

  async function deleteTemplate(id) {
    const updated = templates.filter(tp => tp.id !== id);
    setTemplates(updated);
    await setDoc(doc(db, 'users', user.uid, 'data', 'templates'), { savedTemplates: updated });
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(12px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .94, y: 16 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18,
          padding: '1.5rem', width: 460, maxWidth: '100%', maxHeight: '80vh', overflowY: 'auto',
          display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ color: 'var(--text-primary)', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: 7 }}>
            <ClipboardList size={16} strokeWidth={2.2} /> {t('planning.templatesTitle')}
          </h3>
          <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>×</button>
        </div>

        {/* Save current week */}
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: '1rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Save size={13} strokeWidth={2.2} /> {t('planning.saveCurrentWeek')}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input value={tplName} onChange={e => setTplName(e.target.value)}
              placeholder={t('planning.templateName')}
              style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong)',
                background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.82rem', outline: 'none' }} />
            <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={saveTemplate} disabled={!tplName.trim() || saving}
              style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.78rem', fontWeight: 700, cursor: 'pointer' }}>
              {saving ? '…' : t('planning.saveBtn')}
            </motion.button>
          </div>
        </div>

        {/* Templates list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {templates.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)', fontSize: '.82rem' }}>
              {t('planning.noTemplates')}
            </div>
          ) : templates.map(tp => (
            <div key={tp.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
              background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '.84rem', fontWeight: 700, color: 'var(--text-primary)' }}>{tp.name}</div>
                <div style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>
                  {t('planning.blocksCount', { count: tp.blocks.length })} · {formatDate(tp.createdAt)}
                </div>
              </div>
              <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }}
                onClick={() => { onApply(tp.blocks); onClose(); }}
                style={{ padding: '5px 12px', borderRadius: 8, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.75rem', fontWeight: 700, cursor: 'pointer' }}>
                {t('planning.apply')}
              </motion.button>
              <button onClick={() => deleteTemplate(tp.id)}
                aria-label={t('planning.delete')}
                style={{ width: 26, height: 26, borderRadius: 7, border: '1px solid var(--danger)', background: 'transparent', color: 'var(--danger)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <Trash2 size={13} strokeWidth={2.2} />
              </button>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * Unified pointer-based drag for the planner — works with both mouse and touch
 * (the previous native HTML5 drag-and-drop ignored touchscreens entirely and
 * was flaky elsewhere). A drag only starts once the pointer moves past a small
 * threshold, so taps/clicks still work; drop targets are the day columns tagged
 * with `data-plan-day`, resolved via elementFromPoint so the same code serves
 * the mobile (single column) and desktop (7 columns) layouts.
 *
 * @param startHRef ref to the grid's first hour (kept fresh by the caller)
 * @param onDropRef ref to onDrop(src, { day, hour }) (kept fresh by the caller)
 * @returns { drag, startDrag } — `drag` is the live drag ({ src, hover, x, y,
 *          label, color }) or null; `startDrag(e, src, opts)` arms a drag on
 *          pointerdown (opts: { label, color, onEnd }).
 */
function usePointerDrag(startHRef, onDropRef) {
  const [drag, setDrag] = useState(null);
  const pending = useRef(null);

  useEffect(() => {
    function findTarget(x, y) {
      const el = document.elementFromPoint(x, y);
      const col = el && el.closest ? el.closest('[data-plan-day]') : null;
      if (!col) return null;
      const day = parseInt(col.getAttribute('data-plan-day'), 10);
      if (Number.isNaN(day)) return null;
      const rect = col.getBoundingClientRect();
      return { day, hour: snapHour(y, rect.top, startHRef.current, PX_H) };
    }
    function onMove(e) {
      const p = pending.current;
      if (!p) return;
      if (!p.active) {
        if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 8) return;
        p.active = true;
      }
      e.preventDefault();
      setDrag({ src: p.src, hover: findTarget(e.clientX, e.clientY), x: e.clientX, y: e.clientY, label: p.label, color: p.color });
    }
    function onUp(e) {
      const p = pending.current;
      pending.current = null;
      if (p && p.active) {
        const target = findTarget(e.clientX, e.clientY);
        if (target) onDropRef.current(p.src, target);
      }
      setDrag(null);
      if (p && p.onEnd) p.onEnd();
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [startHRef, onDropRef]);

  const startDrag = useCallback((e, src, opts = {}) => {
    if (typeof e.button === 'number' && e.button !== 0) return; // left button / touch / pen only
    pending.current = { src, startX: e.clientX, startY: e.clientY, active: false, ...opts };
  }, []);

  return { drag, startDrag };
}

// ── "More" menu ──
/**
 * The toolbar's overflow menu: the occasional tools (templates, time range,
 * print) get a label here instead of being one more unexplained icon.
 * Closes on outside click, Escape, or after picking an item.
 *
 * @param items [{ Icon, label, onSelect, active? }]
 */
function MoreMenu({ items }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const firstItemRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e) { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); }
    function onKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    firstItemRef.current?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <Button icon={MoreHorizontal} onClick={() => setOpen(o => !o)}
        aria-label={t('planning.moreTools')} title={t('planning.moreTools')}
        aria-haspopup="menu" aria-expanded={open}
        style={{ ...ICON_BTN, ...(open ? ACCENT_TINT : null) }} />
      <AnimatePresence>
        {open && (
          <motion.div role="menu" aria-label={t('planning.moreTools')}
            initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: .15, ease: 'easeOut' }}
            style={{ position: 'absolute', top: TOOL_H + 6, right: 0, zIndex: 50, minWidth: 220,
              padding: 6, borderRadius: RADIUS.md, background: 'var(--bg-modal)',
              border: '1px solid var(--border)', boxShadow: 'var(--card-shadow)' }}>
            {items.map(({ Icon, label, onSelect, active }, i) => (
              <button key={label} ref={i === 0 ? firstItemRef : undefined} role="menuitem" className="plan-menu-item"
                onClick={() => { setOpen(false); onSelect(); }}
                style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '9px 10px',
                  borderRadius: RADIUS.sm, border: 'none', cursor: 'pointer', textAlign: 'left',
                  fontSize: '.8rem', fontWeight: 600, fontFamily: 'var(--font-family)',
                  color: active ? 'var(--accent)' : 'var(--text-primary)' }}>
                <Icon size={15} strokeWidth={2.2} aria-hidden="true"
                  style={{ flexShrink: 0, color: active ? 'var(--accent)' : 'var(--text-secondary)' }} />
                {label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Page ──
export default function PagePlanning({ user, onNavigate, onManageSubjects }) {
  const { t, lang, formatDate } = useTranslation();
  const { daysShort, daysFull } = useDayNames();
  // Every subject (a block finds its name and colour here, archived or not);
  // what is planned from reads the active ones only (lib/subjectArchive).
  const [subjects, setSubjects] = useState([]);
  const planSubjects = useMemo(() => activeSubjects(subjects), [subjects]);
  const [blocks, setBlocks]     = useState([]);
  const [srData, setSrData]     = useState({}); // spaced reviews, read for the day markers only
  const [revCounts, setRevCounts] = useState({}); // revision counters and pass targets, read by the automatic plan
  const [openTodos, setOpenTodos] = useState(0); // open to-do tasks, shown on the cord
  const [loading, setLoading]   = useState(true);
  const [wkOff, setWkOff]       = useState(0);
  const [monthOff, setMonthOff] = useState(0); // month view: months from the current one
  const [view, setView]         = useState('week');
  // "My notes" on a revision block: the notebooks tab, filtered on its subject
  // (and on its chapter when the block covers exactly one).
  const openNotebooks = onNavigate && canUseNotebooks(user)
    ? block => { setNotebooksIntent(block.subj, block.chapters?.length === 1 ? block.chapters[0] : null); onNavigate('notebooks'); }
    : null;

  // Time-window settings.
  const [startH, setStartH] = useState(0);
  const [endH, setEndH]     = useState(24);
  const [showSettings, setShowSettings] = useState(false);

  // Undo/redo.
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });

  // Drag & drop.
  // Modals.
  const [addModal, setAddModal]         = useState(null);
  const [editBlock, setEditBlock]       = useState(null);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showCalendars, setShowCalendars] = useState(false);
  const [showAutoPlan, setShowAutoPlan]   = useState(false);
  // Tools an administrator can close from the console (lib/features.js).
  const autoPlanOpen = useFeature('autoPlan');
  const todoOpen = useFeature('todo');   // the to-do cord above the planning
  const examsOpen = useFeature('exams'); // the exam timeline under it
  const calendarOpen = useFeature('calendarImport');

  // Imported (.ics) calendars — read-only overlay, never merged into `blocks`.
  const [calendars, setCalendars]           = useState([]);
  // False until the first snapshot: without it the "import your schedule"
  // invitation flashed for users who already have calendars.
  const [calendarsReady, setCalendarsReady] = useState(false);
  const [promoDismissed, setPromoDismissed] = useState(readPromoDismissed);
  const [externalEvents, setExternalEvents] = useState([]);
  const [calendarErrors, setCalendarErrors] = useState({});
  const [calendarServiceDown, setCalendarServiceDown] = useState(false);

  const nidRef  = useRef(1000);
  const gridRef = useRef(null);
  const TOTAL_H = endH - startH;
  const GRID_H  = TOTAL_H * PX_H;

  const tour = useGuidedTour('planning');
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640);
  // A phone held upright has no room for a row of subject names.
  const portrait = useMediaQuery('(orientation: portrait)');
  const [mobileDay, setMobileDay] = useState(() => new Date().getDay() === 0 ? 6 : new Date().getDay() - 1);

  const fmtRange = d => formatDate(d, { day: 'numeric', month: 'short' });

  // Spaced reviews per local day ("YYYY-MM-DD"), for the day markers. The
  // clock is read once per open of the page: a marker is a day-level hint.
  const [openedAt] = useState(() => Date.now());
  const reviewDays = useMemo(() => reviewsByDay(
    pendingReviews(planSubjects, srData, i => t('repetition.chapterFull', { count: i + 1 }), openedAt).items, openedAt,
  ), [planSubjects, srData, t, openedAt]);
  const openReviews = onNavigate ? () => onNavigate('repetition') : null;
  const reviewMarker = (date, compact = false) => (
    <ReviewDayMarker items={reviewDays.get(dayKey(date))} date={date} onReview={openReviews} compact={compact} />
  );

  useEffect(() => {
    function onResize() { setIsMobile(window.innerWidth < 640); }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setSubjects(d.subjects || []);
        setBlocks(d.blocks || []);
        setSrData(d.srData || {});
        setRevCounts(d.revCounts || {});
        setOpenTodos((d.todos || []).filter(x => !x.done).length);
        if (d.nid) nidRef.current = d.nid;
        if (typeof d.planningStartH === 'number') setStartH(d.planningStartH);
        if (typeof d.planningEndH === 'number') setEndH(d.planningEndH);
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user || !isCalendarWorkerAvailable()) return;
    return subscribeCalendars(user.uid, list => { setCalendars(list); setCalendarsReady(true); });
  }, [user]);

  function dismissPromo() {
    setPromoDismissed(true);
    try { localStorage.setItem(PROMO_KEY, 'dismissed'); } catch { /* private mode: hidden for this visit only */ }
  }

  // Refetch events whenever the set of feeds changes (not on a color change),
  // which also covers "every time the page opens". No cache, by design.
  const feedsKey = calendars.map(c => `${c.id}|${c.url}`).join('\n');
  useEffect(() => {
    if (!user || !feedsKey) return;
    let cancelled = false;
    fetchExternalEvents(user)
      .then(({ events, errors }) => {
        if (cancelled) return;
        setExternalEvents(events);
        setCalendarErrors(errors);
        setCalendarServiceDown(false);
      })
      .catch(e => {
        if (cancelled) return;
        console.warn('[Planning] external calendars unavailable:', e.message);
        setCalendarServiceDown(true);
      });
    return () => { cancelled = true; };
  }, [user, feedsKey]);

  // Events of calendars that were just removed disappear immediately.
  const visibleExternalEvents = useMemo(() => {
    const ids = new Set(calendars.map(c => c.id));
    return externalEvents.filter(e => ids.has(e.calId));
  }, [externalEvents, calendars]);

  const calendarColorOf = useCallback(
    calId => calendars.find(c => c.id === calId)?.color || DEFAULT_CALENDAR_COLOR,
    [calendars]
  );

  async function handleSaveCalendars(next) {
    try { await saveCalendars(user.uid, next); }
    catch (e) { reportSaveError(e, 'Planning — calendars'); }
  }

  const save = useCallback(async (b) => {
    if (!user) return;
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { blocks: b, nid: nidRef.current }); }
    catch (e) { reportSaveError(e, 'Planning — save'); }
  }, [user]);

  function snapshot() { return JSON.parse(JSON.stringify(blocks)); }

  /** Mirror the stacks' emptiness into state, so the buttons never read a ref during render. */
  function syncHistory() {
    setHistory({ canUndo: undoStack.current.length > 0, canRedo: redoStack.current.length > 0 });
  }

  function pushUndo() {
    undoStack.current.push(snapshot());
    if (undoStack.current.length > UNDO_MAX) undoStack.current.shift();
    redoStack.current = [];
    syncHistory();
  }

  function undo() {
    if (!undoStack.current.length) return;
    redoStack.current.push(snapshot());
    const snap = undoStack.current.pop();
    syncHistory();
    setBlocks(snap); save(snap);
  }

  function redo() {
    if (!redoStack.current.length) return;
    undoStack.current.push(snapshot());
    const snap = redoStack.current.pop();
    syncHistory();
    setBlocks(snap); save(snap);
  }

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const weekStart = useMemo(() => getWeekStart(wkOff), [wkOff]);
  const weekEnd   = useMemo(() => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + 6); return d; }, [weekStart]);
  const todayStr  = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toDateString(); }, []);
  const mobileDayExternal = useMemo(() => eventsForDay(visibleExternalEvents,
    new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + mobileDay)
  ), [visibleExternalEvents, weekStart, mobileDay]);

  const weekDates = useMemo(() => new Set(weekDateStrings(weekStart)), [weekStart]);
  const currentWeekBlocks = useMemo(() =>
    blocks.filter(b => isInWeek(b, weekDates, wkOff)), [blocks, weekDates, wkOff]);

  const dayLoads = useMemo(() => {
    const loads = Array(7).fill(0);
    currentWeekBlocks.forEach(b => { if (b.status !== 'done') loads[b.day] += b.dur; });
    return loads;
  }, [currentWeekBlocks]);

  // ── Actions ──
  function addBlock(b) {
    pushUndo();
    const targetDate = new Date(weekStart); targetDate.setDate(weekStart.getDate() + b.day);
    const id = nidRef.current++;
    const newB = { ...b, id, weekOffset: wkOff, dateStr: targetDate.toISOString().slice(0, 10) };
    newB.hour = findFreeSlot(blocks, newB);
    const updated = [...blocks, newB];
    setBlocks(updated); save(updated);
  }

  // Automatic revision plan (lib/autoPlan.js). Both actions are undoable.
  function applyAutoPlan(planBlocks, replaceExisting) {
    pushUndo();
    const drop = new Set(replaceExisting ? pendingAutoBlocks(blocks) : []);
    const kept = blocks.filter(b => !drop.has(b));
    const added = planBlocks.map(b => ({ ...b, id: nidRef.current++ }));
    const updated = [...kept, ...added];
    setBlocks(updated); save(updated);
  }

  function removeAutoPlan() {
    pushUndo();
    const drop = new Set(pendingAutoBlocks(blocks));
    const updated = blocks.filter(b => !drop.has(b));
    setBlocks(updated); save(updated);
  }

  function updateBlock(b) {
    pushUndo();
    const targetDate = new Date(weekStart); targetDate.setDate(weekStart.getDate() + b.day);
    const updated = blocks.map(x => x.id === b.id ? { ...b, weekOffset: wkOff, dateStr: targetDate.toISOString().slice(0, 10) } : x);
    setBlocks(updated); save(updated);
  }

  function deleteBlock(id) {
    pushUndo();
    const updated = blocks.filter(b => b.id !== id);
    setBlocks(updated); save(updated);
  }

  function toggleBlock(id) {
    pushUndo();
    const updated = blocks.map(b => b.id === id ? { ...b, status: b.status === 'done' ? 'todo' : 'done' } : b);
    setBlocks(updated); save(updated);
  }

  function moveBlock(id, newDay, newHour) {
    pushUndo();
    const targetDate = new Date(weekStart); targetDate.setDate(weekStart.getDate() + newDay);
    const b = blocks.find(x => x.id === id);
    if (!b) return;
    const moved = { ...b, day: newDay, hour: newHour, weekOffset: wkOff, dateStr: targetDate.toISOString().slice(0, 10) };
    moved.hour = findFreeSlot(blocks, moved);
    const updated = blocks.map(x => x.id === id ? moved : x);
    setBlocks(updated); save(updated);
  }

  // ── Pointer drag-and-drop (mouse + touch) ──
  // Drop a dragged source onto a { day, hour } target: a subject creates a
  // revision block, the custom chip opens the add modal, a block moves.
  function handleDrop(src, target) {
    if (src.type === 'pre') addBlock({ type: 'rev', subj: src.id, dur: 2, task: '', notes: '', status: 'todo', day: target.day, hour: target.hour, chapters: [] });
    else if (src.type === 'custom') setAddModal({ day: target.day, hour: target.hour, isCustom: true });
    else if (src.type === 'block') moveBlock(src.id, target.day, target.hour);
  }
  const startHRef = useRef(startH);
  const onDropRef = useRef(handleDrop);
  // Keep the refs the drag hook reads fresh (updated after each commit, so a
  // drop always sees the latest hour window and block list).
  useEffect(() => { startHRef.current = startH; onDropRef.current = handleDrop; });
  const { drag, startDrag } = usePointerDrag(startHRef, onDropRef);
  const dragSrc        = drag?.src || null;
  const dragHover      = drag?.hover || null;
  const draggingBlockId = dragSrc?.type === 'block' ? dragSrc.id : null;

  function moveToFree(id) {
    pushUndo();
    const b = blocks.find(x => x.id === id); if (!b) return;
    const h = findFreeSlot(blocks.filter(x => x.id !== id), b);
    const updated = blocks.map(x => x.id === id ? { ...x, hour: h } : x);
    setBlocks(updated); save(updated);
  }

  function applyTemplate(tplBlocks) {
    pushUndo();
    const existing = blocks.filter(b => !isInWeek(b, weekDates, wkOff));
    const newBlocks = tplBlocks.map(b => ({ ...b, id: nidRef.current++, weekOffset: wkOff,
      dateStr: (() => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + (b.day || 0)); return d.toISOString().slice(0, 10); })(),
    }));
    const updated = [...existing, ...newBlocks];
    setBlocks(updated); save(updated);
  }

  function handleResizeStart(e, block) {
    e.preventDefault();
    const startY = e.clientY, startDur = block.dur;
    let cur = startDur;
    function onMove(ev) {
      const next = Math.max(SLOT_H, snapToSlot(startDur + (ev.clientY - startY) / PX_H));
      if (next !== cur) { cur = next; setBlocks(prev => prev.map(b => b.id === block.id ? { ...b, dur: next } : b)); }
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      setBlocks(prev => { save(prev); return prev; });
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  /** Prints the week shown (or, from the month view, the current week offset). */
  function printPlanning() {
    printWeekSheet({
      title: `Blokly Study — ${t('app.tabPlanning')} · ${fmtRange(weekStart)} – ${fmtRange(weekEnd)}`,
      days: daysFull.map((name, i) => {
        const date = new Date(weekStart); date.setDate(weekStart.getDate() + i);
        return { name, date: fmtRange(date) };
      }),
      blocks: currentWeekBlocks, subjects, startH, totalH: TOTAL_H, lang,
    });
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-secondary)', fontSize: '.9rem' }}>{t('planning.loadingPlanning')}</motion.div>
    </div>
  );

  const sidebarInline = !isMobile;

  // ── Toolbar state ──
  // The arrows and "Today" act on whichever view is shown.
  const calendarFeature   = isCalendarWorkerAvailable() && calendarOpen;
  const showCalendarPromo = calendarFeature && calendarsReady && calendars.length === 0 && !promoDismissed;
  const atCurrentPeriod   = view === 'month' ? monthOff === 0 : wkOff === 0;
  const thisMonth   = new Date();
  const periodTitle = view === 'month'
    ? formatDate(new Date(thisMonth.getFullYear(), thisMonth.getMonth() + monthOff, 1), { month: 'long', year: 'numeric' })
    : `${fmtRange(weekStart)} – ${fmtRange(weekEnd)}`;
  const shiftPeriod = step => (view === 'month' ? setMonthOff(m => m + step) : setWkOff(w => w + step));
  const goToToday   = () => (view === 'month' ? setMonthOff(0) : setWkOff(0));
  function switchView(v) {
    if (v === view) return;
    if (v === 'month') setMonthOff(0); // the month view always opened on the current month
    setView(v);
  }
  const moreItems = [
    { Icon: ClipboardList, label: t('planning.templatesTitle'), onSelect: () => setShowTemplates(true) },
    { Icon: Clock, label: t('planning.settingsTitle'), onSelect: () => setShowSettings(s => !s), active: showSettings },
  ];

  // The week's day headers grow when one of them carries a review chip.
  const weekHasReviews = Array.from({ length: 7 }, (_, i) =>
    reviewDays.get(dayKey(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i)))?.length > 0,
  ).some(Boolean);
  const headH = weekHasReviews ? HEAD_H_REVIEWS : HEAD_H;

  const datedExams = planSubjects.filter(s => s.date);
  const undatedExams = planSubjects.filter(s => !s.date);

  return (
    <div data-todo-anchor="" style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, fontFamily: 'var(--font-family)', color: 'var(--text-primary)' }}>

      {/* ── Toolbar ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

        {/* Row 1 — where you are: the period in the middle (between its
            arrows), "today" on the left, the view on the right. On a phone the
            period takes a line of its own, centred, above the other two. The
            to-do cord has a column of its own at the end of the first line,
            so it never lies over a button. */}
        <div style={{ display: 'grid', alignItems: 'center', gap: 10,
          gridTemplateColumns: isMobile ? `1fr auto${todoOpen ? ` ${CORD_SLOT}px` : ''}` : `1fr auto 1fr${todoOpen ? ` ${CORD_SLOT}px` : ''}`,
          gridTemplateAreas: isMobile
            ? (todoOpen ? '"nav nav cord" "today view view"' : '"nav nav" "today view"')
            : (todoOpen ? '"today nav view cord"' : '"today nav view"') }}>
          {/* The to-do list, on a cord hanging from the page's top edge */}
          {todoOpen && (
            <div style={{ gridArea: 'cord', alignSelf: 'stretch', position: 'relative', minHeight: TOOL_H }}>
              <TodoCord user={user} openCount={openTodos} />
            </div>
          )}

          <div style={{ gridArea: 'today', justifySelf: 'start' }}>
            <Button variant={atCurrentPeriod ? 'ghost' : 'secondary'} onClick={goToToday} style={TEXT_BTN}>
              {t('common.today')}
            </Button>
          </div>

          <div data-tour="tour-planning-nav"
            style={{ gridArea: 'nav', justifySelf: 'center', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <Button icon={ChevronLeft} onClick={() => shiftPeriod(-1)} style={ICON_BTN}
              aria-label={t('planning.prevPeriod')} title={t('planning.prevPeriod')} />
            <h2 aria-live="polite"
              style={{ margin: '0 8px', fontSize: isMobile ? '1rem' : '1.12rem', fontWeight: 800, color: 'var(--text-primary)',
                whiteSpace: 'nowrap', textAlign: 'center', fontVariantNumeric: 'tabular-nums',
                textTransform: view === 'month' ? 'capitalize' : 'none' }}>
              {periodTitle}
            </h2>
            <Button icon={ChevronRight} onClick={() => shiftPeriod(1)} style={ICON_BTN}
              aria-label={t('planning.nextPeriod')} title={t('planning.nextPeriod')} />
          </div>

          <div style={{ gridArea: 'view', justifySelf: 'end', display: 'flex', alignItems: 'center', gap: 8 }}>
            <div data-tour="tour-planning-view"
              style={{ display: 'flex', gap: 2, padding: 3, height: TOOL_H, boxSizing: 'border-box',
                borderRadius: RADIUS.pill, background: 'var(--bg-card-hover)' }}>
              {[{ v: 'week', l: t('planning.week') }, { v: 'month', l: t('planning.month') }].map(({ v, l }) => (
                <button key={v} onClick={() => switchView(v)} aria-pressed={view === v} className="plan-seg"
                  style={{ padding: '0 16px', borderRadius: RADIUS.pill, border: 'none', cursor: 'pointer',
                    fontSize: '.78rem', fontWeight: 700, fontFamily: 'var(--font-family)', transition: 'background .2s, color .2s',
                    background: view === v ? 'var(--bg-modal)' : 'transparent',
                    color: view === v ? 'var(--accent)' : 'var(--text-secondary)',
                    boxShadow: view === v ? 'var(--card-shadow)' : 'none' }}>
                  {l}
                </button>
              ))}
            </div>
            <TourButton onClick={tour.start} label={t('common.guidedTour')} />
          </div>
        </div>

        {/* Row 2 — what you can do. Labelled actions first; undo/redo and the
            occasional tools on the right. */}
        <div data-tour="tour-planning-tools" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {calendarFeature && (
              <Button icon={CalendarPlus} onClick={() => setShowCalendars(true)} title={t('planning.calendarsTitle')}
                // Highlighted while nothing is imported: that is the moment the
                // feature needs to be noticed.
                style={{ ...TEXT_BTN, ...(calendars.length === 0 ? ACCENT_TINT : null) }}>
                {calendars.length > 0
                  ? t('planning.calendarsManage', { count: calendars.length })
                  : isMobile ? t('planning.calendarsShort') : t('planning.calendarsButton')}
              </Button>
            )}
            {autoPlanOpen && (
              <Button icon={Wand2} onClick={() => setShowAutoPlan(true)} title={t('autoPlan.title')}
                aria-label={isMobile ? t('autoPlan.title') : undefined} style={isMobile ? ICON_BTN : TEXT_BTN}>
                {!isMobile && t('autoPlan.button')}
              </Button>
            )}
            {/* Printing sits in plain sight (it was hidden in the More menu) */}
            <Button icon={Printer} onClick={printPlanning}
              title={t('planning.printHint', { range: `${fmtRange(weekStart)} – ${fmtRange(weekEnd)}` })}
              aria-label={isMobile ? t('planning.printButton') : undefined} style={isMobile ? ICON_BTN : TEXT_BTN}>
              {!isMobile && t('planning.printButton')}
            </Button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Button icon={Undo2} onClick={undo} disabled={!history.canUndo} style={ICON_BTN}
              aria-label={t('a11y.undo')} title={t('planning.undoTitle')} />
            <Button icon={Redo2} onClick={redo} disabled={!history.canRedo} style={ICON_BTN}
              aria-label={t('a11y.redo')} title={t('planning.redoTitle')} />
            <MoreMenu items={moreItems} />
          </div>
        </div>
      </div>

      {/* Invitation to import a class schedule (no calendar yet) */}
      <AnimatePresence>
        {showCalendarPromo && (
          <CalendarPromo onImport={() => setShowCalendars(true)} onDismiss={dismissPromo} />
        )}
      </AnimatePresence>

      {/* Time settings */}
      <AnimatePresence>
        {showSettings && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 10px 10px 14px', background: 'var(--bg-card-hover)', borderRadius: RADIUS.md, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{t('planning.timeRange')}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <label style={{ fontSize: '.72rem', color: 'var(--text-secondary)' }}>{t('planning.start')}</label>
                <select value={startH} onChange={e => { const v = parseInt(e.target.value, 10); setStartH(v); if (user) updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { planningStartH: v }).catch(() => {}); }}
                  style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.78rem', outline: 'none' }}>
                  {Array.from({ length: 24 }, (_, i) => <option key={i} value={i} style={{ background: 'var(--bg-modal)' }}>{fmtH(i, lang)}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <label style={{ fontSize: '.72rem', color: 'var(--text-secondary)' }}>{t('planning.end')}</label>
                <select value={endH} onChange={e => { const v = parseInt(e.target.value, 10); setEndH(v); if (user) updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { planningEndH: v }).catch(() => {}); }}
                  style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.78rem', outline: 'none' }}>
                  {Array.from({ length: 24 }, (_, i) => <option key={i + 1} value={i + 1} style={{ background: 'var(--bg-modal)' }}>{fmtH(i + 1, lang)}</option>)}
                </select>
              </div>
              <Button variant="ghost" size="sm" icon={X} onClick={() => setShowSettings(false)}
                aria-label={t('a11y.closeSettings')} title={t('a11y.closeSettings')}
                style={{ marginLeft: 'auto', width: 28, height: 28, padding: 0 }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Month view ── */}
      {view === 'month' ? (
        <MonthView blocks={blocks} subjects={subjects} monthOff={monthOff}
          externalEvents={visibleExternalEvents} calendarColorOf={calendarColorOf}
          onAddBlock={day => {
            const dow = day.getDay();
            const mon = new Date(day); mon.setDate(day.getDate() - (dow === 0 ? 6 : dow - 1));
            const diff = Math.round((day - mon) / 86400000);
            const off = Math.round((mon - getWeekStart(0)) / (7 * 86400000));
            setWkOff(off); setView('week');
            setAddModal({ day: diff, hour: 9 });
          }}
          onToggleBlock={toggleBlock}
          onDeleteBlock={deleteBlock}
          dayMarker={day => reviewMarker(day, isMobile)}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

          {isMobile ? (
            /* ── Mobile view: single day ── */
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

              {/* 7-day selector */}
              <div style={{ display: 'flex', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                {daysShort.map((d, i) => {
                  const date = new Date(weekStart); date.setDate(weekStart.getDate() + i);
                  const isToday = date.toDateString() === todayStr;
                  const hasBlocks = currentWeekBlocks.filter(b => b.day === i).length > 0;
                  return (
                    <button key={i} onClick={() => setMobileDay(i)}
                      style={{ flex: 1, padding: '8px 2px', border: 'none',
                        borderRight: i < 6 ? '1px solid var(--border)' : 'none', cursor: 'pointer',
                        background: mobileDay === i ? 'var(--accent-subtle)' : 'transparent',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, transition: 'background .15s' }}>
                      <span style={{ fontSize: '.6rem', fontWeight: 700, color: mobileDay === i ? 'var(--accent)' : isToday ? 'var(--accent)' : 'var(--text-muted)' }}>
                        {d}
                      </span>
                      <span style={{ fontSize: '.62rem', fontWeight: 600, color: mobileDay === i || isToday ? 'var(--accent)' : 'var(--text-secondary)' }}>
                        {date.getDate()}
                      </span>
                      {hasBlocks && (
                        <div style={{ width: 4, height: 4, borderRadius: '50%', background: mobileDay === i ? 'var(--accent)' : 'var(--border-strong)' }} />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Subjects — tap to add */}
              {/* Wraps rather than scrolling: a row clipped at the right edge
                  with no affordance simply hid the last subjects. Held upright,
                  the phone keeps only "add a subject": the names took too much
                  room, and a block is still added with the button under the
                  day (its dialog picks the subject, or a custom block). */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 2, justifyContent: portrait ? 'flex-end' : 'flex-start' }}>
                {!portrait && planSubjects.map(s => (
                  <button key={s.id}
                    onClick={() => addBlock({ type: 'rev', subj: s.id, dur: 1, task: '', notes: '', status: 'todo', day: mobileDay, hour: 9, chapters: [] })}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                      borderRadius: 20, background: `${s.color}15`, border: `1px solid ${s.color}40`,
                      cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                    <span style={{ fontSize: '.72rem', fontWeight: 600, color: 'var(--text-primary)' }}>{s.name}</span>
                  </button>
                ))}
                {!portrait && (
                <button
                  onClick={() => setAddModal({ day: mobileDay, hour: 9, isCustom: true })}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                    borderRadius: 20, background: 'rgba(155,89,182,.1)', border: '1px dashed rgba(155,89,182,.4)',
                    cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.72rem', color: 'rgba(155,89,182,.9)' }}>
                    <Target size={12} strokeWidth={2.2} /> {t('planning.typeCustom')}
                  </span>
                </button>
                )}
                {onManageSubjects && (
                  <button onClick={onManageSubjects}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20,
                      background: 'transparent', border: '1px dashed var(--accent)', cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.72rem', fontWeight: 600, color: 'var(--accent)' }}>
                      <BookPlus size={12} strokeWidth={2.2} aria-hidden="true" /> {t('planning.addSubject')}
                    </span>
                  </button>
                )}
              </div>

              {/* 1-column grid */}
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Button icon={ChevronLeft} onClick={() => setMobileDay(d => Math.max(0, d - 1))} disabled={mobileDay === 0}
                    aria-label={t('planning.prevPeriod')} style={{ width: 30, height: 30, padding: 0 }} />
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>{daysFull[mobileDay]}</div>
                    <div style={{ fontSize: '.66rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      {fmtRange(new Date(weekStart.getTime() + mobileDay * 86400000))}
                      {reviewMarker(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + mobileDay))}
                    </div>
                  </div>
                  <Button icon={ChevronRight} onClick={() => setMobileDay(d => Math.min(6, d + 1))} disabled={mobileDay === 6}
                    aria-label={t('planning.nextPeriod')} style={{ width: 30, height: 30, padding: 0 }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '32px 1fr', overflowY: 'auto', maxHeight: '62vh' }}>
                  <div style={{ position: 'relative', borderRight: '1px solid var(--border)', background: 'var(--bg-card)' }}>
                    {Array.from({ length: TOTAL_H }, (_, i) => (
                      <div key={i} style={{ height: PX_H, display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', paddingRight: 3, paddingTop: 2, borderTop: i > 0 ? '1px solid var(--border)' : 'none' }}>
                        <span style={{ fontSize: '.5rem', color: 'var(--text-muted)' }}>{fmtH(startH + i, lang)}</span>
                      </div>
                    ))}
                    <QuarterTicks hours={TOTAL_H} />
                  </div>
                  <div style={{ position: 'relative', height: GRID_H }} data-plan-day={mobileDay}>
                    {Array.from({ length: TOTAL_H }, (_, i) => (
                      <div key={i} style={{ position: 'absolute', top: i * PX_H, left: 0, right: 0, borderTop: `1px solid ${i % 2 === 0 ? 'var(--border-strong)' : 'var(--border)'}`, pointerEvents: 'none' }} />
                    ))}
                    {dragHover?.day === mobileDay && (
                      <div style={{ position: 'absolute', top: (dragHover.hour - startH) * PX_H, left: 2, right: 2, height: 2 * PX_H, background: 'var(--accent-subtle)', border: '2px dashed var(--accent-glow)', borderRadius: 8, pointerEvents: 'none', zIndex: 1 }} />
                    )}
                    <AllDayEventChips events={mobileDayExternal.allDay} colorOf={calendarColorOf} />
                    {mobileDayExternal.timed.map(ev => (
                      <ExternalEventBlock key={ev.key} event={ev} color={calendarColorOf(ev.calId)}
                        startH={startH} endH={endH} pxPerHour={PX_H} />
                    ))}
                    {currentWeekBlocks.filter(b => b.day === mobileDay).map(b => (
                      <CourseBlock key={b.id} block={b}
                        subject={subjects.find(s => s.id === b.subj)}
                        onDelete={deleteBlock} onToggle={toggleBlock} onEdit={setEditBlock}
                        onMoveToFree={moveToFree} onOpenNotes={openNotebooks} onResizeStart={handleResizeStart}
                        isDragging={draggingBlockId === b.id}
                        gridStartH={startH}
                        onDragStart={(e, bl) => startDrag(e, { type: 'block', id: bl.id }, { label: bl.type === 'custom' ? bl.label : (subjects.find(s => s.id === bl.subj)?.name || '?'), color: bl.type === 'custom' ? (bl.color || '#9B59B6') : (subjects.find(s => s.id === bl.subj)?.color || '#4A90D9') })}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .97 }}
                onClick={() => setAddModal({ day: mobileDay, hour: 9 })}
                style={{ width: '100%', padding: '11px', borderRadius: 10, border: '1px dashed var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.82rem', fontWeight: 700, cursor: 'pointer' }}>
                + {t('planning.addBlockDay')}
              </motion.button>
            </div>

          ) : (
            /* ── Desktop view: sidebar + 7 columns ── */
            <div style={{ display: 'flex', flexDirection: sidebarInline ? 'row' : 'column', gap: 12, alignItems: sidebarInline ? 'stretch' : 'start' }}>
            {/* Sidebar. Beside the grid it is exactly as tall as the grid: the
                frame is laid over a stretched slot (absolute, inset 0), so its
                top and bottom line up with the planning's and a long subject
                list scrolls inside it instead of pushing the row taller. */}
            <div style={sidebarInline ? { position: 'relative', width: 190, flexShrink: 0 } : { display: 'contents' }}>
            <div data-tour="tour-planning-sidebar" style={{
              display: 'flex', flexDirection: sidebarInline ? 'column' : 'row',
              flexWrap: sidebarInline ? 'nowrap' : 'wrap', gap: 6, flexShrink: 0,
              width: sidebarInline ? 'auto' : '100%',
              ...(sidebarInline ? { position: 'absolute', inset: 0, overflowY: 'auto', boxSizing: 'border-box' } : null),
              background: 'var(--bg-card)', border: '1px solid var(--border-strong)', padding: '10px', borderRadius: 12,
            }}>
              {!sidebarInline && <div style={{ width: '100%', fontSize: '.65rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2 }}>{t('planning.dragDown')}</div>}
              {sidebarInline && <div style={{ fontSize: '.62rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 4 }}>{t('planning.subjects')}</div>}
              {planSubjects.map(s => (
                <div key={s.id}
                  onPointerDown={e => startDrag(e, { type: 'pre', id: s.id }, { label: s.name, color: s.color })}
                  style={{ display: 'flex', alignItems: 'center', gap: 7,
                    padding: sidebarInline ? '8px 10px' : '6px 10px', borderRadius: 9,
                    background: `${s.color}22`, border: `1px solid ${s.color}60`, cursor: 'grab', flexShrink: 0,
                    minWidth: sidebarInline ? 'auto' : 80, touchAction: 'none' }}
                  onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.02)'}
                  onMouseLeave={e => e.currentTarget.style.transform = 'none'}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                  {/* Two lines before an ellipsis, and the full name on hover:
                      "Thermodynamique" and "Chimie analytique" were being cut
                      mid-word with nothing to reveal the rest. */}
                  <span title={s.name}
                    style={{ fontSize: '.76rem', fontWeight: 600, color: 'var(--text-primary)',
                      overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.25,
                      display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                      maxWidth: sidebarInline ? 136 : 160 }}>{s.name}</span>
                </div>
              ))}
              {/* Custom block */}
              <div
                onPointerDown={e => startDrag(e, { type: 'custom' }, { label: t('planning.customBlock'), color: '#9B59B6' })}
                style={{ display: 'flex', alignItems: 'center', gap: 7,
                  padding: sidebarInline ? '8px 10px' : '6px 10px', borderRadius: 9, background: 'rgba(155,89,182,.2)',
                  border: '1px dashed rgba(155,89,182,.55)', cursor: 'grab', flexShrink: 0, touchAction: 'none' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  <Target size={13} strokeWidth={2.2} /> {t('planning.customBlock')}
                </span>
              </div>

              {/* Add a subject: opens the subject manager */}
              {onManageSubjects && (
                <button onClick={onManageSubjects} title={t('planning.addSubjectHint')}
                  style={{ display: 'flex', alignItems: 'center', gap: 7, padding: sidebarInline ? '8px 10px' : '6px 10px', borderRadius: 9,
                    background: 'transparent', border: '1px dashed var(--accent)', cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.76rem', fontWeight: 600, color: 'var(--accent)' }}>
                    <BookPlus size={13} strokeWidth={2.2} aria-hidden="true" /> {t('planning.addSubject')}
                  </span>
                </button>
              )}
            </div>
            </div>

            {/* Grid */}
            <div data-tour="tour-planning-grid" style={{ flex: 1, overflow: 'auto', maxHeight: '75vh',
              background: 'var(--bg-card)', borderRadius: 12, border: '1px solid var(--border-strong)' }}>
              <div ref={gridRef} style={{ display: 'grid', gridTemplateColumns: `40px repeat(7,minmax(88px,1fr))`, minWidth: 680 }}>

                {/* Corner header — sticky top+left */}
                <div style={{ borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)', height: headH, background: 'var(--bg-nav)', position: 'sticky', top: 0, left: 0, zIndex: 10 }} />

                {/* Day headers — sticky top */}
                {daysShort.map((d, i) => {
                  const date = new Date(weekStart); date.setDate(weekStart.getDate() + i);
                  const isToday = date.toDateString() === todayStr;
                  const examSubj = planSubjects.find(s => {
                    if (!s.date) return false;
                    const sd = new Date(s.date); sd.setHours(0, 0, 0, 0);
                    return sd.toDateString() === date.toDateString();
                  });
                  return (
                    <div key={i} style={{
                      background: examSubj ? EXAM_HEAD : isToday ? TODAY_HEAD : 'var(--bg-nav)',
                      borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)',
                      textAlign: 'center', padding: '4px 2px', height: headH,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      position: 'sticky', top: 0, zIndex: 9, backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
                      <div style={{ fontSize: '.74rem', fontWeight: isToday ? 800 : 600, color: isToday ? 'var(--accent)' : examSubj ? EXAM_INK : 'var(--text-primary)' }}>
                        {d}
                      </div>
                      {/* The date follows the theme's text colour: it was a
                          fixed translucent white, invisible on light themes. */}
                      <div style={{ fontSize: '.6rem', fontWeight: 600, color: isToday ? 'var(--accent)' : examSubj ? EXAM_INK : 'var(--text-secondary)', marginTop: 1 }}>
                        {fmtRange(date)}
                      </div>
                      {examSubj && (
                        <div style={{ fontSize: '.5rem', color: EXAM_INK, fontWeight: 700, background: 'color-mix(in srgb, var(--warning) 22%, transparent)', borderRadius: 4, padding: '1px 4px', marginTop: 1 }}>
                          <GraduationCap size={9} strokeWidth={2.6} style={{ verticalAlign: '-1px' }} /> {examSubj.name.slice(0, 8)}
                        </div>
                      )}
                      {/* A size container: the chip drops its label when the column is narrow. */}
                      {reviewDays.get(dayKey(date))?.length > 0 && (
                        <div style={{ containerType: 'inline-size', width: '100%', display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                          {reviewMarker(date)}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Week load — a slim sticky row under the day headers, so it
                    stays in view without scrolling the page (it used to be a
                    card below the 75vh grid, off-screen on shorter displays).
                    One element spans the 7 columns: the guided tour targets it. */}
                <div title={t('planning.weekLoad')} aria-hidden="true"
                  style={{ position: 'sticky', top: headH, left: 0, zIndex: 10, height: LOAD_H,
                    background: 'var(--bg-nav)', borderRight: '1px solid var(--border)', borderBottom: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                  <Gauge size={13} strokeWidth={2} />
                </div>
                <div data-tour="tour-planning-charge" role="group" aria-label={t('planning.weekLoad')}
                  style={{ gridColumn: '2 / span 7', position: 'sticky', top: headH, zIndex: 9, height: LOAD_H,
                    display: 'grid', gridTemplateColumns: 'repeat(7,1fr)',
                    background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)',
                    backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
                  {dayLoads.map((load, i) => {
                    const { pct, color } = loadTone(load);
                    const label = formatDuration(load, lang);
                    return (
                      <div key={i} title={`${daysFull[i]} · ${label}`}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px', minWidth: 0,
                          borderRight: '1px solid var(--border)' }}>
                        <div style={{ flex: 1, height: 5, background: 'var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                          <div style={{ width: `${pct * 100}%`, height: '100%', background: color, borderRadius: 10, transition: 'width .3s' }} />
                        </div>
                        <span style={{ fontSize: '.62rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
                          color: load > 0 ? 'var(--text-secondary)' : 'var(--text-muted)' }}>{label}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Hour column — sticky left */}
                <div style={{ position: 'sticky', left: 0, zIndex: 8, borderRight: '1px solid var(--border)', background: 'var(--bg-nav)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
                  {Array.from({ length: TOTAL_H }, (_, i) => (
                    <div key={i} style={{ position: 'absolute', top: i * PX_H, right: 3, fontSize: '.58rem', color: 'var(--text-muted)', lineHeight: 1, paddingTop: 2 }}>
                      {fmtH(startH + i, lang)}
                    </div>
                  ))}
                  <QuarterTicks hours={TOTAL_H} />
                  <div style={{ height: GRID_H }} />
                </div>

                {/* Day columns */}
                {daysShort.map((_, dayIdx) => {
                  const date = new Date(weekStart); date.setDate(weekStart.getDate() + dayIdx);
                  const isToday = date.toDateString() === todayStr;
                  const examSubj = planSubjects.find(s => {
                    if (!s.date) return false;
                    const sd = new Date(s.date); sd.setHours(0, 0, 0, 0);
                    return sd.toDateString() === date.toDateString();
                  });
                  const dayBlocks = currentWeekBlocks.filter(b => b.day === dayIdx);
                  const dayExternal = eventsForDay(visibleExternalEvents, date);
                  const timeNow = new Date();
                  const nowH = isToday ? timeNow.getHours() + timeNow.getMinutes() / 60 : null;

                  return (
                    <div key={dayIdx} data-plan-day={dayIdx}
                      style={{ position: 'relative', height: GRID_H,
                        borderRight: '1px solid var(--border)',
                        background: examSubj ? 'color-mix(in srgb, var(--warning) 5%, transparent)'
                          : isToday ? 'color-mix(in srgb, var(--accent) 4%, transparent)' : 'transparent' }}>

                      {/* Hour lines */}
                      {Array.from({ length: TOTAL_H }, (_, i) => (
                        <div key={i} style={{ position: 'absolute', top: i * PX_H, left: 0, right: 0, borderTop: `1px solid ${i % 2 === 0 ? 'var(--border-strong)' : 'var(--border)'}`, pointerEvents: 'none' }} />
                      ))}

                      {/* Half-hours */}
                      {Array.from({ length: TOTAL_H }, (_, i) => (
                        <div key={'h' + i} style={{ position: 'absolute', top: i * PX_H + PX_H / 2, left: 0, right: 0, borderTop: '1px dashed var(--border)', pointerEvents: 'none', opacity: .5 }} />
                      ))}

                      {/* Ghost preview */}
                      {dragHover?.day === dayIdx && (
                        <div style={{ position: 'absolute',
                          top: (dragHover.hour - startH) * PX_H, left: 2, right: 2,
                          height: (dragSrc?.type === 'block' ? blocks.find(b => b.id === dragSrc.id)?.dur || 2 : 2) * PX_H,
                          background: 'var(--accent-subtle)', border: '2px dashed var(--accent-glow)', borderRadius: 8, pointerEvents: 'none', zIndex: 1 }} />
                      )}

                      {/* Current-time line */}
                      {nowH && nowH >= startH && nowH <= endH && (
                        <div style={{ position: 'absolute', top: (nowH - startH) * PX_H, left: 0, right: 0, height: 2, background: '#E74C3C', zIndex: 20, boxShadow: '0 0 8px rgba(231,76,60,.5)' }}>
                          <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#E74C3C', position: 'absolute', left: -3, top: -2 }} />
                        </div>
                      )}

                      {/* Hover + button */}
                      <div className="add-btn-hover" style={{ position: 'absolute', bottom: 6, right: 4, opacity: 0, transition: 'opacity .2s', zIndex: 5 }}
                        onMouseEnter={e => e.currentTarget.style.opacity = '1'}
                        onMouseLeave={e => e.currentTarget.style.opacity = '0'}>
                      </div>

                      {/* Imported calendar events (read-only, under user blocks) */}
                      <AllDayEventChips events={dayExternal.allDay} colorOf={calendarColorOf} />
                      {dayExternal.timed.map(ev => (
                        <ExternalEventBlock key={ev.key} event={ev} color={calendarColorOf(ev.calId)}
                          startH={startH} endH={endH} pxPerHour={PX_H} />
                      ))}

                      {/* Blocks */}
                      {dayBlocks.map(b => (
                        <CourseBlock key={b.id} block={b}
                          subject={subjects.find(s => s.id === b.subj)}
                          onDelete={deleteBlock} onToggle={toggleBlock}
                          onEdit={setEditBlock} onMoveToFree={moveToFree} onOpenNotes={openNotebooks}
                          onResizeStart={handleResizeStart}
                          isDragging={draggingBlockId === b.id}
                          gridStartH={startH}
                          onDragStart={(e, bl) => startDrag(e, { type: 'block', id: bl.id }, { label: bl.type === 'custom' ? bl.label : (subjects.find(s => s.id === bl.subj)?.name || '?'), color: bl.type === 'custom' ? (bl.color || '#9B59B6') : (subjects.find(s => s.id === bl.subj)?.color || '#4A90D9') })}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          )}{/* end mobile/desktop ternary */}

          {/* Week load — phones only; larger screens show it as a sticky row
              inside the grid (see "Week load" above). */}
          {isMobile && (
            <div data-tour="tour-planning-charge" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
              <div style={{ fontSize: '.62rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>{t('planning.weekLoad')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 6 }}>
                {daysShort.map((d, i) => {
                  const load = dayLoads[i];
                  const { pct, color } = loadTone(load);
                  return (
                    <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 4px', borderRadius: 9, background: `${color}10`, border: `1px solid ${color}25` }}>
                      <span style={{ fontSize: '.65rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{d}</span>
                      <div style={{ width: '100%', height: 4, background: 'var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                        <div style={{ width: `${pct * 100}%`, height: '100%', background: color, borderRadius: 10, transition: 'width .3s' }} />
                      </div>
                      <span style={{ fontSize: '.68rem', fontWeight: 700, color }}>{formatDuration(load, lang)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Exam timeline, under the planning ── */}
      {examsOpen && planSubjects.length > 0 && (
        <section data-tour="tour-planning-exams" aria-labelledby="planning-exams-title"
          style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 16,
            padding: 'clamp(14px, 2.5vw, 24px)', borderRadius: 20, background: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h2 id="planning-exams-title" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0,
              fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              <CalendarRange size={18} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" style={{ flexShrink: 0 }} />
              {t('exams.timelineTitle')}
            </h2>
            <span style={{ fontSize: '.75rem', color: 'var(--text-muted)' }}>{t('exams.dateCount', { count: datedExams.length })}</span>
          </div>
          <ExamTimeline dated={datedExams} undated={undatedExams} onAddDates={onManageSubjects}
            reviews={reviewDays} onReview={openReviews} />
        </section>
      )}

      {/* Modals */}
      <AnimatePresence>
        {addModal && planSubjects.length > 0 && (
          <BlockModal mode="add"
            block={{ day: addModal.day, hour: addModal.hour, type: addModal.isCustom ? 'custom' : 'rev',
              subj: planSubjects[0]?.id, dur: 2, task: '', notes: '', status: 'todo', chapters: [] }}
            weekStart={weekStart} subjects={planSubjects}
            onSave={addBlock} onClose={() => setAddModal(null)} />
        )}
        {editBlock && (
          <BlockModal mode="edit" block={editBlock}
            // a past block of an archived subject keeps its own subject in the list
            weekStart={weekStart} subjects={planSubjects.some(s => s.id === editBlock.subj) ? planSubjects
              : [...planSubjects, ...subjects.filter(s => s.id === editBlock.subj)]}
            onSave={updateBlock} onClose={() => setEditBlock(null)} />
        )}
        {showTemplates && (
          <TemplatesModal weekBlocks={currentWeekBlocks}
            subjects={subjects} user={user}
            onApply={applyTemplate} onClose={() => setShowTemplates(false)} />
        )}
        {showAutoPlan && (
          <AutoPlanModal subjects={planSubjects} blocks={blocks} events={visibleExternalEvents}
            calendars={calendars} revCounts={revCounts} visibleHours={{ from: startH, to: endH }}
            onApply={applyAutoPlan} onRemove={removeAutoPlan} onClose={() => setShowAutoPlan(false)} />
        )}
        {showCalendars && (
          <CalendarsModal calendars={calendars} errors={calendarErrors} serviceDown={calendarServiceDown}
            onSave={handleSaveCalendars} onClose={() => setShowCalendars(false)} />
        )}
      </AnimatePresence>

      <GuidedTour
        active={tour.active}
        step={tour.step}
        steps={tour.steps}
        onNext={tour.next}
        onPrev={tour.prev}
        onStop={tour.stop}
      />

      {/* Drag ghost — follows the pointer/finger while dragging */}
      {drag && (
        <div style={{ position: 'fixed', left: drag.x, top: drag.y, transform: 'translate(-50%,-130%)',
          zIndex: 9999, pointerEvents: 'none', display: 'flex', alignItems: 'center', gap: 6,
          padding: '6px 12px', borderRadius: 10, background: `${drag.color || '#4A90D9'}ee`, color: inkOn(drag.color || '#4A90D9'),
          fontSize: '.76rem', fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,.35)', whiteSpace: 'nowrap' }}>
          {drag.label || t('planning.newBlock')}
        </div>
      )}

      {/* Hover CSS (the print rules travel with the sheet, printWeekSheet) */}
      <style>{`
        div[style*="add-btn-hover"]:hover { opacity:1 !important; }
        .plan-menu-item { background: transparent; transition: background .15s; }
        .plan-menu-item:hover, .plan-menu-item:focus-visible { background: var(--bg-card-hover); outline: none; }
        .plan-seg:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
      `}</style>
    </div>
  );
}