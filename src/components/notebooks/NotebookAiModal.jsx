/**
 * NotebookAiModal — flashcards or multiple-choice questions made by the AI
 * from what was typed in a notebook.
 * --------------------------------------------------------------------------
 * The source is the text of the page in view or of the whole notebook: its
 * text boxes, page titles and pinned notes (handwriting is not read). The AI
 * runs on the worker (lib/aiFlashcards, lib/aiQuiz) and shares the daily
 * quota of every AI generation (AiQuotaNote). The student reviews the result
 * (removes what is not right), then it goes to a chapter:
 *   - flashcards: appended to `main.flashcards["<subject>_<chapter>"]`
 *     through lib/flashcardStore (the Flashcards page's own shape);
 *   - QCM: added to that chapter's set in `data/mcq` (lib/mcq), the items
 *     already there kept.
 * The chapter is the notebook's own when it is linked to one.
 *
 * Props: { user, notebook, contents, pageIndex, subjects, mode: 'cards' | 'quiz', onClose }
 */

import { useMemo, useState } from 'react';
import { Sparkles, Check, X, Loader2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { generateAiFlashcards, AI_MIN_TEXT_CHARS, AI_MAX_TEXT_CHARS, AI_CARD_COUNTS } from '../../lib/aiFlashcards';
import { generateAiQuiz } from '../../lib/aiQuiz';
import { appendFlashcards } from '../../lib/flashcardStore';
import { loadMcqSets, saveMcqSet } from '../../lib/mcq';
import { chapterCount } from '../../lib/notebookLinks';
import { typedText } from '../../lib/notebookItems';
import { Button } from '../ui';
import AiQuotaNote from '../AiQuotaNote';
import NotebookModal from './NotebookModal';
import { LinkFields } from './NotebookFields';
import { fieldStyle, smallHeading } from './notebookUi';

const AI_ERROR_KEYS = {
  daily_limit: 'flashcards.aiErrorLimit',
  text_too_short: 'flashcards.aiErrorShort',
  text_too_long: 'flashcards.aiErrorLong',
  ai_busy: 'flashcards.aiErrorBusy',
  network: 'flashcards.aiErrorNetwork',
};


export default function NotebookAiModal({ user, notebook, contents, pageIndex, subjects, mode, onClose }) {
  const { t, lang } = useTranslation();
  const [scope, setScope] = useState('page');
  const [count, setCount] = useState(AI_CARD_COUNTS[1]);
  const [dest, setDest] = useState({ subjectId: notebook.subjectId ?? null, chapterIdx: notebook.chapterIdx ?? null });
  const [items, setItems] = useState(null);       // generated cards / questions, being reviewed
  const [remaining, setRemaining] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState(null);

  const quiz = mode === 'quiz';
  const page = notebook.pages[Math.min(pageIndex, notebook.pages.length - 1)];
  const source = useMemo(() => typedText(scope === 'page' ? [page] : notebook.pages, contents), [scope, page, notebook.pages, contents]);
  const text = source.slice(0, AI_MAX_TEXT_CHARS);
  const tooShort = text.length < AI_MIN_TEXT_CHARS;
  const subject = subjects.find(s => String(s.id) === String(dest.subjectId));
  const ready = subject && dest.chapterIdx != null && dest.chapterIdx < chapterCount(subject);

  async function generate() {
    setBusy(true);
    setError('');
    try {
      const res = quiz ? await generateAiQuiz(user, { text, count }, lang) : await generateAiFlashcards(user, { text, count, lang });
      setItems(quiz ? res.items : res.cards);
      setRemaining(res.remaining);
    } catch (e) {
      setError(t(AI_ERROR_KEYS[e.code] || 'flashcards.aiErrorGeneric'));
    }
    setBusy(false);
  }

  async function save() {
    if (!ready) { setError(t('notebooks.aiPickChapter')); return; }
    setBusy(true);
    setError('');
    try {
      if (quiz) {
        const key = `${subject.id}_${dest.chapterIdx}`;
        const existing = (await loadMcqSets(user.uid))[key] || [];
        await saveMcqSet(user.uid, key, [...existing, ...items]);
        setAdded(items.length);
      } else {
        setAdded(await appendFlashcards(user.uid, subject.id, dest.chapterIdx, items));
      }
    } catch {
      setError(t('notebooks.aiSaveFailed'));
    }
    setBusy(false);
  }

  const title = quiz ? t('notebooks.aiQuizTitle') : t('notebooks.aiCardsTitle');
  const actions = added !== null ? (
    <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
  ) : items ? (
    <>
      <Button variant="ghost" onClick={() => setItems(null)}>{t('notebooks.aiAgain')}</Button>
      <Button variant="primary" icon={Check} disabled={busy || !items.length} onClick={save}>
        {quiz ? t('notebooks.aiAddQuiz', { count: items.length }) : t('notebooks.aiAddCards', { count: items.length })}
      </Button>
    </>
  ) : (
    <Button variant="primary" icon={busy ? Loader2 : Sparkles} disabled={busy || tooShort} onClick={generate}>
      {busy ? t('notebooks.aiWorking') : t('notebooks.aiGenerate')}
    </Button>
  );

  return (
    <NotebookModal title={title} icon={Sparkles} onClose={onClose} actions={actions} width={560}>
      {added !== null ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '12px 0', textAlign: 'center' }}>
          <span style={{ width: 44, height: 44, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            background: 'var(--accent-subtle)', color: 'var(--success)' }}>
            <Check size={22} />
          </span>
          <strong style={{ fontSize: '.92rem', color: 'var(--text-primary)' }}>
            {quiz ? t('notebooks.aiQuizAdded', { count: added }) : t('notebooks.aiCardsAdded', { count: added })}
          </strong>
          <span style={{ fontSize: '.76rem', color: 'var(--text-muted)' }}>{t('notebooks.aiWhere')}</span>
        </div>
      ) : items ? (
        <>
          <span style={smallHeading}>{t('notebooks.aiReview')}</span>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((it, i) => (
              <li key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'var(--bg-card-hover)' }}>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, fontSize: '.8rem', lineHeight: 1.45 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{it.q}</strong>
                  <span style={{ color: 'var(--success)' }}>{it.a}</span>
                  {quiz && it.wrong?.length > 0 && <span style={{ color: 'var(--text-muted)' }}>{it.wrong.join(' · ')}</span>}
                </span>
                <button onClick={() => setItems(list => list.filter((_, j) => j !== i))} aria-label={t('notebooks.aiRemove')} title={t('notebooks.aiRemove')}
                  style={{ width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--text-muted)',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <X size={15} strokeWidth={2.2} />
                </button>
              </li>
            ))}
          </ol>
          <LinkFields subjects={subjects} subjectId={dest.subjectId} chapterIdx={dest.chapterIdx} onChange={setDest} />
        </>
      ) : (
        <>
          <div role="radiogroup" aria-label={t('notebooks.aiSource')} style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
            {[['page', t('notebooks.aiSourcePage', { page: pageIndex + 1 })], ['notebook', t('notebooks.aiSourceNotebook')]].map(([id, label]) => (
              <button key={id} role="radio" aria-checked={scope === id} onClick={() => setScope(id)}
                style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: '.78rem',
                  fontWeight: 700, background: scope === id ? 'var(--bg-modal)' : 'transparent', color: scope === id ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                {label}
              </button>
            ))}
          </div>
          <p style={{ margin: 0, fontSize: '.76rem', lineHeight: 1.5, color: tooShort ? 'var(--warning)' : 'var(--text-muted)' }}>
            {tooShort ? t('notebooks.aiTooShort', { count: AI_MIN_TEXT_CHARS }) : t('notebooks.aiChars', { count: text.length })}
            {' '}{t('notebooks.aiTypedOnly')}
          </p>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '.78rem', color: 'var(--text-secondary)' }}>
            {quiz ? t('notebooks.aiQuizCount') : t('notebooks.aiCardsCount')}
            <select value={count} onChange={e => setCount(Number(e.target.value))} style={fieldStyle}>
              {AI_CARD_COUNTS.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <LinkFields subjects={subjects} subjectId={dest.subjectId} chapterIdx={dest.chapterIdx} onChange={setDest} />
          <AiQuotaNote user={user} remaining={remaining} />
        </>
      )}
      {error && <p role="alert" style={{ margin: 0, fontSize: '.78rem', color: 'var(--danger)' }}>{error}</p>}
    </NotebookModal>
  );
}
