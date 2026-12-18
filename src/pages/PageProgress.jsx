/**
 * PageProgress — "My progress": how the student works and where they stand.
 * --------------------------------------------------------------------------
 * Two sub-tabs (PageProgress.module.css lays them out for the screen they
 * are on: 12 columns on a computer, 2 on a tablet, 1 on a phone):
 *
 * STATISTICS — read from the top down, one panel per part:
 *   1. the level and XP beside the eight key figures (today, streak, totals,
 *      blocks, reviews, chapters, tasks, next exam) — components/ProgressDashboard;
 *   2. the week of work, across the page: focus against the week before, the
 *      planner's hours, each day;
 *   3. the rhythm (when the student works and on what) beside the share of
 *      each subject in the planner;
 *   4. the habits (five weeks of focus, day by day) beside the planner
 *      (overall completion, its figures, this week's blocks);
 *   5. each subject's readiness, signal by signal (components/SubjectReadiness).
 *   The average calculator waits at the right edge of the screen, as a small
 *   pocket calculator that opens a drawer (components/GradeDrawer).
 *
 * PROGRESSION — the synthesis overview: the chapters of every subject, their
 * status and the confidence in them (components/ChapterProgress, formerly the
 * Syntheses page's first view), with the revision tally beside it on a wide
 * screen (components/RevTracker; below it on narrower ones).
 *
 * Parts 1–4's work figures keep the console switch of the former Stats tab
 * ('stats'), the calculator that of the former Exams tab ('exams')
 * (lib/features.js). Another tab can open a sub-tab through lib/pageIntent
 * ({ section: 'stats' | 'chapters' }; the old ?tab=confidence lands on the
 * chapters).
 *
 * Layout: each part is one panel — a single surface, never a box in a box;
 * inside, type, air and hairlines carry the structure.
 *
 * Reads `users/{uid}/data/main`: subjects (with totalBlocks/doneBlocks),
 * blocks (planning blocks, type 'rev'), srData, revCounts and the focus log.
 * Writes only the revision counters and their setting (ChapterProgress and
 * GradeCalculator write their own fields, as before).
 *
 * NOTE: the `data-tour="..."` attributes anchor the guided tours — the
 * "progress" tour on the statistics, the "syntheses" tour on the chapters.
 *
 * EMBEDDED (the Cours tab, whose own sub-tabs are "Statistiques" and
 * "Progression"): `section` picks the part to show, and the page leaves out
 * its title and its own tab list — the Cours tab gives both. Files dropped on
 * a chapter go to `onChapterFiles` (the Cours tab files them).
 *
 * Props: { user, onTuto, embedded?, section?: 'stats' | 'chapters', onChapterFiles? }
 */

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { useTranslation } from '../i18n';
import { bumpChapter, setSubjectGoal, setChapterGoal, askMode } from '../data/revTracker';
import { startOfWeek, weekDateStrings } from '../lib/weeklyRecap';
import { shortDayName } from '../lib/dayNames';
import { reportSaveError } from '../lib/notify';
import { useFeature } from '../lib/appConfig';
import { peekPageIntent, clearPageIntent } from '../lib/pageIntent';
import { KeyFigures, WeekFocus, LevelPanel, Habits, Rhythm, ZoneTitle } from '../components/ProgressDashboard';
import SubjectReadiness from '../components/SubjectReadiness';
import ChapterProgress from '../components/ChapterProgress';
import RevTracker from '../components/RevTracker';
import GradeDrawer from '../components/GradeDrawer';
import { focusRhythm } from '../lib/workStats';
import styles from './PageProgress.module.css';
import {
  Rocket, TrendingUp, ChartLine, Zap, Flame, Target, Trophy,
  CalendarDays, ChartPie, Gauge, ChartColumnBig, ListChecks,
} from 'lucide-react';

// ── Pure helpers ─────────────────────────────────────────────────────────────

/** Resolve a block's ISO date (from explicit dateStr or week/day offsets). */
function blockDateStr(b) {
  if (b.dateStr) return b.dateStr;
  const d = new Date(); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay() + 1 + (b.weekOffset || 0) * 7 + (b.day || 0));
  return d.toISOString().slice(0, 10);
}

function daysUntil(dateStr) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(dateStr) - today) / 86400000);
}

