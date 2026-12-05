/**
 * NotebookCardModal — one flashcard made from what the lasso selected.
 * --------------------------------------------------------------------------
 * The question starts with the text of the selected text boxes (if any), the
 * answer is typed; the card goes to a chapter's flashcards
 * (`main.flashcards["<subject>_<chapter>"]`, appended by lib/flashcardStore
 * as `{ q, a, ok: null }`, the shape of a card added by hand). The chapter is
 * the notebook's own when it is linked to one.
 *
 * A picture as the question is not possible yet: flashcards hold text only,
 * and adding pictures to them is a change of the account's data that waits
 * for its own migration. The dialog says so when the selection holds ink or
 * images.
 *
 * Props: { user, notebook, subjects, question, hasDrawing, onClose }
 */

import { useState } from 'react';
import { Layers, Check, Info } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { appendFlashcards } from '../../lib/flashcardStore';
import { chapterCount } from '../../lib/notebookLinks';
import { Button } from '../ui';
import NotebookModal from './NotebookModal';
import { LinkFields } from './NotebookFields';
import { fieldStyle } from './notebookUi';

const MAX_LEN = 600;

export default function NotebookCardModal({ user, notebook, subjects, question, hasDrawing, onClose }) {
  const { t } = useTranslation();
  const [q, setQ] = useState(question || '');
  const [a, setA] = useState('');
  const [dest, setDest] = useState({ subjectId: notebook.subjectId ?? null, chapterIdx: notebook.chapterIdx ?? null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const subject = subjects.find(s => String(s.id) === String(dest.subjectId));
  const ready = subject && dest.chapterIdx != null && dest.chapterIdx < chapterCount(subject) && q.trim() && a.trim();

  async function save() {
    setBusy(true);
    setError('');
    try {
      const n = await appendFlashcards(user.uid, subject.id, dest.chapterIdx, [{ q, a }]);
      if (n) setDone(true); else setError(t('notebooks.cardExists'));
    } catch {
      setError(t('notebooks.aiSaveFailed'));
    }
    setBusy(false);
  }

  const area = { ...fieldStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical', minHeight: 70, lineHeight: 1.45 };
  const label = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: '.72rem', color: 'var(--text-muted)' };

  return (
    <NotebookModal title={t('notebooks.makeFlashcard')} icon={Layers} onClose={onClose}
      actions={done
        ? <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
        : <Button variant="primary" icon={Check} disabled={!ready || busy} onClick={save}>{t('notebooks.cardAdd')}</Button>}>
      {done ? (
        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 10, fontSize: '.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          <Check size={18} color="var(--success)" /> {t('notebooks.cardAdded')}
        </p>
      ) : (
        <>
          <label style={label}>
            {t('notebooks.cardQuestion')}
            <textarea autoFocus value={q} maxLength={MAX_LEN} onChange={e => setQ(e.target.value)} style={area} />
          </label>
          <label style={label}>
            {t('notebooks.cardAnswer')}
            <textarea value={a} maxLength={MAX_LEN} onChange={e => setA(e.target.value)} style={area} />
          </label>
          <LinkFields subjects={subjects} subjectId={dest.subjectId} chapterIdx={dest.chapterIdx} onChange={setDest} />
          {hasDrawing && (
            <p style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '.74rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
              <Info size={15} strokeWidth={2.2} style={{ flexShrink: 0, marginTop: 1 }} /> {t('notebooks.cardImageLater')}
            </p>
          )}
        </>
      )}
      {error && <p role="alert" style={{ margin: 0, fontSize: '.78rem', color: 'var(--danger)' }}>{error}</p>}
    </NotebookModal>
  );
}
