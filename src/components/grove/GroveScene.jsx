/**
 * GroveScene — the group's grove, as a place.
 * --------------------------------------------------------------------------
 * The painted bamboo forest of the Réserve, by day or by night with the app's
 * own sky. Every member has a bamboo standing in the clearing; the weeks won
 * together left their pieces around it (lib/groveGame GARDEN_PIECES), and the
 * red panda lives there. A bamboo is a button: it opens its owner's card.
 *
 * A BIG GROUP does not fit in the clearing: past the room each bamboo needs
 * (--room in the styles), their row becomes wider than the scene and slides
 * sideways over the painting (useStroll). It opens on my own bamboo, strolls
 * slowly from left to right and back, and is also swiped, scrolled or moved
 * with the two arrows; any of these, or pointing at it, holds the stroll.
 *
 * Props: { rows (groveGame().rows), myUid, selected, onSelect(uid), splash:
 *   { uid, id } | null, pieces (how many are planted), nameOf(row), still
 *   (the stroll waits, e.g. under the leaf game), children (what floats over
 *   the scene) }
 */

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Droplet } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { asset } from '../../lib/assets';
import { nightNow, PET_ATLASES } from '../../lib/house/pets';
import { BLOOM_DROPS, GARDEN_PIECES } from '../../lib/groveGame';
import PetSprite from '../home/PetSprite';
import GroveStalk from './GroveStalk';
import styles from './GroveScene.module.css';

/** How fast a big group's row strolls (px a second), and how long it waits at each end. */
const STROLL_SPEED = 16;
const STROLL_PAUSE_MS = 2500;
/** How long it waits once someone moved it, or looked at a bamboo. */
const STROLL_HOLD_MS = 7000;
/** Percent of the scene's height a piece or a bamboo stands at, for a depth. */
const standsAt = depth => 27 - depth * 23;
/** A green of one's own, between olive and fern: the painting's own range. */
const hueOf = uid => 68 + (([...uid].reduce((n, c) => n + c.charCodeAt(0), 0) * 37) % 48);

/** Bamboos in the clearing: spread from side to side, alternately nearer and farther. */
function spots(count) {
  // A long row starts and ends half a place from its edges.
  const lo = count > 6 ? Math.min(8, 50 / count + 1) : 18;
  return Array.from({ length: count }, (_, i) => ({
    x: count === 1 ? 50 : lo + (i / (count - 1)) * (100 - 2 * lo),
    depth: i % 2 ? .62 : .24,
  }));
}

/**
 * The row of a big group: where it can still go, and its slow stroll.
 * `held`: it waits (a bamboo is selected, the game is on).
 * @returns {{ rowRef, ends: { left, right }, move(direction), touched() }}
 */
function useStroll(count, held) {
  const rowRef = useRef(null);
  const [ends, setEnds] = useState({ left: false, right: false });
  const restUntil = useRef(0);
  const heldRef = useRef(held);
  useEffect(() => { heldRef.current = held; });

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return undefined;
    const mine = row.querySelector('[data-me]');
    if (mine) row.scrollLeft = mine.offsetLeft - row.clientWidth / 2;

    const look = () => {
      const last = row.scrollWidth - row.clientWidth;
      const left = row.scrollLeft > 4;
      const right = row.scrollLeft < last - 4;
      setEnds(e => (e.left === left && e.right === right ? e : { left, right }));
    };
    look();
    const resized = new ResizeObserver(look);
    resized.observe(row);
    row.addEventListener('scroll', look, { passive: true });

    let frame = 0;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let way = 1;
      let before = 0;
      let x = row.scrollLeft; // kept here: some browsers round what they store
      restUntil.current = performance.now() + STROLL_PAUSE_MS;
      const step = now => {
        frame = requestAnimationFrame(step);
        const elapsed = Math.min(100, now - before);
        before = now;
        const last = row.scrollWidth - row.clientWidth;
        if (last < 8 || heldRef.current || now < restUntil.current) { x = row.scrollLeft; return; }
        x += way * STROLL_SPEED * elapsed / 1000;
        if (x >= last || x <= 0) {
          x = Math.max(0, Math.min(last, x));
          way = x > 0 ? -1 : 1;
          restUntil.current = now + STROLL_PAUSE_MS;
        }
        row.scrollLeft = x;
      };
      frame = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      row.removeEventListener('scroll', look);
    };
  }, [count]);

  const touched = () => { restUntil.current = performance.now() + STROLL_HOLD_MS; };
  const move = way => {
    touched();
    const row = rowRef.current;
    row?.scrollBy({ left: way * row.clientWidth * .7, behavior: 'smooth' });
  };
  return { rowRef, ends, move, touched };
}

export default function GroveScene({ rows, myUid, selected, onSelect, splash, pieces = 0, nameOf, still = false, children }) {
  const { t, formatNumber } = useTranslation();
  const [night] = useState(() => nightNow()); // the sky when the grove was opened
  const at = spots(rows.length);
  const { rowRef, ends, move, touched } = useStroll(rows.length, still || !!selected);

  return (
    <div className={styles.scene} style={{ '--night': night }}>
      <div className={styles.sky} aria-hidden="true" />
      <img className={styles.forest} src={asset('reserve/horizons/forest-day.webp')} alt="" />
      <img className={styles.forest} src={asset('reserve/horizons/forest-night.webp')} alt="" style={{ opacity: night }} />

      {GARDEN_PIECES.slice(0, pieces).map(p => (
        <img key={p.id} className={styles.piece} src={asset(`reserve/garden/${p.id}.png`)} alt=""
          style={{ left: `${p.x}%`, width: `${p.w}%`, bottom: `${standsAt(p.depth)}%`, zIndex: Math.round(p.depth * 10) }} />
      ))}

      <div ref={rowRef} className={styles.row} data-left={ends.left || undefined} data-right={ends.right || undefined}
        onPointerDown={touched} onPointerMove={touched} onWheel={touched} onFocus={touched} onTouchMove={touched}>
        <div className={styles.clearing} style={{ '--count': rows.length }}>
          {rows.map((row, i) => {
            const name = nameOf(row);
            return (
              <button key={row.uid} type="button" className={styles.plant} onClick={() => onSelect(row.uid)}
                data-me={row.uid === myUid || undefined} data-selected={row.uid === selected || undefined}
                aria-pressed={row.uid === selected}
                aria-label={t('grove.stalkA11y', { name, mins: formatNumber(row.mins), drops: row.received, need: BLOOM_DROPS })}
                style={{ left: `${at[i].x}%`, bottom: `${standsAt(at[i].depth)}%`, zIndex: Math.round(at[i].depth * 3) }}>
                <GroveStalk growth={row.growth} bloomed={row.bloomed} hue={hueOf(row.uid)}
                  watered={splash?.uid === row.uid ? splash.id : null} />
                <span className={styles.tag}>
                  <span className={styles.name}>{name}</span>
                  {row.received > 0 && <span className={styles.got}><Droplet size={10} fill="currentColor" aria-hidden="true" />{row.received}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {!still && ends.left && (
        <button type="button" className={styles.arrow} data-side="left" onClick={() => move(-1)} aria-label={t('grove.seeLeft')}>
          <ChevronLeft size={20} strokeWidth={2.6} aria-hidden="true" />
        </button>
      )}
      {!still && ends.right && (
        <button type="button" className={styles.arrow} data-side="right" onClick={() => move(1)} aria-label={t('grove.seeRight')}>
          <ChevronRight size={20} strokeWidth={2.6} aria-hidden="true" />
        </button>
      )}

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
