/**
 * UnfiledView — "Sans matière": everything that belongs to no subject.
 * --------------------------------------------------------------------------
 * Opened from the subjects overview, where it stands as one more (muted)
 * subject. It gathers what names no subject, or a subject deleted since
 * (lib/unfiled):
 *   - the notebooks (accounts that have them, lib/notebookLinks): each opens
 *     in the notebooks tab, or is filed into a subject (and a chapter) — the
 *     notebook's own `subjectId` / `chapterIdx`, as its properties set them;
 *   - the documents: the library in its "unfiled only" mode (components/docs/
 *     DocLibrary): upload, open, rename, share, delete, and file a document
 *     by its menu or by dropping it on a subject.
 *
 * "Sans matière" is never a subject of `users/{uid}/data/main`: nothing is
 * written but the items' own fields when they are filed.
 *
 * Props: { user, main, can: { docs }, onBack(), onNavigate(tab) }
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, FolderInput, FolderOpen, Inbox, NotebookPen } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { useDocs } from '../../hooks/useDocs';
import { canUseNotebooks, setNotebookPageIntent } from '../../lib/notebookLinks';
import { listNotebooks, saveNotebook } from '../../lib/notebookStore';
import { unfiledDocs, unfiledNotebooks, hasLostSubject } from '../../lib/unfiled';
import { LinkFields } from '../notebooks/NotebookFields';
import DocLibrary from '../docs/DocLibrary';
import NotebookThumb from './NotebookThumb';
import { Button } from '../ui';
import styles from './UnfiledView.module.css';

/** One notebook with no subject: open it, or file it into a subject. */
function UnfiledNotebook({ nb, subjects, lost, onOpen, onFile }) {
  const { t } = useTranslation();
  const [link, setLink] = useState(null); // { subjectId, chapterIdx } while filing
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function file(e) {
    e.preventDefault();
    if (link?.subjectId == null) return;
    setBusy(true);
    setError('');
    try {
      await onFile(nb, link);
    } catch {
      setError(t('notebooks.storageUnavailable'));
      setBusy(false);
    }
  }

  return (
    <li className={styles.nbCard}>
      <NotebookThumb nb={nb} onOpen={onOpen} caption={lost ? t('docs.orphanSubject') : null} />
      {link ? (
        <form className={styles.fileForm} onSubmit={file}>
          <LinkFields subjects={subjects} subjectId={link.subjectId} chapterIdx={link.chapterIdx} onChange={setLink} />
          <div className={styles.fileActions}>
            <Button size="sm" variant="ghost" type="button" onClick={() => setLink(null)}>{t('common.cancel')}</Button>
            <Button size="sm" variant="primary" type="submit" disabled={busy || link.subjectId == null}>
              {t('cours.fileHere')}
            </Button>
          </div>
          {error && <p role="alert" className={styles.error}>{error}</p>}
        </form>
      ) : (
        <button type="button" className={styles.fileBtn} disabled={!subjects.length}
          onClick={() => setLink({ subjectId: null, chapterIdx: null })}>
          <FolderInput size={14} strokeWidth={2.3} aria-hidden="true" /> {t('cours.fileNotebook')}
        </button>
      )}
    </li>
  );
}

export default function UnfiledView({ user, main, can, onBack, onNavigate }) {
  const { t } = useTranslation();
  const subjects = useMemo(() => main?.subjects || [], [main?.subjects]);
  const pseudo = main?.profile?.pseudo || user?.displayName || user?.email?.split('@')[0] || '';

  // Documents (when the library is open to this account).
  const lib = useDocs(can.docs ? user : null);
  const docCount = can.docs && !lib.loading ? unfiledDocs(lib.docs, subjects).length : null;

  // Notebooks (local to this device, lib/notebookStore).
  const notebooksOn = Boolean(onNavigate) && canUseNotebooks(user);
  const [notebooks, setNotebooks] = useState(null);
  useEffect(() => {
    if (!notebooksOn) return undefined;
    let live = true;
    listNotebooks(user.uid)
      .then(list => { if (live) setNotebooks(list); })
      .catch(() => { if (live) setNotebooks([]); });
    return () => { live = false; };
  }, [notebooksOn, user?.uid]);
  const loose = useMemo(() => unfiledNotebooks(notebooks, subjects), [notebooks, subjects]);

  function openNotebook(nb) {
    setNotebookPageIntent(nb.id, null);
    onNavigate('notebooks');
  }

  /** Links a notebook to a subject (and chapter), as its properties would. */
  async function fileNotebook(nb, link) {
    const next = { ...nb, subjectId: String(link.subjectId) };
    if (link.chapterIdx != null) next.chapterIdx = Number(link.chapterIdx);
    else delete next.chapterIdx;
    const saved = await saveNotebook(user.uid, next);
    setNotebooks(list => list.map(x => (x.id === saved.id ? saved : x)));
  }

  return (
    <div className={styles.root}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={16} strokeWidth={2.4} aria-hidden="true" /> {t('cours.backToSubjects')}
      </button>

      <header className={styles.head}>
        <span className={styles.badge} aria-hidden="true"><Inbox size={22} strokeWidth={2.1} /></span>
        <div className={styles.headMain}>
          <h2 className={styles.name}>{t('cours.unfiledTitle')}</h2>
          <p className={styles.lead}>{t('cours.unfiledText')}</p>
          {(docCount > 0 || loose.length > 0) && (
            <p className={styles.holds}>
              {loose.length > 0 && (
                <span><NotebookPen size={13} strokeWidth={2.3} aria-hidden="true" /> {t('cours.unfiledNotebooks', { count: loose.length })}</span>
              )}
              {docCount > 0 && (
                <span><FolderOpen size={13} strokeWidth={2.3} aria-hidden="true" /> {t('cours.docsCount', { count: docCount })}</span>
              )}
            </p>
          )}
        </div>
      </header>

      {notebooksOn && (
        <section className={styles.block} aria-labelledby="unfiled-notebooks">
          <div className={styles.blockHead}>
            <h3 id="unfiled-notebooks" className={styles.blockTitle}>
              <NotebookPen size={16} strokeWidth={2.3} aria-hidden="true" /> {t('cours.notebooksTitle')}
            </h3>
            <button type="button" className={styles.more} onClick={() => onNavigate('notebooks')}>
              {t('cours.allNotebooks')} <ArrowUpRight size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          {notebooks === null ? (
            <p className={styles.quiet}>{t('common.loading')}</p>
          ) : loose.length === 0 ? (
            <p className={styles.quiet}>{t('cours.unfiledNotebooksNone')}</p>
          ) : (
            <ul className={styles.nbGrid}>
              {loose.map(nb => (
                <UnfiledNotebook key={nb.id} nb={nb} subjects={subjects} lost={hasLostSubject(subjects, nb)}
                  onOpen={openNotebook} onFile={fileNotebook} />
              ))}
            </ul>
          )}
        </section>
      )}

      {can.docs && (
        <section className={styles.block} aria-labelledby="unfiled-docs">
          <div className={styles.blockHead}>
            <h3 id="unfiled-docs" className={styles.blockTitle}>
              <FolderOpen size={16} strokeWidth={2.3} aria-hidden="true" /> {t('cours.docsTitle')}
            </h3>
          </div>
          <DocLibrary user={user} subjects={subjects} pseudo={pseudo} profile={main?.profile || null}
            lib={lib} focus={null} onFocusChange={() => {}} unfiledOnly />
        </section>
      )}
    </div>
  );
}
