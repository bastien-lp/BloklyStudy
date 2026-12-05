/**
 * JournalVisuals — what makes the journal worth opening.
 * --------------------------------------------------------------------------
 *   - MoodCalendar: the last five weeks, one cell per day, tinted with the
 *     mood the student wrote most that day. A day with notes can be picked to
 *     read only those again.
 *   - DayRecap: today as the planner saw it (blocks ticked off, focus time),
 *     with a button that writes it into the note being drafted, so a note
 *     starts from what actually happened.
 *   - WritingPrompts: short starters ("What got me stuck:", ...) and a full
 *     session-review template, inserted into the draft.
 *   - Flashback: a note written a while ago (about a month, at least a week),
 *     so the student sees how far they have come; another one on demand.
 *
 * Everything here only reads: the journal entries keep their stored shape
 * (see PageJournal), and the moods table is passed in by the page.
 */

import { useState } from 'react';
import {
  CalendarDays, CircleAlert, CircleCheck, Lightbulb, ListChecks, Plus, Quote, Shuffle, Sunrise, Timer, Trophy,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { dayKey } from '../lib/dayKeys';
import { formatDuration } from '../lib/duration';

const WEEKS = 5;
const DAY = 86400000;

/** Local midnight of today, read once per mount (render stays pure). */
const useToday = () => useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })[0];

/** The mood written most on a day; on a tie, the most recent one (entries are newest first). */
function dominantMood(list) {
  const counts = new Map();
  for (const e of list) counts.set(e.mood, (counts.get(e.mood) || 0) + 1);
  let best = null;
  for (const e of list) if (best === null || counts.get(e.mood) > counts.get(best)) best = e.mood;
  return best;
}

// ── Mood calendar ──────────────────────────────────────────────────────────

/**
 * Props: { entries, moods: [{ emoji, Icon, labelKey, color }], selected: dayKey | null,
 *          onSelect(dayKey | null) }
 */
