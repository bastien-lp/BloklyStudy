/**
 * PageCours — the "Cours" tab: everything about the student's subjects.
 * --------------------------------------------------------------------------
 * It took over four tabs (Syntheses, Flashcards, Rév. J, Journal) and the
 * Progression tab, as sub-tabs:
 *   - Subjects     the subjects overview (components/cours/SubjectsOverview);
 *                  a subject opens its own page (components/cours/SubjectView:
 *                  chapters, documents, flashcards, spaced reviews). Two links
 *                  open what spans every subject: all the spaced reviews (the
 *                  former Rév. J page) and all the documents, unfiled included.
 *                  One more card, "Sans matière" (components/cours/UnfiledView),
 *                  gathers the documents and notebooks filed under no subject.
 *   - Statistics   pages/PageProgress, "stats" section
 *   - Progression  pages/PageProgress, "chapters" section
 *   - Journal      pages/PageJournal — hidden for now (`hidden` in SECTIONS)
 * A sub-tab or a section whose feature is closed (lib/features.js: progress,
 * journal, syntheses + documents, flashcards, repetition) is left out;
 * administrators keep them all.
 *
 * Another tab, a link or a notification opens a part of it through a one-shot
 * intent (lib/pageIntent): `cours: { section?, subjectId?, subjectSection?,
 * chapterIdx?, all?: 'docs' | 'reviews' | 'unfiled' }` — AppPage turns the old
 * tab ids into these (MOVED_TABS); the notebooks page leads back to a chapter
 * with `subjectSection: 'chapter'` (its book opens).
 *
 * Files dropped on a chapter in Progression open that subject on its
 * documents and are uploaded there (SubjectView).
 *
 * Reads `users/{uid}/data/main` once for the overview and the subject header;
 * writes nothing itself — each tool inside keeps its own reads and writes.
 *
 * Props: { user, onTuto, onNavigate(tab), onManageSubjects() }
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, BookOpen, ChartColumnBig, GraduationCap, ListChecks } from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { useAppConfig } from '../lib/appConfig';
import { featureState } from '../lib/features';
import { isAdmin } from '../lib/admin';
import { isDocsAvailable } from '../lib/docs';
import { peekPageIntent, clearPageIntent } from '../lib/pageIntent';
import { useDocs } from '../hooks/useDocs';
import SubjectsOverview from '../components/cours/SubjectsOverview';
import SubjectView from '../components/cours/SubjectView';
import UnfiledView from '../components/cours/UnfiledView';
import DocLibrary from '../components/docs/DocLibrary';
import styles from './PageCours.module.css';

// The tools inside are loaded the first time they are opened (Statistics
// brings the charts): opening Cours only downloads the overview.
const PageProgress = lazy(() => import('./PageProgress'));
const PageRepetition = lazy(() => import('./PageRepetition'));
const PageJournal = lazy(() => import('./PageJournal'));

const SECTIONS = [
  { id: 'subjects', icon: GraduationCap, labelKey: 'cours.tabSubjects' },
  { id: 'stats', icon: ChartColumnBig, labelKey: 'progress.sectionStats', feature: 'progress' },
  { id: 'progression', icon: ListChecks, labelKey: 'progress.sectionChapters', feature: 'progress' },
  // Hidden for now (Bastien, 2026-12-14): the code stays, `hidden: false` brings it back.
  { id: 'journal', icon: BookOpen, labelKey: 'cours.tabJournal', feature: 'journal', hidden: true },
];

/** What the Subjects sub-tab shows first, from an intent. */
function viewFromIntent(intent) {
  if (['docs', 'reviews', 'unfiled'].includes(intent?.all)) return { all: intent.all };
  if (intent?.subjectId != null) {
    return { subjectId: String(intent.subjectId), initial: { section: intent.subjectSection, chapterIdx: intent.chapterIdx ?? null }, seq: 0 };
  }
  return null;
}

/** Every document, unfiled ones included: the former Syntheses page's library. */
function AllDocs({ user, main }) {
  const lib = useDocs(user);
  const [focus, setFocus] = useState(null);
  const pseudo = main?.profile?.pseudo || user?.displayName || user?.email?.split('@')[0] || '';
  return (
    <DocLibrary user={user} subjects={main?.subjects || []} pseudo={pseudo} profile={main?.profile || null}
      lib={lib} focus={focus} onFocusChange={setFocus} />
  );
}

