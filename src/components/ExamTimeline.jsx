/**
 * ExamTimeline — the exams on a line of time.
 * --------------------------------------------------------------------------
 * On top, a summary strip: the next exam (subject, date, countdown) and two
 * counts — the exams still to come and those within the next seven days.
 *
 * WIDE (≥ VERTICAL_BELOW px): a horizontal time track. The weeks are bands
 * in the background (one shaded, one not, their Monday's date at the
 * bottom), the track is filled up to today, and today is a rule across the
 * whole timeline with its name at the top. Every dated exam is a small card
 * — countdown chip, date, subject, with its subject's colour on the side —
 * tied to a pin on the track by a stem. Cards go above or below the track, in
 * as many lanes as needed: each takes the nearest lane, on either side,
 * where it overlaps nothing, so two cards never cover each other however
 * close the exams are.
 *
 * NARROW (a phone): an agenda. The same exams in date order, each with its
 * date in large on the left, a pin on a rail, and its card; today sits in
 * its place and a heading marks each new week — no sideways scrolling.
 *
 * Urgency is carried twice: the countdown chip turns warm then red as the
 * exam comes closer (≤ 7, ≤ 3 days), and the pin gets a halo in the
 * subject's colour. Past exams fade.
 *
 * SPACED REVIEWS ("Rév. J", optional `reviews`: lib/reviewDays reviewsByDay)
 * are shown without crowding the exams: on the track, a small dot on the rail
 * for each day that has some, and one marker per week (or per group of weeks,
 * the same groups as the week dates) in a thin row of their own under the
 * cards — the count, and a tap lists them (components/ReviewDayMarker). In
 * the agenda, one light row per week, in its place among the exams. Only the
 * span the timeline already covers is shown; the summary counts those due
 * within seven days. Nothing is scheduled here.
 *
 * Under the timeline, the subjects without an exam date are listed by name,
 * so a missing date is visible instead of silently left out (`onAddDates`
 * opens the subject manager, where the date is set).
 *
 * Props: { dated: subjects with a `date`, undated: subjects without, onAddDates?,
 *          reviews?: Map<"YYYY-MM-DD", review items>, onReview?() }
 */

import { useEffect, useRef, useState } from 'react';
import { CalendarClock, CalendarOff, CalendarPlus } from 'lucide-react';
import { useTranslation } from '../i18n';
import { localDayStart } from '../lib/dayKeys';
import ReviewDayMarker from './ReviewDayMarker';
import styles from './ExamTimeline.module.css';

const DAY = 86400000;
const VERTICAL_BELOW = 560; // container width under which the timeline becomes an agenda
const PAD = 18;             // room at both ends of the track
const CARD_W = 128;         // an exam card's width
const CARD_H = 58;          // …and height
const LANE_H = 68;          // one lane of cards
const LANE_GAP = 10;        // the least space between two cards of one lane
const TOP_ROW = 30;         // the row "today" is named in
const STEM = 16;            // from the track to the nearest lane
const WEEK_ROW = 24;        // the row of week dates, at the bottom
const TICK_LABEL_MIN = 64;  // the least space between two week dates
const WEEK_LABEL_W = 58;    // a week date needs this much room before the right edge
const REV_ROW = 30;         // the row of spaced-review markers, under the cards
const REV_LABEL_MIN = 92;   // a group this wide shows the marker's "Rév. J" label

/** The urgency of an exam `days` away: it sets the chip's tone and the pin's halo. */
function urgency(days) {
  if (days < 0) return 'past';
  if (days <= 3) return 'now';
  if (days <= 7) return 'soon';
  if (days <= 14) return 'near';
  return 'far';
}

