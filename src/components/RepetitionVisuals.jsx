/**
 * RepetitionVisuals — the pictures of the spaced-repetition page.
 * --------------------------------------------------------------------------
 *   - ForgettingCurve: why it works. How much of a chapter stays in memory
 *     over 40 days, without any review (it fades within days) and with the
 *     reviews at J+1, J+7 and J+30 (each one lifts it back, and it fades more
 *     slowly every time). An illustration, not a measure of the student.
 *   - ReviewCalendar: the next four weeks, one cell per day with a dot per
 *     review due (in the subject's colour); overdue reviews count on today.
 *     A day with reviews can be picked to list only those.
 */

import { useTranslation } from '../i18n';
import { SR_INTERVALS } from '../data/repetition';

const DAYS_SHOWN = 40;
const W = 340, H = 156, LEFT = 34, RIGHT = 12, TOP = 26, BOTTOM = 28;
const FLOOR = 0.18;                                  // what never quite goes
const xOf = d => LEFT + (d / DAYS_SHOWN) * (W - LEFT - RIGHT);
const yOf = r => TOP + (1 - r) * (H - TOP - BOTTOM);
const retention = (t, stability) => FLOOR + (1 - FLOOR) * Math.exp(-t / stability);

/** An SVG path through retention samples between two days. */
function curve(from, to, start, stability) {
  const pts = [];
  for (let d = from; d <= to + 1e-9; d += 0.25) pts.push(`${xOf(d).toFixed(1)},${yOf(retention(d - start, stability)).toFixed(1)}`);
  return `M${pts.join('L')}`;
}

export function ForgettingCurve() {
  const { t } = useTranslation();
  // Review days (J+1, then 7 and 30 days later) and how slowly memory fades after each.
  const reviewDays = SR_INTERVALS.reduce((acc, step) => [...acc, (acc[acc.length - 1] || 0) + step], []);
  const stabilities = [1.6, 6, 22, 90];
  const starts = [0, ...reviewDays];
  const withReviews = starts.map((s, i) => curve(s, Math.min(starts[i + 1] ?? DAYS_SHOWN, DAYS_SHOWN), s, stabilities[i])).join(' ');
  const without = curve(0, DAYS_SHOWN, 0, stabilities[0]);
  const axis = { fontSize: 9, fill: 'var(--text-muted)', fontFamily: 'inherit' };

  return (
    <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('repetition.curveAlt')} style={{ width: '100%', maxWidth: 420, height: 'auto' }}>
        {[0, 0.5, 1].map(r => (
          <g key={r}>
            <line x1={LEFT} x2={W - RIGHT} y1={yOf(r)} y2={yOf(r)} stroke="var(--border)" strokeDasharray={r === 0 ? 'none' : '3 4'} />
            <text x={LEFT - 6} y={yOf(r) + 3} textAnchor="end" style={axis}>{Math.round(r * 100)}%</text>
          </g>
        ))}
        {[0, 10, 20, 30, 40].map(d => (
          <text key={d} x={xOf(d)} y={H - 10} textAnchor="middle" style={axis}>{t('repetition.dayPlus', { count: d })}</text>
        ))}
        <path d={without} fill="none" stroke="var(--text-muted)" strokeWidth={2} strokeDasharray="5 5" opacity={0.8} />
        <path d={withReviews} fill="none" stroke="var(--accent)" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
        {reviewDays.filter(d => d <= DAYS_SHOWN).map((d, i) => (
          <g key={d}>
            <line x1={xOf(d)} x2={xOf(d)} y1={yOf(1)} y2={yOf(retention(d - starts[i], stabilities[i]))} stroke="var(--accent)" strokeWidth={1.4} strokeDasharray="2 3" />
            <circle cx={xOf(d)} cy={yOf(1)} r={4.5} fill="var(--accent)" stroke="var(--bg-card)" strokeWidth={2} />
            <text x={xOf(d)} y={yOf(1) - 9} textAnchor="middle" style={{ ...axis, fontWeight: 800, fill: 'var(--accent)' }}>
              {t('repetition.dayPlus', { count: SR_INTERVALS[i] })}
            </text>
          </g>
        ))}
      </svg>
      <figcaption style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '.66rem', color: 'var(--text-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke="var(--accent)" strokeWidth="2.6" /></svg>
          {t('repetition.curveWith')}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <svg width="22" height="6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke="var(--text-muted)" strokeWidth="2" strokeDasharray="5 4" /></svg>
          {t('repetition.curveWithout')}
        </span>
      </figcaption>
    </figure>
  );
}

const CALENDAR_DAYS = 28;
const DOTS_MAX = 4;

/**
 * Props: { items: [{ key, s: subject, daysLeft }], today (local midnight, ms),
 *          selected: day index | null, onSelect(day | null) }
 */
export function ReviewCalendar({ items, today, selected, onSelect }) {
  const { t, formatDate } = useTranslation();
  const days = Array.from({ length: CALENDAR_DAYS }, (_, d) => ({
    d, at: today + d * 86400000, list: items.filter(it => Math.max(0, it.daysLeft) === d),
  }));
  const busiest = Math.max(1, ...days.map(x => x.list.length));

  return (
    <div role="group" aria-label={t('repetition.calendarTitle')}
      style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
      {days.map(({ d, at, list }) => {
        const on = selected === d;
        const overdue = d === 0 && list.some(it => it.daysLeft < 0);
        const strength = list.length / busiest;
        const label = `${formatDate(at, { weekday: 'long', day: 'numeric', month: 'long' })} — ${t('repetition.calendarCount', { count: list.length })}`;
        return (
          <button key={d} type="button" disabled={!list.length} aria-pressed={on} aria-label={label} title={label}
            onClick={() => onSelect(on ? null : d)}
            style={{ minHeight: 58, padding: '6px 4px', borderRadius: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3,
              cursor: list.length ? 'pointer' : 'default', fontFamily: 'inherit',
              border: on ? '2px solid var(--accent)' : d === 0 ? '1px solid var(--accent)' : '1px solid var(--border)',
              background: list.length ? `color-mix(in srgb, var(--accent) ${Math.round(8 + strength * 22)}%, var(--bg-card))` : 'transparent',
              opacity: list.length ? 1 : .6 }}>
            <span style={{ fontSize: '.56rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em',
              color: d === 0 ? 'var(--accent)' : 'var(--text-muted)' }}>
              {d === 0 ? t('repetition.calendarToday') : formatDate(at, { weekday: 'short' }).replace(/\.$/, '')}
            </span>
            <span style={{ fontSize: '.86rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>{new Date(at).getDate()}</span>
            <span aria-hidden="true" style={{ display: 'flex', gap: 2, flexWrap: 'wrap', justifyContent: 'center', minHeight: 7 }}>
              {list.slice(0, DOTS_MAX).map(it => (
                <span key={it.key} style={{ width: 6, height: 6, borderRadius: '50%', background: it.s.color || 'var(--accent)' }} />
              ))}
              {list.length > DOTS_MAX && <span style={{ fontSize: '.5rem', fontWeight: 800, color: 'var(--text-secondary)' }}>+{list.length - DOTS_MAX}</span>}
            </span>
            {overdue && <span style={{ fontSize: '.5rem', fontWeight: 800, color: '#D9534F' }}>{t('repetition.calendarLate')}</span>}
          </button>
        );
      })}
    </div>
  );
}
