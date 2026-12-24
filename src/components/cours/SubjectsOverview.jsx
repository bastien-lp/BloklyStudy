/**
 * SubjectsOverview — the "Matières" view of the Cours tab: every subject, and
 * what is due today.
 * --------------------------------------------------------------------------
 * Reads `subjects`, `srData` and `flashcards` from `users/{uid}/data/main`
 * (handed down by PageCours, which holds the one subscription); writes only
 * when a subject is restored from the archives.
 *
 *   - "To review today": the chapters whose spaced review is due (lib/
 *     reviewDays, the same reading as the planner's markers) and, for the
 *     accounts that have notebooks, the notebook pages due. A chapter opens its
 *     own book in its subject; a notebook page opens the notebook.
 *   - One card per subject, drawn like a notebook cover: the subject's colour
 *     as the spine, its name, the exam countdown, one bead per chapter (in its
 *     status) and three figures — chapters done, flashcards, reviews due.
 *     A card opens the subject (components/cours/SubjectView).
 *   - "Sans matière": one more card, muted, for what is filed under no
 *     subject (lib/unfiled) — documents, and notebooks for the accounts that
 *     have them — with how many of each; it opens onOpenAll('unfiled').
 *   - "Add a subject" opens the subject dialog (onManageSubjects).
 *   - "Archives": the subjects put away once done (lib/subjectArchive),
 *     folded under the grid; one opens like any subject, "Restore" brings it
 *     back (with its sessions ahead). The grid, the reviews due and their
 *     counts read the active subjects only; "Sans matière" reads them all, so
 *     what is filed under an archived subject is never taken for unfiled.
 *   - Two quiet links open what spans every subject: all the spaced reviews
 *     (the former Rév. J page) and all the documents, unfiled ones included.
 *
 * Props: { user, subjects, srData, flashcards, can: { docs, reviews },
 *          onOpenSubject(subjectId, section?), onOpenAll('docs'|'reviews'|'unfiled'),
 *          onManageSubjects(), onNavigate(tab) }
 */

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Plus, Repeat, ListChecks, Layers, ArrowRight, FolderOpen, GraduationCap, NotebookPen, CalendarDays, Inbox,
  Archive, ChevronDown, ArchiveRestore,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { pendingReviews } from '../../lib/reviewDays';
import { daysToDate } from '../../lib/workStats';
import { canUseNotebooks, setNotebookPageIntent } from '../../lib/notebookLinks';
import { listNotebooks } from '../../lib/notebookStore';
import { duePages } from '../../lib/notebookReview';
import { chapterStatuses, cardsBySubject, examUrgency } from '../../lib/coursFigures';
import { unfiledDocs, unfiledNotebooks } from '../../lib/unfiled';
import { useDocs } from '../../hooks/useDocs';
import { activeSubjects, archivedSubjects, setSubjectArchived } from '../../lib/subjectArchive';
import { reportSaveError } from '../../lib/notify';
import { Button, EmptyState } from '../ui';
import styles from './SubjectsOverview.module.css';

/** At most this many beads on a card; the rest is summed up as "+n". */
const MAX_BEADS = 24;

