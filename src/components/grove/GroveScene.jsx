/**
 * GroveScene — the group's grove, as a place.
 * --------------------------------------------------------------------------
 * The painted bamboo forest of the Réserve, by day or by night with the app's
 * own sky. Every member has a bamboo standing in the clearing; the weeks won
 * together left their pieces around it (lib/groveGame GARDEN_PIECES), and the
 * red panda lives there. A bamboo is a button: it opens its owner's card.
 *
 * Props: { rows (groveGame().rows), myUid, selected, onSelect(uid), splash:
 *   { uid, id } | null, pieces (how many are planted), nameOf(row), children
 *   (what floats over the scene) }
 */

import { useState } from 'react';
import { Droplet } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { asset } from '../../lib/assets';
import { nightNow, PET_ATLASES } from '../../lib/house/pets';
import { BLOOM_DROPS, GARDEN_PIECES } from '../../lib/groveGame';
import PetSprite from '../home/PetSprite';
import GroveStalk from './GroveStalk';
import styles from './GroveScene.module.css';

/** More than this would not read as separate bamboos: the first ones by minutes. */
const MAX_SHOWN = 12;
/** Percent of the scene's height a piece or a bamboo stands at, for a depth. */
const standsAt = depth => 27 - depth * 23;
/** A green of one's own, between olive and fern: the painting's own range. */
const hueOf = uid => 68 + (([...uid].reduce((n, c) => n + c.charCodeAt(0), 0) * 37) % 48);

/** Bamboos in the clearing: spread from side to side, alternately nearer and farther. */
function spots(count) {
  const lo = count > 6 ? 8 : 18;
  return Array.from({ length: count }, (_, i) => ({
    x: count === 1 ? 50 : lo + (i / (count - 1)) * (100 - 2 * lo),
    depth: i % 2 ? .62 : .24,
  }));
}

export default function GroveScene({ rows, myUid, selected, onSelect, splash, pieces = 0, nameOf, children }) {
  const { t, formatNumber } = useTranslation();
  const [night] = useState(() => nightNow()); // the sky when the grove was opened
  const shown = rows.length > MAX_SHOWN
    ? rows.filter(r => r.uid === myUid || rows.filter(o => o.mins > r.mins).length < MAX_SHOWN - 1)
    : rows;
  const at = spots(shown.length);

  return (
    <div className={styles.scene} style={{ '--night': night }}>
      <div className={styles.sky} aria-hidden="true" />
      <img className={styles.forest} src={asset('reserve/horizons/forest-day.webp')} alt="" />
      <img className={styles.forest} src={asset('reserve/horizons/forest-night.webp')} alt="" style={{ opacity: night }} />

      {GARDEN_PIECES.slice(0, pieces).map(p => (
        <img key={p.id} className={styles.piece} src={asset(`reserve/garden/${p.id}.png`)} alt=""
          style={{ left: `${p.x}%`, width: `${p.w}%`, bottom: `${standsAt(p.depth)}%`, zIndex: Math.round(p.depth * 10) }} />
      ))}

      {shown.map((row, i) => {
        const name = nameOf(row);
        return (
          <button key={row.uid} type="button" className={styles.plant} onClick={() => onSelect(row.uid)}
            data-me={row.uid === myUid || undefined} data-selected={row.uid === selected || undefined}
            aria-pressed={row.uid === selected}
            aria-label={t('grove.stalkA11y', { name, mins: formatNumber(row.mins), drops: row.received, need: BLOOM_DROPS })}
            style={{ left: `${at[i].x}%`, bottom: `${standsAt(at[i].depth)}%`, zIndex: 11 + Math.round(at[i].depth * 3) }}>
            <GroveStalk growth={row.growth} bloomed={row.bloomed} hue={hueOf(row.uid)}
              watered={splash?.uid === row.uid ? splash.id : null} />
            <span className={styles.tag}>
              <span className={styles.name}>{name}</span>
              {row.received > 0 && <span className={styles.got}><Droplet size={10} fill="currentColor" aria-hidden="true" />{row.received}</span>}
            </span>
          </button>
        );
      })}

      <span className={styles.panda} aria-hidden="true">
        <PetSprite pet="panda" k={`calc(19cqh / ${PET_ATLASES.panda.stand})`} roam={[-330, 330]} veil={night * .35} />
      </span>

      <span className={styles.motes} aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--i': i }} />)}
      </span>
      {children}
    </div>
  );
}
