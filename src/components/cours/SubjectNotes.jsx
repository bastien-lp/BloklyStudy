/**
 * SubjectNotes — every note of one subject, in one place (Cours → a subject
 * → "Notes").
 * --------------------------------------------------------------------------
 *   - the handwritten notebooks linked to the subject (accounts that have
 *     notebooks, lib/notebookStore), by chapter, those linked to the subject
 *     only included; "New notebook" opens the notebooks tab on the subject;
 *   - the chapters' own notes (`subjects[i].chapters[c].note`), as sticky
 *     notes: a click opens that chapter's notebook (ChapterBook);
 *   - the highlights & notes made in the subject's documents, counted by
 *     chapter: a click lists them (ChapterNotesModal).
 * Reads only; every change happens where the note lives.
 *
 * Props: { user, subject, notebooks|null, highlightCounts, canDocs,
 *          onOpenChapter(i), onNavigate(tab) }
 */

import { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { NotebookPen, StickyNote, Highlighter, Plus, ArrowRight } from 'lucide-react';
import { useTranslation } from '../../i18n';
import NotebookThumb from './NotebookThumb';
import ChapterNotesModal from '../docs/ChapterNotesModal';
import { setNotebooksIntent, setNotebookPageIntent } from '../../lib/notebookLinks';
import { EmptyState } from '../ui';
import styles from './SubjectNotes.module.css';

export default function SubjectNotes({ user, subject, notebooks, highlightCounts = {}, canDocs, onOpenChapter, onNavigate }) {
  const { t } = useTranslation();
  const [notesFor, setNotesFor] = useState(null); // chapter index whose highlights are listed
  const sid = String(subject.id);
  const fallbackName = i => t('syntheses.chapterFull', { count: i + 1 });
  const chapters = Array.isArray(subject.chapters)
    ? subject.chapters
    : Array.from({ length: Number(subject.chaps) || 0 }, (_, i) => ({ name: fallbackName(i) }));
  const chapterLabel = i => `${t('cours.chapterNumber', { count: i + 1 })} · ${chapters[i]?.name || fallbackName(i)}`;

  // Notebooks of the subject, grouped by chapter (null: the subject only).
  const mine = (notebooks || []).filter(nb => !nb.trashedAt && String(nb.subjectId) === sid);
  const groups = [];
  for (const nb of mine) {
    const ci = nb.chapterIdx != null && nb.chapterIdx < chapters.length ? nb.chapterIdx : null;
    const g = groups.find(x => x.ci === ci);
    if (g) g.list.push(nb); else groups.push({ ci, list: [nb] });
  }
  groups.sort((a, b) => (a.ci ?? -1) - (b.ci ?? -1));

  const written = chapters.map((c, i) => ({ i, note: (c?.note || '').trim() })).filter(x => x.note);
  const highlighted = chapters.map((_, i) => ({ i, count: highlightCounts[`${sid}_${i}`] || 0 })).filter(x => x.count > 0);

  function openNotebook(nb) {
    setNotebookPageIntent(nb.id, nb.pages?.[0]?.id);
    onNavigate('notebooks');
  }
  function newNotebook() {
    setNotebooksIntent(subject.id, null);
    onNavigate('notebooks');
  }

  const nothing = !notebooks && written.length === 0 && highlighted.length === 0;
  if (nothing) {
    return <EmptyState icon={StickyNote} title={t('cours.notesEmptyTitle')} description={t('cours.notesEmptyText')} />;
  }

  return (
    <div className={styles.root} style={{ '--c': subject.color || 'var(--accent)' }}>
      {notebooks && (
        <section className={styles.section} aria-labelledby="subject-notebooks">
          <div className={styles.head}>
            <h3 id="subject-notebooks" className={styles.title}><NotebookPen size={16} strokeWidth={2.3} aria-hidden="true" /> {t('cours.notebooksTitle')}</h3>
            <button type="button" className={styles.action} onClick={newNotebook}>
              <Plus size={14} strokeWidth={2.4} aria-hidden="true" /> {t('cours.notebookNew')}
            </button>
          </div>
          {groups.length === 0 ? (
            <p className={styles.hint}>{t('cours.notebooksSubjectEmpty')}</p>
          ) : groups.map(g => (
            <div key={g.ci ?? 'subject'} className={styles.group}>
              <span className={styles.groupTitle}>{g.ci == null ? t('cours.notesNoChapter') : chapterLabel(g.ci)}</span>
              <div className={styles.thumbs}>
                {g.list.map(nb => <NotebookThumb key={nb.id} nb={nb} onOpen={openNotebook} />)}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className={styles.section} aria-labelledby="subject-chapter-notes">
        <h3 id="subject-chapter-notes" className={styles.title}><StickyNote size={16} strokeWidth={2.3} aria-hidden="true" /> {t('cours.chapterNotesTitle')}</h3>
        {written.length === 0 ? (
          <p className={styles.hint}>{t('cours.chapterNotesEmpty')}</p>
        ) : (
          <ul className={styles.postits}>
            {written.map(({ i, note }) => (
              <li key={i}>
                <button type="button" className={styles.postit} style={{ '--r': `${((i * 37) % 5) - 2}deg` }} onClick={() => onOpenChapter(i)}>
                  <span className={styles.postitTitle}>{chapterLabel(i)}</span>
                  <span className={styles.postitText}>{note}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canDocs && (
        <section className={styles.section} aria-labelledby="subject-highlights">
          <h3 id="subject-highlights" className={styles.title}><Highlighter size={16} strokeWidth={2.3} aria-hidden="true" /> {t('cours.highlightsTitle')}</h3>
          {highlighted.length === 0 ? (
            <p className={styles.hint}>{t('cours.highlightsEmpty')}</p>
          ) : (
            <ul className={styles.lines}>
              {highlighted.map(({ i, count }) => (
                <li key={i}>
                  <button type="button" onClick={() => setNotesFor(i)}>
                    <span className={styles.lineName}>{chapterLabel(i)}</span>
                    <span className={styles.lineCount}>{t('cours.highlightsCount', { count })}</span>
                    <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <AnimatePresence>
        {notesFor != null && <ChapterNotesModal user={user} subject={subject} chapterIdx={notesFor} onClose={() => setNotesFor(null)} />}
      </AnimatePresence>
    </div>
  );
}
