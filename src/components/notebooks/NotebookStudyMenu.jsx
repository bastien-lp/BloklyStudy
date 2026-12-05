/**
 * NotebookStudyMenu — revising with the notebook (the editor's "Study" menu).
 * --------------------------------------------------------------------------
 *   - the page in view: put it in the spaced repetition (J1 / J7 / J30,
 *     lib/notebookReview), see when it is due, mark the review done;
 *   - the chapter the notebook is linked to: its confidence rating (1–5
 *     stars, the value the Syntheses page shows, lib/notebookLinks);
 *   - masks: reveal or cover them all;
 *   - flashcards or multiple-choice questions made by the AI from the typed
 *     text (NotebookAiModal);
 *   - side by side: the course (a PDF, another notebook) beside the notes.
 *
 * Props: { page, pageIndex, onToggleReview(), onReviewDone(), subject, chapterLabel,
 *          confidence, onConfidence(value), maskCount, onMasks(show), aiAvailable, onAi(mode),
 *          compareOpen, onToggleCompare(), onClose }
 */

import { Repeat, Check, Star, Eye, EyeOff, Sparkles, Layers, ListChecks, Columns2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { reviewStatus } from '../../lib/notebookReview';
import { menuItem, smallHeading } from './notebookUi';

export default function NotebookStudyMenu({
  page, pageIndex, onToggleReview, onReviewDone, subject, chapterLabel, confidence, onConfidence,
  maskCount, onMasks, aiAvailable, onAi, compareOpen, onToggleCompare, onClose,
}) {
  const { t } = useTranslation();
  const st = reviewStatus(page?.review);
  const section = { display: 'flex', flexDirection: 'column', gap: 6 };
  const note = { margin: 0, fontSize: '.72rem', lineHeight: 1.5, color: 'var(--text-muted)' };
  const then = fn => () => { onClose(); fn(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, width: 300 }}>
      <div style={section}>
        <span style={smallHeading}>{t('notebooks.studyPage', { page: pageIndex + 1 })}</span>
        <button role="menuitemcheckbox" aria-checked={Boolean(st)} onClick={onToggleReview} style={{ ...menuItem(Boolean(st)), alignItems: 'flex-start' }}>
          <Repeat size={16} strokeWidth={2} style={{ marginTop: 1 }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {st ? t('notebooks.reviewStop') : t('notebooks.reviewStart')}
            <span style={{ fontSize: '.68rem', fontWeight: 500, color: 'var(--text-muted)' }}>
              {!st ? t('notebooks.reviewHint') : st.mastered ? t('notebooks.reviewMastered') : st.due ? t('notebooks.reviewDue')
                : t('notebooks.reviewIn', { count: st.days })}
            </span>
          </span>
        </button>
        {st?.due && (
          <button onClick={onReviewDone}
            style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 10, border: 'none',
              cursor: 'pointer', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.76rem', fontWeight: 700, fontFamily: 'inherit' }}>
            <Check size={14} strokeWidth={2.6} /> {t('notebooks.reviewDone')}
          </button>
        )}
      </div>

      <div style={section}>
        <span style={smallHeading}>{t('notebooks.studyConfidence')}</span>
        {subject && chapterLabel ? (
          <>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: subject.color || 'var(--accent)', flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{subject.name} · {chapterLabel}</span>
            </span>
            <div role="radiogroup" aria-label={t('notebooks.studyConfidence')} style={{ display: 'flex', gap: 2 }}>
              {[1, 2, 3, 4, 5].map(v => (
                <button key={v} role="radio" aria-checked={confidence === v} aria-label={t('notebooks.confidenceN', { count: v })}
                  title={t('notebooks.confidenceN', { count: v })} onClick={() => onConfidence(v)}
                  style={{ width: 34, height: 34, borderRadius: 9, border: 'none', cursor: 'pointer', background: 'transparent',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    color: v <= confidence ? (subject.color || 'var(--accent)') : 'var(--text-muted)' }}>
                  <Star size={20} strokeWidth={2} fill={v <= confidence ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <p style={note}>{t('notebooks.studyLinkFirst')}</p>
        )}
      </div>

      <div style={section}>
        <span style={smallHeading}>{t('notebooks.studyMasks', { count: maskCount })}</span>
        {maskCount > 0 ? (
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={() => onMasks(true)} style={{ ...menuItem(false), width: 'auto' }}><Eye size={15} strokeWidth={2} /> {t('notebooks.masksReveal')}</button>
            <button onClick={() => onMasks(false)} style={{ ...menuItem(false), width: 'auto' }}><EyeOff size={15} strokeWidth={2} /> {t('notebooks.masksCover')}</button>
          </div>
        ) : (
          <p style={note}>{t('notebooks.studyMasksHint')}</p>
        )}
      </div>

      <div style={section}>
        <span style={smallHeading}>{t('notebooks.compare')}</span>
        <button role="menuitemcheckbox" aria-checked={compareOpen} onClick={then(onToggleCompare)} style={{ ...menuItem(compareOpen), alignItems: 'flex-start' }}>
          <Columns2 size={16} strokeWidth={2} style={{ marginTop: 1 }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {compareOpen ? t('notebooks.compareClose') : t('notebooks.compareOpen')}
            <span style={{ fontSize: '.68rem', fontWeight: 500, color: 'var(--text-muted)' }}>{t('notebooks.compareHint')}</span>
          </span>
        </button>
      </div>

      {aiAvailable && (
        <div style={section}>
          <span style={{ ...smallHeading, display: 'flex', alignItems: 'center', gap: 6 }}><Sparkles size={12} strokeWidth={2.4} /> {t('notebooks.studyAi')}</span>
          <button onClick={then(() => onAi('cards'))} style={menuItem(false)}><Layers size={16} strokeWidth={2} /> {t('notebooks.aiCardsTitle')}</button>
          <button onClick={then(() => onAi('quiz'))} style={menuItem(false)}><ListChecks size={16} strokeWidth={2} /> {t('notebooks.aiQuizTitle')}</button>
        </div>
      )}
    </div>
  );
}
