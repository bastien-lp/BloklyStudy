/**
 * NotebookNotePopover — reading and writing a note pinned on a page.
 * --------------------------------------------------------------------------
 * Opens beside the pin (`pos`: its place in the editor's page area, kept up
 * to date by the editor while the pages scroll). The note's kind (question or
 * comment), its text, and for a question whether it is answered. Changes are
 * handed back once, when it closes (`onDone({ text, kind, done })`): with OK,
 * Escape, or a press outside it — except on the pages themselves, where the
 * editor closes it through `closeRef` (so that press does not also write).
 *
 * Props: { note, pos: { x, y, above }, onDone(values), onDelete(), closeRef }
 */

import { useEffect, useRef, useState } from 'react';
import { HelpCircle, MessageSquare, Trash2, Check } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { NOTE_COLORS } from '../../lib/notebookObjects';
import { fieldStyle, NOTE_POPOVER_W } from './notebookUi';

export default function NotebookNotePopover({ note, pos, onDone, onDelete, closeRef }) {
  const { t, formatDate } = useTranslation();
  const [text, setText] = useState(note.text || '');
  const [kind, setKind] = useState(note.kind || 'question');
  const [done, setDone] = useState(Boolean(note.done));
  const boxRef = useRef(null);
  const closed = useRef(false);
  // The latest values and callback, for the listeners set once below.
  const latest = useRef({ values: { text, kind, done }, onDone });
  useEffect(() => { latest.current = { values: { text, kind, done }, onDone }; });
  const finish = () => {
    if (closed.current) return;
    closed.current = true;
    latest.current.onDone(latest.current.values);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
    if (closeRef) closeRef.current = finish;
  });
  useEffect(() => () => { if (closeRef) closeRef.current = null; }, [closeRef]);

  useEffect(() => {
    const onDown = e => {
      if (boxRef.current?.contains(e.target) || e.target.closest?.('[data-notebook-scroll]')) return;
      finishRef.current();
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); finishRef.current(); } };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true); };
  }, []);

  const color = kind === 'question' ? NOTE_COLORS.question : NOTE_COLORS.comment;
  const seg = on => ({ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '7px 8px', borderRadius: 9,
    border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '.74rem', fontWeight: 700,
    background: on ? 'var(--bg-modal)' : 'transparent', color: on ? 'var(--text-primary)' : 'var(--text-muted)' });

  return (
    <div ref={boxRef} role="dialog" aria-label={kind === 'question' ? t('notebooks.noteQuestion') : t('notebooks.noteComment')}
      style={{ position: 'absolute', left: pos.x, top: pos.y, transform: pos.above ? 'translateY(-100%)' : 'none', zIndex: 9,
        width: NOTE_POPOVER_W, maxWidth: 'calc(100% - 16px)', display: 'flex', flexDirection: 'column', gap: 10, padding: 12,
        borderRadius: 16, background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderTop: `3px solid ${color}`,
        boxShadow: '0 18px 40px -14px rgba(0,0,0,.55)', fontFamily: 'var(--font-family)' }}>
      <div role="radiogroup" aria-label={t('notebooks.noteKind')} style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 11, background: 'var(--bg-card-hover)' }}>
        <button role="radio" aria-checked={kind === 'question'} onClick={() => setKind('question')} style={seg(kind === 'question')}>
          <HelpCircle size={14} strokeWidth={2.2} color={NOTE_COLORS.question} /> {t('notebooks.noteQuestion')}
        </button>
        <button role="radio" aria-checked={kind === 'comment'} onClick={() => setKind('comment')} style={seg(kind === 'comment')}>
          <MessageSquare size={14} strokeWidth={2.2} color={NOTE_COLORS.comment} /> {t('notebooks.noteComment')}
        </button>
      </div>
      <textarea autoFocus value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={1000}
        placeholder={kind === 'question' ? t('notebooks.noteQuestionPlaceholder') : t('notebooks.noteCommentPlaceholder')}
        style={{ ...fieldStyle, resize: 'vertical', lineHeight: 1.45, minHeight: 84 }} />
      {kind === 'question' && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.78rem', fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer' }}>
          <input type="checkbox" checked={done} onChange={e => setDone(e.target.checked)} style={{ accentColor: 'var(--accent)', width: 16, height: 16 }} />
          {t('notebooks.noteAnswered')}
        </label>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1, fontSize: '.68rem', color: 'var(--text-muted)' }}>
          {note.at ? formatDate(note.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
        </span>
        <button onClick={() => { closed.current = true; onDelete(); }} aria-label={t('notebooks.noteDelete')} title={t('notebooks.noteDelete')}
          style={{ width: 32, height: 32, borderRadius: 9, border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--danger)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <Trash2 size={16} strokeWidth={2} />
        </button>
        <button onClick={() => { closed.current = true; onDone({ text, kind, done }); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 10, border: 'none', cursor: 'pointer',
            background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.76rem', fontWeight: 700, fontFamily: 'inherit' }}>
          <Check size={14} strokeWidth={2.6} /> {t('notebooks.noteOk')}
        </button>
      </div>
    </div>
  );
}
