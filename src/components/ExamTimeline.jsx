/**
 * ExamTimeline — the exams on a line of time.
 * --------------------------------------------------------------------------
 * Today sits on the line; every dated exam is a pin in its subject's colour at
 * its date, with a label (subject, "in n days", date). The next seven days are
 * tinted red and the seven after amber, so the urgent exams stand out. Labels
 * stack on up to three rows when exams are close together. Past exams, when
 * they are shown, sit before today, greyed.
 *
 * Under the line, the subjects without an exam date are listed by name, so a
 * missing date is visible instead of silently left out (`onAddDates` opens the
 * subject manager, where the date is set).
 *
 * The line is at least MIN_W px wide and scrolls sideways on narrow screens.
 *
 * Props: { dated: subjects with a `date`, undated: subjects without, onAddDates? }
 */

import { useEffect, useRef, useState } from 'react';
import { CalendarClock, CalendarOff, CalendarPlus, Check } from 'lucide-react';
import { useTranslation } from '../i18n';
import { localDayStart } from '../lib/dayKeys';

const DAY = 86400000;
const MIN_W = 620;       // narrowest the line gets (it scrolls below this)
const PAD = 70;          // room at both ends for the labels
const LABEL_W = 132;     // a label's width
const ROW_H = 46;        // one row of labels
const ROWS = 3;          // rows of labels at most

/** Tick dates between two days: Mondays for a short span, the 1st of each month for a long one. */
function ticks(start, end) {
  const out = [];
  const weekly = end - start <= 60 * DAY;
  const d = new Date(start);
  if (weekly) d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  else { d.setDate(1); d.setMonth(d.getMonth() + 1); }
  while (d.getTime() < end) {
    out.push(d.getTime());
    if (weekly) d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1);
  }
  return { list: out, weekly };
}

