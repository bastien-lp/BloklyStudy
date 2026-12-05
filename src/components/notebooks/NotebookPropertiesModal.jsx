/**
 * NotebookPropertiesModal — what a notebook is about, and how it looks.
 * --------------------------------------------------------------------------
 * Title, the subject and chapter it is linked to, its tags and its cover
 * (colour and motif). Linking it to a subject offers that subject's colour
 * for the cover. A new colour or motif applies to the notebook's cover pages
 * and to the ones added later. Saved locally (lib/notebookStore); nothing is
 * written to the subject.
 *
 * Props: { notebook, subjects, level, tagSuggestions, onSave(notebook), onClose }
 */

import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { Button } from '../ui';
import { COVER_COLORS } from '../../lib/notebookPaper';
import { subjectOf } from '../../lib/notebookLinks';
import { motifUnlocked } from '../../lib/notebookCovers';
import { LinkFields, TagsField, CoverFields } from './NotebookFields';
import { fieldStyle, smallHeading } from './notebookUi';
import NotebookModal from './NotebookModal';

/** The notebook with the form's values applied (cover pages included). */
function applyForm(nb, form) {
  const next = { ...nb, title: form.title.trim() || nb.title, tags: form.tags, color: form.color };
  if (form.subjectId != null) { next.subjectId = form.subjectId; } else delete next.subjectId;
  if (form.subjectId != null && form.chapterIdx != null) next.chapterIdx = form.chapterIdx; else delete next.chapterIdx;
  if (form.motif) next.coverMotif = form.motif; else delete next.coverMotif;
  if (!next.tags.length) delete next.tags;
  next.pages = nb.pages.map(p => (p.cover ? { ...p, cover: { color: form.color, ...(form.motif ? { motif: form.motif } : null) } } : p));
  return next;
}

export default function NotebookPropertiesModal({ notebook, subjects, level, tagSuggestions, onSave, onClose }) {
  const { t } = useTranslation();
  const firstCover = notebook.pages.find(p => p.cover)?.cover;
  const [form, setForm] = useState({
    title: notebook.title,
    subjectId: notebook.subjectId ?? null,
    chapterIdx: notebook.chapterIdx ?? null,
    tags: notebook.tags || [],
    color: firstCover?.color || notebook.color || COVER_COLORS[0],
    motif: (firstCover ? firstCover.motif : notebook.coverMotif) || null,
  });
  const subject = subjectOf(subjects, { subjectId: form.subjectId });
  const set = patch => setForm(f => ({ ...f, ...patch }));

  function link(patch) {
    // A newly linked subject lends its colour to the cover.
    const fresh = patch.subjectId != null && String(patch.subjectId) !== String(form.subjectId ?? '');
    const s = fresh && subjects.find(x => String(x.id) === String(patch.subjectId));
    set({ ...patch, ...(s?.color ? { color: s.color } : null) });
  }

  return (
    <NotebookModal title={t('notebooks.properties')} icon={Settings2} onClose={onClose}
      actions={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={() => onSave(applyForm(notebook, { ...form, motif: motifUnlocked(form.motif, level) ? form.motif : null }))}>
            {t('common.save')}
          </Button>
        </>
      )}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '.72rem', color: 'var(--text-muted)' }}>
        {t('notebooks.titleLabel')}
        <input value={form.title} onChange={e => set({ title: e.target.value })} style={fieldStyle} />
      </label>
      <LinkFields subjects={subjects} subjectId={form.subjectId} chapterIdx={form.chapterIdx} onChange={link} />
      <TagsField tags={form.tags} onChange={tags => set({ tags })} suggestions={tagSuggestions} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span style={smallHeading}>{t('notebooks.cover')}</span>
        <CoverFields color={form.color} motif={form.motif} level={level} title={form.title} subjectColor={subject?.color}
          onChange={({ color, motif }) => set({ color, motif })} />
      </div>
    </NotebookModal>
  );
}
