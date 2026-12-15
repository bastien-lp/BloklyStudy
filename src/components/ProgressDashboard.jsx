/**
 * ProgressDashboard — the "how am I working" parts of the Progression page.
 * --------------------------------------------------------------------------
 * Presentation only: every figure comes from the main document through the
 * shared pure readers (lib/weeklyRecap, lib/focusDay, lib/workStats,
 * data/levels), so these parts never disagree with the planner, the timer or
 * the quests. Nothing here writes.
 *
 *   ZoneTitle   the heading every part of the page uses (icon, title, aside)
 *   KeyFigures  the strip of key numbers at the top of the page
 *   WeekFocus   the chosen week: focus time against the week before, the
 *               planner's hours done / planned, and the focus of each day
 *               (figures beside the day bars once its panel is wide enough —
 *               a container query, not a screen size)
 *   LevelPanel  level, XP and the way to the next level
 *   Habits      five weeks of focus, day by day, as a grid of shades
 *   Rhythm      when the student works (time of day) and on what (subjects)
 *
 * No part draws a frame of its own: the page (pages/PageProgress) sets each
 * one in a panel, and inside a part only hairlines and air separate things.
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarCheck, Flame, RotateCcw, BookOpenCheck, TrendingUp, TrendingDown, Minus, GraduationCap,
  Clock, Hourglass, Zap, Lightbulb, ListChecks, CalendarDays, Award, Grid3x3, Activity,
  Sunrise, Sun, Sunset, Moon,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { weeklyRecap, startOfWeek } from '../lib/weeklyRecap';
import { focusForDay, currentStreak } from '../lib/focusDay';
import { focusWeeks, focusRhythm, todoFigures, daysToDate, HABIT_WEEKS } from '../lib/workStats';
import { formatDuration } from '../lib/duration';
import { XP_LEVELS } from '../data/levels';
import styles from './ProgressDashboard.module.css';

const DAY_MS = 86_400_000;
const RING = 104;         // level ring diameter
const RING_R = 44;        // its stroke radius
const PART_ICONS = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon };

/** Shade of a day in the habits grid, from its focus minutes (0 = nothing). */
function shadeOf(mins) {
  if (!mins) return 0;
  if (mins < 30) return 1;
  if (mins < 60) return 2;
  if (mins < 120) return 3;
  return 4;
}

/** The heading of a part of the page. */
export function ZoneTitle({ icon: Icon, title, sub, aside, id }) {
  return (
    <div className={styles.zoneHead}>
      <div className={styles.zoneHeadText}>
        <h2 id={id} className={styles.zoneTitle}>
          {Icon && <Icon size={18} strokeWidth={2.2} aria-hidden="true" />}
          {title}
        </h2>
        {sub && <p className={styles.zoneSub}>{sub}</p>}
      </div>
      {aside && <div className={styles.zoneAside}>{aside}</div>}
    </div>
  );
}

