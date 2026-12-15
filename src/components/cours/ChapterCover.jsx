/**
 * ChapterCover — a chapter drawn as the cover of a spiral notebook.
 * --------------------------------------------------------------------------
 * The subject's colour is the cover, paler while the chapter is still to do,
 * fuller once started, full once done (with a check). A light falls on it
 * from the top left; a metal coil (Spiral.CoverCoil) wraps its left edge, an
 * elastic band holds it on the right, a ribbon marks a review due today, and
 * a paper label carries the chapter's number, its name and, on the shelf,
 * what it holds (`info`).
 *
 * In the opened notebook (`size="book"`) the coil is left out: the binding
 * between the pages (Spiral.SpiralBinding) holds the cover.
 *
 * Presentational only: the shelf (ChapterShelf) and the opened notebook
 * (ChapterBook) place it and animate it.
 *
 * Props: { color, status: 'todo'|'wip'|'done', number, name, info?, ribbon?, size?: 'shelf'|'book' }
 */

import { Check } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { CoverCoil } from './Spiral';
import styles from './ChapterCover.module.css';

export default function ChapterCover({ color, status = 'todo', number, name, info = null, ribbon = false, size = 'shelf' }) {
  const { t } = useTranslation();
  return (
    <span className={styles.root} data-status={status} data-size={size} style={{ '--c': color }}>
      <span className={styles.cover}>
        <span className={styles.band} aria-hidden="true" />
        {ribbon && <span className={styles.ribbon} aria-hidden="true" />}
        {status === 'done' && (
          <span className={styles.done} aria-hidden="true"><Check size={size === 'book' ? 18 : 13} strokeWidth={3} /></span>
        )}
        <span className={styles.label}>
          <span className={styles.number}>{t('cours.chapterNumber', { count: number })}</span>
          <span className={styles.name}>{name}</span>
          {info}
        </span>
      </span>
      {size !== 'book' && <CoverCoil className={styles.coil} />}
    </span>
  );
}