/** One subject, as a notebook cover. */
function SubjectCard({ subject, cards, due, days, onOpen, index }) {
  const { t } = useTranslation();
  const statuses = chapterStatuses(subject);
  const done = statuses.filter(s => s === 'done').length;
  const shown = statuses.slice(0, MAX_BEADS);
  const countdown = days == null ? null
    : days < 0 ? t('exams.timelinePast')
      : days === 0 ? t('exams.countdownToday') : t('exams.countdown', { count: days });

  return (
    <motion.li className={styles.cardItem}
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: .25, delay: Math.min(index, 8) * .03 }}>
      <button type="button" className={styles.card} onClick={onOpen}
        style={{ '--c': subject.color || 'var(--accent)' }}
        aria-label={t('cours.openSubject', { name: subject.name })}>
        <span className={styles.cardTop}>
          <span className={styles.cardName}>{subject.name}</span>
          {countdown && (
            <span className={styles.countdown} data-urgency={examUrgency(days)}>
              <CalendarDays size={12} strokeWidth={2.4} aria-hidden="true" /> {countdown}
            </span>
          )}
        </span>

        {statuses.length > 0 ? (
          <span className={styles.beads} aria-hidden="true">
            {shown.map((status, i) => <span key={i} className={styles.bead} data-status={status} />)}
            {statuses.length > MAX_BEADS && <span className={styles.beadMore}>+{statuses.length - MAX_BEADS}</span>}
          </span>
        ) : (
          <span className={styles.noChapters}>{t('cours.noChapters')}</span>
        )}

        <span className={styles.figures}>
          <span className={styles.figure}>
            <ListChecks size={13} strokeWidth={2.3} aria-hidden="true" />
            {t('cours.chaptersDone', { done, count: statuses.length })}
          </span>
          <span className={styles.figure}>
            <Layers size={13} strokeWidth={2.3} aria-hidden="true" />
            {t('cours.cards', { count: cards })}
          </span>
          {due > 0 && (
            <span className={styles.figure} data-tone="due">
              <Repeat size={13} strokeWidth={2.4} aria-hidden="true" />
              {t('cours.reviewsDue', { count: due })}
            </span>
          )}
          <ArrowRight className={styles.go} size={16} strokeWidth={2.4} aria-hidden="true" />
        </span>
      </button>
    </motion.li>
  );
}

/**
 * "Sans matière": what belongs to no subject, as one more card. `counts`
 * holds a number per source this account has (documents, notebooks), or null
 * while it is unknown (loading, or the library unreachable).
 */
function UnfiledCard({ counts, onOpen, index }) {
  const { t } = useTranslation();
  const values = Object.values(counts);
  const known = values.every(v => v != null);
  const parts = [];
  if (counts.docs) parts.push(t('cours.docsCount', { count: counts.docs }));
  if (counts.notebooks) parts.push(t('cours.unfiledNotebooks', { count: counts.notebooks }));
  const summary = parts.length ? parts.join(' · ') : known ? t('cours.unfiledNone') : null;

  return (
    <motion.li className={styles.cardItem}
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: .25, delay: Math.min(index, 8) * .03 }}>
      <button type="button" className={`${styles.card} ${styles.unfiled}`} onClick={onOpen}
        aria-label={t('cours.openUnfiled')}>
        <span className={styles.cardTop}>
          <span className={styles.cardName}>{t('cours.unfiledTitle')}</span>
          <Inbox size={18} strokeWidth={2.2} aria-hidden="true" className={styles.unfiledIcon} />
        </span>
        <span className={styles.unfiledText}>{t('cours.unfiledHint')}</span>
        <span className={styles.figures}>
          {summary && <span className={styles.figure} data-tone={parts.length ? 'some' : undefined}>{summary}</span>}
          <ArrowRight className={styles.go} size={16} strokeWidth={2.4} aria-hidden="true" />
        </span>
      </button>
    </motion.li>
  );
}

/**
 * The archived subjects, folded under the grid: a quiet heading that opens a
 * list of closed covers (the subject's colour as the spine, when it was put
 * away, its chapters done). A row opens the subject; "Restore" brings it back.
 */