export default function ExamTimeline({ dated, undated, onAddDates }) {
  const { t, formatDate } = useTranslation();
  const boxRef = useRef(null);
  const [width, setWidth] = useState(MIN_W);
  const [today] = useState(() => localDayStart(Date.now()));

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(Math.max(MIN_W, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const items = dated.map(s => ({ s, at: localDayStart(s.date) })).sort((a, b) => a.at - b.at);
  const start = Math.min(today, items[0]?.at ?? today);
  const end = Math.max(today + 14 * DAY, (items[items.length - 1]?.at ?? today) + 3 * DAY);
  const x = at => PAD + ((at - start) / (end - start)) * (width - 2 * PAD);

  // Labels: the first row where the previous label is far enough to the left.
  const rowEnds = Array(ROWS).fill(-Infinity);
  const placed = items.map(it => {
    const cx = x(it.at);
    let row = rowEnds.findIndex(e => e + 8 <= cx - LABEL_W / 2);
    if (row < 0) row = rowEnds.indexOf(Math.min(...rowEnds));
    rowEnds[row] = cx + LABEL_W / 2;
    return { ...it, cx, row };
  });
  // The line sits under the rows of labels actually used.
  const TRACK_Y = (Math.max(0, ...placed.map(p => p.row)) + 1) * ROW_H + 14;

  const { list: tickList, weekly } = ticks(start, end);
  const height = TRACK_Y + 46;
  const band = (from, to, color) => {
    const a = x(Math.max(from, start)), b = x(Math.min(to, end));
    return b > a && <div style={{ position: 'absolute', left: a, width: b - a, top: TRACK_Y - 5, height: 10, borderRadius: 5, background: color }} />;
  };
  const when = days => (days < 0 ? t('exams.timelinePast') : days === 0 ? t('exams.timelineToday') : t('exams.timelineIn', { count: days }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {items.length > 0 ? (
        <div ref={boxRef} style={{ overflowX: 'auto', overflowY: 'hidden', paddingBottom: 4 }}>
          <div role="list" aria-label={t('exams.timelineTitle')} style={{ position: 'relative', width, height }}>
            {/* The line, its urgent stretches, its ticks */}
            <div style={{ position: 'absolute', left: PAD / 2, right: PAD / 2, top: TRACK_Y - 1, height: 2, borderRadius: 2, background: 'var(--border-strong)' }} />
            {band(today, today + 7 * DAY, 'color-mix(in srgb, #D9534F 30%, transparent)')}
            {band(today + 7 * DAY, today + 14 * DAY, 'color-mix(in srgb, #D9A227 28%, transparent)')}
            {tickList.map(at => (
              <div key={at} style={{ position: 'absolute', left: x(at), top: TRACK_Y + 8, transform: 'translateX(-50%)', fontSize: '.6rem',
                color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                <div style={{ width: 1, height: 6, background: 'var(--border-strong)', margin: '0 auto 3px' }} />
                {formatDate(at, weekly ? { day: 'numeric', month: 'short' } : { month: 'long' })}
              </div>
            ))}
            {/* Today */}
            <div style={{ position: 'absolute', left: x(today), top: TRACK_Y - 9, transform: 'translateX(-50%)', display: 'flex',
              flexDirection: 'column', alignItems: 'center', gap: 22, pointerEvents: 'none' }}>
              <span style={{ width: 4, height: 18, borderRadius: 2, background: 'var(--accent)' }} />
              <span style={{ fontSize: '.62rem', fontWeight: 800, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '.06em',
                background: 'var(--bg-card)', padding: '0 4px' }}>
                {t('exams.timelineToday')}
              </span>
            </div>
            {/* The exams */}
            {placed.map(({ s, at, cx, row }) => {
              const days = Math.round((at - today) / DAY);
              const past = days < 0;
              const color = past ? 'var(--text-muted)' : s.color || 'var(--accent)';
              const top = TRACK_Y - 8 - (row + 1) * ROW_H;   // row 0 nearest the line
              const left = Math.min(Math.max(cx - LABEL_W / 2, 0), width - LABEL_W);
              return (
                <div key={s.id} role="listitem"
                  aria-label={`${s.name} — ${formatDate(at, { weekday: 'long', day: 'numeric', month: 'long' })} — ${when(days)}`}>
                  <div aria-hidden="true" style={{ position: 'absolute', left: cx, top: top + 38, width: 1, height: TRACK_Y - top - 38,
                    background: `color-mix(in srgb, ${color} 55%, transparent)` }} />
                  <div aria-hidden="true" style={{ position: 'absolute', left: left, top, width: LABEL_W, padding: '5px 8px', borderRadius: 9,
                    background: 'var(--bg-card-hover)', borderLeft: `3px solid ${color}`, opacity: past ? .65 : 1, boxSizing: 'border-box' }}>
                    <div style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap' }}>{s.name}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '.62rem', fontWeight: 600,
                      color: past ? 'var(--text-muted)' : days <= 7 ? '#D9534F' : days <= 14 ? '#B8861B' : 'var(--text-secondary)' }}>
                      {past && <Check size={10} strokeWidth={2.6} />}
                      {when(days)} · {formatDate(at, { day: 'numeric', month: 'short' })}
                    </div>
                  </div>
                  <div aria-hidden="true" style={{ position: 'absolute', left: cx - 7, top: TRACK_Y - 7, width: 14, height: 14, borderRadius: '50%',
                    background: color, boxShadow: '0 0 0 3px var(--bg-card)' }} />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p ref={boxRef} style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: '.8rem', color: 'var(--text-muted)' }}>
          <CalendarClock size={16} strokeWidth={2} aria-hidden="true" /> {t('exams.timelineEmpty')}
        </p>
      )}

      {undated.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
            <CalendarOff size={14} strokeWidth={2.2} color="#B8861B" aria-hidden="true" />
            {t('exams.undatedTitle', { count: undated.length })}
          </span>
          {undated.map(s => (
            <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 99,
              border: '1px dashed var(--border-strong)', fontSize: '.72rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: '50%', background: s.color || 'var(--accent)' }} />
              {s.name}
            </span>
          ))}
          {onAddDates && (
            <button onClick={onAddDates}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 99, border: 'none', cursor: 'pointer',
                background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.72rem', fontWeight: 700, fontFamily: 'inherit' }}>
              <CalendarPlus size={13} strokeWidth={2.2} aria-hidden="true" /> {t('exams.undatedAdd')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