/** Local Monday 00:00 of the week containing `at`. */
function mondayOf(at) {
  const d = new Date(at);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Every Monday from the one on or before `start` to `end`. */
function weekStarts(start, end) {
  const out = [];
  const d = new Date(mondayOf(start));
  while (d.getTime() <= end) {
    out.push(d.getTime());
    d.setDate(d.getDate() + 7);
  }
  return out;
}

/** Local midnight of a "YYYY-MM-DD" day key. */
function keyToMs(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

/**
 * The days with spaced reviews between `from` and `to` (ms), in order; each
 * item is stamped with its day (`dayAt`) so a week's list can show it.
 */
function reviewDaysIn(reviews, from, to) {
  if (!reviews) return [];
  const days = [];
  for (const [key, list] of reviews) {
    const at = keyToMs(key);
    if (at < from || at > to || !list?.length) continue;
    days.push({ at, items: list.map(item => ({ ...item, dayAt: at })) });
  }
  return days.sort((a, b) => a.at - b.at);
}

/**
 * Those days gathered by week, `weeksPer` weeks to a group counted from the
 * Monday `origin`: one marker per group.
 */
function groupReviewDays(days, origin, weeksPer = 1) {
  const groups = [];
  for (const d of days) {
    const index = Math.floor(Math.round((mondayOf(d.at) - origin) / (7 * DAY)) / weeksPer);
    const last = groups[groups.length - 1];
    if (last && last.index === index) {
      last.days.push(d);
      last.items.push(...d.items);
    } else {
      groups.push({ index, days: [d], items: [...d.items] });
    }
  }
  return groups.map(g => ({ ...g, firstAt: g.days[0].at, lastAt: g.days[g.days.length - 1].at }));
}

/**
 * Lanes for the cards: each one takes the first lane — above, below, then
 * further out — whose last card ends before it starts.
 */
function placeCards(items, x, width) {
  const ends = { up: [], down: [] };
  return items.map(it => {
    const cx = x(it.at);
    const left = Math.min(Math.max(cx - CARD_W / 2, 0), width - CARD_W);
    for (let lane = 0; ; lane++) {
      for (const side of ['up', 'down']) {
        const end = ends[side][lane];
        if (end === undefined || end + LANE_GAP <= left) {
          ends[side][lane] = left + CARD_W;
          return { ...it, cx, left, side, lane };
        }
      }
    }
  });
}

export default function ExamTimeline({ dated, undated, onAddDates, reviews = null, onReview = null }) {
  const { t, formatDate } = useTranslation();
  const boxRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [today] = useState(() => localDayStart(Date.now()));

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const items = dated
    .map(s => ({ s, at: localDayStart(s.date) }))
    .sort((a, b) => a.at - b.at)
    .map(it => ({ ...it, days: Math.round((it.at - today) / DAY) }));
  const upcoming = items.filter(it => it.days >= 0);
  const next = upcoming[0];
  const within7 = upcoming.filter(it => it.days <= 7).length;

  const countdown = days => (days < 0
    ? t('exams.timelinePast')
    : days === 0 ? t('exams.countdownToday') : t('exams.countdown', { count: days }));
  const when = days => (days < 0 ? t('exams.timelinePast') : days === 0 ? t('exams.timelineToday') : t('exams.timelineIn', { count: days }));
  const longDate = at => formatDate(at, { weekday: 'long', day: 'numeric', month: 'long' });
  const shortDate = at => formatDate(at, { day: 'numeric', month: 'short' });
  const vertical = width > 0 && width < VERTICAL_BELOW;

  // The span both views cover (the track also starts a little before today),
  // and the spaced reviews inside it, from today on (overdue ones are on today).
  const horizon = items.length ? Math.max(today + 21 * DAY, items[items.length - 1].at + 5 * DAY) : today;
  const reviewDays = items.length ? reviewDaysIn(reviews, today, horizon) : [];
  const reviews7 = reviewDays.filter(d => d.at <= today + 7 * DAY).reduce((n, d) => n + d.items.length, 0);
  // The title of a group's list: its day, or the span of its days.
  const reviewHeading = g => (g.firstAt === g.lastAt ? null
    : t('exams.reviewsSpan', { from: shortDate(g.firstAt), to: shortDate(g.lastAt) }));

  return (
    <div className={styles.root}>
      {items.length > 0 && (
        <div className={styles.summary}>
          {next ? (
            <div className={styles.next} style={{ '--c': next.s.color || 'var(--accent)' }}>
              <span className={styles.kicker}>{t('exams.timelineNext')}</span>
              <span className={styles.nextLine}>
                <span className={styles.nextDot} aria-hidden="true" />
                <strong className={styles.nextName}>{next.s.name}</strong>
                <span className={styles.chip} data-urgency={urgency(next.days)}>{countdown(next.days)}</span>
              </span>
              <span className={styles.nextWhen}>{longDate(next.at)}</span>
            </div>
          ) : (
            <p className={styles.allPast}>{t('exams.timelineAllPast')}</p>
          )}
          <dl className={styles.counts}>
            <div><dd>{upcoming.length}</dd><dt>{t('exams.timelineUpcoming', { count: upcoming.length })}</dt></div>
            <div data-hot={within7 > 0 ? '' : undefined}><dd>{within7}</dd><dt>{t('exams.timelineWithin7', { count: within7 })}</dt></div>
            {reviews7 > 0 && (
              <div data-review=""><dd>{reviews7}</dd><dt>{t('exams.timelineReviews7', { count: reviews7 })}</dt></div>
            )}
          </dl>
        </div>
      )}

      <div ref={boxRef} className={styles.box}>
        {items.length === 0 ? (
          <p className={styles.empty}>
            <CalendarClock size={16} strokeWidth={2} aria-hidden="true" /> {t('exams.timelineEmpty')}
          </p>
        ) : vertical ? (
          <Agenda items={items} today={today} countdown={countdown} when={when} longDate={longDate}
            formatDate={formatDate} weekOf={at => t('exams.weekOf', { date: shortDate(at) })}
            todayLabel={t('exams.timelineToday')} listLabel={t('exams.timelineTitle')}
            reviewGroups={groupReviewDays(reviewDays, mondayOf(today))} reviewHeading={reviewHeading} onReview={onReview}
            reviewsLabel={t('exams.timelineReviewsRow')} />
        ) : width > 0 && (
          <Track items={items} today={today} width={width} horizon={horizon} countdown={countdown} when={when}
            longDate={longDate} shortDate={shortDate}
            todayLabel={t('exams.timelineToday')} listLabel={t('exams.timelineTitle')}
            reviewDays={reviewDays} reviewHeading={reviewHeading} onReview={onReview} />
        )}
      </div>

      {undated.length > 0 && (
        <div className={styles.undated}>
          <span className={styles.undatedTitle}>
            <CalendarOff size={14} strokeWidth={2.2} aria-hidden="true" />
            {t('exams.undatedTitle', { count: undated.length })}
          </span>
          {undated.map(s => (
            <span key={s.id} className={styles.undatedChip}>
              <span className={styles.chipDot} style={{ '--c': s.color || 'var(--accent)' }} aria-hidden="true" />
              {s.name}
            </span>
          ))}
          {onAddDates && (
            <button type="button" onClick={onAddDates} className={styles.addDates}>
              <CalendarPlus size={13} strokeWidth={2.2} aria-hidden="true" /> {t('exams.undatedAdd')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** One exam's card: the countdown chip and the date, then the subject. */
function Card({ it, countdown, cardDate, className, style }) {
  return (
    <span className={`${styles.card} ${className || ''}`} style={style} aria-hidden="true">
      <span className={styles.cardTop}>
        <span className={styles.chip} data-urgency={urgency(it.days)}>{countdown(it.days)}</span>
        <span className={styles.cardDate}>{cardDate(it.at)}</span>
      </span>
      <span className={styles.cardName}>{it.s.name}</span>
    </span>
  );
}

/* ── Wide screens: the horizontal track ───────────────────────────────── */

function Track({ items, today, width, horizon, countdown, when, longDate, shortDate, todayLabel, listLabel, reviewDays, reviewHeading, onReview }) {
  const start = Math.min(today, items[0].at) - 3 * DAY;
  const end = horizon;
  const x = at => PAD + ((at - start) / (end - start)) * (width - 2 * PAD);

  const placed = placeCards(items, x, width);
  const lanesUp = Math.max(1, ...placed.filter(p => p.side === 'up').map(p => p.lane + 1));
  const lanesDown = Math.max(0, ...placed.filter(p => p.side === 'down').map(p => p.lane + 1));
  const lineY = TOP_ROW + lanesUp * LANE_H + STEM - (LANE_H - CARD_H);
  const revY = lineY + STEM + lanesDown * LANE_H + 4;
  const weeksY = revY + (reviewDays.length ? REV_ROW : 0);
  const height = weeksY + WEEK_ROW;

  // A band per week; a date on as many of them as fit.
  const weeks = weekStarts(start, end);
  const pxPerWeek = (7 * DAY / (end - start)) * (width - 2 * PAD);
  const labelEvery = Math.max(1, Math.ceil(TICK_LABEL_MIN / pxPerWeek));

  // One review marker per group of weeks (the same groups as the week dates),
  // in the middle of the group's visible span: never two in one place.
  const groupW = 7 * DAY * labelEvery;
  const reviewMarkers = groupReviewDays(reviewDays, weeks[0], labelEvery).map(g => {
    const from = Math.max(weeks[0] + g.index * groupW, start);
    const to = Math.min(weeks[0] + (g.index + 1) * groupW, end);
    return { ...g, cx: Math.min(Math.max((x(from) + x(to)) / 2, 26), width - 26) };
  });
  const reviewCompact = pxPerWeek * labelEvery < REV_LABEL_MIN;
  const todayX = x(today);
  const chipX = Math.min(Math.max(todayX, 48), width - 48);
  const clampX = v => Math.min(Math.max(v, 0), width);

  return (
    <div role="list" aria-label={listLabel} className={styles.track} style={{ width, height }}>
      {weeks.map((at, i) => {
        const left = clampX(x(at));
        const right = clampX(x(at + 7 * DAY));
        if (right - left < 2) return null;
        return (
          <div key={at} className={styles.week} data-shade={i % 2 ? '' : undefined}
            style={{ left, width: right - left, height }} aria-hidden="true">
            {i % labelEvery === 0 && x(at) >= 0 && width - x(at) >= WEEK_LABEL_W && <span className={styles.weekLabel}>{shortDate(at)}</span>}
          </div>
        );
      })}

      <div className={styles.rail} style={{ top: lineY, left: PAD, width: width - 2 * PAD }} aria-hidden="true">
        <span className={styles.elapsed} style={{ width: Math.max(0, Math.min(todayX, width - PAD) - PAD) }} />
      </div>

      {/* Today: a rule across the whole timeline, named at the top. */}
      <div className={styles.todayRule} style={{ left: todayX, top: TOP_ROW - 6, height: weeksY - TOP_ROW + 6 }} aria-hidden="true" />
      <div className={styles.todayChip} style={{ left: chipX }} aria-hidden="true">{todayLabel}</div>
      <div className={styles.todayDot} style={{ left: todayX, top: lineY }} aria-hidden="true" />

      {/* Spaced reviews: a dot on the rail per day, a marker per group below. */}
      {reviewDays.map(d => (
        <span key={d.at} className={styles.revDot} data-many={d.items.length > 1 ? '' : undefined}
          style={{ left: x(d.at), top: lineY }} aria-hidden="true" />
      ))}
      {reviewMarkers.map(g => (
        <div key={g.index} role="listitem" className={styles.revSlot} style={{ left: g.cx, top: revY + REV_ROW / 2 }}>
          <ReviewDayMarker items={g.items} date={new Date(g.firstAt)} heading={reviewHeading(g)}
            onReview={onReview} compact={reviewCompact} />
        </div>
      ))}

      {placed.map(p => {
        const top = p.side === 'up'
          ? lineY - STEM - CARD_H - p.lane * LANE_H
          : lineY + STEM + p.lane * LANE_H;
        const stemTop = p.side === 'up' ? top + CARD_H : lineY;
        const stemBottom = p.side === 'up' ? lineY : top;
        return (
          <div key={p.s.id} role="listitem" aria-label={`${p.s.name} — ${longDate(p.at)} — ${when(p.days)}`}
            data-urgency={urgency(p.days)} style={{ '--c': p.s.color || 'var(--accent)' }} className={styles.exam}>
            <span className={styles.stem} style={{ left: p.cx, top: stemTop, height: Math.max(0, stemBottom - stemTop) }} aria-hidden="true" />
            <Card it={p} countdown={countdown} cardDate={shortDate} style={{ left: p.left, top, width: CARD_W, height: CARD_H }} />
            <span className={styles.pin} style={{ left: p.cx, top: lineY }} aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
}

/* ── Phones: the agenda ───────────────────────────────────────────────── */

function Agenda({ items, today, countdown, when, longDate, formatDate, weekOf, todayLabel, listLabel,
  reviewGroups, reviewHeading, onReview, reviewsLabel }) {
  // The exams and each week's spaced reviews, in date order (on one day, the
  // exams first).
  const events = [
    ...items.map(it => ({ kind: 'exam', at: it.at, it })),
    ...reviewGroups.map(g => ({ kind: 'reviews', at: g.firstAt, g })),
  ].sort((a, b) => a.at - b.at || (a.kind === 'exam' ? -1 : 1));

  // The rows: today in its place, a heading when the week changes.
  const rows = [];
  let todayPlaced = false;
  let lastWeek = null;
  const placeToday = () => { rows.push({ kind: 'today' }); todayPlaced = true; };
  for (const ev of events) {
    if (!todayPlaced && ev.at >= today) placeToday();
    const week = mondayOf(ev.at);
    if (lastWeek !== null && week !== lastWeek && week !== mondayOf(today)) rows.push({ kind: 'week', at: week });
    rows.push(ev);
    lastWeek = week;
  }
  if (!todayPlaced) placeToday();

  return (
    <ol aria-label={listLabel} className={styles.agenda}>
      {rows.map(row => {
        if (row.kind === 'today') {
          return (
            <li key="today" className={styles.aToday} aria-hidden="true">
              <span className={styles.aTodayDot} />
              <span className={styles.aTodayLabel}>{todayLabel}</span>
            </li>
          );
        }
        if (row.kind === 'week') {
          return <li key={`w${row.at}`} className={styles.aWeek} aria-hidden="true">{weekOf(row.at)}</li>;
        }
        if (row.kind === 'reviews') {
          const { g } = row;
          return (
            <li key={`r${g.firstAt}`} className={styles.aReviews}>
              <span className={styles.aRevPin} aria-hidden="true" />
              <span className={styles.aRevBody}>
                <ReviewDayMarker items={g.items} date={new Date(g.firstAt)} heading={reviewHeading(g)} onReview={onReview} />
                <span className={styles.aRevDays}>
                  <span className={styles.srOnly}>{reviewsLabel} · </span>
                  {g.days.map(d => formatDate(d.at, { weekday: 'short', day: 'numeric' })).join(' · ')}
                </span>
              </span>
            </li>
          );
        }
        const { it } = row;
        return (
          <li key={it.s.id} className={styles.aExam} data-urgency={urgency(it.days)}
            style={{ '--c': it.s.color || 'var(--accent)' }}
            aria-label={`${it.s.name} — ${longDate(it.at)} — ${when(it.days)}`}>
            <span className={styles.aDate} aria-hidden="true">
              <strong>{formatDate(it.at, { day: 'numeric' })}</strong>
              <small>{formatDate(it.at, { month: 'short' })}</small>
            </span>
            <span className={styles.aPin} aria-hidden="true" />
            <span className={styles.aCard} aria-hidden="true">
              <span className={styles.cardName}>{it.s.name}</span>
              <span className={styles.aMeta}>
                <span className={styles.cardDate}>{formatDate(it.at, { weekday: 'long' })}</span>
                <span className={styles.chip} data-urgency={urgency(it.days)}>{countdown(it.days)}</span>
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