function ArchivesSection({ user, subjects, onOpenSubject }) {
  const { t, formatDate } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  if (subjects.length === 0) return null;

  async function restore(id) {
    setBusy(id);
    try { await setSubjectArchived(user.uid, id, false); }
    catch (e) { reportSaveError(e, 'Cours — restore subject'); }
    setBusy(null);
  }

  return (
    <section className={styles.archives} aria-labelledby="cours-archives-title">
      <button type="button" className={styles.archivesHead} onClick={() => setOpen(v => !v)}
        aria-expanded={open} aria-controls="cours-archives-list">
        <Archive size={16} strokeWidth={2.3} aria-hidden="true" />
        <span id="cours-archives-title">{t('subjectArchive.title')}</span>
        <span className={styles.archivesCount}>{subjects.length}</span>
        <ChevronDown size={16} strokeWidth={2.4} aria-hidden="true" className={styles.archivesChevron} data-open={open ? '' : undefined} />
      </button>
      {open && (
        <>
          <p className={styles.archivesHint}>{t('subjectArchive.hint')}</p>
          <ul id="cours-archives-list" className={styles.archiveList}>
            {subjects.map(s => {
              const statuses = chapterStatuses(s);
              const done = statuses.filter(x => x === 'done').length;
              return (
                <li key={s.id} className={styles.archiveItem} style={{ '--c': s.color || 'var(--text-muted)' }}>
                  <button type="button" className={styles.archiveOpen} onClick={() => onOpenSubject(s.id)}
                    aria-label={t('subjectArchive.openName', { name: s.name })}>
                    <span className={styles.archiveName}>{s.name}</span>
                    <span className={styles.archiveMeta}>
                      {t('subjectArchive.archivedOn', { date: formatDate(new Date(s.archivedAt), { day: 'numeric', month: 'short', year: 'numeric' }) })}
                      {statuses.length > 0 && <> · {t('cours.chaptersDone', { done, count: statuses.length })}</>}
                    </span>
                  </button>
                  <button type="button" className={styles.restore} onClick={() => restore(s.id)} disabled={busy === s.id}
                    aria-label={t('subjectArchive.restoreName', { name: s.name })} title={t('subjectArchive.restoreName', { name: s.name })}>
                    <ArchiveRestore size={14} strokeWidth={2.3} aria-hidden="true" />
                    <span>{t('subjectArchive.restore')}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

export default function SubjectsOverview({
  user, subjects, srData, flashcards, can, onOpenSubject, onOpenAll, onManageSubjects, onNavigate,
}) {
  const { t } = useTranslation();
  // One clock for the whole view: a review is "due" against the moment it opened.
  const [now] = useState(() => Date.now());
  const [notebooks, setNotebooks] = useState(null); // this device's notebooks (null: not read yet)

  // Notebooks (local to this device, lib/notebookStore): their pages due for
  // review, and those linked to no subject.
  const notebooksOn = Boolean(onNavigate) && canUseNotebooks(user);
  useEffect(() => {
    if (!notebooksOn) return undefined;
    let live = true;
    listNotebooks(user.uid)
      .then(list => { if (live) setNotebooks(list); })
      .catch(() => { if (live) setNotebooks([]); }); // no notebooks on this device
    return () => { live = false; };
  }, [notebooksOn, user?.uid]);
  // Notebook pages due: [{ nb, page, index }]
  const notePages = useMemo(() => (can.reviews && notebooks ? duePages(notebooks) : []), [can.reviews, notebooks]);

  // "Sans matière": how many documents and notebooks are filed under no subject.
  const docsLib = useDocs(can.docs ? user : null);
  const showUnfiled = can.docs || notebooksOn;
  const unfiledCounts = {
    ...(can.docs ? { docs: docsLib.loading || docsLib.error ? null : unfiledDocs(docsLib.docs, subjects).length } : null),
    ...(notebooksOn ? { notebooks: notebooks ? unfiledNotebooks(notebooks, subjects).length : null } : null),
  };
  const openUnfiled = () => onOpenAll('unfiled');

  // Archived subjects leave the grid and the reviews; "Sans matière" above reads them all.
  const active = useMemo(() => activeSubjects(subjects), [subjects]);
  const archived = useMemo(() => archivedSubjects(subjects), [subjects]);
  const dueItems = useMemo(() => (can.reviews
    ? pendingReviews(active, srData, i => t('repetition.chapterFull', { count: i + 1 }), now).items.filter(i => i.due)
    : []), [can.reviews, active, srData, t, now]);
  const dueBySubject = useMemo(() => {
    const out = {};
    for (const item of dueItems) out[item.s.id] = (out[item.s.id] || 0) + 1;
    return out;
  }, [dueItems]);
  const cards = useMemo(() => cardsBySubject(flashcards), [flashcards]);
  const dueCount = dueItems.length + notePages.length;

  function openNotebookPage(nb, page) {
    setNotebookPageIntent(nb.id, page.id);
    onNavigate('notebooks');
  }

  if (active.length === 0) {
    // No subject in use; what was filed under deleted ones, and the archives, stay reachable.
    const anyUnfiled = Object.values(unfiledCounts).some(n => n > 0);
    return (
      <div className={styles.root}>
        <EmptyState icon={GraduationCap} title={t('cours.emptyTitle')} description={t('cours.emptyText')}
          action={<Button icon={Plus} onClick={onManageSubjects}>{t('cours.addSubject')}</Button>} />
        {anyUnfiled && <ul className={styles.grid}><UnfiledCard counts={unfiledCounts} index={0} onOpen={openUnfiled} /></ul>}
        <ArchivesSection user={user} subjects={archived} onOpenSubject={onOpenSubject} />
      </div>
    );
  }

  return (
    <div className={styles.root}>
      {dueCount > 0 && (
        <section className={styles.due} aria-labelledby="cours-due-title">
          <div className={styles.dueHead}>
            <h2 id="cours-due-title" className={styles.dueTitle}>
              <Repeat size={16} strokeWidth={2.4} aria-hidden="true" />
              {t('cours.dueTitle')}
              <span className={styles.dueCount}>{dueCount}</span>
            </h2>
            <button type="button" className={styles.dueAll} onClick={() => onOpenAll('reviews')}>
              {t('cours.allReviews')} <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          <ul className={styles.dueList}>
            {dueItems.map(item => (
              <li key={item.key}>
                <button type="button" className={styles.dueChip} style={{ '--c': item.s.color || 'var(--accent)' }}
                  onClick={() => onOpenSubject(item.s.id, 'chapter', { chapterIdx: item.ci })}>
                  <span className={styles.dot} aria-hidden="true" />
                  <span className={styles.dueSubject}>{item.s.name}</span>
                  <span className={styles.dueChapter}>{item.chapName}</span>
                  {item.dayDiff < 0 && <span className={styles.late}>{t('cours.late')}</span>}
                </button>
              </li>
            ))}
            {notePages.map(({ nb, page, index }) => (
              <li key={`${nb.id}:${page.id}`}>
                <button type="button" className={styles.dueChip} style={{ '--c': nb.color || 'var(--accent)' }}
                  onClick={() => openNotebookPage(nb, page)}>
                  <NotebookPen size={13} strokeWidth={2.3} aria-hidden="true" className={styles.dueIcon} />
                  <span className={styles.dueSubject}>{nb.title}</span>
                  <span className={styles.dueChapter}>{page.title || t('repetition.notebookPage', { count: index + 1 })}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="cours-subjects-title">
        <h2 id="cours-subjects-title" className={styles.lead}>{t('cours.subjectsLead')}</h2>
        <ul className={styles.grid}>
          {active.map((s, i) => (
            <SubjectCard key={s.id} subject={s} index={i}
              cards={cards[String(s.id)] || 0} due={dueBySubject[s.id] || 0} days={daysToDate(s.date, now)}
              onOpen={() => onOpenSubject(s.id)} />
          ))}
          {showUnfiled && <UnfiledCard counts={unfiledCounts} index={active.length} onOpen={openUnfiled} />}
          <li className={styles.cardItem}>
            <button type="button" className={styles.addCard} onClick={onManageSubjects}>
              <span className={styles.addIcon}><Plus size={20} strokeWidth={2.4} aria-hidden="true" /></span>
              {t('cours.addSubject')}
            </button>
          </li>
        </ul>
      </section>

      <ArchivesSection user={user} subjects={archived} onOpenSubject={onOpenSubject} />

      {(can.reviews || can.docs) && (
        <nav className={styles.tools} aria-label={t('cours.toolsLabel')}>
          {can.reviews && (
            <button type="button" className={styles.tool} onClick={() => onOpenAll('reviews')}>
              <Repeat size={16} strokeWidth={2.3} aria-hidden="true" />
              <span><strong>{t('cours.allReviews')}</strong><small>{t('cours.allReviewsHint')}</small></span>
              <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" className={styles.toolGo} />
            </button>
          )}
          {can.docs && (
            <button type="button" className={styles.tool} onClick={() => onOpenAll('docs')}>
              <FolderOpen size={16} strokeWidth={2.3} aria-hidden="true" />
              <span><strong>{t('cours.allDocs')}</strong><small>{t('cours.allDocsHint')}</small></span>
              <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" className={styles.toolGo} />
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
