/**
 * LeafCatch — the grove's leaf game: twenty seconds of falling leaves.
 * --------------------------------------------------------------------------
 * The panda shakes the bamboo, leaves fall, a tap catches them: one point each,
 * three for a golden one. LEAF_GOAL points win the day's drop of water. It is a
 * breather, not a second screen to live on: ROUNDS_A_DAY rounds, kept on this
 * device.
 *
 * With reduced motion nothing falls: leaves appear in place, then go.
 * Laid over the GroveScene (its parent is positioned).
 *
 * Props: { best (today's, from the grove), onDone(score), onClose }
 */

import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Leaf, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { dayKey } from '../../lib/dayKeys';
import { LEAF_GOAL, LEAF_SECONDS } from '../../lib/groveGame';
import styles from './LeafCatch.module.css';

const ROUNDS_A_DAY = 3;
const ROUNDS_KEY = 'blokly-grove-rounds-v1';
const SPAWN_MS = 420;
const GOLDEN = { chance: .12, points: 3 };

function roundsToday() {
  try {
    const saved = JSON.parse(localStorage.getItem(ROUNDS_KEY) || 'null');
    return saved?.day === dayKey() ? Number(saved.count) || 0 : 0;
  } catch { return 0; }
}
function countRound() {
  try { localStorage.setItem(ROUNDS_KEY, JSON.stringify({ day: dayKey(), count: roundsToday() + 1 })); } catch { /* not kept */ }
}

let seq = 0;
const newLeaf = () => ({
  id: ++seq,
  x: 6 + Math.random() * 84,
  y: 16 + Math.random() * 56,         // only used without motion
  ms: 2300 + Math.random() * 1300,
  turn: Math.round(Math.random() * 360),
  golden: Math.random() < GOLDEN.chance,
});

export default function LeafCatch({ best = 0, onDone, onClose }) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const [stage, setStage] = useState('ready'); // ready | play | over
  const [left, setLeft] = useState(LEAF_SECONDS);
  const [leaves, setLeaves] = useState([]);
  const [score, setScore] = useState(0);
  const [rounds, setRounds] = useState(roundsToday);
  const scoreRef = useRef(0);
  const doneRef = useRef(onDone);
  useEffect(() => { doneRef.current = onDone; }, [onDone]);

  useEffect(() => {
    if (stage !== 'play') return undefined;
    const spawn = setInterval(() => setLeaves(l => [...l.slice(-14), newLeaf()]), SPAWN_MS);
    const endsAt = Date.now() + LEAF_SECONDS * 1000;
    const clock = setInterval(() => {
      const secs = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(secs);
      if (secs > 0) return;
      clearInterval(clock);
      setLeaves([]);
      setStage('over');
      doneRef.current(scoreRef.current);
    }, 200);
    return () => { clearInterval(spawn); clearInterval(clock); };
  }, [stage]);

  function start() {
    countRound();
    setRounds(roundsToday());
    scoreRef.current = 0;
    setScore(0);
    setLeft(LEAF_SECONDS);
    setStage('play');
  }
  const drop = id => setLeaves(l => l.filter(x => x.id !== id));
  function grab(leaf) {
    scoreRef.current += leaf.golden ? GOLDEN.points : 1;
    setScore(scoreRef.current);
    drop(leaf.id);
  }

  const roundsLeft = Math.max(0, ROUNDS_A_DAY - rounds);
  const won = best < LEAF_GOAL && score >= LEAF_GOAL;

  return (
    <div className={styles.game} role="group" aria-label={t('grove.leafTitle')}>
      <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
        <X size={18} strokeWidth={2.4} aria-hidden="true" />
      </button>

      {stage === 'play' ? (
        <>
          <div className={styles.hud} aria-live="off">
            <span><Leaf size={15} fill="currentColor" aria-hidden="true" /> {score}</span>
            <span className={styles.time}><i style={{ width: `${(left / LEAF_SECONDS) * 100}%` }} /></span>
            <span>{left} s</span>
          </div>
          {leaves.map(leaf => (
            <button key={leaf.id} type="button" className={styles.leaf} data-golden={leaf.golden || undefined} data-still={still || undefined}
              onPointerDown={() => grab(leaf)} onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && grab(leaf)}
              onAnimationEnd={e => e.target === e.currentTarget && drop(leaf.id)} aria-label={t('grove.leafOne')}
              style={{ left: `${leaf.x}%`, '--ms': `${leaf.ms}ms`, '--turn': `${leaf.turn}deg`, ...(still ? { top: `${leaf.y}%` } : null) }}>
              <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
                <path d="M4 34C6 14 18 5 37 3 36 22 26 34 4 34z" className={styles.blade} />
                <path d="M4 34C14 26 22 18 33 7" className={styles.vein} />
              </svg>
            </button>
          ))}
        </>
      ) : (
        <div className={styles.card}>
          <strong>{stage === 'over' ? t('grove.leafScore', { count: score }) : t('grove.leafTitle')}</strong>
          <p role={stage === 'over' ? 'status' : undefined}>
            {stage === 'ready' ? t('grove.leafRule', { secs: LEAF_SECONDS, goal: LEAF_GOAL })
              : won ? t('grove.leafWon')
              : best >= LEAF_GOAL ? t('grove.leafAgain')
              : t('grove.leafMissed', { goal: LEAF_GOAL })}
          </p>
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
