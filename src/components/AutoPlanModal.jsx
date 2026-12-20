/**
 * AutoPlanModal — settings and live preview of the automatic revision plan.
 * --------------------------------------------------------------------------
 * Two halves. On the left, the settings, as six short steps written the way
 * a student would answer them:
 *   1. the period — from a day to a day (shortcuts: 1 or 2 weeks, a month,
 *      until the last exam);
 *   2. their time — the days, the study time of a day and the session length
 *      (any value, in 5-minute steps), the time windows (any minute), the
 *      break between sessions, how many sessions of one subject a day, and,
 *      when the week is not the same every day, a time and windows per day;
 *   3. their unavailabilities — a day, a few days or a time slot where
 *      nothing goes (25 December…), and exam days kept free;
 *   4. their agenda — whether to work around the imported calendars (and
 *      which ones, all-day events included) and around the blocks already in
 *      the planner, or to ignore them; whether to replace the current plan;
 *   5. what to revise — subjects and chapters;
 *   6. how many passes — their own targets (revision tracker), the same
 *      number for every chapter, or as many as the time allows; weak
 *      chapters, spacing, general review.
 * On the right, the plan, recomputed live (lib/autoPlan): how many sessions,
 * whether everything fits, and a calendar of the period (PlanPreview).
 * Nothing is written until "Add to my planner".
 *
 * The settings are remembered on this device (localStorage, SETTINGS_KEY) for
 * the next plan; dates in the past and subjects that no longer exist fall away.
 *
 * Props: { subjects, blocks, events, calendars, revCounts, visibleHours: { from, to } (hours),
 *          onApply(blocks, replace), onRemove(), onClose }
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Wand2, X, AlertTriangle, Trash2, CalendarPlus, BookOpen, HeartCrack, GraduationCap, CalendarX,
  Info, Plus, Minus, ChevronDown, ChevronRight, RotateCcw, Target, Repeat, Hourglass, CheckCircle2, SlidersHorizontal,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import {
  generateRevisionPlan, pendingAutoBlocks, planDefaults, chapterList, basePasses, hasPassGoals, localDayKey, parseDay,
} from '../lib/autoPlan';
import { Button } from './ui';
import { MinutesField, TimeRange, Choice, Toggle, Counter } from './autoplan/PlanFields';
import { minutesLabel } from './autoplan/planFormat';
import PlanPreview from './autoplan/PlanPreview';
import styles from './autoplan/AutoPlan.module.css';

/** Where the settings are kept between two plans (this device only). */
const SETTINGS_KEY = 'blokly-autoplan-v1';
const NEW_WINDOW = { from: 14 * 60, to: 18 * 60 };
const DAILY_PRESETS = [60, 120, 180, 240, 360];
const SESSION_PRESETS = [25, 45, 60, 90, 120];
const BREAK_PRESETS = [0, 5, 10, 15, 30];

const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Subjects the plan can work on: those with chapters. */
const plannable = s => (s.chapters || []).length > 0 || Number(s.chaps) > 0;
/** Subjects ticked by default: those with a chapter still to learn. */
const hasPending = s => chapterList(s).some(c => !c.done);

function readSaved() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch { return null; }
}

/** The settings to start from: the saved ones, brought up to date, over the defaults. */
function initialOptions(subjects, revCounts, now) {
  const base = planDefaults(now);
  const today = localDayKey(now);
  const candidates = subjects.filter(plannable);
  // Until the last exam ahead (at most 16 weeks), or two weeks.
  const lastExam = candidates.map(s => parseDay(s.date)).filter(d => d && d >= parseDay(today))
    .sort((a, b) => b - a)[0];
  const endDefault = lastExam && lastExam <= addDays(now, 16 * 7) ? localDayKey(lastExam) : base.endDate;
  const saved = readSaved() || {};
  const off = new Set((saved.offSubjects || []).map(String));
  const opts = {
    ...base,
    ...saved,
    startDate: saved.startDate && saved.startDate > today ? saved.startDate : today,
    endDate: saved.endDate && saved.endDate >= today ? saved.endDate : endDefault,
    exclusions: (saved.exclusions || []).filter(x => (x.to || x.from) >= today),
    subjectIds: candidates.filter(s => hasPending(s) && !off.has(String(s.id))).map(s => String(s.id)),
    chapters: saved.chapters || {},
    passMode: saved.passMode || (candidates.some(s => hasPassGoals(revCounts, s.id)) ? 'goals' : 'fixed'),
  };
  delete opts.offSubjects;
  if (opts.endDate < opts.startDate) opts.endDate = opts.startDate;
  return opts;
}

