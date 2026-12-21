/**
 * SeasonShelf — the window of the limited-time collection, at the top of the shop.
 * ----------------------------------------------------------------------------
 * A lit shop window rather than one more bookcase: a winter night with snow on
 * the planks for Christmas, a midnight sky with gold planks for the New Year.
 * It says until when the collection is sold and how many days are left, then
 * shows the objects like the other shelves do (ShelfItem): two rows at first,
 * all of them on demand.
 *
 * Props: { season (lib/seasons.js), left (whole days after today), spots (the
 *          props of each ShelfItem, in the window's order) }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { lastDay } from '../../lib/seasons';
import ShelfItem from './ShelfItem';
import SeasonSky from './SeasonSky';
import styles from './SeasonShelf.module.css';

/** Rows shown before "See the whole collection". */
const ROWS = 2;

export default function SeasonShelf({ season, left, spots }) {
  const { t, formatDate } = useTranslation();
  const titleId = useId();
  const listId = useId();
  const listRef = useRef(null);
  const [cols, setCols] = useState(4);
  const [open, setOpen] = useState(false);

  // How many objects stand on one plank: the grid fits as many as it can.
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setCols(getComputedStyle(el).gridTemplateColumns.split(' ').length));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // One more row is shown rather than hidden behind a button.
  const fits = spots.length <= cols * (ROWS + 1);
  const shown = open || fits ? spots : spots.slice(0, cols * ROWS);
  const date = formatDate(lastDay(season), { day: 'numeric', month: 'long' });

  return (
    <section className={styles.window} data-season={season.id} aria-labelledby={titleId}>
      <SeasonSky season={season.id} />
      <header className={styles.head}>
        <p className={styles.kicker}>{t('shopSeason.kicker')}</p>
        <h3 id={titleId} className={styles.title}>{t(`shopSeason.${season.id}Title`)}</h3>
        <p className={styles.left}>
          <CalendarClock size={14} strokeWidth={2.4} aria-hidden="true" />
          {left === 0 ? t('shopSeason.last') : t('shopSeason.left', { count: left })}
        </p>
        <p className={styles.until}>{t('shopSeason.until', { date })}</p>
      </header>
      <ul ref={listRef} id={listId} className={`bshop-shelf ${styles.shelf}`}>
        {shown.map(spot => <ShelfItem key={spot.item.group || spot.item.id} {...spot} />)}
      </ul>
      {!fits && (
        <button type="button" className={styles.more} aria-expanded={open} aria-controls={listId}
          onClick={() => setOpen(v => !v)}>
          {open ? t('shopSeason.showLess') : t('shopSeason.showAll', { count: spots.length })}
          {open ? <ChevronUp size={16} strokeWidth={2.6} aria-hidden="true" /> : <ChevronDown size={16} strokeWidth={2.6} aria-hidden="true" />}
        </button>
      )}
    </section>
  );
}
