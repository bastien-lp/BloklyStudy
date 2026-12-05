/**
 * DocPdfImportModal — pick a PDF of my document library to write on.
 * --------------------------------------------------------------------------
 * Lists my documents (lib/docs, the worker) that are PDFs, newest first, with
 * the subject they are filed under. Picking one hands its bytes to the
 * caller, which makes a notebook of it (one page per PDF page), linked to the
 * same subject and chapter. The document itself is not changed.
 *
 * Also used to pick a PDF to read beside the notes (NotebookComparePane),
 * with its own `title` and `hint`.
 *
 * Props: { user, subjects, onPick({ bytes, name, subjectId, chapterIdx }), onClose, title?, hint? }
 */

import { useEffect, useState } from 'react';
import { FileText, Library, Loader2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { listMyDocs, getDocObjectUrl } from '../../lib/docs';
import { docErrorKey } from '../docs/docErrors';
import NotebookModal from './NotebookModal';

export default function DocPdfImportModal({ user, subjects, onPick, onClose, title, hint }) {
  const { t, formatDate } = useTranslation();
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id of the document being fetched

  useEffect(() => {
    let alive = true;
    listMyDocs(user)
      .then(data => { if (alive) setDocs((data.docs || []).filter(d => d.kind === 'pdf')); })
      .catch(e => { if (alive) { setDocs([]); setError(t(docErrorKey(e.code))); } });
    return () => { alive = false; };
  }, [user, t]);

  async function pick(d) {
    setBusy(d.id);
    setError('');
    try {
      const url = await getDocObjectUrl(user, d.id);
      const bytes = await (await fetch(url)).arrayBuffer();
      await onPick({ bytes, name: d.name.replace(/\.pdf$/i, ''), subjectId: d.subjectId ?? null, chapterIdx: d.chapterIdx ?? null });
    } catch (e) {
      setError(t(e?.code ? docErrorKey(e.code) : 'notebooks.importFailed'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <NotebookModal title={title || t('notebooks.fromDocs')} icon={Library} onClose={onClose}>
      <p style={{ margin: 0, fontSize: '.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{hint || t('notebooks.fromDocsHint')}</p>
      {error && <div role="alert" style={{ fontSize: '.78rem', color: 'var(--danger)' }}>{error}</div>}
      {docs === null ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '.82rem', color: 'var(--text-muted)' }}>
          <Loader2 size={16} style={{ animation: 'nb-spin 1s linear infinite' }} /> {t('common.loading')}
        </div>
      ) : docs.length === 0 ? (
        <div style={{ fontSize: '.82rem', color: 'var(--text-muted)' }}>{t('notebooks.noPdfDocs')}</div>
      ) : (
        <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {docs.map(d => {
            const subject = subjects.find(s => String(s.id) === String(d.subjectId));
            return (
              <button key={d.id} role="listitem" onClick={() => pick(d)} disabled={Boolean(busy)}
                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: 'none',
                  cursor: busy ? 'wait' : 'pointer', textAlign: 'left', fontFamily: 'inherit',
                  background: busy === d.id ? 'var(--accent-subtle)' : 'var(--bg-card-hover)', opacity: busy && busy !== d.id ? 0.5 : 1 }}>
                {busy === d.id
                  ? <Loader2 size={20} strokeWidth={2} color="var(--accent)" style={{ animation: 'nb-spin 1s linear infinite' }} />
                  : <FileText size={20} strokeWidth={2} color="#C0392B" />}
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: '.84rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden',
                    textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                  <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>
                    {[subject?.name, d.createdAt ? formatDate(d.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }) : null]
                      .filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <style>{'@keyframes nb-spin { to { transform: rotate(360deg); } }'}</style>
    </NotebookModal>
  );
}
