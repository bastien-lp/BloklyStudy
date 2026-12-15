/**
 * NotebookThumb — one handwritten notebook (lib/notebookStore) as a small
 * card: its face (cover page, else its paper), its title and page count.
 * --------------------------------------------------------------------------
 * The same face as the notebooks library draws, so a notebook looks the same
 * wherever it shows up. A click opens it in the notebooks tab (`onOpen`).
 *
 * Props: { nb, onOpen(nb), caption? }
 */

import { FileText } from 'lucide-react';
import { useTranslation } from '../../i18n';
import NotebookCover from '../notebooks/NotebookCover';
import { PAPER_COLOR, paperPattern } from '../../lib/notebookPaper';
import styles from './NotebookThumb.module.css';

const FACE_W = 74;

/** A notebook's face: its cover page if it has one, else a sheet of its paper. */
function Face({ nb }) {
  const cover = nb.pages?.[0]?.cover;
  if (cover) {
    return (
      <span className={styles.face}>
        <NotebookCover color={cover.color} motif={cover.motif} title={nb.title} />
      </span>
    );
  }
  const pdf = nb.kind === 'pdf';
  return (
    <span className={styles.face} style={{ background: PAPER_COLOR, ...paperPattern(pdf ? 'blank' : nb.paper, FACE_W / 1000 * 2.2) }}>
      {pdf && <FileText size={22} strokeWidth={1.6} color="#C0392B" aria-hidden="true" />}
    </span>
  );
}

export default function NotebookThumb({ nb, onOpen, caption = null }) {
  const { t } = useTranslation();
  const pages = nb.pages?.length || 0;
  return (
    <button type="button" className={styles.thumb} onClick={() => onOpen(nb)} title={nb.title}>
      <Face nb={nb} />
      <span className={styles.title}>{nb.title || t('notebooks.untitled')}</span>
      <span className={styles.meta}>{caption || t('cours.notebookPages', { count: pages })}</span>
    </button>
  );
}
