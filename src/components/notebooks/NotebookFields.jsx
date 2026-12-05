/**
 * NotebookFields — the fields describing a notebook.
 * --------------------------------------------------------------------------
 * Shared by the "new notebook" form and the notebook's properties
 * (NotebookPropertiesModal):
 *   - LinkFields   the subject and chapter it is linked to (lib/notebookLinks);
 *   - TagsField    its tags (typed, or picked among the tags already used);
 *   - CoverFields  its cover: a colour (the linked subject's first, then the
 *                  cover colours) and a motif, each motif unlocked at a level
 *                  (lib/notebookCovers) — a locked one says which.
 * Controlled components: they show values and report changes.
 */

import { useState } from 'react';
import { Lock, X, Plus, Ban } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { COVER_COLORS } from '../../lib/notebookPaper';
import { COVER_MOTIFS, motifUnlocked } from '../../lib/notebookCovers';
import { chapterCount, chapterName } from '../../lib/notebookLinks';
import NotebookCover from './NotebookCover';
import { fieldStyle } from './notebookUi';

const TAG_MAX_LEN = 24;
const TAGS_MAX = 8;

const label = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: '.72rem', color: 'var(--text-muted)', minWidth: 0 };

/** Subject and chapter selects; `onChange({ subjectId, chapterIdx })` (null: none). */
export function LinkFields({ subjects, subjectId, chapterIdx, onChange }) {
  const { t } = useTranslation();
  const subject = subjects.find(s => String(s.id) === String(subjectId)) || null;
  const chapters = chapterCount(subject);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
      <label style={label}>
        {t('notebooks.subject')}
        <select value={subject ? String(subject.id) : ''} style={fieldStyle}
          onChange={e => onChange({ subjectId: e.target.value || null, chapterIdx: null })}>
          <option value="">{t('notebooks.noSubject')}</option>
          {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
        </select>
      </label>
      <label style={{ ...label, opacity: subject && chapters ? 1 : 0.5 }}>
        {t('notebooks.chapter')}
        <select value={chapterIdx == null ? '' : String(chapterIdx)} disabled={!subject || !chapters} style={fieldStyle}
          onChange={e => onChange({ subjectId: subject ? String(subject.id) : null, chapterIdx: e.target.value === '' ? null : Number(e.target.value) })}>
          <option value="">{t('notebooks.wholeSubject')}</option>
          {Array.from({ length: chapters }, (_, i) => (
            <option key={i} value={String(i)}>{chapterName(subject, i, n => t('notebooks.chapterN', { count: n }))}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

/** Cleans a typed tag: trimmed, single spaces, at most TAG_MAX_LEN characters. */
const cleanTag = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, TAG_MAX_LEN);

/** A tag as a small pill (optionally removable). */
export function TagPill({ tag, onRemove, onClick, active = false }) {
  const { t } = useTranslation();
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag onClick={onClick} aria-pressed={onClick ? active : undefined}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: onRemove ? '3px 4px 3px 10px' : '3px 10px',
        borderRadius: 999, border: 'none', fontSize: '.72rem', fontWeight: 600, fontFamily: 'inherit', maxWidth: 160,
        cursor: onClick ? 'pointer' : 'default', whiteSpace: 'nowrap',
        background: active ? 'var(--accent)' : 'var(--accent-subtle)', color: active ? 'var(--bg-base)' : 'var(--accent)' }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>#{tag}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={t('notebooks.removeTag', { tag })}
          style={{ width: 18, height: 18, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0, background: 'transparent',
            color: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={12} strokeWidth={2.6} />
        </button>
      )}
    </Tag>
  );
}

/** The tags: pills, a field to add one (Enter or comma), and the tags already used elsewhere. */
export function TagsField({ tags, onChange, suggestions = [] }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const has = tag => tags.some(x => x.toLowerCase() === tag.toLowerCase());
  const add = raw => {
    const tag = cleanTag(raw);
    if (tag && !has(tag) && tags.length < TAGS_MAX) onChange([...tags, tag]);
    setDraft('');
  };
  const offered = suggestions.filter(s => !has(s)).slice(0, 8);
  return (
    <div style={label}>
      {t('notebooks.tags')}
      <div style={{ ...fieldStyle, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 8px' }}>
        {tags.map(tag => <TagPill key={tag} tag={tag} onRemove={() => onChange(tags.filter(x => x !== tag))} />)}
        {tags.length < TAGS_MAX && (
          <input value={draft} onChange={e => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); add(draft); }
              if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1));
            }}
            onBlur={() => draft && add(draft)}
            placeholder={tags.length ? '' : t('notebooks.tagsPlaceholder')} aria-label={t('notebooks.addTag')}
            style={{ flex: 1, minWidth: 90, border: 'none', outline: 'none', background: 'transparent', color: 'var(--text-primary)',
              fontSize: '.82rem', fontFamily: 'inherit', padding: '3px 2px' }} />
        )}
      </div>
      {offered.length > 0 && tags.length < TAGS_MAX && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {offered.map(s => (
            <button key={s} type="button" onClick={() => add(s)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 9px', borderRadius: 999, cursor: 'pointer',
                border: '1px dashed var(--border-strong)', background: 'transparent', color: 'var(--text-secondary)',
                fontSize: '.7rem', fontWeight: 600, fontFamily: 'inherit' }}>
              <Plus size={11} strokeWidth={2.6} /> {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A small cover, for the pickers. */
function MiniCover({ color, motif, title, width = 44 }) {
  return (
    <span style={{ position: 'relative', display: 'block', width, aspectRatio: '1 / 1.414', borderRadius: 4, overflow: 'hidden',
      boxShadow: '0 3px 10px -5px rgba(0,0,0,.5)' }}>
      <NotebookCover color={color} motif={motif} title={title} />
    </span>
  );
}

/**
 * Cover colour and motif; `onChange({ color, motif })`. `subjectColor` (the
 * linked subject's) comes first; `level` decides which motifs are open.
 */
export function CoverFields({ color, motif, level, title = '', subjectColor, onChange }) {
  const { t } = useTranslation();
  const colors = subjectColor && !COVER_COLORS.includes(subjectColor) ? [subjectColor, ...COVER_COLORS] : COVER_COLORS;
  const ring = on => (on ? '0 0 0 2px var(--bg-base), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.2)');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div role="radiogroup" aria-label={t('notebooks.coverColor')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {colors.map(c => (
          <button key={c} type="button" role="radio" aria-checked={color === c}
            aria-label={c === subjectColor ? t('notebooks.subjectColor') : c} title={c === subjectColor ? t('notebooks.subjectColor') : undefined}
            onClick={() => onChange({ color: c, motif })}
            style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', cursor: 'pointer', background: c, boxShadow: ring(color === c),
              outline: c === subjectColor ? '2px dashed color-mix(in srgb, var(--text-secondary) 50%, transparent)' : 'none', outlineOffset: 3 }} />
        ))}
      </div>
      <div role="radiogroup" aria-label={t('notebooks.coverMotif')} style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {[{ id: null, level: 1 }, ...COVER_MOTIFS].map(m => {
          const open = motifUnlocked(m.id, level);
          const on = (motif || null) === m.id;
          const name = m.id ? t(`notebooks.motif_${m.id}`) : t('notebooks.motifNone');
          return (
            <button key={m.id || 'none'} type="button" role="radio" aria-checked={on} disabled={!open}
              title={open ? name : t('notebooks.motifLocked', { name, level: m.level })}
              onClick={() => onChange({ color, motif: m.id })}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: 6, borderRadius: 12, border: 'none',
                cursor: open ? 'pointer' : 'not-allowed', background: on ? 'var(--accent-subtle)' : 'transparent',
                color: on ? 'var(--accent)' : 'var(--text-secondary)', fontSize: '.66rem', fontWeight: 600, fontFamily: 'inherit' }}>
              <span style={{ position: 'relative' }}>
                {m.id ? <MiniCover color={color} motif={m.id} title={title} /> : (
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 44, aspectRatio: '1 / 1.414' }}>
                    <MiniCover color={color} title={title} />
                    <Ban size={16} strokeWidth={2.4} color="#fff" style={{ position: 'absolute' }} />
                  </span>
                )}
                {!open && (
                  <span style={{ position: 'absolute', inset: 0, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(20,22,26,.55)', color: '#fff' }}>
                    <Lock size={15} strokeWidth={2.4} />
                  </span>
                )}
              </span>
              {open ? name : t('notebooks.levelShort', { level: m.level })}
            </button>
          );
        })}
      </div>
    </div>
  );
}
