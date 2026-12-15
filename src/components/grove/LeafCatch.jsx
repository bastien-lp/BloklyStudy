/**
 * LeafCatch — the grove's leaf game: half a minute of falling leaves and traps.
 * --------------------------------------------------------------------------
 * The panda shakes the bamboo, leaves fall, a tap catches them. It starts
 * gently and speeds up to the end, and not everything that falls is good:
 *
 *   - a green leaf gives a point, a golden one three;
 *   - a WITHERED leaf, the same shape but brown and nibbled, takes points back;
 *   - a WASP stings: more points lost, and nothing can be caught for a moment;
 *   - a tap on nothing costs a point, so tapping everywhere does not pay.
 *
 * The score is worth one or two drops of water (lib/groveGame leafDrops). It is
 * a breather, not a second screen to live on: ROUNDS_A_DAY rounds, kept on this
 * device.
 *
 * With reduced motion nothing falls: things appear in place, then go.
 * Laid over the GroveScene (its parent is positioned).
 *
 * Props: { best (today's, from the grove), onDone(score), onClose }
 */

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Droplet, Leaf, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { dayKey } from '../../lib/dayKeys';
import { LEAF_GOALS, LEAF_SECONDS, leafDrops } from '../../lib/groveGame';
import styles from './LeafCatch.module.css';

const ROUNDS_A_DAY = 3;
const ROUNDS_KEY = 'blokly-grove-rounds-v1';

/**
 * What falls: its points, and how often it comes (the shares add up to 1).
 * A round drops about 84 things, worth some 83 points without a mistake: the
 * first goal (40) takes half of them, the second (60) nearly three quarters.
 */
const KINDS = {
  leaf:   { points: 1,  share: .60, label: 'grove.leafOne' },
  golden: { points: 3,  share: .13, label: 'grove.leafGolden' },
  dry:    { points: -3, share: .17, label: 'grove.leafDry' },
  wasp:   { points: -5, share: .10, label: 'grove.leafWasp' },
};
const MISS_POINTS = -1;
const STUN_MS = 900;
/** Each goes from its first value to its second as the round advances. */
const SPAWN_MS = [480, 260];   // between two things falling
const FALL_MS = [2700, 1500];  // from the top to the bottom
const STAY_MS = [1500, 850];   // without motion: how long one stays in place

const at = ([from, to], progress) => from + (to - from) * progress;

function roundsToday() {
  try {
    const saved = JSON.parse(localStorage.getItem(ROUNDS_KEY) || 'null');
    return saved?.day === dayKey() ? Number(saved.count) || 0 : 0;
  } catch { return 0; }
}
function countRound() {
  try { localStorage.setItem(ROUNDS_KEY, JSON.stringify({ day: dayKey(), count: roundsToday() + 1 })); } catch { /* not kept */ }
}

function pickKind() {
  let roll = Math.random();
  return Object.keys(KINDS).find(kind => (roll -= KINDS[kind].share) < 0) || 'leaf';
}

let seq = 0;
const newThing = (progress, still) => ({
  id: ++seq,
  kind: pickKind(),
  x: 5 + Math.random() * 84,
  y: 16 + Math.random() * 56,         // only used without motion
  ms: at(still ? STAY_MS : FALL_MS, progress) * (.85 + Math.random() * .3),
  sway: Math.round((Math.random() < .5 ? -1 : 1) * (12 + Math.random() * 26)),
  turn: Math.round(Math.random() * 360),
});