/** Hours elapsed in the current day, e.g. 14.5 at 14:30. */
function hoursIntoDay() {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

/** Localized short weekday name for a Monday-based index (0=Mon … 6=Sun). */
function dayShort(formatDate, i) {
  // Shared with the planner (lib/dayNames) so the same day is not spelled
  // "Lun" on one page and "lun." on the next.
  return shortDayName(formatDate, i);
}
/** Motivation message (i18n key + icon) for a completion percentage. */
function getMotivation(pct) {
  if (pct === 0)  return { key: 'progress.motiv0', Icon: Rocket };
  if (pct < 20)   return { key: 'progress.motiv1', Icon: TrendingUp };
  if (pct < 40)   return { key: 'progress.motiv2', Icon: ChartLine };
  if (pct < 60)   return { key: 'progress.motiv3', Icon: Zap };
  if (pct < 80)   return { key: 'progress.motiv4', Icon: Flame };
  if (pct < 100)  return { key: 'progress.motiv5', Icon: Target };
  return            { key: 'progress.motiv6', Icon: Trophy };
}

// ── Mini week calendar ───────────────────────────────────────────────────────
function WeekCalendar({ blocks, subjects }) {
  const { formatDate } = useTranslation();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monday = new Date(today);
  monday.setDate(today.getDate() - (today.getDay() === 0 ? 6 : today.getDay() - 1));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday); d.setDate(monday.getDate() + i); return d;
  });
  return (
    <div style={{ display: 'flex', gap: 5 }}>
      {days.map((d, i) => {
        const dateStr = d.toISOString().slice(0, 10);
        const isToday = d.toDateString() === today.toDateString();
        const isPast = d < today;
        const dayBlocks = blocks.filter(b => b.type === 'rev' && blockDateStr(b) === dateStr);
        const doneCount = dayBlocks.filter(b => b.status === 'done').length;
        return (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: '.58rem', color: isToday ? 'var(--accent)' : 'var(--text-muted)', fontWeight: isToday ? 700 : 400 }}>
              {dayShort(formatDate, i)}
            </span>
            <div style={{ width: '100%', minHeight: 56, borderRadius: 8, padding: '6px 3px',
              background: isToday ? 'var(--accent-subtle)' : 'color-mix(in srgb, var(--text-primary) 4%, transparent)',
              display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center' }}>
              {dayBlocks.length === 0 ? (
                <div style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--border)', marginTop: 3 }} />
              ) : dayBlocks.slice(0, 3).map((b, bi) => {
                const subj = subjects.find(s => s.id === b.subj);
                return <div key={bi} style={{ width: '88%', height: 5, borderRadius: 3,
                  background: b.status === 'done' ? `${subj?.color || '#4A90D9'}70` : (subj?.color || '#4A90D9'),
                  opacity: isPast && b.status !== 'done' ? .35 : 1 }} />;
              })}
              {dayBlocks.length > 3 && <span style={{ fontSize: '.42rem', color: 'var(--text-muted)' }}>+{dayBlocks.length - 3}</span>}
            </div>
            <span style={{ fontSize: '.52rem', color: doneCount > 0 ? 'var(--success)' : 'var(--text-muted)', fontWeight: 600 }}>
              {doneCount > 0 ? `${doneCount}✓` : ''}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Compact pie chart (block distribution by subject) ────────────────────────
function PieChart({ subjects, blocks }) {
  const { t } = useTranslation();
  const bySubj = subjects.map(s => ({
    name: s.name, color: s.color || '#4A90D9',
    total: blocks.filter(b => b.type === 'rev' && b.subj === s.id).length,
    done: blocks.filter(b => b.type === 'rev' && b.subj === s.id && b.status === 'done').length,
  })).filter(s => s.total > 0);
  const total = bySubj.reduce((a, s) => a + s.total, 0);
  if (!total) return <p style={{ color: 'var(--text-muted)', fontSize: '.78rem', textAlign: 'center', padding: '1rem' }}>{t('progress.noBlocks')}</p>;
  const r = 60, cx = 75, cy = 75, innerR = 35;
  let angle = -Math.PI / 2;
  const slices = bySubj.map(s => {
    const slice = s.total / total * 2 * Math.PI;
    const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(angle + slice), y2 = cy + r * Math.sin(angle + slice);
    const ix1 = cx + innerR * Math.cos(angle), iy1 = cy + innerR * Math.sin(angle);
    const ix2 = cx + innerR * Math.cos(angle + slice), iy2 = cy + innerR * Math.sin(angle + slice);
    const large = slice > Math.PI ? 1 : 0;
    const path = `M ${ix1} ${iy1} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${innerR} ${innerR} 0 ${large} 0 ${ix1} ${iy1} Z`;
    angle += slice;
    return { ...s, path, pct: Math.round(s.total / total * 100) };
  });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <svg width="150" height="150" viewBox="0 0 150 150" style={{ flexShrink: 0 }}>
        {slices.map((s, i) => (
          <path key={i} d={s.path} fill={s.color} stroke="var(--bg-card)" strokeWidth="1.5"
            style={{ filter: `drop-shadow(0 0 3px ${s.color}40)` }} />
        ))}
        <text x="75" y="72" textAnchor="middle" fill="var(--text-primary)" fontSize="13" fontFamily="sans-serif" fontWeight="bold">{total}</text>
        <text x="75" y="84" textAnchor="middle" fill="var(--text-muted)" fontSize="8" fontFamily="sans-serif">{t('progress.blocks')}</text>
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 100 }}>
        {slices.map((s, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 7, height: 7, borderRadius: 2, background: s.color, flexShrink: 0 }} />
            <span style={{ fontSize: '.68rem', color: 'var(--text-secondary)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span style={{ fontSize: '.65rem', color: s.color, fontWeight: 700, flexShrink: 0 }}>{s.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

/** The two sub-tabs. */
const SECTIONS = [
  { id: 'stats', icon: ChartColumnBig, labelKey: 'progress.sectionStats' },
  { id: 'chapters', icon: ListChecks, labelKey: 'progress.sectionChapters' },
];

export default function PageProgress({ user, onTuto, embedded = false, section: shownSection, onChapterFiles }) {
  const { t, formatDate } = useTranslation();
  // "Now" is frozen when the page mounts: renders stay pure and consistent.
  const [now] = useState(() => new Date());
  // The sub-tab: another tab may have asked for one (lib/pageIntent).
  const [ownSection, setSection] = useState(() => (peekPageIntent('progress')?.section === 'chapters' ? 'chapters' : 'stats'));
  const section = shownSection || ownSection;
  // Embedded, the panels are labelled by the Cours tab's own tabs.
  const panelRole = id => (embedded ? {} : { role: 'tabpanel', 'aria-labelledby': `progress-tab-${id}` });
  const statsTour = useGuidedTour('progress');
  const chaptersTour = useGuidedTour('syntheses');
  const tour = section === 'chapters' ? chaptersTour : statsTour;
  const [subjects, setSubjects] = useState([]);
  const [blocks, setBlocks]     = useState([]);
  const [srData, setSrData]     = useState({}); // read-only, feeds the readiness score
  const [revCounts, setRevCounts] = useState({});   // manual revision counters
  const [ask, setAsk] = useState('ask');                // what a finished spaced review does
  const [loading, setLoading]   = useState(true);
  const [mainDoc, setMainDoc]   = useState(null);   // the whole document, for the dashboard parts
  const overviewOpen = useFeature('stats');
  const gradesOpen   = useFeature('exams');

  // The intent has been served.
  useEffect(() => { clearPageIntent('progress'); }, []);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setMainDoc(d);
        setSubjects(d.subjects || []);
        setBlocks(d.blocks || []);
        setSrData(d.srData || {});
        setRevCounts(d.revCounts || {});
        setAsk(askMode(d.revAskAfterReview));
      }
      setLoading(false);
    });
    return unsub;
  }, [user]);

  // The manual counters. Optimistic: the snapshot confirms a moment later. A
  // bump that would change nothing (going below zero) returns null and is not
  // written at all.
  async function saveCounts(next) {
    if (!next) return;
    setRevCounts(next);
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { revCounts: next }); }
    catch (e) { reportSaveError(e, 'Progress — revision counter'); }
  }

  const bumpChapterCount = (subjectId, index, delta) => saveCounts(bumpChapter(revCounts, subjectId, index, delta));
  const setSubjectGoalCount = (subjectId, target) => saveCounts(setSubjectGoal(revCounts, subjectId, target));
  const setChapterGoalCount = (subjectId, index, target) => saveCounts(setChapterGoal(revCounts, subjectId, index, target));

  // Whether finishing a spaced review offers to add +1 to that chapter.
  async function saveAsk(mode) {
    setAsk(mode);
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { revAskAfterReview: mode }); }
    catch (e) { reportSaveError(e, 'Progress — review prompt setting'); }
  }

  /** Switch sub-tab; the arrow keys move along the tab list. */
  function onTabKey(e, index) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = SECTIONS[(index + (e.key === 'ArrowRight' ? 1 : SECTIONS.length - 1)) % SECTIONS.length];
    setSection(next.id);
    document.getElementById(`progress-tab-${next.id}`)?.focus();
  }

  const totalBlocks = subjects.reduce((a, s) => a + (s.totalBlocks || 0), 0);
  const doneBlocks  = subjects.reduce((a, s) => a + (s.doneBlocks || 0), 0);
  const globalPct   = totalBlocks > 0 ? Math.round(doneBlocks / totalBlocks * 100) : 0;
  const globalColor = globalPct < 30 ? '#E74C3C' : globalPct < 70 ? '#F1C40F' : '#27AE60';
  const motivation  = getMotivation(globalPct);

  // Revision blocks still to do, in date order (for "next block").
  const pending = blocks
    .filter(b => b.type === 'rev' && b.status === 'todo')
    .sort((a, b) => blockDateStr(a).localeCompare(blockDateStr(b)) || a.hour - b.hour);

  // The calendar week, Monday 00:00 → Sunday 23:59 local, shared with the
  // weekly recap (lib/weeklyRecap) so both count the same blocks.
  const weekStrs   = new Set(weekDateStrings(startOfWeek()));
  const weekBlocks = blocks.filter(b => b.type === 'rev' && weekStrs.has(blockDateStr(b)));
  const weekDone   = weekBlocks.filter(b => b.status === 'done').length;

  // "Next block" is the next one in the FUTURE: the first still to do that has
  // not started yet. Anything earlier is late, not next, and a countdown built
  // from it was negative.
  const nowH = hoursIntoDay();
  const nextBlock = pending.find(b => {
    const dl = daysUntil(blockDateStr(b));
    if (dl !== 0) return dl > 0;
    return (b.hour || 0) + (b.dur || 1) > nowH; // today and not over yet
  });
  // Clamped as a belt and braces: the label must never be able to show 'J-' + a
  // negative number again.
  const nextDl = nextBlock ? Math.max(0, daysUntil(blockDateStr(nextBlock))) : null;

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-muted)', fontSize: '.9rem' }}>{t('common.loading')}</motion.div>
    </div>
  );

  // Minutes of focus per subject over the last weeks, for the readiness facts.
  const subjectFocus = new Map(mainDoc ? focusRhythm(mainDoc, now).subjects.map(x => [x.id, x.mins]) : []);
  const showWork = overviewOpen && mainDoc;
  const planFigures = [
    { v: doneBlocks,               l: t('progress.statsDone'),      c: 'color-mix(in srgb, var(--success) 75%, var(--text-primary))' },
    { v: totalBlocks - doneBlocks, l: t('progress.statsRemaining'), c: 'var(--text-primary)' },
    { v: `${weekDone}/${weekBlocks.length}`, l: t('progress.statsWeek'), c: 'var(--accent)' },
    { v: nextDl !== null ? (nextDl === 0 ? t('progress.todayShort') : t('progress.daysLeft', { count: nextDl })) : '—',
      l: t('progress.statsNext'), c: 'var(--text-primary)' },
  ];

  return (
    <div className={styles.page}>
      {embedded ? (
        onTuto && <div className={styles.embeddedTour}><TourButton onClick={tour.start} label={t('common.guidedTour')} /></div>
      ) : (
      <header className={styles.head}>
        <div>
          <h1 className={styles.title}>{t('progress.pageTitle')}</h1>
          <p className={styles.lead}>{formatDate(now, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        {onTuto && <TourButton onClick={tour.start} label={t('common.guidedTour')} />}
      </header>
      )}

      {!embedded && (
      <div className={styles.tabs} role="tablist" aria-label={t('progress.sectionsLabel')}>
        {SECTIONS.map((s, i) => {
          const on = section === s.id;
          return (
            <button key={s.id} type="button" role="tab" id={`progress-tab-${s.id}`} aria-selected={on}
              aria-controls={`progress-panel-${s.id}`} tabIndex={on ? 0 : -1}
              onClick={() => setSection(s.id)} onKeyDown={e => onTabKey(e, i)}>
              {on && <motion.span layoutId="progress-tab-pill" className={styles.tabPill}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <s.icon size={17} strokeWidth={2.2} aria-hidden="true" />
              <span>{t(s.labelKey)}</span>
            </button>
          );
        })}
      </div>
      )}

      {section === 'stats' ? (
        <div id="progress-panel-stats" {...panelRole('stats')} className={styles.grid}>
          {/* ── 1. Level and the key figures ── */}
          {showWork && (
            <section className={`${styles.panel} ${styles.heroPanel}`} data-span="12">
              <div className={styles.hero}>
                <div className={styles.heroLevel}><LevelPanel data={mainDoc} /></div>
                <div className={styles.heroFigures}><KeyFigures data={mainDoc} now={now} /></div>
              </div>
            </section>
          )}

          {/* ── 2. The week of work, across the page ── */}
          {showWork && (
            <section className={styles.panel} data-span="12" aria-labelledby="progress-week-title">
              <WeekFocus data={mainDoc} now={now} titleId="progress-week-title" />
            </section>
          )}

          {/* ── 3. Rhythm and the planner's share per subject ── */}
          {showWork && (
            <section className={styles.panel} data-span="7" data-tablet="half">
              <Rhythm data={mainDoc} now={now} />
            </section>
          )}
          <section data-tour="tour-progress-pie" className={styles.panel} data-span={showWork ? '5' : '6'} data-tablet="half">
            <ZoneTitle icon={ChartPie} title={t('progress.distribution')} />
            <PieChart subjects={subjects} blocks={blocks} />
          </section>

          {/* ── 4. Habits and the planner ── */}
          {showWork && (
            <section className={styles.panel} data-span="7" aria-labelledby="progress-habits-title">
              <Habits data={mainDoc} now={now} titleId="progress-habits-title" />
            </section>
          )}
          <section data-tour="tour-progress-score" className={styles.panel} data-span={showWork ? '5' : '6'}>
            <ZoneTitle icon={Gauge} title={t('progress.planTitle')} />
            <div className={styles.score}>
              <div className={styles.scoreRing}>
                <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
                  <circle cx="42" cy="42" r="34" fill="none" stroke="var(--border)" strokeWidth="7" />
                  <motion.circle cx="42" cy="42" r="34" fill="none" stroke={globalColor} strokeWidth="7"
                    strokeDasharray={2 * Math.PI * 34} strokeLinecap="round"
                    initial={{ strokeDashoffset: 2 * Math.PI * 34 }}
                    animate={{ strokeDashoffset: 2 * Math.PI * 34 * (1 - globalPct / 100) }}
                    transition={{ duration: 1, ease: 'easeOut' }} />
                </svg>
                <span className={styles.scoreValue}>
                  <strong>{globalPct}%</strong>
                  <small>{t('progress.completed')}</small>
                </span>
              </div>
              <p className={styles.motivation}>
                <motivation.Icon size={17} strokeWidth={2.2} color={globalColor} aria-hidden="true" />
                {t(motivation.key)}
              </p>
            </div>
            <dl className={styles.scoreFigures}>
              {planFigures.map(x => (
                <div key={x.l}>
                  <dd style={{ color: x.c }}>{x.v}</dd>
                  <dt>{x.l}</dt>
                </div>
              ))}
            </dl>
            <div data-tour="tour-progress-week" className={styles.planWeek}>
              <div className={styles.planWeekHead}>
                <span><CalendarDays size={14} strokeWidth={2.2} aria-hidden="true" /> {t('progress.thisWeek')}</span>
                <span className={styles.asideNote}>{weekDone}/{weekBlocks.length} {t('progress.blocks')}</span>
              </div>
              <WeekCalendar blocks={blocks} subjects={subjects} />
            </div>
          </section>

          {/* ── 5. Each subject's readiness ── */}
          <section className={styles.panel} data-span="12">
            <SubjectReadiness subjects={subjects} srData={srData} focus={subjectFocus} now={now} />
          </section>

          {/* The average calculator, at the side of the screen */}
          {gradesOpen && <GradeDrawer user={user} />}
        </div>
      ) : (
        // The synthesis overview and the revision tally, side by side on a
        // wide screen (one above the other below that).
        <div id="progress-panel-chapters" {...panelRole('chapters')} className={styles.duo}>
          <section className={styles.panel}>
            <ChapterProgress user={user} onChapterFiles={onChapterFiles} />
          </section>
          <section className={styles.panel}>
            <RevTracker subjects={subjects} revCounts={revCounts} ask={ask}
              onBumpChapter={bumpChapterCount}
              onSetSubjectGoal={setSubjectGoalCount}
              onSetChapterGoal={setChapterGoalCount}
              onSetAsk={saveAsk} />
          </section>
        </div>
      )}

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}
