/**
 * ChapterShelf — a subject's chapters, standing side by side in a bookcase.
 * --------------------------------------------------------------------------
 * Each chapter is a spiral notebook (ChapterCover) in the subject's colour,
 * paler while it is still to do, full once done. Its label says what it
 * holds: mastery stars, flashcards, documents, notes, and where it stands in
 * the spaced reviews (a ribbon when one is due today). The notebooks all have
 * the same size and stand on full-width wooden shelves.
 *
 * Below, the chapters stand on a shelf (ChapterCover); the last slot on the
 * shelf is "Add a chapter". Every chapter stands in its order, whatever its
 * status. A click on a notebook opens it (ChapterBook): the cover zooms to
 * the middle of the screen and swings open. Files dropped on a notebook are
 * filed under that chapter and the notebook opens on them.
 *
 * Reads `main` (from PageCours), the documents (`lib`, useDocs) and, for the
 * accounts that have them, the handwritten notebooks; writes through
 * lib/chapterActions only.
 *
 * Props: { user, subject, main, lib, can, notebooks|null, highlightCounts, mcqSets?,
 *          initialOpen?, onOpenDeck(i), onOpenMcq?(i), onOpenDocs(i), onOpenReviews(i),
 *          onBookOpenChange?(open), onNavigate(tab) }
 */

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Star, Layers, FolderOpen, NotebookPen, Repeat, Trophy, BookOpen } from 'lucide-react';
import { useTranslation } from '../../i18n';
import ChapterCover from './ChapterCover';
import ChapterBook from './ChapterBook';
import { chapterRating } from '../../lib/confidence';
import { addChapter } from '../../lib/chapterActions';
import { isMastered } from '../../data/repetition';
import { pendingReviews } from '../../lib/reviewDays';
import { reportSaveError } from '../../lib/notify';
import { EmptyState, Button } from '../ui';
import styles from './ChapterShelf.module.css';

const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');

/** What a chapter holds, in small print on its label. */
function CoverInfo({ stars, cards, docs, notes, review }) {
  const { t } = useTranslation();
  return (
    <span className={styles.info}>
      {stars > 0 && (
        <span title={t('cours.masteryTitle')}><Star size={11} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />{stars}</span>
      )}
      {cards > 0 && <span title={t('cours.cards', { count: cards })}><Layers size={11} strokeWidth={2.4} aria-hidden="true" />{cards}</span>}
      {docs > 0 && <span title={t('cours.docsTitle')}><FolderOpen size={11} strokeWidth={2.4} aria-hidden="true" />{docs}</span>}
      {notes > 0 && <span title={t('cours.notesTitle')}><NotebookPen size={11} strokeWidth={2.4} aria-hidden="true" />{notes}</span>}
      {review === 'due' && <span data-tone="due" title={t('cours.srDueNow')}><Repeat size={11} strokeWidth={2.6} aria-hidden="true" />J</span>}
      {review === 'planned' && <span title={t('cours.srTitle')}><Repeat size={11} strokeWidth={2.4} aria-hidden="true" /></span>}
      {review === 'mastered' && <span title={t('cours.srMastered')}><Trophy size={11} strokeWidth={2.4} aria-hidden="true" /></span>}
    </span>
  );
}