export default function LeafCatch({ best = 0, onDone, onClose }) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const [stage, setStage] = useState('ready'); // ready | play | over
  const [left, setLeft] = useState(LEAF_SECONDS);
  const [things, setThings] = useState([]);
  const [pops, setPops] = useState([]);        // the points of each tap, fading where it was
  const [stunned, setStunned] = useState(false);
  const [score, setScore] = useState(0);
  const [bestBefore, setBestBefore] = useState(best); // the day's best when the round started
  const [rounds, setRounds] = useState(roundsToday);
  const gameRef = useRef(null);
  const scoreRef = useRef(0);
  const stunRef = useRef(0);                   // when the sting wears off, on the events' clock (performance.now)
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);

  useEffect(() => {
    if (stage !== 'play') return undefined;
    const startsAt = Date.now();
    const progress = () => Math.min(1, (Date.now() - startsAt) / (LEAF_SECONDS * 1000));
    let spawn;
    const drop = () => {
      setThings(list => [...list.slice(-18), newThing(progress(), still)]);
      spawn = setTimeout(drop, at(SPAWN_MS, progress()));
    };
    drop();
    const clock = setInterval(() => {
      const secs = Math.max(0, Math.ceil(LEAF_SECONDS * (1 - progress())));
      setLeft(secs);
      if (stunRef.current && performance.now() >= stunRef.current) { stunRef.current = 0; setStunned(false); }
      if (secs > 0) return;
      clearInterval(clock);
      clearTimeout(spawn);
      setThings([]);
      setPops([]);
      setStunned(false);
      setStage('over');
      doneRef.current(scoreRef.current);
    }, 150);
    return () => { clearTimeout(spawn); clearInterval(clock); };
  }, [stage, still]);

  function start() {
    countRound();
    setRounds(roundsToday());
    setBestBefore(best);
    scoreRef.current = 0;
    stunRef.current = 0;
    setScore(0);
    setLeft(LEAF_SECONDS);
    setStage('play');
  }

  const remove = id => setThings(list => list.filter(x => x.id !== id));

  /** Adds (or takes) points, and writes them where the tap was. */
  function count(points, e) {
    const box = gameRef.current?.getBoundingClientRect();
    const target = e.currentTarget.getBoundingClientRect();
    // A key press has no position: the middle of the thing it caught.
    const x = e.clientX ?? target.left + target.width / 2;
    const y = e.clientY ?? target.top + target.height / 2;
    scoreRef.current = Math.max(0, scoreRef.current + points);
    setScore(scoreRef.current);
    setPops(list => [...list.slice(-6), { id: ++seq, points, x: x - (box?.left || 0), y: y - (box?.top || 0) }]);
  }
  const numb = e => e.timeStamp < stunRef.current;

  function grab(thing, e) {
    if (numb(e)) return;
    count(KINDS[thing.kind].points, e);
    remove(thing.id);
    if (thing.kind === 'wasp') {
      stunRef.current = e.timeStamp + STUN_MS;
      setStunned(true);
    }
  }
  /** A tap between the leaves. */
  function miss(e) {
    if (stage !== 'play' || e.target !== e.currentTarget || numb(e)) return;
    count(MISS_POINTS, e);
  }

  const roundsLeft = Math.max(0, ROUNDS_A_DAY - rounds);
  const won = leafDrops(score) - leafDrops(bestBefore);
  const nextGoal = LEAF_GOALS.find(goal => goal > Math.max(score, bestBefore));
  const result = won > 0 ? t('grove.leafWon', { count: won })
    : leafDrops(bestBefore) === LEAF_GOALS.length ? t('grove.leafAgain')
    : t('grove.leafMissed', { goal: nextGoal });

  return (
    <div ref={gameRef} className={styles.game} data-stunned={stunned || undefined} role="group"
      aria-label={t('grove.leafTitle')} onPointerDown={miss}>
      <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
        <X size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>

      {stage === 'play' ? (
        <>
          <div className={styles.hud} aria-live="off">
            <span><Leaf size={15} fill="currentColor" aria-hidden="true" /> {score}</span>
            <span className={styles.time}>
              <i style={{ width: `${(left / LEAF_SECONDS) * 100}%` }} />
            </span>
            <span>{left} s</span>
            <span className={styles.won} aria-hidden="true">
              {LEAF_GOALS.map(goal => <Droplet key={goal} size={15} fill={score >= goal ? 'currentColor' : 'none'} strokeWidth={2.2} />)}
            </span>
          </div>
          {things.map(thing => (
            <button key={thing.id} type="button" className={styles.thing} data-kind={thing.kind} data-still={still || undefined}
              onPointerDown={e => grab(thing, e)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); grab(thing, e); } }}
              onAnimationEnd={e => e.target === e.currentTarget && remove(thing.id)} aria-label={t(KINDS[thing.kind].label)}
              style={{ left: `${thing.x}%`, '--ms': `${thing.ms}ms`, '--sway': `${thing.sway}px`,
                '--turn': `${thing.kind === 'wasp' ? (thing.sway < 0 ? -12 : 12) : thing.turn}deg`, ...(still ? { top: `${thing.y}%` } : null) }}>
              <Drawing kind={thing.kind} />
            </button>
          ))}
          {pops.map(p => (
            <span key={p.id} className={styles.pop} data-lost={p.points < 0 || undefined} style={{ left: p.x, top: p.y }} aria-hidden="true"
              onAnimationEnd={() => setPops(list => list.filter(x => x.id !== p.id))}>
              {p.points > 0 ? `+${p.points}` : `−${-p.points}`}
            </span>
          ))}
        </>
      ) : (
        <div className={styles.card}>
          <strong>{stage === 'over' ? t('grove.leafScore', { count: score }) : t('grove.leafTitle')}</strong>
          {stage === 'over' ? (
            <p role="status">{result}</p>
          ) : (
            <>
              <ul className={styles.legend}>
                {Object.entries(KINDS).map(([kind, { points, label }]) => (
                  <li key={kind} data-lost={points < 0 || undefined}>
                    <Drawing kind={kind} />
                    <b>{points > 0 ? `+${points}` : `−${-points}`}</b>
                    <span className={styles.sr}>{t(label)}</span>
                  </li>
                ))}
              </ul>
              <p>{t('grove.leafRule', { one: LEAF_GOALS[0], two: LEAF_GOALS[1] })}</p>
            </>
          )}
          {roundsLeft > 0 ? (
            <button type="button" className={styles.play} onClick={start}>
              {t(stage === 'ready' ? 'grove.leafPlay' : 'grove.leafReplay')} · {t('grove.leafRounds', { count: roundsLeft })}
            </button>
          ) : (
            <p>{t('grove.leafTomorrow')}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** One falling thing. The withered leaf has the good one's outline, with bites out of it. */
function Drawing({ kind }) {
  if (kind === 'wasp') {
    return (
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <path d="M18 15C10 3 3 6 8 14c2 3 6 4 10 3zM22 15C30 3 37 6 32 14c-2 3-6 4-10 3z" className={styles.wing} />
        <path d="M20 13c6 0 9 5 8 12-.8 5-4 9-8 13-4-4-7.2-8-8-13-1-7 2-12 8-12z" className={styles.body} />
        <path d="M12.2 20h15.6M12 26h16M15 32h10" className={styles.stripe} />
        <path d="M16 12c-1-4-3-6-5-6M24 12c1-4 3-6 5-6" className={styles.feeler} />
        <circle cx="16.5" cy="15.5" r="1.5" className={styles.eye} /><circle cx="23.5" cy="15.5" r="1.5" className={styles.eye} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true" data-kind={kind}>
      <path d={kind === 'dry'
        ? 'M4 34C5 25 9 18 15 12c1 3 4 3 4 0 0-2 0-3 1-3.5C25 5 31 4 37 3c0 5-1 9-3 13-3-1-5 2-2 5-5 8-14 13-28 13z'
        : 'M4 34C6 14 18 5 37 3 36 22 26 34 4 34z'} className={styles.blade} />
      <path d="M4 34C14 26 22 18 33 7" className={styles.vein} />
      {kind === 'dry' && <path d="M19 24.5a2.3 2.3 0 1 0 .1 0zM25 17a1.5 1.5 0 1 0 .1 0z" className={styles.hole} />}
    </svg>
  );
}
