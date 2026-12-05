/**
 * NotebookShareFlow — a notebook page, the whole notebook or a captured zone
 * sent out of the notebook through the documents of Blokly.
 * --------------------------------------------------------------------------
 * Notebooks live on this device; groups and the public library see
 * documents. So the file is made first (`makeFile`: a PNG of the page or of
 * the zone, the notebook as a PDF), added to the user's documents
 * (lib/docs.uploadDocument, filed under the notebook's subject and chapter),
 * then handed to the documents' own dialogs:
 *   - 'page' and 'help': ShareDocModal — pick the groups; the file appears in
 *     their documents and in their chat ("help": a zone the user has a
 *     question about, for the group to answer);
 *   - 'publish': PublishModal — the public library, with its ratings and
 *     moderation, as for any synthesis.
 * The file stays in the user's documents afterwards, like any upload.
 *
 * Props: { user, profile, subjects, notebook, kind: 'page' | 'help' | 'publish', makeFile() → Promise<File>, onClose }
 */

import { useEffect, useState } from 'react';
import { Upload, AlertTriangle } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { uploadDocument } from '../../lib/docs';
import { Button } from '../ui';
import ShareDocModal from '../docs/ShareDocModal';
import PublishModal from '../docs/PublishModal';
import { docErrorKey } from '../docs/docErrors';
import NotebookModal from './NotebookModal';

export default function NotebookShareFlow({ user, profile, subjects, notebook, kind, makeFile, onClose }) {
  const { t } = useTranslation();
  const [step, setStep] = useState({ busy: true, progress: 0 }); // { busy, progress } | { doc } | { error }
  const pseudo = profile?.pseudo || user.displayName || user.email?.split('@')[0] || '';

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const file = await makeFile();
        const dest = { subjectId: notebook.subjectId ?? undefined, chapterIdx: notebook.chapterIdx ?? undefined };
        const { doc } = await uploadDocument(user, file, dest, p => { if (live) setStep({ busy: true, progress: p }); });
        if (live) setStep({ doc });
      } catch (e) {
        if (live) setStep({ error: t(docErrorKey(e?.code)) });
      }
    })();
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the flow opens

  if (step.doc && kind === 'publish') {
    return <PublishModal user={user} doc={step.doc} subjects={subjects} profile={profile} pseudo={pseudo} onClose={onClose} onChange={() => {}} />;
  }
  if (step.doc) return <ShareDocModal user={user} doc={step.doc} pseudo={pseudo} onClose={onClose} onChange={() => {}} />;

  const title = kind === 'publish' ? t('notebooks.publishTitle') : kind === 'help' ? t('notebooks.helpTitle') : t('notebooks.sharePageTitle');
  return (
    <NotebookModal title={title} icon={step.error ? AlertTriangle : Upload} onClose={onClose}
      actions={step.error ? <Button variant="primary" onClick={onClose}>{t('common.close')}</Button> : null}>
      {step.error ? (
        <p role="alert" style={{ margin: 0, fontSize: '.82rem', color: 'var(--danger)', lineHeight: 1.5 }}>{step.error}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: '.82rem', color: 'var(--text-secondary)' }}>{t('notebooks.shareUploading')}</span>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(step.progress * 100)}
            style={{ height: 6, borderRadius: 999, background: 'var(--bg-card-hover)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.max(6, step.progress * 100)}%`, height: '100%', background: 'var(--accent)', transition: 'width .2s' }} />
          </div>
          <span style={{ fontSize: '.72rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>{t('notebooks.shareStays')}</span>
        </div>
      )}
    </NotebookModal>
  );
}
