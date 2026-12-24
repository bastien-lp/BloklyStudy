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
 *      (this week's blocks: done, missed, to come — components/PlanPanel);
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
 * Reads `users/{uid}/data/main`: subjects, blocks (the
 * planner), srData, revCounts and the focus log.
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
 * Props: { user, onTuto, onNavigate?(tab), embedded?, section?: 'stats' | 'chapters', onChapterFiles? }
 */

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { useTranslation } from '../i18n';
import { bumpChapter, setSubjectGoal, setChapterGoal, askMode } from '../data/revTracker';
import { reportSaveError } from '../lib/notify';
import { useFeature } from '../lib/appConfig';
import { peekPageIntent, clearPageIntent } from '../lib/pageIntent';
import { KeyFigures, WeekFocus, LevelPanel, Habits, Rhythm, ZoneTitle } from '../components/ProgressDashboard';
import PlanPanel from '../components/PlanPanel';
import SubjectReadiness from '../components/SubjectReadiness';
import ChapterProgress from '../components/ChapterProgress';
import RevTracker from '../components/RevTracker';
import GradeDrawer from '../components/GradeDrawer';
import { focusRhythm } from '../lib/workStats';
import { activeSubjects } from '../lib/subjectArchive';
import styles from './PageProgress.module.css';
import { ChartPie, ChartColumnBig, ListChecks } from 'lucide-react';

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

export default function PageProgress({ user, onTuto, onNavigate, embedded = false, section: shownSection, onChapterFiles }) {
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

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ color: 'var(--text-muted)', fontSize: '.9rem' }}>{t('common.loading')}</motion.div>
    </div>
  );

  // Minutes of focus per subject over the last weeks, for the readiness facts.
  const subjectFocus = new Map(mainDoc ? focusRhythm(mainDoc, now).subjects.map(x => [x.id, x.mins]) : []);
  const showWork = overviewOpen && mainDoc;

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
            <PlanPanel blocks={blocks} subjects={subjects} now={now}
              onOpenPlanner={onNavigate && (() => onNavigate('planning'))} />
          </section>

          {/* ── 5. Each subject's readiness ── */}
          <section className={styles.panel} data-span="12">
            <SubjectReadiness subjects={activeSubjects(subjects)} srData={srData} focus={subjectFocus} now={now} />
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
            <RevTracker subjects={activeSubjects(subjects)} revCounts={revCounts} ask={ask}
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