export default function PageCours({ user, onTuto, onNavigate, onManageSubjects }) {
  const { t } = useTranslation();
  const [intent] = useState(() => peekPageIntent('cours'));
  useEffect(() => { if (intent) clearPageIntent('cours'); }, [intent]);

  // Closed features (administrators keep them, see lib/features.js).
  const { features } = useAppConfig();
  const admin = isAdmin(user);
  const isOpen = id => featureState(features, id, admin).open;
  const can = {
    docs: isDocsAvailable() && isOpen('syntheses') && isOpen('documents'),
    flashcards: isOpen('flashcards'),
    mcq: isOpen('flashcards') && isOpen('mcq'),
    reviews: isOpen('repetition'),
  };
  const sections = SECTIONS.filter(s => !s.hidden && (!s.feature || isOpen(s.feature)));

  const [ownSection, setSection] = useState(() => intent?.section || 'subjects');
  const section = sections.some(s => s.id === ownSection) ? ownSection : 'subjects';
  // In Subjects: null (the overview), a subject, or one of the "all" views.
  const [view, setView] = useState(() => viewFromIntent(intent));

  const [main, setMain] = useState(null);
  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      setMain(snap.exists() ? snap.data() : {});
    });
  }, [user]);

  /** Open a subject (on one of its sections, with files to file on a chapter). */
  function openSubject(subjectId, subjectSection, extra = {}) {
    setView(v => ({ subjectId: String(subjectId), initial: { section: subjectSection, ...extra }, seq: (v?.seq || 0) + 1 }));
    setSection('subjects');
    window.scrollTo({ top: 0 });
  }
  /** Switch to another subject directly from the shelf view without remounting SubjectView. */
  function switchSubject(nextSubjectId) {
    setView(v => (v?.subjectId != null ? { ...v, subjectId: String(nextSubjectId), initial: null } : v));
  }
  function openAll(which) {
    setView({ all: which });
    window.scrollTo({ top: 0 });
  }
  const backToOverview = () => setView(null);

  /** Files dropped on a chapter in Progression: that subject, on its documents. */
  function onChapterFiles(subjectId, chapterIdx, files) {
    openSubject(subjectId, 'docs', { chapterIdx, files });
  }

  /** Switch sub-tab; the arrow keys move along the tab list. */
  function onTabKey(e, index) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = sections[(index + (e.key === 'ArrowRight' ? 1 : sections.length - 1)) % sections.length];
    setSection(next.id);
    document.getElementById(`cours-tab-${next.id}`)?.focus();
  }

  function renderSubjects() {
    if (!main) return <p className={styles.loading}>{t('common.loading')}</p>;
    if (view?.subjectId != null) {
      return (
        <SubjectView key={view.seq} user={user} main={main} subjectId={view.subjectId}
          initial={view.initial} can={can} onBack={backToOverview} onSelectSubject={switchSubject}
          onManageSubjects={onManageSubjects} onNavigate={onNavigate} />
      );
    }
    if (view?.all === 'reviews' && can.reviews) {
      return (
        <div className={styles.allView}>
          <button type="button" className={styles.back} onClick={backToOverview}>
            <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {t('cours.backToSubjects')}
          </button>
          <h2 className={styles.allTitle}>{t('cours.allReviews')}</h2>
          <PageRepetition user={user} onNavigate={onNavigate} />
        </div>
      );
    }
    if (view?.all === 'unfiled') {
      return <UnfiledView user={user} main={main} can={can} onBack={backToOverview} onNavigate={onNavigate} />;
    }
    if (view?.all === 'docs' && can.docs) {
      return (
        <div className={styles.allView}>
          <button type="button" className={styles.back} onClick={backToOverview}>
            <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {t('cours.backToSubjects')}
          </button>
          <h2 className={styles.allTitle}>{t('cours.allDocs')}</h2>
          <AllDocs user={user} main={main} />
        </div>
      );
    }
    return (
      <SubjectsOverview user={user} subjects={main.subjects || []} srData={main.srData || {}}
        flashcards={main.flashcards || {}} can={can}
        onOpenSubject={openSubject} onOpenAll={openAll}
        onManageSubjects={onManageSubjects} onNavigate={onNavigate} />
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t('cours.title')}</h1>
        <div role="tablist" aria-label={t('cours.tabsLabel')} className={styles.tabs}>
          {sections.map((s, i) => {
            const selected = section === s.id;
            const Icon = s.icon;
            return (
              <button key={s.id} type="button" role="tab" id={`cours-tab-${s.id}`}
                aria-selected={selected} aria-controls="cours-panel" tabIndex={selected ? 0 : -1}
                onClick={() => {
                  // The Subjects tab again, from a subject: back to the overview.
                  if (selected && s.id === 'subjects') setView(null);
                  setSection(s.id);
                }}
                onKeyDown={e => onTabKey(e, i)}>
                {selected && <motion.span layoutId="cours-tab-pill" className={styles.tabPill} transition={{ duration: .22 }} />}
                <Icon size={16} strokeWidth={2.3} aria-hidden="true" />
                <span>{t(s.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </header>

      <div id="cours-panel" role="tabpanel" aria-labelledby={`cours-tab-${section}`}>
        <Suspense fallback={<p className={styles.loading}>{t('common.loading')}</p>}>
          {section === 'subjects' && renderSubjects()}
          {section === 'stats' && (
            <PageProgress user={user} onTuto={onTuto} onNavigate={onNavigate} embedded section="stats" />
          )}
          {section === 'progression' && (
            <PageProgress user={user} onTuto={onTuto} onNavigate={onNavigate} embedded section="chapters"
              onChapterFiles={can.docs ? onChapterFiles : undefined} />
          )}
          {section === 'journal' && <PageJournal user={user} onTuto={onTuto} />}
        </Suspense>
      </div>
    </div>
  );
}