export function MoodCalendar({ entries, moods, selected, onSelect }) {
  const { t, formatDate } = useTranslation();
  const today = useToday();

  // Five weeks, Monday first, the last row holding today.
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - (WEEKS - 1) * 7);
  const byDay = new Map();
  for (const e of entries) {
    const d = e?.dateISO ? new Date(e.dateISO) : null;
    if (!d || Number.isNaN(d.getTime())) continue;
    const k = dayKey(d);
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(e);
  }
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = dayKey(date);
    const list = byDay.get(key) || [];
    return { date, key, list, future: date > today, mood: list.length ? dominantMood(list) : null };
  });
  const written = days.filter(d => d.list.length).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: '.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          <CalendarDays size={16} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
          {t('journal.calendarTitle')}
        </h2>
        <span style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{t('journal.calendarDays', { count: written })}</span>
      </div>

      <div role="group" aria-label={t('journal.calendarTitle')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
        {days.slice(0, 7).map(({ date }) => (
          <span key={`h${date.getDay()}`} aria-hidden="true"
            style={{ textAlign: 'center', fontSize: '.58rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            {formatDate(date, { weekday: 'narrow' })}
          </span>
        ))}
        {days.map(({ date, key, list, future, mood }) => {
          const m = moods.find(x => x.emoji === mood);
          const on = selected === key;
          const isToday = date.getTime() === today.getTime();
          const label = `${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} — ${
            list.length ? `${m ? t(m.labelKey) : mood} · ${t('journal.entriesOnDay', { count: list.length })}` : t('journal.calendarNothing')}`;
          return (
            <button key={key} type="button" disabled={!list.length} aria-pressed={on} aria-label={label} title={label}
              onClick={() => onSelect(on ? null : key)}
              style={{ aspectRatio: '1', minHeight: 30, borderRadius: 9, padding: 0, position: 'relative', fontFamily: 'inherit',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1,
                cursor: list.length ? 'pointer' : 'default', opacity: future ? .35 : 1,
                border: on ? '2px solid var(--accent)' : isToday ? '1.5px dashed var(--accent)' : '1px solid transparent',
                background: m ? `color-mix(in srgb, ${m.color} 34%, var(--bg-card))` : list.length ? 'var(--bg-card-hover)' : 'var(--bg-base)',
                transition: 'transform .12s', transform: on ? 'scale(1.06)' : 'none' }}>
              {m
                ? <m.Icon size={13} strokeWidth={2.4} color={m.color} aria-hidden="true" />
                : <span aria-hidden="true" style={{ fontSize: '.64rem', fontWeight: 600, color: 'var(--text-muted)' }}>{date.getDate()}</span>}
              {m && <span aria-hidden="true" style={{ fontSize: '.52rem', fontWeight: 700, color: 'var(--text-secondary)', lineHeight: 1 }}>{date.getDate()}</span>}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: '.64rem', color: 'var(--text-muted)' }}>
        {moods.map(m => (
          <span key={m.emoji} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 3, background: `color-mix(in srgb, ${m.color} 60%, var(--bg-card))` }} />
            {t(m.labelKey)}
          </span>
        ))}
      </div>
      {written > 0 && <p style={{ margin: 0, fontSize: '.66rem', color: 'var(--text-muted)' }}>{t('journal.calendarHint')}</p>}
    </div>
  );
}

// ── Today, from the planner ────────────────────────────────────────────────

/**
 * Props: { blocks: today's planning blocks, subjects, focusMins, onInsert(text) }
 * Hidden when the planner has nothing for today and no focus was logged.
 */
export function DayRecap({ blocks, subjects, focusMins, onInsert }) {
  const { t, lang } = useTranslation();
  const done = blocks.filter(b => b.status === 'done');
  const left = blocks.length - done.length;
  if (!blocks.length && !focusMins) return null;

  // What was worked on: the subject (and its chapters) or the custom label.
  const names = done.map(b => {
    if (b.type === 'custom') return { id: b.id, name: b.label || t('journal.recapCustom'), color: b.color };
    const s = subjects.find(x => String(x.id) === String(b.subj));
    const chapters = (b.chapters || []).map(i => s?.chapters?.[i]?.name).filter(Boolean);
    return { id: b.id, name: `${s?.name || '?'}${chapters.length ? ` (${chapters.join(', ')})` : ''}`, color: s?.color };
  });
  const focus = focusMins ? t('journal.recapFocus', { time: formatDuration(focusMins / 60, lang) }) : '';

  function insert() {
    const parts = [names.map(n => n.name).join(', '), focus].filter(Boolean).join(' · ');
    onInsert(t('journal.recapLine', { parts }));
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 12,
      background: 'color-mix(in srgb, var(--accent) 7%, transparent)' }}>
      <div style={{ flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: '.66rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
          {t('journal.recapTitle')}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '.74rem', color: 'var(--text-secondary)' }}>
          {done.length > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: 'var(--text-primary)' }}>
              <CircleCheck size={13} strokeWidth={2.4} color="var(--success)" aria-hidden="true" />
              {t('journal.recapDone', { count: done.length })}
            </span>
          ) : <span>{t('journal.recapNothing')}</span>}
          {left > 0 && <span style={{ color: 'var(--text-muted)' }}>· {t('journal.recapLeft', { count: left })}</span>}
          {focus && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              · <Timer size={12} strokeWidth={2.4} aria-hidden="true" /> {focus}
            </span>
          )}
        </div>
        {names.length > 0 && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {names.map(n => (
              <span key={n.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.66rem', fontWeight: 600,
                color: 'var(--text-secondary)', padding: '2px 8px', borderRadius: 99, background: 'var(--bg-card)', maxWidth: '100%',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: n.color || 'var(--accent)' }} />
                {n.name}
              </span>
            ))}
          </div>
        )}
      </div>
      {(names.length > 0 || focus) && (
        <button type="button" onClick={insert}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 99, border: 'none', cursor: 'pointer',
            background: 'var(--bg-card)', color: 'var(--accent)', fontSize: '.72rem', fontWeight: 700, fontFamily: 'inherit' }}>
          <Plus size={13} strokeWidth={2.6} aria-hidden="true" /> {t('journal.recapInsert')}
        </button>
      )}
    </div>
  );
}

// ── Writing prompts ────────────────────────────────────────────────────────

const PROMPTS = [
  { key: 'journal.promptUnderstood', Icon: Lightbulb,   color: '#D9A227' },
  { key: 'journal.promptStuck',      Icon: CircleAlert, color: '#D9534F' },
  { key: 'journal.promptWin',        Icon: Trophy,      color: '#3E9B5F' },
  { key: 'journal.promptTomorrow',   Icon: Sunrise,     color: '#4A90D9' },
];

