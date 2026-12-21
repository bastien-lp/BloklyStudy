/**
 * PlanPanel — "My planner" on the Statistics page: this week's blocks, in words.
 * --------------------------------------------------------------------------
 * Says what it counts before giving a number: "3 blocks done out of 8 planned
 * this week", then a bar cut in the same three parts as the lines under it
 * (done / over but not ticked / still to come), which always add up to the
 * total. Below: the week day by day, the next block, and what is planned after
 * Sunday. All the counting is lib/planProgress.
 *
 * `data-tour` anchors the "progress" guided tour.
 *
 * Props: { blocks, subjects, now, onOpenPlanner? }
 */

import {
  CalendarCheck, Check, Rocket, TrendingUp, ChartLine, Zap, Flame, Target, Trophy, ArrowRight,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { formatDuration } from '../lib/duration';
import { shortDayName } from '../lib/dayNames';
import { planProgress } from '../lib/planProgress';
import { ZoneTitle } from './ProgressDashboard';
import styles from './PlanPanel.module.css';

const FALLBACK_COLOR = '#4A90D9';
const CUSTOM_COLOR = '#9B59B6'; // the planner's own colour for a custom block
/** The states of a block, in the order of the bar. */
const STATES = ['done', 'missed', 'todo'];
/** Blocks drawn in one day's column before "+n". */
const DAY_MAX = 5;

/** The encouragement (i18n key + icon) for the share of the week's blocks done. */
function encouragement(pct) {
  if (pct === 0) return { key: 'progress.motiv0', Icon: Rocket };
  if (pct < 20) return { key: 'progress.motiv1', Icon: TrendingUp };
  if (pct < 40) return { key: 'progress.motiv2', Icon: ChartLine };
  if (pct < 60) return { key: 'progress.motiv3', Icon: Zap };
  if (pct < 80) return { key: 'progress.motiv4', Icon: Flame };
  if (pct < 100) return { key: 'progress.motiv5', Icon: Target };
  return { key: 'progress.motiv6', Icon: Trophy };
}

export default function PlanPanel({ blocks, subjects, now, onOpenPlanner }) {
  const { t, lang, formatDate } = useTranslation();
  const plan = planProgress(blocks, now);
  const pct = plan.total ? Math.round((plan.done / plan.total) * 100) : 0;
  const cheer = encouragement(pct);
  const duration = hours => formatDuration(hours, lang);

  const subjectOf = b => subjects.find(s => s.id === b.subj);
  const nameOf = b => (b.type === 'custom' ? b.label : subjectOf(b)?.name) || t('planning.customBlock');
  const colorOf = b => (b.type === 'custom' ? b.color || CUSTOM_COLOR : subjectOf(b)?.color || FALLBACK_COLOR);

  /** "Today", "Tomorrow", else the date. */
  function dayLabel(date) {
    const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate())
      - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
    if (days === 0) return t('progress.planToday');
    if (days === 1) return t('progress.planTomorrow');
    return formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  }

  const openPlanner = onOpenPlanner && (
    <button type="button" className={styles.open} onClick={onOpenPlanner}>
      {t('progress.planOpen')} <ArrowRight size={14} strokeWidth={2.4} aria-hidden="true" />
    </button>
  );

  return (
    <div className={styles.plan}>
      <ZoneTitle icon={CalendarCheck} title={t('progress.planTitle')} sub={t('progress.planSub')} aside={openPlanner} />

      {plan.total === 0 ? (
        <p className={styles.empty}>{t('progress.planEmpty')}</p>
      ) : (
        <>
          <p className={styles.headline}>
            <strong>{plan.done}</strong>
            <span>
              {t('progress.planHeadline', { count: plan.done, total: plan.total })}
              <small>{t('progress.planHours', { done: duration(plan.hoursDone), planned: duration(plan.hoursPlanned) })}</small>
            </span>
          </p>

          <div className={styles.bar} aria-hidden="true">
            {STATES.filter(s => plan[s] > 0).map(s => (
              <span key={s} data-state={s} style={{ flexGrow: plan[s] }} />
            ))}
          </div>
          <ul className={styles.states}>
            {STATES.filter(s => s !== 'missed' || plan.missed > 0).map(s => (
              <li key={s}>
                <span className={styles.key} data-state={s} aria-hidden="true" />
                <strong>{plan[s]}</strong>
                <span>{t(`progress.plan_${s}`, { count: plan[s] })}<small>{t(`progress.planHint_${s}`)}</small></span>
              </li>
            ))}
          </ul>

          <p className={styles.cheer}>
            <cheer.Icon size={16} strokeWidth={2.2} aria-hidden="true" /> {t(cheer.key)}
          </p>
        </>
      )}

      <ol data-tour="tour-progress-week" className={styles.week} aria-label={t('progress.planDays')}>
        {plan.days.map((day, i) => {
          const done = day.blocks.filter(b => b.state === 'done').length;
          return (
            <li key={i} data-today={day.today ? '' : undefined}>
              <span className={styles.dayName}>{shortDayName(formatDate, i)}</span>
              <span className={styles.dayBlocks}>
                {day.blocks.slice(0, DAY_MAX).map(({ block, state }) => (
                  <span key={block.id} className={styles.block} data-state={state} style={{ '--c': colorOf(block) }}
                    title={`${nameOf(block)} · ${t(`progress.planState_${state}`)}`}>
                    {state === 'done' && <Check size={9} strokeWidth={4} aria-hidden="true" />}
                  </span>
                ))}
                {day.blocks.length > DAY_MAX && <span className={styles.more}>+{day.blocks.length - DAY_MAX}</span>}
              </span>
              <span className={styles.dayCount}>
                {day.blocks.length > 0 && (
                  <>
                    <span aria-hidden="true">{done}/{day.blocks.length}</span>
                    <span className={styles.srOnly}>{t('progress.planBlocks', { done, planned: day.blocks.length })}</span>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {(plan.next || plan.later) && (
        <dl className={styles.ahead}>
          {plan.next && (
            <div>
              <dt>{t('progress.statsNext')}</dt>
              <dd>
                <i style={{ background: colorOf(plan.next.block) }} aria-hidden="true" />
                <strong>{nameOf(plan.next.block)}</strong>
                <span>
                  {t('progress.planNextAt', {
                    day: dayLabel(plan.next.start),
                    time: formatDate(plan.next.start, { hour: '2-digit', minute: '2-digit' }),
                    duration: duration(plan.next.block.dur),
                  })}
                </span>
              </dd>
            </div>
          )}
          {plan.later && (
            <div>
              <dt>{t('progress.planLater')}</dt>
              <dd>
                <strong>{t('progress.planLaterBlocks', { count: plan.later.count })}</strong>
                <span>
                  {t('progress.planLaterText', {
                    hours: duration(plan.later.hours),
                    date: formatDate(plan.later.until, { day: 'numeric', month: 'long' }),
                  })}
                </span>
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}
