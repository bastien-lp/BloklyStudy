/**
 * PlanPreview — the automatic plan, seen before it is added.
 * --------------------------------------------------------------------------
 * The plan used to be previewed as a long list of lines. It is now a calendar
 * of the period, week by week: each day shows its sessions as small bars in
 * the colours of their subjects, how full it is, and why it is closed when it
 * is (day off, unavailable, exam, all-day event). A tap on a day lists its
 * sessions underneath, hour by hour.
 *
 * Reads only what lib/autoPlan returns (`days`, with the blocks of each day).
 *
 * Props: { days, subjects, lang, formatDate, t, selected, onSelect }
 */

import { Ban, GraduationCap, CalendarDays, Moon } from 'lucide-react';
import { clockLabel, minutesLabel } from './planFormat';
import styles from './AutoPlan.module.css';

/** The icon and label of a closed day. */
const CLOSED = {
  off: { icon: Moon, key: 'autoPlan.closedOff' },
  excluded: { icon: Ban, key: 'autoPlan.closedExcluded' },
  exam: { icon: GraduationCap, key: 'autoPlan.closedExam' },
  allDay: { icon: CalendarDays, key: 'autoPlan.closedAllDay' },
};

/** The period's days, padded to whole weeks (Monday first) for the grid. */
function weeksOf(days) {
  if (!days.length) return [];
  const lead = (days[0].date.getDay() + 6) % 7;
  const cells = [...Array.from({ length: lead }, () => null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export default function PlanPreview({ days, subjects, lang, formatDate, t, selected, onSelect, todayKey }) {
  const colorOf = id => subjects.find(s => String(s.id) === String(id))?.color || 'var(--accent)';
  const nameOf = id => subjects.find(s => String(s.id) === String(id))?.name || '';
  const weeks = weeksOf(days);
  const dayNames = Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 1 + i), { weekday: 'narrow' }));
  const chosen = days.find(d => d.key === selected) || days.find(d => d.sessions.length) || null;

  return (
    <div className={styles.preview}>
      <div className={styles.calendar} role="grid" aria-label={t('autoPlan.previewTitle')}>
        <div className={styles.calHead} role="row">
          {dayNames.map((n, i) => <span key={i} role="columnheader" className={styles.calHeadCell}>{n}</span>)}
        </div>
        {weeks.map((week, w) => (
          <div key={w} className={styles.calWeek} role="row">
            {week.map((d, i) => {
              if (!d) return <span key={i} className={styles.calPad} aria-hidden="true" />;
              const closed = d.closed ? CLOSED[d.closed] : null;
              const Icon = closed?.icon;
              const fill = d.capacity > 0 ? Math.min(1, d.planned / d.capacity) : 0;
              const label = [
                formatDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' }),
                closed ? t(closed.key) : t('autoPlan.daySessions', { count: d.sessions.length, time: minutesLabel(d.planned, lang) }),
              ].join(' · ');
              const first = d.date.getDate() === 1; // the month is written on its first day only
              return (
                <button key={d.key} type="button" role="gridcell" className={styles.calDay}
                  data-closed={d.closed || undefined} data-today={d.key === todayKey || undefined}
                  aria-selected={chosen?.key === d.key} aria-label={label} title={label}
                  onClick={() => onSelect(d.key)} style={{ '--fill': fill }}>
                  <span className={styles.calNum}>
                    {first ? formatDate(d.date, { day: 'numeric', month: 'short' }).replace('.', '') : d.date.getDate()}
                  </span>
                  {Icon ? (
                    <Icon size={13} aria-hidden="true" className={styles.calIcon} />
                  ) : (
                    <span className={styles.calBars} aria-hidden="true">
                      {d.sessions.slice(0, 6).map((b, k) => <span key={k} style={{ background: colorOf(b.subj) }} />)}
                      {d.sessions.length > 6 && <em>+{d.sessions.length - 6}</em>}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className={styles.legend} aria-hidden="true">
        {Object.entries(CLOSED).map(([k, c]) => {
          if (!days.some(d => d.closed === k)) return null;
          const Icon = c.icon;
          return <span key={k}><Icon size={12} /> {t(c.key)}</span>;
        })}
      </div>

      {chosen && (
        <div className={styles.dayDetail} aria-live="polite">
          <div className={styles.dayTitle}>
            {formatDate(chosen.date, { weekday: 'long', day: 'numeric', month: 'long' })}
            {!chosen.closed && chosen.capacity > 0 && (
              <span>{t('autoPlan.dayLoad', { planned: minutesLabel(chosen.planned, lang), free: minutesLabel(chosen.capacity, lang) })}</span>
            )}
          </div>
          {chosen.closed ? (
            <p className={styles.dayEmpty}>{t(CLOSED[chosen.closed].key)}</p>
          ) : chosen.sessions.length === 0 ? (
            <p className={styles.dayEmpty}>{t('autoPlan.dayNothing')}</p>
          ) : (
            <ul className={styles.dayList}>
              {chosen.sessions.map((b, k) => {
                const start = Math.round(b.hour * 60);
                return (
                  <li key={k}>
                    <span className={styles.dayTime}>{clockLabel(start, lang)} – {clockLabel(start + Math.round(b.dur * 60), lang)}</span>
                    <span className={styles.dayDot} style={{ background: colorOf(b.subj) }} aria-hidden="true" />
                    <span className={styles.dayWhat}>
                      <strong>{nameOf(b.subj)}</strong>
                      <span>{b.task}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