/** Props: { onInsert(text) } — inserts one starter, or all of them as a template. */
export function WritingPrompts({ onInsert }) {
  const { t } = useTranslation();
  const chip = { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 99, cursor: 'pointer',
    border: '1px dashed var(--border-strong)', background: 'transparent', color: 'var(--text-secondary)',
    fontSize: '.7rem', fontWeight: 600, fontFamily: 'inherit' };
  return (
    <div role="group" aria-label={t('journal.promptsTitle')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <span style={{ fontSize: '.66rem', fontWeight: 700, color: 'var(--text-muted)' }}>{t('journal.promptsTitle')}</span>
      {PROMPTS.map(p => (
        <button key={p.key} type="button" onClick={() => onInsert(`${t(p.key)} `)} style={chip}>
          <p.Icon size={12} strokeWidth={2.4} color={p.color} aria-hidden="true" /> {t(p.key)}
        </button>
      ))}
      <button type="button" onClick={() => onInsert(PROMPTS.map(p => `${t(p.key)} `).join('\n'))}
        style={{ ...chip, borderStyle: 'solid', borderColor: 'transparent', background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
        <ListChecks size={12} strokeWidth={2.4} aria-hidden="true" /> {t('journal.templateSession')}
      </button>
    </div>
  );
}

// ── Flashback ──────────────────────────────────────────────────────────────

const FLASHBACK_MIN_DAYS = 7;
const FLASHBACK_TARGET_DAYS = 30;
const FLASHBACK_LENGTH = 260;

/** Props: { entries, moods } */
export function Flashback({ entries, moods }) {
  const { t } = useTranslation();
  const today = useToday();
  const [turn, setTurn] = useState(0);

  // Notes at least a week old, the ones closest to a month ago first.
  const old = entries
    .map(e => ({ e, age: e?.dateISO ? Math.floor((today - new Date(new Date(e.dateISO).setHours(0, 0, 0, 0))) / DAY) : -1 }))
    .filter(x => x.age >= FLASHBACK_MIN_DAYS && typeof x.e.text === 'string' && x.e.text.trim())
    .sort((a, b) => Math.abs(a.age - FLASHBACK_TARGET_DAYS) - Math.abs(b.age - FLASHBACK_TARGET_DAYS));
  const pick = old.length ? old[turn % old.length] : null;
  const m = pick && moods.find(x => x.emoji === pick.e.mood);
  const text = pick ? pick.e.text.trim() : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Quote size={16} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
        <h2 style={{ margin: 0, fontSize: '.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>{t('journal.flashbackTitle')}</h2>
        {old.length > 1 && (
          <button type="button" onClick={() => setTurn(n => n + 1)}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 10px', borderRadius: 99,
              border: 'none', cursor: 'pointer', background: 'var(--bg-card-hover)', color: 'var(--text-secondary)',
              fontSize: '.68rem', fontWeight: 600, fontFamily: 'inherit' }}>
            <Shuffle size={12} strokeWidth={2.4} aria-hidden="true" /> {t('journal.flashbackNext')}
          </button>
        )}
      </div>
      {pick ? (
        <figure style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <figcaption style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: '.7rem', color: 'var(--text-muted)' }}>
            {m && <m.Icon size={14} strokeWidth={2.4} color={m.color} aria-hidden="true" />}
            {t('journal.flashbackAgo', { count: pick.age })}
            {pick.e.subj && (
              <span style={{ fontWeight: 700, color: pick.e.color || 'var(--accent)' }}>{pick.e.subj}</span>
            )}
          </figcaption>
          <blockquote style={{ margin: 0, padding: '2px 0 2px 12px', borderLeft: '3px solid color-mix(in srgb, var(--accent) 45%, transparent)',
            fontSize: '.82rem', lineHeight: 1.6, color: 'var(--text-secondary)', fontStyle: 'italic', whiteSpace: 'pre-wrap' }}>
            {text.length > FLASHBACK_LENGTH ? `${text.slice(0, FLASHBACK_LENGTH)}…` : text}
          </blockquote>
        </figure>
      ) : (
        <p style={{ margin: 0, fontSize: '.74rem', lineHeight: 1.55, color: 'var(--text-muted)' }}>{t('journal.flashbackEmpty')}</p>
      )}
    </div>
  );
}