/** The key numbers, in one strip: today, the streak, totals, what is waiting. */
export function KeyFigures({ data, now }) {
  const { t, formatNumber } = useTranslation();
  const recap = weeklyRecap(data, startOfWeek(now), now);
  const today = focusForDay(data, now);
  const streak = currentStreak(data, now);
  const todos = todoFigures(data, now);
  const exam = (data?.subjects || [])
    .map(s => ({ name: s.name, days: daysToDate(s.date, now) }))
    .filter(e => e.days !== null && e.days >= 0)
    .sort((a, b) => a.days - b.days)[0];

  const figures = [
    { icon: Clock, value: formatNumber(today.mins), label: t('progress.figToday') },
    { icon: Flame, value: formatNumber(streak), label: t('progress.figStreak') },
    { icon: Hourglass, value: formatNumber(Math.round((data?.totalFocusHours || 0) * 10) / 10), label: t('progress.figTotal') },
    { icon: CalendarCheck, value: `${recap.blocksDone}/${recap.blocksPlanned}`, label: t('progress.figBlocks') },
    { icon: RotateCcw, value: formatNumber(recap.reviewsDue), label: t('progress.figReviews'), tone: recap.reviewsDue > 0 ? 'warn' : null },
    { icon: BookOpenCheck, value: `${recap.chaptersDone}/${recap.chaptersTotal}`, label: t('progress.figChapters') },
    { icon: ListChecks, value: formatNumber(todos.open), label: t('progress.figTodos'),
      note: todos.overdue ? t('progress.figTodosLate', { count: todos.overdue }) : null, tone: todos.overdue ? 'late' : null },
    exam
      ? { icon: GraduationCap, value: exam.days === 0 ? t('progress.examToday') : t('progress.examIn', { count: exam.days }),
          label: t('progress.figExam'), note: exam.name, tone: exam.days <= 7 ? 'warn' : null }
      : { icon: GraduationCap, value: '—', label: t('progress.figExamNone') },
  ];

  return (
    <ul className={styles.figures} aria-label={t('progress.figuresLabel')}>
      {figures.map((f, i) => (
        <li key={i} className={styles.figure} data-tone={f.tone || undefined}>
          <span className={styles.figureIcon} aria-hidden="true"><f.icon size={17} strokeWidth={2.2} /></span>
          <span className={styles.figureText}>
            <span className={styles.figureValue}>{f.value}</span>
            <span className={styles.figureLabel}>{f.label}</span>
            {f.note && <span className={styles.figureNote}>{f.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The chosen week: focus against the week before, the planner, each day. */
export function WeekFocus({ data, now, titleId }) {
  const { t, lang, formatDate } = useTranslation();
  const thisWeekMs = startOfWeek(now).getTime();
  // On a Monday the new week is still empty: open on the last one.
  const [which, setWhich] = useState(now.getDay() === 1 ? 'last' : 'this');
  const weekStart = new Date(which === 'this' ? thisWeekMs : thisWeekMs - 7 * DAY_MS);
  const recap = weeklyRecap(data, weekStart, now);
  const weekEnd = new Date(weekStart.getTime() + 6 * DAY_MS);
  const range = `${formatDate(weekStart, { day: 'numeric', month: 'short' })} – ${formatDate(weekEnd, { day: 'numeric', month: 'short' })}`;
  const todayIdx = which === 'this' ? Math.floor((now.getTime() - thisWeekMs) / DAY_MS) : -1;
  const max = Math.max(60, ...recap.perDay);
  const delta = recap.focusMin - recap.prevFocusMin;
  const DeltaIcon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  const dur = mins => formatDuration(mins / 60, lang);
  const planPct = recap.hoursPlanned > 0 ? Math.min(100, Math.round((recap.hoursDone / recap.hoursPlanned) * 100)) : 0;

  const toggle = (
    <div role="group" aria-label={t('recap.title')} className={styles.switch}>
      {/* In the order of time: last week, then this one. */}
      {[{ v: 'last', l: t('recap.lastWeek') }, { v: 'this', l: t('recap.thisWeek') }].map(o => (
        <button key={o.v} type="button" onClick={() => setWhich(o.v)} aria-pressed={which === o.v}>{o.l}</button>
      ))}
    </div>
  );

  return (
    <>
      <ZoneTitle id={titleId} icon={CalendarDays} title={t('progress.weekTitle')} sub={range} aside={toggle} />

      {/* Wide box: the figures on the left, the days on the right (CSS container query). */}
      <div className={styles.weekBody}>
      <div className={styles.weekGrid}>
      <div className={styles.weekTop}>
        <div>
          <div className={styles.kicker}>{t('recap.focusTime')}</div>
          <div className={styles.hero}>{dur(recap.focusMin)}</div>
          <div className={styles.delta} data-dir={delta > 0 ? 'up' : delta < 0 ? 'down' : 'same'}>
            <DeltaIcon size={15} aria-hidden="true" />
            {delta === 0
              ? t('recap.sameAsBefore')
              : t(delta > 0 ? 'recap.moreThanBefore' : 'recap.lessThanBefore', { time: dur(Math.abs(delta)) })}
          </div>
          <div className={styles.muted}>{t('recap.sessions', { count: recap.sessions })}</div>
        </div>

        <div className={styles.planBox}>
          <div className={styles.kicker}>{t('progress.planWeek')}</div>
          <div className={styles.planLine}>
            <strong>{formatDuration(recap.hoursDone, lang)}</strong>
            <span>{t('progress.planOf', { planned: formatDuration(recap.hoursPlanned, lang) })}</span>
          </div>
          <div className={styles.track} aria-hidden="true">
            <motion.span initial={{ width: 0 }} animate={{ width: `${planPct}%` }} transition={{ duration: .7, ease: 'easeOut' }} />
          </div>
          <div className={styles.muted}>{t('progress.planBlocks', { done: recap.blocksDone, planned: recap.blocksPlanned })}</div>
        </div>
      </div>

      <ol className={styles.days} aria-label={t('recap.chartLabel')}>
        {recap.perDay.map((mins, i) => {
          const day = new Date(weekStart.getTime() + i * DAY_MS);
          return (
            <li key={i} className={styles.day} data-today={i === todayIdx ? '' : undefined}>
              <span className={styles.dayValue}>{mins ? dur(mins) : ''}</span>
              <span className={styles.dayTrack}>
                <motion.span className={styles.dayBar} data-empty={mins ? undefined : ''}
                  initial={{ height: 0 }} animate={{ height: mins ? `${Math.max(4, (mins / max) * 100)}%` : '3px' }}
                  transition={{ duration: .5, delay: i * .04, ease: 'easeOut' }} />
              </span>
              <span className={styles.dayName}>
                {formatDate(day, { weekday: 'short' })}
                <span className={styles.srOnly}> : {mins ? dur(mins) : t('recap.noFocus')}</span>
              </span>
            </li>
          );
        })}
      </ol>
      </div>
      </div>
      {recap.truncated && <p className={styles.footnote}>{t('recap.truncated')}</p>}
    </>
  );
}

/** Level, XP and the way to the next level. */
export function LevelPanel({ data }) {
  const { t, formatNumber } = useTranslation();
  const xp = data?.xp || 0;
  const curDef = [...XP_LEVELS].reverse().find(l => xp >= l.xpNeeded) || XP_LEVELS[0];
  const nextDef = XP_LEVELS.find(l => l.xpNeeded > xp);
  const xpInLvl = nextDef ? xp - curDef.xpNeeded : xp;
  const xpNeeded = nextDef ? nextDef.xpNeeded - curDef.xpNeeded : 0;
  const xpPct = nextDef ? Math.round((xpInLvl / xpNeeded) * 100) : 100;

  return (
    <>
      <ZoneTitle icon={Award} title={t('progress.levelTitle')} />
      <div className={styles.level}>
        <div className={styles.ring}>
          <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} aria-hidden="true">
            <circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke="var(--border)" strokeWidth="7" />
            <motion.circle cx={RING / 2} cy={RING / 2} r={RING_R} fill="none" stroke="var(--xp-color)" strokeWidth="7"
              strokeDasharray={2 * Math.PI * RING_R} strokeLinecap="round"
              initial={{ strokeDashoffset: 2 * Math.PI * RING_R }}
              animate={{ strokeDashoffset: 2 * Math.PI * RING_R * (1 - xpPct / 100) }}
              transition={{ duration: .8, ease: 'easeOut' }} />
          </svg>
          <span className={styles.ringText}>
            <strong>{curDef.level}</strong>
            <small>{t('stats.levelShort')}</small>
          </span>
        </div>
        <div className={styles.levelText}>
          <div className={styles.levelName} style={{ color: curDef.color }}>{curDef.title}</div>
          <div className={styles.xp}><Zap size={14} strokeWidth={2.6} fill="currentColor" aria-hidden="true" /> {formatNumber(xp)} XP</div>
          <div className={styles.track} data-tone="xp" aria-hidden="true">
            <motion.span initial={{ width: 0 }} animate={{ width: `${xpPct}%` }} transition={{ duration: .8, ease: 'easeOut' }} />
          </div>
          <div className={styles.muted}>
            {nextDef
              ? t('stats.nextLevel', { cur: formatNumber(xpInLvl), need: formatNumber(xpNeeded), lvl: nextDef.level, label: nextDef.title })
              : t('stats.maxLevel')}
          </div>
        </div>
      </div>
      <p className={styles.footnote}>
        <Lightbulb size={13} aria-hidden="true" /> {t('stats.xpHint')}
      </p>
    </>
  );
}

/** Five weeks of focus, one shade per day, with what they say. */
export function Habits({ data, now, titleId }) {
  const { t, lang, formatDate } = useTranslation();
  const weeks = focusWeeks(data, now, HABIT_WEEKS);
  const dur = mins => formatDuration(mins / 60, lang);
  const weekdays = weeks.rows[0].days.map(d => formatDate(d.date, { weekday: 'narrow' }));
  const summary = t('progress.habitsActive', { count: weeks.activeDays, total: weeks.days });

  return (
    <>
      <ZoneTitle id={titleId} icon={Grid3x3} title={t('progress.habitsTitle')} sub={t('progress.habitsSpan')} />
      <div className={styles.habits}>
        <div className={styles.heat} role="img" aria-label={summary}>
          <span aria-hidden="true" />
          {weekdays.map((d, i) => <span key={i} className={styles.heatDay} aria-hidden="true">{d}</span>)}
          {weeks.rows.map(row => (
            <div key={row.start.getTime()} className={styles.heatRow}>
              <span className={styles.heatWeek} aria-hidden="true">{formatDate(row.start, { day: 'numeric', month: 'short' })}</span>
              {row.days.map(d => (
                <span key={d.key} className={styles.cell} data-shade={shadeOf(d.mins)}
                  data-future={d.future ? '' : undefined} data-today={d.today ? '' : undefined}
                  title={d.future ? undefined : `${formatDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })} : ${d.mins ? dur(d.mins) : t('recap.noFocus')}`} />
              ))}
            </div>
          ))}
        </div>

        <div className={styles.habitsFacts}>
          <div>
            <div className={styles.factValue}>{weeks.activeDays}<small>/{weeks.days}</small></div>
            <div className={styles.factLabel}>{t('progress.habitsActiveLabel')}</div>
          </div>
          <div>
            <div className={styles.factValue}>{weeks.activeDays ? dur(weeks.avgActive) : '—'}</div>
            <div className={styles.factLabel}>{t('progress.habitsAvgLabel')}</div>
          </div>
          <div>
            <div className={styles.factValue}>
              {weeks.bestWeekday >= 0 ? formatDate(weeks.rows[0].days[weeks.bestWeekday].date, { weekday: 'long' }) : '—'}
            </div>
            <div className={styles.factLabel}>{t('progress.habitsBestLabel')}</div>
          </div>
          <div className={styles.legend} aria-hidden="true">
            <span>{t('progress.habitsLess')}</span>
            {[0, 1, 2, 3, 4].map(s => <span key={s} className={styles.cell} data-shade={s} />)}
            <span>{t('progress.habitsMore')}</span>
          </div>
        </div>
      </div>
      {weeks.totalMins === 0 && <p className={styles.footnote}>{t('progress.habitsEmpty')}</p>}
    </>
  );
}

/** When the student works, and on what: five weeks of the session log. */
export function Rhythm({ data, now }) {
  const { t, lang } = useTranslation();
  const rhythm = focusRhythm(data, now);
  const dur = mins => formatDuration(mins / 60, lang);
  const partMax = Math.max(1, ...rhythm.parts.map(p => p.mins));
  const subjects = rhythm.subjects.slice(0, 5);
  const subjectMax = Math.max(1, ...subjects.map(s => s.mins));

  return (
    <>
      <ZoneTitle icon={Activity} title={t('progress.rhythmTitle')} sub={t('progress.habitsSpan')} />
      {rhythm.totalMins === 0 ? (
        <p className={styles.muted}>{t('progress.rhythmEmpty')}</p>
      ) : (
        <div className={styles.rhythm}>
          <div>
            <h3 className={styles.subTitle}>{t('progress.rhythmWhen')}</h3>
            <ul className={styles.bars}>
              {rhythm.parts.map(p => {
                const Icon = PART_ICONS[p.id];
                return (
                  <li key={p.id} className={styles.bar}>
                    <span className={styles.barLabel}><Icon size={15} aria-hidden="true" /> {t(`progress.part_${p.id}`)}</span>
                    <span className={styles.barTrack} aria-hidden="true">
                      <motion.span initial={{ width: 0 }} animate={{ width: `${(p.mins / partMax) * 100}%` }}
                        transition={{ duration: .6, ease: 'easeOut' }} />
                    </span>
                    <span className={styles.barValue}>{p.mins ? dur(p.mins) : '—'}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <h3 className={styles.subTitle}>{t('progress.rhythmSubjects')}</h3>
            {subjects.length === 0 ? (
              <p className={styles.muted}>{t('progress.rhythmNoSubject')}</p>
            ) : (
              <ul className={styles.bars}>
                {subjects.map(s => (
                  <li key={s.id} className={styles.bar}>
                    <span className={styles.barLabel}>
                      <span className={styles.dot} style={{ background: s.color || 'var(--accent)' }} aria-hidden="true" />
                      <span className={styles.ellipsis}>{s.name}</span>
                    </span>
                    <span className={styles.barTrack} aria-hidden="true">
                      <motion.span style={{ background: s.color || 'var(--accent)' }}
                        initial={{ width: 0 }} animate={{ width: `${(s.mins / subjectMax) * 100}%` }}
                        transition={{ duration: .6, ease: 'easeOut' }} />
                    </span>
                    <span className={styles.barValue}>{dur(s.mins)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}