/** One numbered step of the settings. */
function Step({ n, title, hint, children }) {
  return (
    <section className={styles.step}>
      <header className={styles.stepHead}>
        <span className={styles.stepNum} aria-hidden="true">{n}</span>
        <div>
          <h3 className={styles.stepTitle}>{title}</h3>
          {hint && <p className={styles.stepHint}>{hint}</p>}
        </div>
      </header>
      <div className={styles.stepBody}>{children}</div>
    </section>
  );
}

/** A labelled setting inside a step. */
function Field({ label, htmlFor, hint, children, inline = false }) {
  return (
    <div className={inline ? styles.fieldInline : styles.field}>
      {htmlFor ? <label htmlFor={htmlFor} className={styles.fieldLabel}>{label}</label> : <span className={styles.fieldLabel}>{label}</span>}
      {children}
      {hint && <span className={styles.fieldHint}>{hint}</span>}
    </div>
  );
}

/** Time windows: any minute, added and removed freely. */
function WindowsEditor({ windows, onChange, t }) {
  return (
    <div className={styles.windows}>
      {windows.map((w, i) => (
        <div key={i} className={styles.windowRow}>
          <TimeRange value={w} labelFrom={t('autoPlan.startHour')} labelTo={t('autoPlan.endHour')}
            onChange={v => onChange(windows.map((x, j) => (j === i ? v : x)))} />
          <button type="button" className={styles.iconBtn} disabled={windows.length < 2}
            aria-label={t('autoPlan.removeWindow')} title={t('autoPlan.removeWindow')}
            onClick={() => onChange(windows.filter((_, j) => j !== i))}><Minus size={14} /></button>
        </div>
      ))}
      <button type="button" className={styles.addBtn}
        onClick={() => {
          const last = windows[windows.length - 1];
          const from = last ? Math.min(23 * 60, last.to + 60) : NEW_WINDOW.from;
          onChange([...windows, last ? { from, to: Math.min(1439, from + 3 * 60) } : NEW_WINDOW]);
        }}>
        <Plus size={13} /> {t('autoPlan.addWindow')}
      </button>
    </div>
  );
}

/** One unavailability: a day (or several), whole or a time slot. */
function ExclusionRow({ value, onChange, onRemove, min, t }) {
  const whole = value.start == null;
  return (
    <div className={styles.offRow}>
      <input type="date" className={styles.date} value={value.from} min={min} aria-label={t('autoPlan.offDate')}
        onChange={e => e.target.value && onChange({ ...value, from: e.target.value, to: value.to && value.to < e.target.value ? '' : value.to })} />
      <span className={styles.offUntil}>{t('autoPlan.until')}</span>
      <input type="date" className={styles.date} value={value.to || ''} min={value.from} aria-label={t('autoPlan.offUntil')}
        onChange={e => onChange({ ...value, to: e.target.value })} />
      <div className={styles.segment} role="group">
        <button type="button" aria-pressed={whole} onClick={() => onChange({ ...value, start: undefined, end: undefined })}>
          {t('autoPlan.wholeDay')}
        </button>
        <button type="button" aria-pressed={!whole} onClick={() => !whole || onChange({ ...value, start: 14 * 60, end: 18 * 60 })}>
          {t('autoPlan.timeSlot')}
        </button>
      </div>
      {!whole && (
        <TimeRange value={{ from: value.start, to: value.end }} labelFrom={t('autoPlan.startHour')} labelTo={t('autoPlan.endHour')}
          onChange={v => onChange({ ...value, start: v.from, end: v.to })} />
      )}
      <button type="button" className={styles.iconBtn} aria-label={t('autoPlan.removeOff')} title={t('autoPlan.removeOff')}
        onClick={onRemove}><X size={14} /></button>
    </div>
  );
}