export default function ChapterShelf({
  user, subject, main, lib, can, notebooks, highlightCounts = {}, mcqSets = {}, initialOpen = null,
  onOpenDeck, onOpenMcq, onOpenDocs, onOpenReviews, onBookOpenChange, onNavigate,
}) {
  const { t } = useTranslation();
  const [openIdx, setOpenIdx] = useState(initialOpen);
  const [overIdx, setOverIdx] = useState(null);   // a notebook files are dragged over
  const [now] = useState(() => Date.now());

  useEffect(() => {
    onBookOpenChange?.(openIdx != null);
    return () => onBookOpenChange?.(false);
  }, [openIdx, onBookOpenChange]);

  const fallbackName = i => t('syntheses.chapterFull', { count: i + 1 });
  const chapters = Array.isArray(subject.chapters)
    ? subject.chapters
    : Array.from({ length: Number(subject.chaps) || 0 }, (_, i) => ({
      name: fallbackName(i), status: i < (Number(subject.chapsDone) || 0) ? 'done' : 'todo',
    }));
  const color = subject.color || '#4A90D9';
  const sid = String(subject.id);

  // What each chapter holds.
  const due = new Set(can.reviews
    ? pendingReviews([subject], main?.srData, fallbackName, now).items.filter(i => i.due).map(i => i.ci)
    : []);
  const reviewState = i => {
    const sr = main?.srData?.[`${sid}_${i}`];
    if (!sr || !can.reviews) return null;
    if (isMastered(sr)) return 'mastered';
    return due.has(i) ? 'due' : 'planned';
  };
  const statusOf = i => (['todo', 'wip', 'done'].includes(chapters[i]?.status) ? chapters[i].status : 'todo');
  const cardsOf = i => (Array.isArray(main?.flashcards?.[`${sid}_${i}`]) ? main.flashcards[`${sid}_${i}`].length : 0);
  const docsOf = i => (can.docs ? lib.docs.filter(d => String(d.subjectId) === sid && d.chapterIdx === i).length : 0);
  // Notes: its notebooks, its highlights in the documents, its own note.
  const notesOf = i => (notebooks || []).filter(nb => !nb.trashedAt && String(nb.subjectId) === sid && nb.chapterIdx === i).length
    + (highlightCounts[`${sid}_${i}`] || 0)
    + ((chapters[i]?.note || '').trim() ? 1 : 0);

  function add() {
    addChapter(user.uid, subject.id, fallbackName(chapters.length), fallbackName)
      .catch(e => reportSaveError(e, 'Chapter shelf — add chapter'));
  }

  /** Files dropped on a notebook: filed under that chapter, and the notebook opens. */
  function dropOn(i, files) {
    if (!can.docs || lib.usage?.storageFull) return;
    lib.upload(files, { subjectId: sid, chapterIdx: i });
    setOpenIdx(i);
  }

  if (chapters.length === 0) {
    return (
      <EmptyState icon={BookOpen} title={t('cours.shelfEmptyTitle')} description={t('cours.shelfEmptyText')}
        action={<Button icon={Plus} onClick={add}>{t('cours.addChapter')}</Button>} />
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.case} style={{ '--c': color }}>
        <ul className={styles.shelf}>
          {chapters.map((chapter, i) => {
            const name = chapter?.name || fallbackName(i);
            const coverId = `chapter-cover-${sid}-${i}`;
            const review = reviewState(i);
            return (
              <li key={i} className={styles.slot}>
                {openIdx === i ? (
                  <span className={styles.placeholder} aria-hidden="true" />
                ) : (
                  <motion.button layoutId={coverId} type="button" className={styles.book}
                    data-over={overIdx === i ? '' : undefined}
                    transition={{ layout: { duration: .46, ease: [.2, .8, .25, 1] } }}
                    aria-label={t('cours.openChapter', { name })}
                    onClick={() => setOpenIdx(i)}
                    {...(can.docs ? {
                      onDragOver: e => { if (hasFiles(e)) { e.preventDefault(); setOverIdx(i); } },
                      onDragLeave: () => setOverIdx(null),
                      onDrop: e => { if (!hasFiles(e)) return; e.preventDefault(); setOverIdx(null); dropOn(i, e.dataTransfer.files); },
                    } : {})}>
                    <ChapterCover color={color} status={statusOf(i)} number={i + 1} name={name} ribbon={review === 'due'}
                      info={<CoverInfo stars={chapterRating(subject, i)} cards={cardsOf(i)} docs={docsOf(i)} notes={notesOf(i)} review={review} />} />
                  </motion.button>
                )}
              </li>
            );
          })}
          <li className={styles.slot}>
            <button type="button" className={styles.add} onClick={add}>
              <span aria-hidden="true"><Plus size={22} strokeWidth={2.4} /></span>
              {t('cours.addChapter')}
            </button>
          </li>
        </ul>
      </div>
      <p className={styles.lead}>{t('cours.shelfLead')}</p>

      <AnimatePresence>
        {openIdx != null && openIdx < chapters.length && (
          <ChapterBook key={openIdx} user={user} subject={subject} index={openIdx} main={main} lib={lib} can={can}
            notebooks={notebooks} mcqItems={mcqSets?.[`${sid}_${openIdx}`] || []}
            coverId={`chapter-cover-${sid}-${openIdx}`}
            onClose={() => setOpenIdx(null)}
            onOpenDeck={i => { setOpenIdx(null); onOpenDeck(i); }}
            onOpenMcq={i => { setOpenIdx(null); onOpenMcq?.(i); }}
            onOpenDocs={i => { setOpenIdx(null); onOpenDocs(i); }}
            onOpenReviews={i => { setOpenIdx(null); onOpenReviews(i); }}
            onNavigate={onNavigate} />
        )}
      </AnimatePresence>
    </div>
  );
}
