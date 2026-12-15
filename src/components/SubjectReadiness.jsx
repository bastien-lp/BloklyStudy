/**
 * SubjectReadiness — "how ready is each subject?", made readable
 * (Progression → Statistics).
 * --------------------------------------------------------------------------
 * The readiness score (data/readiness.js) blends three things the student
 * already keeps up to date. A single percentage hid them; here each one is
 * shown on its own, then the score, then the next thing to do:
 *   - chapters    the share done (in progress counts half), "3/5 done";
 *   - confidence  the average of the 1–5 stars, drawn as stars;
 *   - reviews     the spaced reviews of the subject: up to date, N overdue,
 *                 or none planned yet;
 *   - score       0–100 and its band (ready / on track / behind / at risk);
 *   - next step   the most useful action: add chapters, catch up the overdue
 *                 reviews, finish the remaining chapters, rate the confidence,
 *                 rework the doubtful chapters — or keep going.
 * The least ready subjects come first: that is where to act. The exam
 * countdown and the recent focus time sit under the subject's name.
 *
 * On a wide screen it reads as a table (one row per subject, one column per
 * signal, labelled once on top); narrower, each subject becomes a small card
 * with the same parts. Reads only; writes nothing.
 *
 * Props: { subjects, srData, focus: Map(subjectId → minutes), now: Date }
 */

import { motion } from 'motion/react';
import { Target, Star, CalendarClock, Clock } from 'lucide-react';
import { useTranslation } from '../i18n';
import { subjectReadiness, readinessBand } from '../data/readiness';
import { nextDueMs, isMastered } from '../data/repetition';
import { daysToDate } from '../lib/workStats';
import { isRated } from '../lib/confidence';
import { formatDuration } from '../lib/duration';
import styles from './SubjectReadiness.module.css';

/** Chapters of a subject: the list, or the legacy count. */
function chapterStats(subject) {
  if (Array.isArray(subject.chapters) && subject.chapters.length) {
    const total = subject.chapters.length;
    return { total, done: subject.chapters.filter(c => c?.status === 'done').length };
  }
  const total = Number(subject.chaps) || 0;
  return { total, done: Math.min(total, Number(subject.chapsDone) || 0) };
}

/** Spaced reviews of a subject: how many are scheduled, how many are overdue. */
function reviewStats(subject, srData, now) {
  const n = chapterStats(subject).total;
  let scheduled = 0;
  let overdue = 0;
  for (let i = 0; i < n; i++) {
    const sr = srData?.[`${subject.id}_${i}`];
    if (!sr) continue;
    scheduled++;
    if (!isMastered(sr) && nextDueMs(sr) <= now) overdue++;
  }
  return { scheduled, overdue };
}

/** The most useful next action for a subject, as an i18n key and its values. */
function nextStep(chapters, reviews, readiness, rated) {
  if (!chapters.total) return { key: 'readiness.stepAdd' };
  if (reviews.overdue > 0) return { key: 'readiness.stepOverdue', values: { count: reviews.overdue } };
  if (chapters.done < chapters.total) return { key: 'readiness.stepFinish', values: { count: chapters.total - chapters.done } };
  if (!rated) return { key: 'readiness.stepRate' };
  if (readiness.confidence < 0.6) return { key: 'readiness.stepDoubt' };
  return { key: 'readiness.stepKeep', done: true };
}

/** A filled share as a slim bar. */
function Gauge({ value, tone }) {
  return (
    <span className={styles.gauge} data-tone={tone} aria-hidden="true">
      <motion.span initial={{ width: 0 }} animate={{ width: `${Math.round(value * 100)}%` }} transition={{ duration: .7, ease: 'easeOut' }} />
    </span>
  );
}