export default function AutoPlanModal({
  subjects, blocks, events = [], calendars = [], revCounts = {}, visibleHours = { from: 0, to: 24 },
  onApply, onRemove, onClose,
}) {
  const { t, lang, formatDate } = useTranslation();
  const [now] = useState(() => new Date());
  const today = localDayKey(now);
  const pending = useMemo(() => pendingAutoBlocks(blocks, now), [blocks, now]);
  const candidates = subjects.filter(plannable);

  const [opts, setOpts] = useState(() => initialOptions(subjects, revCounts, now));
  const [openSubject, setOpenSubject] = useState(null);
  const [perDayOpen, setPerDayOpen] = useState(() => opts.dayMinutes.some(v => v != null) || opts.dayWindows.some(Boolean));
  const [replace, setReplace] = useState(true);
  const [showRules, setShowRules] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const sideRef = useRef(null); // the plan, reached from the footer on a phone (it comes after the settings)
  const set = (k, v) => setOpts(o => ({ ...o, [k]: v }));
  const setAt = (k, i, v) => setOpts(o => ({ ...o, [k]: o[k].map((x, j) => (j === i ? v : x)) }));

  // Remember the settings for the next plan (subjects as the ones left out,
  // so a new subject is in by default).
  useEffect(() => {
    const offSubjects = candidates.filter(s => !opts.subjectIds.includes(String(s.id))).map(s => String(s.id));
    const keep = { ...opts, offSubjects };
    delete keep.subjectIds;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(keep)); } catch { /* private mode: nothing kept */ }
  }, [opts]); // eslint-disable-line react-hooks/exhaustive-deps

  const anyGoals = candidates.some(s => hasPassGoals(revCounts, s.id));
  const pickedOf = id => opts.chapters[String(id)] ?? null;

  function toggleChapter(subject, index) {
    const all = chapterList(subject).map(c => c.index);
    const current = pickedOf(subject.id) ?? all;
    const next = current.includes(index) ? current.filter(i => i !== index) : [...current, index].sort((a, b) => a - b);
    setOpts(o => ({ ...o, chapters: { ...o.chapters, [String(subject.id)]: next.length === all.length ? null : next } }));
  }
  const setAllChapters = (subject, on) => setOpts(o => ({ ...o, chapters: { ...o.chapters, [String(subject.id)]: on ? null : [] } }));

  // ── The plan ──
  const plan = useMemo(() => {
    const pendingSet = new Set(pending);
    const base = replace ? blocks.filter(b => !pendingSet.has(b)) : blocks;
    return generateRevisionPlan({
      subjects, blocks: base, events, revCounts, now, options: opts,
      labels: {
        finalReview: t('autoPlan.finalReview'),
        refresher: t('autoPlan.refresher'),
        chapter: t('autoPlan.chapterShort', { n: '{n}' }),
        pass: t('autoPlan.pass', { n: '{n}' }),
        passOf: t('autoPlan.passOf', { n: '{n}', total: '{total}' }),
      },
    });
  }, [subjects, blocks, events, revCounts, now, opts, replace, pending, t]);
  const x = plan.explain;
  const fillPct = x.capacityMinutes > 0 ? Math.min(100, Math.round((x.neededMinutes / x.capacityMinutes) * 100)) : 100;
  const outside = plan.blocks.some(b => b.hour < visibleHours.from || b.hour + b.dur > visibleHours.to + 1e-9);

  // ── Period shortcuts ──
  const start = parseDay(opts.startDate) || now;
  const lastExam = candidates.filter(s => opts.subjectIds.includes(String(s.id)))
    .map(s => parseDay(s.date)).filter(d => d && d >= start).sort((a, b) => b - a)[0] || null;
  const periodDays = Math.round((parseDay(opts.endDate) - start) / 86_400_000) + 1;
  const quick = [
    { key: '1w', label: t('autoPlan.quick1w'), end: addDays(start, 6) },
    { key: '2w', label: t('autoPlan.quick2w'), end: addDays(start, 13) },
    { key: '1m', label: t('autoPlan.quick1m'), end: addDays(new Date(start.getFullYear(), start.getMonth() + 1, start.getDate()), -1) },
    ...(lastExam ? [{ key: 'exam', label: t('autoPlan.quickExams'), end: lastExam }] : []),
  ];

  // Imported events that fall in the period (the question only makes sense with some).
  const end = addDays(parseDay(opts.endDate) || start, 1);
  const eventsInPeriod = events.filter(e => e.start < end && e.end > start).length;
  const keptCalendars = opts.calendarIds ? new Set(opts.calendarIds) : null;

  const dayNames = Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), { weekday: 'short' }).replace(/\.$/, ''));
  const dayNamesLong = Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), { weekday: 'long' }));

  const passesHint = opts.passMode === 'goals' && !anyGoals ? t('autoPlan.passGoalsNone') : null;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      role="dialog" aria-modal="true" aria-label={t('autoPlan.title')}
      onClick={e => e.target === e.currentTarget && onClose()} className={styles.backdrop}>
      <motion.div initial={{ y: 16, scale: .98 }} animate={{ y: 0, scale: 1 }} transition={{ duration: .24, ease: 'easeOut' }}
        className={styles.panel}>

        <header className={styles.head}>
          <span className={styles.headIcon} aria-hidden="true"><Wand2 size={20} /></span>
          <div className={styles.headText}>
            <h2>{t('autoPlan.title')}</h2>
            <p>{t('autoPlan.hint')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('docs.close')} className={styles.close}><X size={18} /></button>
        </header>

        {candidates.length === 0 ? (
          <p className={styles.nothing}>{t('autoPlan.nothingToPlan')}</p>
        ) : (
          <div className={styles.body}>
            {/* ── Settings ── */}
            <div className={styles.settings}>
              <Step n={1} title={t('autoPlan.stepPeriod')}>
                <div className={styles.dates}>
                  <Field label={t('autoPlan.from')} htmlFor="ap-start">
                    <input id="ap-start" type="date" className={styles.date} value={opts.startDate} min={today}
                      onChange={e => {
                        const v = e.target.value || today;
                        setOpts(o => ({ ...o, startDate: v < today ? today : v, endDate: o.endDate < v ? v : o.endDate }));
                      }} />
                  </Field>
                  <Field label={t('autoPlan.to')} htmlFor="ap-end">
                    <input id="ap-end" type="date" className={styles.date} value={opts.endDate} min={opts.startDate}
                      onChange={e => set('endDate', e.target.value && e.target.value >= opts.startDate ? e.target.value : opts.startDate)} />
                  </Field>
                  <span className={styles.periodLen}>{t('autoPlan.periodDays', { count: periodDays })}</span>
                </div>
                <div className={styles.chips}>
                  {quick.map(q => {
                    const v = localDayKey(q.end);
                    return (
                      <button key={q.key} type="button" className={styles.chip} aria-pressed={opts.endDate === v}
                        onClick={() => set('endDate', v)}>{q.label}</button>
                    );
                  })}
                </div>
              </Step>

              <Step n={2} title={t('autoPlan.stepTime')} hint={t('autoPlan.stepTimeHint')}>
                <Field label={t('autoPlan.days')}>
                  <div className={styles.daysRow}>
                    {dayNames.map((d, i) => (
                      <button key={i} type="button" className={styles.dayChip} aria-pressed={opts.days[i]}
                        aria-label={dayNamesLong[i]} onClick={() => setAt('days', i, !opts.days[i])}>{d}</button>
                    ))}
                  </div>
                </Field>
                <div className={styles.twoCols}>
                  <Field label={t('autoPlan.dailyTime')} hint={t('autoPlan.dailyHint')}>
                    <MinutesField id="ap-daily" value={opts.dailyMinutes} onChange={v => set('dailyMinutes', v)}
                      min={15} max={16 * 60} step={15} unit="hours" presets={DAILY_PRESETS} label={t('autoPlan.dailyTime')} />
                  </Field>
                  <Field label={t('autoPlan.session')} hint={t('autoPlan.sessionHint')}>
                    <MinutesField id="ap-session" value={opts.sessionMinutes} onChange={v => set('sessionMinutes', v)}
                      min={10} max={6 * 60} step={5} unit="minutes" presets={SESSION_PRESETS} label={t('autoPlan.session')} />
                  </Field>
                </div>
                <Field label={t('autoPlan.windows')} hint={t('autoPlan.windowsHint')}>
                  <WindowsEditor windows={opts.windows} onChange={v => set('windows', v)} t={t} />
                </Field>
                <div className={styles.twoCols}>
                  <Field label={t('autoPlan.breakTime')}>
                    <div className={styles.chips}>
                      {BREAK_PRESETS.map(m => (
                        <button key={m} type="button" className={styles.chip} aria-pressed={opts.breakMinutes === m}
                          onClick={() => set('breakMinutes', m)}>{m === 0 ? t('autoPlan.noBreak') : minutesLabel(m, lang)}</button>
                      ))}
                    </div>
                  </Field>
                  <Field label={t('autoPlan.perSubjectCap')}>
                    <div className={styles.chips}>
                      {[0, 1, 2, 3].map(n => (
                        <button key={n} type="button" className={styles.chip} aria-pressed={opts.maxPerSubjectPerDay === n}
                          onClick={() => set('maxPerSubjectPerDay', n)}>{n === 0 ? t('autoPlan.noLimit') : n}</button>
                      ))}
                    </div>
                  </Field>
                </div>

                <button type="button" className={styles.disclose} aria-expanded={perDayOpen} onClick={() => setPerDayOpen(o => !o)}>
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>{t('autoPlan.perDay')}</span>
                  {perDayOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {perDayOpen && (
                  <div className={styles.perDay}>
                    <p className={styles.fieldHint}>{t('autoPlan.perDayHint')}</p>
                    {dayNamesLong.map((name, i) => {
                      const on = opts.days[i];
                      const own = Array.isArray(opts.dayWindows[i]);
                      return (
                        <div key={i} className={styles.perDayRow} data-off={!on || undefined}>
                          <span className={styles.perDayName}>{name}</span>
                          {!on ? (
                            <span className={styles.fieldHint}>{t('autoPlan.dayOff')}</span>
                          ) : (
                            <>
                              <MinutesField value={opts.dayMinutes[i] ?? opts.dailyMinutes} min={0} max={16 * 60} step={15} unit="hours"
                                label={t('autoPlan.dailyTimeOf', { day: name })} onChange={v => setAt('dayMinutes', i, v === opts.dailyMinutes ? null : v)} />
                              <div className={styles.segment} role="group" aria-label={t('autoPlan.windows')}>
                                <button type="button" aria-pressed={!own} onClick={() => setAt('dayWindows', i, null)}>{t('autoPlan.sameWindows')}</button>
                                <button type="button" aria-pressed={own} onClick={() => own || setAt('dayWindows', i, opts.windows.map(w => ({ ...w })))}>
                                  {t('autoPlan.ownWindows')}
                                </button>
                              </div>
                              {own && (
                                <div className={styles.perDayWindows}>
                                  <WindowsEditor windows={opts.dayWindows[i]} onChange={v => setAt('dayWindows', i, v)} t={t} />
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Step>

              <Step n={3} title={t('autoPlan.stepOff')} hint={t('autoPlan.offHint')}>
                {opts.exclusions.length > 0 && (
                  <div className={styles.offList}>
                    {opts.exclusions.map((ex, i) => (
                      <ExclusionRow key={i} value={ex} min={today} t={t}
                        onChange={v => set('exclusions', opts.exclusions.map((y, j) => (j === i ? v : y)))}
                        onRemove={() => set('exclusions', opts.exclusions.filter((_, j) => j !== i))} />
                    ))}
                  </div>
                )}
                <button type="button" className={styles.addBtn}
                  onClick={() => set('exclusions', [...opts.exclusions, { from: opts.startDate, to: '' }])}>
                  <Plus size={13} /> {t('autoPlan.addOff')}
                </button>
                <Toggle checked={opts.freeExamDays} onChange={v => set('freeExamDays', v)}
                  label={t('autoPlan.freeExamDays')} hint={t('autoPlan.freeExamDaysHint')} />
              </Step>

              <Step n={4} title={t('autoPlan.stepAgenda')}>
                <Field label={t('autoPlan.agendaQuestion')}
                  hint={calendars.length === 0 ? t('autoPlan.agendaNone') : t('autoPlan.agendaEvents', { count: eventsInPeriod })}>
                  <div className={styles.segment} role="group" aria-label={t('autoPlan.agendaQuestion')}>
                    <button type="button" aria-pressed={opts.avoidEvents} disabled={!calendars.length}
                      onClick={() => set('avoidEvents', true)}>{t('autoPlan.agendaYes')}</button>
                    <button type="button" aria-pressed={!opts.avoidEvents} disabled={!calendars.length}
                      onClick={() => set('avoidEvents', false)}>{t('autoPlan.agendaNo')}</button>
                  </div>
                </Field>
                {calendars.length > 0 && opts.avoidEvents && (
                  <>
                    {calendars.length > 1 && (
                      <Field label={t('autoPlan.calendarsKept')}>
                        <div className={styles.chips}>
                          {calendars.map(c => {
                            const on = !keptCalendars || keptCalendars.has(c.id);
                            return (
                              <button key={c.id} type="button" className={styles.chip} aria-pressed={on}
                                onClick={() => {
                                  const all = calendars.map(k => k.id);
                                  const cur = opts.calendarIds || all;
                                  const next = on ? cur.filter(id => id !== c.id) : [...cur, c.id];
                                  set('calendarIds', next.length === all.length ? null : next);
                                }}>
                                <span className={styles.dot} style={{ background: c.color || 'var(--accent)' }} aria-hidden="true" />
                                {c.name || t('autoPlan.calendar')}
                              </button>
                            );
                          })}
                        </div>
                      </Field>
                    )}
                    <Toggle checked={opts.skipAllDayEvents} onChange={v => set('skipAllDayEvents', v)}
                      label={t('autoPlan.skipAllDay')} hint={t('autoPlan.skipAllDayHint')} />
                  </>
                )}
                <Field label={t('autoPlan.blocksQuestion')}>
                  <div className={styles.segment} role="group" aria-label={t('autoPlan.blocksQuestion')}>
                    <button type="button" aria-pressed={opts.avoidBlocks} onClick={() => set('avoidBlocks', true)}>{t('autoPlan.blocksYes')}</button>
                    <button type="button" aria-pressed={!opts.avoidBlocks} onClick={() => set('avoidBlocks', false)}>{t('autoPlan.blocksNo')}</button>
                  </div>
                </Field>
                {pending.length > 0 && (
                  <Toggle checked={replace} onChange={setReplace}
                    label={t('autoPlan.replaceExisting', { count: pending.length })} hint={t('autoPlan.replaceHint')} />
                )}
              </Step>

              <Step n={5} title={t('autoPlan.stepWhat')}>
                <div className={styles.subjects}>
                  {candidates.map(s => {
                    const on = opts.subjectIds.includes(String(s.id));
                    const open = openSubject === String(s.id);
                    const chapters = chapterList(s);
                    const picked = pickedOf(s.id);
                    const inPlan = chapters.filter(c => (!picked || picked.includes(c.index)) && (!c.done || opts.includeDone)).length;
                    return (
                      <div key={s.id} className={styles.subject} data-on={on || undefined} style={{ '--c': s.color || 'var(--accent)' }}>
                        <div className={styles.subjectHead}>
                          <button type="button" aria-pressed={on} className={styles.subjectToggle}
                            onClick={() => set('subjectIds', on ? opts.subjectIds.filter(v => v !== String(s.id)) : [...opts.subjectIds, String(s.id)])}>
                            <span className={styles.subjectCheck} aria-hidden="true">{on && <CheckCircle2 size={16} />}</span>
                            <span className={styles.subjectName}>{s.name}</span>
                            {s.date && (
                              <span className={styles.subjectExam}>
                                <GraduationCap size={12} aria-hidden="true" />
                                {formatDate(new Date(`${s.date}T12:00:00`), { day: 'numeric', month: 'short' })}
                              </span>
                            )}
                          </button>
                          {on && (
                            <button type="button" className={styles.subjectMore} aria-expanded={open}
                              onClick={() => setOpenSubject(open ? null : String(s.id))}>
                              {t('autoPlan.chaptersCount', { count: inPlan, total: chapters.length })}
                              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            </button>
                          )}
                        </div>
                        {on && open && (
                          <div className={styles.chapters}>
                            <div className={styles.chips}>
                              <button type="button" className={styles.chipSmall} onClick={() => setAllChapters(s, true)}>{t('autoPlan.selectAll')}</button>
                              <button type="button" className={styles.chipSmall} onClick={() => setAllChapters(s, false)}>{t('autoPlan.selectNone')}</button>
                            </div>
                            <div className={styles.chips}>
                              {chapters.map(c => {
                                const active = !picked || picked.includes(c.index);
                                const ignored = c.done && !opts.includeDone;
                                const times = opts.passMode === 'fill' ? 0 : basePasses(opts, revCounts, s.id, c.index)
                                  + (opts.weakExtra && c.conf > 0 && c.conf <= 2 && !c.done ? 1 : 0);
                                return (
                                  <button key={c.index} type="button" aria-pressed={active} className={styles.chapter}
                                    data-ignored={ignored || undefined} title={c.name || undefined}
                                    onClick={() => toggleChapter(s, c.index)}>
                                    {c.done && <RotateCcw size={11} aria-hidden="true" />}
                                    <span>{t('autoPlan.chapterShort', { n: c.index + 1 })}{c.name ? ` · ${c.name}` : ''}</span>
                                    {c.conf > 0 && c.conf <= 2 && !c.done && <HeartCrack size={11} aria-hidden="true" className={styles.weak} />}
                                    {active && !ignored && times !== 1 && (
                                      <em className={styles.times} title={t('autoPlan.timesTitle', { count: times })}>×{times}</em>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <Toggle checked={opts.includeDone} onChange={v => set('includeDone', v)}
                  label={t('autoPlan.includeDoneOption')} hint={t('autoPlan.includeDoneHint')} />
              </Step>

              <Step n={6} title={t('autoPlan.stepPasses')}>
                <Choice name="ap-passes" value={opts.passMode} onChange={v => set('passMode', v)} options={[
                  { value: 'goals', icon: Target, label: t('autoPlan.passGoals'), hint: t('autoPlan.passGoalsHint') },
                  {
                    value: 'fixed', icon: Repeat, label: t('autoPlan.passFixed'), hint: t('autoPlan.passFixedHint'),
                    children: (
                      <Counter value={opts.passes} min={1} max={10} label={t('autoPlan.passFixed')}
                        suffix={t('autoPlan.timesWord', { count: opts.passes })} onChange={v => set('passes', v)} />
                    ),
                  },
                  { value: 'fill', icon: Hourglass, label: t('autoPlan.passFill'), hint: t('autoPlan.passFillHint') },
                ]} />
                {passesHint && <p className={styles.note}><Info size={14} aria-hidden="true" /> {passesHint}</p>}
                {opts.passMode !== 'fill' && (
                  <Toggle checked={opts.weakExtra} onChange={v => set('weakExtra', v)}
                    label={t('autoPlan.weakExtraOption')} hint={t('autoPlan.weakExtraHint')} />
                )}
                <Field label={t('autoPlan.spacing')} hint={t('autoPlan.spacingHint')} inline>
                  <Counter value={opts.spacingDays} min={1} max={14} label={t('autoPlan.spacing')}
                    suffix={t('autoPlan.daysWord', { count: opts.spacingDays })} onChange={v => set('spacingDays', v)} />
                </Field>
                <Toggle checked={opts.finalReview} onChange={v => set('finalReview', v)}
                  label={t('autoPlan.finalReviewOption')} hint={t('autoPlan.finalReviewHint')} />
              </Step>

              <button type="button" className={styles.resetBtn}
                onClick={() => {
                  try { localStorage.removeItem(SETTINGS_KEY); } catch { /* nothing kept */ }
                  setOpts(initialOptions(subjects, revCounts, now));
                  setPerDayOpen(false);
                }}>
                <RotateCcw size={13} aria-hidden="true" /> {t('autoPlan.reset')}
              </button>
            </div>

            {/* ── The plan ── */}
            <aside ref={sideRef} className={styles.side} aria-label={t('autoPlan.previewTitle')}>
              <div className={styles.summary}>
                <div className={styles.bigNumber}>
                  <strong>{plan.blocks.length}</strong>
                  <span>{t('autoPlan.sessionsWord', { count: plan.blocks.length })} · {minutesLabel(plan.minutes, lang)}</span>
                </div>
                {x.bonusPlaced > 0 && <p className={styles.summaryNote}>{t('autoPlan.bonusPlaced', { count: x.bonusPlaced })}</p>}
                <div className={styles.fit}>
                  <div className={styles.fitHead}>
                    <span>{t('autoPlan.timeTitle')}</span>
                    <span>{t('autoPlan.timeValue', { needed: minutesLabel(x.neededMinutes, lang), available: minutesLabel(x.capacityMinutes, lang) })}</span>
                  </div>
                  <div className={styles.fitBar} data-tight={!x.enoughTime || undefined}>
                    <span style={{ width: `${fillPct}%` }} />
                  </div>
                  <p className={styles.fitHint}>{t('autoPlan.timeHint', { days: x.daysOpen })}</p>
                </div>
                {plan.unscheduled.length > 0 ? (
                  <div role="status" className={styles.warn}>
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>
                      {t('autoPlan.notEnoughTime', {
                        list: plan.unscheduled.map(u => t('autoPlan.missingItem', { count: u.count, name: u.name })).join(', '),
                      })}
                      <br />{t('autoPlan.howToFix')}
                    </span>
                  </div>
                ) : plan.blocks.length > 0 && (
                  <p className={styles.ok}><CheckCircle2 size={15} aria-hidden="true" /> {t('autoPlan.fitsAll')}</p>
                )}
                {outside && (
                  <p className={styles.note}><Info size={14} aria-hidden="true" />
                    {t('autoPlan.outsideHours', { from: `${visibleHours.from}h`, to: `${visibleHours.to}h` })}</p>
                )}
              </div>

              <PlanPreview days={plan.days} subjects={subjects} lang={lang} formatDate={formatDate} t={t}
                selected={selectedDay} onSelect={setSelectedDay} todayKey={today} />

              {x.perSubject.length > 0 && (
                <ul className={styles.rows}>
                  {x.perSubject.map(row => (
                    <li key={row.id}>
                      <span className={styles.dot} style={{ background: row.color || 'var(--accent)' }} aria-hidden="true" />
                      <span className={styles.rowName}>{row.name}</span>
                      {row.exam && <span className={styles.rowExam}>{t('autoPlan.examOn', { date: formatDate(row.exam, { day: 'numeric', month: 'short' }) })}</span>}
                      <span className={styles.rowCount} data-short={row.placed < row.sessions || undefined}>
                        {opts.passMode === 'fill' ? t('autoPlan.rowPlaced', { count: row.placed }) : t('autoPlan.rowSessions', { placed: row.placed, total: row.sessions })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className={styles.facts}>
                <span><BookOpen size={13} aria-hidden="true" /> {x.chapters} {t('autoPlan.factChapters', { count: x.chapters })}</span>
                {x.weakChapters > 0 && <span><HeartCrack size={13} aria-hidden="true" /> {x.weakChapters} {t('autoPlan.factWeak', { count: x.weakChapters })}</span>}
                {x.revisited > 0 && <span><RotateCcw size={13} aria-hidden="true" /> {x.revisited} {t('autoPlan.factRevisited', { count: x.revisited })}</span>}
                <span><GraduationCap size={13} aria-hidden="true" /> {x.exams.length} {t('autoPlan.factExams', { count: x.exams.length })}</span>
                <span><CalendarX size={13} aria-hidden="true" /> {x.busyBlocks + x.busyEvents} {t('autoPlan.factBusy', { count: x.busyBlocks + x.busyEvents })}</span>
              </div>

              <button type="button" className={styles.disclose} aria-expanded={showRules} onClick={() => setShowRules(r => !r)}>
                <Info size={14} aria-hidden="true" />
                <span>{t('autoPlan.howTitle')}</span>
                {showRules ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
              {showRules && (
                <ul className={styles.rules}>
                  {['rule1', 'rule2', 'rule3', 'rule4', 'rule5'].map(k => <li key={k}>{t(`autoPlan.${k}`)}</li>)}
                </ul>
              )}
            </aside>
          </div>
        )}

        <footer className={styles.foot}>
          {pending.length > 0 && (
            <Button type="button" variant="ghost" danger icon={Trash2} style={{ marginRight: 'auto' }}
              onClick={() => { onRemove(); onClose(); }}>
              {t('autoPlan.remove', { count: pending.length })}
            </Button>
          )}
          <span className={styles.saved}>{t('autoPlan.savedHint')}</span>
          {candidates.length > 0 && (
            <button type="button" className={styles.jump} onClick={() => sideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {t('autoPlan.seePreview')}
            </button>
          )}
          {/* On a phone the header's close button is enough (the footer keeps to one line). */}
          <Button type="button" variant="secondary" className={styles.cancel} onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="button" variant="primary" icon={CalendarPlus} disabled={!plan.blocks.length}
            onClick={() => { onApply(plan.blocks, replace && pending.length > 0); onClose(); }}>
            {t('autoPlan.applyCount', { count: plan.blocks.length })}
          </Button>
        </footer>
      </motion.div>
    </motion.div>
  );
}
