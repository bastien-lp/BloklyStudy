/**
 * RevTracker — the revision tally (Progression → "Progression" sub-tab).
 * --------------------------------------------------------------------------
 * A manual count of how many times each chapter has been revised
 * (src/data/revTracker.js, stored in `main.revCounts`). Nothing here
 * is derived from the planner, the timer or the spaced-repetition schedule:
 * a number moves only when the student moves it. The one assisted path is the
 * opt-in prompt after a spaced review, whose setting (`main.revAskAfterReview`)
 * is the switch at the bottom.
 *
 * Made to be understood at a glance:
 *   - a sentence says what to do (+ after each pass);
 *   - the subject whose chapters were revised the least is named on top
 *     ("revise first");
 *   - each subject shows how many of its chapters have been revised at least
 *     once (a bar), and opens onto one counter per chapter. The subject-wide
 *     counter (`revCounts[id].n`) is no longer shown (2026-12-14): it stays
 *     in the data, untouched, and data/revTracker still reads and writes it.
 *   - the after-a-spaced-review choice is a visible three-way switch.
 *
 * The page owns the data and the writes; this only draws and calls back.
 *
 * Props: { subjects, revCounts, ask, onBumpChapter(id, index, delta),
 *          onSetSubjectGoal?(id, target), onSetChapterGoal?(id, index, target), onSetAsk(mode) }
 */

import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Repeat, ChevronDown, Plus, Minus, Flag } from 'lucide-react';
import { useTranslation } from '../i18n';
import { subjectCounts } from '../data/revTracker';
import GoalNumberInput from './GoalNumberInput';
import styles from './RevTracker.module.css';

// −/+ around a chapter's number (sm; md is the larger size). The minus is
// disabled at `min` rather than hidden, so the row never changes width.
function CounterStepper({
  value, min = 0, size = 'md', onBump, decreaseLabel, increaseLabel, valueLabel,
}) {
  const { t } = useTranslation();
  const icon = size === 'sm' ? 11 : 14;
  const dec = decreaseLabel || t('revTracker.decrease');
  const inc = increaseLabel || t('revTracker.increase');
  const val = valueLabel || t('revTracker.passes', { count: value });
  return (
    <div className={styles.stepper} data-size={size}>
      <motion.button type="button" whileTap={{ scale: .85 }} onClick={() => onBump(-1)} disabled={value <= min}
        aria-label={dec} title={dec}>
        <Minus size={icon} strokeWidth={2.6} aria-hidden="true" />
      </motion.button>
      <span className={styles.value} data-zero={value === 0 ? '' : undefined} title={val}>{value}</span>
      <motion.button type="button" whileTap={{ scale: .85 }} onClick={() => onBump(1)} data-plus=""
        aria-label={inc} title={inc}>
        <Plus size={icon} strokeWidth={2.6} aria-hidden="true" />
      </motion.button>
    </div>
  );
}