export default function SubjectReadiness({ subjects, srData, focus, now }) {
  const { t, lang, formatNumber } = useTranslation();
  const nowMs = now.getTime();

  const head = (
    <div className={styles.head}>
      <h2 className={styles.title}><Target size={18} strokeWidth={2.2} aria-hidden="true" /> {t('readiness.title')}</h2>
      <p className={styles.sub}>{t('readiness.subtitle')}</p>
    </div>
  );
  if (!subjects.length) return <div className={styles.root}>{head}<p className={styles.empty}>{t('readiness.noSubjects')}</p></div>;

  const rows = subjects
    .map(s => {
      const r = subjectReadiness(s, srData, nowMs);
      const chapters = chapterStats(s);
      const reviews = reviewStats(s, srData, nowMs);
      const rated = isRated(s);
      return { s, r, chapters, reviews, rated, step: nextStep(chapters, reviews, r, rated) };
    })
    .sort((a, b) => a.r.score - b.r.score); // least ready first — that's where to act

  return (
    <div className={styles.root}>
      {head}

      <div className={styles.table} role="table" aria-label={t('readiness.title')}>
        <div className={styles.labels} role="row">
          <span role="columnheader">{t('readiness.colSubject')}</span>
          <span role="columnheader">{t('readiness.colChapters')}</span>
          <span role="columnheader">{t('readiness.colConfidence')}</span>
          <span role="columnheader">{t('readiness.colReviews')}</span>
          <span role="columnheader">{t('readiness.colScore')}</span>
          <span role="columnheader">{t('readiness.colNext')}</span>
        </div>

        {rows.map(({ s, r, chapters, reviews, rated, step }, i) => {
          const band = readinessBand(r.score);
          const examDays = daysToDate(s.date, now);
          const focusMins = focus?.get(String(s.id)) || 0;
          const stars = r.confidence * 5;
          return (
            <motion.div key={s.id} role="row" className={styles.row} style={{ '--c': s.color || 'var(--accent)', '--band': band.color }}
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * .04 }}>

              <div role="cell" className={styles.subject}>
                <span className={styles.name}><span className={styles.dot} aria-hidden="true" />{s.name}</span>
                <span className={styles.facts}>
                  {examDays !== null && examDays >= 0 && (
                    <span className={styles.exam} data-soon={examDays <= 7 ? '' : undefined}>
                      <CalendarClock size={11} strokeWidth={2.4} aria-hidden="true" />
                      {examDays === 0 ? t('progress.examToday') : t('progress.metaExam', { count: examDays })}
                    </span>
                  )}
                  {focusMins > 0 && (
                    <span><Clock size={11} strokeWidth={2.4} aria-hidden="true" /> {t('progress.metaFocus', { time: formatDuration(focusMins / 60, lang) })}</span>
                  )}
                </span>
              </div>

              <div role="cell" className={styles.signal}>
                <span className={styles.signalLabel}>{t('readiness.colChapters')}</span>
                {chapters.total ? (
                  <>
                    <Gauge value={r.completion} tone="chapters" />
                    <span className={styles.signalText}>{t('readiness.chaptersDone', { done: chapters.done, total: chapters.total })}</span>
                  </>
                ) : <span className={styles.signalText} data-muted="">{t('readiness.noChapters')}</span>}
              </div>

              <div role="cell" className={styles.signal}>
                <span className={styles.signalLabel}>{t('readiness.colConfidence')}</span>
                {rated ? (
                  <>
                    <span className={styles.stars} aria-label={t('readiness.confOutOf', { value: formatNumber(stars, { maximumFractionDigits: 1 }) })}>
                      {[1, 2, 3, 4, 5].map(n => (
                        <Star key={n} size={13} strokeWidth={2} aria-hidden="true"
                          fill={stars >= n - .25 ? 'currentColor' : 'none'} data-on={stars >= n - .25 ? '' : undefined} />
                      ))}
                    </span>
                    <span className={styles.signalText}>{formatNumber(stars, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}/5</span>
                  </>
                ) : <span className={styles.signalText} data-muted="">{t('readiness.confNone')}</span>}
              </div>

              <div role="cell" className={styles.signal}>
                <span className={styles.signalLabel}>{t('readiness.colReviews')}</span>
                {reviews.scheduled ? (
                  <>
                    <Gauge value={r.reviews ?? 0} tone={reviews.overdue ? 'late' : 'ok'} />
                    <span className={styles.signalText} data-late={reviews.overdue ? '' : undefined}>
                      {reviews.overdue ? t('readiness.reviewsLate', { count: reviews.overdue }) : t('readiness.reviewsOk')}
                    </span>
                  </>
                ) : <span className={styles.signalText} data-muted="">{t('readiness.reviewsNone')}</span>}
              </div>

              <div role="cell" className={styles.score}>
                <strong>{r.score}<small>%</small></strong>
                <span>{t(`readiness.${band.key}`)}</span>
              </div>

              <div role="cell" className={styles.step} data-done={step.done ? '' : undefined}>
                {t(step.key, step.values)}
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className={styles.how}>{t('readiness.how')}</p>
    </div>
  );
}