export default function RevTracker({
  subjects, revCounts, ask, onBumpChapter, onSetSubjectGoal, onSetChapterGoal, onSetAsk,
}) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState(null);

  const head = (
    <div className={styles.head}>
      <h2 className={styles.title}><Repeat size={18} strokeWidth={2.2} aria-hidden="true" /> {t('revTracker.title')}</h2>
      <p className={styles.sub}>{t('revTracker.subtitle')}</p>
    </div>
  );

  if (!subjects.length) {
    return <div className={styles.root}>{head}<p className={styles.empty}>{t('revTracker.noSubjects')}</p></div>;
  }

  const chapterLabel = i => t('app.chapterDefault', { count: i + 1 });
  const rows = subjects.map(s => ({ s, c: subjectCounts(s, revCounts, chapterLabel) }));
  // The subject whose chapters were revised the least, named first (only
  // subjects that have chapters can be revised here).
  const withChapters = rows.filter(r => r.c.chapters.length > 0);
  const weakest = [...withChapters].sort((a, b) => a.c.chaptersTotal - b.c.chaptersTotal)[0];
  const askOptions = [
    { v: 'always', l: t('revTracker.askAlways') },
    { v: 'ask',    l: t('revTracker.askAsk') },
    { v: 'never',  l: t('revTracker.askNever') },
  ];

  return (
    <div className={styles.root}>
      {head}

      {weakest && withChapters.length > 1 && (
        <p className={styles.priority} style={{ '--c': weakest.s.color || 'var(--accent)' }}>
          <Flag size={14} strokeWidth={2.4} aria-hidden="true" />
          <span>{t('revTracker.priority')}</span>
          <strong>{weakest.s.name}</strong>
          <span className={styles.priorityCount}>{t('revTracker.passes', { count: weakest.c.chaptersTotal })}</span>
        </p>
      )}

      <ul className={styles.list}>
        {rows.map(({ s, c }) => {
          const open = openId === s.id;
          const chapters = c.chapters.length;
          const coverage = c.chaptersGoal ? c.chaptersProgress / c.chaptersGoal : 0;
          return (
            <li key={s.id} className={styles.subject} style={{ '--c': s.color || 'var(--accent)' }} data-open={open ? '' : undefined}>
              {/* The whole row opens the subject's chapter counters. */}
              <div className={styles.row}>
                <button type="button" className={styles.toggle} onClick={() => setOpenId(open ? null : s.id)} aria-expanded={open}>
                  <span className={styles.dot} aria-hidden="true" />
                  <span className={styles.nameWrap}>
                    <span className={styles.name}>{s.name}</span>
                    <span className={styles.totalCount} data-zero={c.chaptersTotal ? undefined : ''}>
                      {t('revTracker.passes', { count: c.chaptersTotal })}
                    </span>
                  </span>
                  {chapters > 0 && (
                    <span className={styles.coverage}>
                      <span className={styles.coverageBar} aria-hidden="true"><span style={{ width: `${coverage * 100}%` }} /></span>
                      <span className={styles.coverageText}>
                        {c.hasCustomGoal
                          ? t('revTracker.coverageGoal', { done: c.chaptersProgress, total: c.chaptersGoal })
                          : t('revTracker.coverage', { done: c.chaptersTouched, total: chapters })}
                      </span>
                    </span>
                  )}
                  <ChevronDown size={15} strokeWidth={2.2} className={styles.chevron} aria-hidden="true" />
                </button>
              </div>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }} transition={{ duration: .22, ease: 'easeOut' }}
                    style={{ overflow: 'hidden' }}>
                    {c.chapters.length === 0 ? (
                      <p className={styles.empty}>{t('revTracker.noChapters')}</p>
                    ) : (
                      <>
                        {onSetSubjectGoal && (
                          <div className={styles.goalBar}>
                            <span className={styles.goalLabel}>{t('revTracker.goalDefault')}</span>
                            <span className={styles.goalInline} data-custom={c.goal > 1 ? '' : undefined}>
                              <span className={styles.slash} aria-hidden="true">/</span>
                              <GoalNumberInput
                                value={c.goal}
                                onChange={v => onSetSubjectGoal(s.id, v)}
                                className={styles.goalInput}
                                label={t('revTracker.goalDefault')}
                                title={t('revTracker.chapterGoalTitle', { count: c.goal })}
                              />
                            </span>
                          </div>
                        )}
                        <ul className={styles.chapters}>
                          {c.chapters.map(ch => {
                            const done = ch.count >= ch.goal;
                            return (
                              <li key={ch.index} data-zero={ch.count ? undefined : ''} data-done={done ? '' : undefined}>
                                <span className={styles.chapterName}>{ch.name}</span>
                                <div className={styles.chapterControls}>
                                  <CounterStepper value={ch.count} size="sm" onBump={d => onBumpChapter(s.id, ch.index, d)} />
                                  {onSetChapterGoal && (
                                    <span className={styles.goalInline} data-custom={ch.customGoal || ch.goal > 1 ? '' : undefined}>
                                      <span className={styles.slash} aria-hidden="true">/</span>
                                      <GoalNumberInput
                                        value={ch.goal}
                                        onChange={v => onSetChapterGoal(s.id, ch.index, v)}
                                        className={styles.goalInput}
                                        label={t('revTracker.chapterGoalLabel', { name: ch.name, count: ch.goal })}
                                        title={t('revTracker.chapterGoalTitle', { count: ch.goal })}
                                      />
                                    </span>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>

      {/* What a finished spaced review does to these counters. */}
      <div className={styles.ask}>
        <span className={styles.askLabel}>{t('revTracker.askLabel')}</span>
        <div className={styles.askSwitch} role="radiogroup" aria-label={t('revTracker.askLabel')}>
          {askOptions.map(o => (
            <button key={o.v} type="button" role="radio" aria-checked={ask === o.v} onClick={() => onSetAsk(o.v)}>{o.l}</button>
          ))}
        </div>
      </div>
      <p className={styles.legend}>{t('revTracker.legend')}</p>
    </div>
  );
}
