/**
 * GroupGrove — the bamboo grove a group (or two friends) grows together.
 * --------------------------------------------------------------------------
 * A place first: the scene (grove/GroveScene) fills the top, with one bamboo a
 * member. Under it, the panda says what to do next, or the tapped member's
 * card lets me water their bamboo. Then the week: the goal with its chests,
 * the mission, the leaf game, and the reward of the goal.
 *
 * Only minutes of LIVE SESSIONS grow it, so while the goal is not reached the
 * panel offers to start one right away (`onStartSession`, when the group can).
 *
 * The rules are in lib/groveGame, storage and payments in lib/groupGrove: each
 * member writes their own Realtime node and their own reserve document, never
 * someone else's. If the node cannot be read (rules not published yet,
 * offline) the panel says so and nothing else in the group is affected.
 *
 * Props: { user, group ({ id, name, memberIds, members }), onClose, onStartSession? }
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { doc, getDoc } from '../firebase/firestore';
import { Check, ChevronDown, CloudOff, Droplet, Flower2, Leaf, Lock, Target, Timer, X } from 'lucide-react';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { formatDuration } from '../lib/duration';
import { dayKey } from '../lib/dayKeys';
import { notify, reportSaveError } from '../lib/notify';
import { asset } from '../lib/assets';
import { CoinIcon } from './GardenScene';
import GiftBox from './GiftBox';
import GroveScene from './grove/GroveScene';
import LeafCatch from './grove/LeafCatch';
import {
  bonusKey, canClaimGrove, claimGroveBonus, claimGroveReward, claimKey, groveReward, groveState, keepWonWeek,
  saveLeafRound, subscribeGrove, waterBamboo, COINS_PER_SHARED_MINUTE, GOAL_BONUS, GOAL_PER_MEMBER, MIN_SHARE,
} from '../lib/groupGrove';
import {
  BLOOM_COINS, BLOOM_DROPS, CHESTS, DROP_EVERY, LEAF_GOAL, LEAF_SECONDS, MISSION_COINS, PLAY_SHARE, groveGame,
} from '../lib/groveGame';
import styles from './GroupGrove.module.css';

const GOAL = 'goal';
const MISSION = 'mission';
const BLOOM = 'bloom';

export default function GroupGrove({ user, group, onClose, onStartSession }) {
  const { t, lang, formatNumber } = useTranslation();
  // `undefined` = still loading, `null` = unreadable, object = the grove.
  const [entries, setEntries] = useState(undefined);
  const [claims, setClaims] = useState({});
  const [busy, setBusy] = useState('');          // what is being collected or watered
  const [justPaid, setJustPaid] = useState('');  // the prize just collected: its box bursts
  const [selected, setSelected] = useState(null);
  const [splash, setSplash] = useState(null);    // { uid, id }: a bamboo just watered
  const [playing, setPlaying] = useState(false);
  const panelRef = useRef(null);

  useEffect(() => subscribeGrove(group.id, setEntries), [group.id]);

  // My claims live in my own reserve document; read once, then kept in step
  // locally by the claims themselves.
  useEffect(() => {
    let alive = true;
    getDoc(doc(db, 'users', user.uid, 'data', 'reserve'))
      .then(snap => { if (alive) setClaims(snap.exists() ? snap.data().groveClaims || {} : {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user.uid]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const members = useMemo(() => {
    const ids = Array.isArray(group.memberIds) ? group.memberIds : Object.keys(group.members || {});
    return [...ids].sort().map(uid => ({ uid, pseudo: group.members?.[uid]?.pseudo || '' }));
  }, [group]);

  const state = groveState(entries || {}, members.map(m => m.uid), user.uid);
  const game = groveGame(entries, members, user.uid, state, dayKey(), group.id);
  const myPseudo = group.members?.[user.uid]?.pseudo || user.displayName || '';
  const reward = groveReward(state.myMins);
  const nameOf = row => (row.uid === user.uid ? t('grove.me') : row.pseudo || t('grove.someone'));
  const dur = mins => formatDuration(mins / 60, lang);

  // The goal reached leaves its mark: this week joins the lasting garden.
  const { reached, week } = state;
  const kept = !!entries?.[user.uid]?.won?.[week];
  useEffect(() => {
    if (reached && !kept) keepWonWeek(group.id, user.uid, week).catch(() => {});
  }, [reached, kept, group.id, user.uid, week]);

  const keyOf = prize => (prize === GOAL ? claimKey(group.id, week) : bonusKey(group.id, prize, week));
  const taken = prize => !!claims[keyOf(prize)];
  const goalReady = canClaimGrove(state, claims, group.id);

  /** Collects one prize of the week: the goal's reward, a chest, the mission or my bloom. */
  async function collect(prize, coins) {
    if (busy || taken(prize)) return;
    setBusy(prize);
    try {
      const got = prize === GOAL
        ? await claimGroveReward(user.uid, group.id, state.myMins)
        : await claimGroveBonus(user.uid, group.id, prize, coins);
      setClaims(c => ({ ...c, [keyOf(prize)]: true }));
      if (got > 0) {
        setJustPaid(prize);
        notify('grove.gotCoins', 'success', { params: { coins: formatNumber(got) } });
      }
    } catch (e) { reportSaveError(e, 'Grove — collect'); } // nothing was paid
    setBusy('');
  }

  async function water(uid) {
    if (game.drops < 1 || busy) return;
    setBusy('water');
    setSplash(s => ({ uid, id: (s?.id || 0) + 1 }));
    try { await waterBamboo(group.id, user.uid, uid, game.drops, myPseudo); }
    catch (e) { reportSaveError(e, 'Grove — water'); }
    setBusy('');
  }

  /** The game is played in the scene, at the top of the panel. */
  function play() {
    setSelected(null);
    setPlaying(true);
    panelRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function endRound(score) {
    saveLeafRound(group.id, user.uid, score, LEAF_GOAL, myPseudo).catch(e => reportSaveError(e, 'Grove — leaf game'));
  }

  const target = game.rows.find(r => r.uid === selected);
  // Who to water first: the one closest to blooming.
  const thirsty = game.rows.filter(r => r.uid !== user.uid && !r.bloomed).sort((a, b) => b.received - a.received)[0];
  const missing = dur(Math.max(0, state.goal - state.total));

  /** What the panda suggests: the most useful thing to do now. */
  function advice() {
    if (goalReady) return t('grove.sayReward');
    if (game.drops > 0 && thirsty) return t('grove.sayWater', { count: game.drops, name: nameOf(thirsty) });
    if (reached) return t('grove.sayDone');
    if (game.me.leaves < LEAF_GOAL) return t('grove.sayPlay');
    return t('grove.sayFocus', { time: missing });
  }

  return (
    <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      role="dialog" aria-modal="true" aria-label={t('grove.title')}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div ref={panelRef} className={styles.panel} initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }}
        transition={{ duration: .24, ease: 'easeOut' }}>

        {entries === null ? (
          <div className={styles.away}>
            <CloudOff size={18} aria-hidden="true" />
            <p>{t('grove.unavailable')}</p>
            <button type="button" className={styles.quiet} onClick={onClose}>{t('common.close')}</button>
          </div>
        ) : (
          <>
            <GroveScene rows={game.rows} myUid={user.uid} selected={selected} splash={splash} nameOf={nameOf}
              pieces={game.wonCount} onSelect={uid => setSelected(s => (s === uid ? null : uid))}>
              {playing ? (
                <LeafCatch best={game.me.leaves} onDone={endRound} onClose={() => setPlaying(false)} />
              ) : (
                <header className={styles.head}>
                  <div className={styles.headText}>
                    <h2>{group.name}</h2>
                    <p>{t(`grove.level${game.level}`)} · {t('grove.levelShort', { count: game.level + 1 })}</p>
                  </div>
                  <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
                    <X size={19} strokeWidth={2.4} aria-hidden="true" />
                  </button>
                </header>
              )}
            </GroveScene>

            <div className={styles.body}>
              {/* The panda's advice, or the bamboo just tapped */}
              <div className={styles.say} aria-live="polite">
                {target ? (
                  <>
                    <div className={styles.sayText}>
                      <strong>{nameOf(target)}</strong>
                      <span>
                        {t('grove.brought', { time: dur(target.mins) })} ·{' '}
                        {target.bloomed ? t('grove.inBloom') : t('grove.dropsGot', { count: target.received, need: BLOOM_DROPS })}
                      </span>
                    </div>
                    {target.uid !== user.uid && (
                      <button type="button" className={styles.water} onClick={() => water(target.uid)}
                        disabled={game.drops < 1 || !!busy}>
                        <Droplet size={16} fill="currentColor" aria-hidden="true" />
                        {game.drops > 0 ? t('grove.waterIt') : t('grove.noDrop', { mins: game.nextDropIn })}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <img src={asset('reserve/pets/pandaRoux.png')} alt="" className={styles.face} />
                    <p className={styles.sayText}>{advice()}</p>
                  </>
                )}
                <span className={styles.drops} title={t('grove.dropsHint', { mins: DROP_EVERY })}>
                  <Droplet size={15} fill="currentColor" aria-hidden="true" /> {game.drops}
                  <span className={styles.sr}>{t('grove.dropsHint', { mins: DROP_EVERY })}</span>
                </span>
              </div>

              {/* The week's goal, its chests on the way */}
              <section aria-labelledby="grove-goal">
                <div className={styles.line}>
                  <h3 id="grove-goal">{t('grove.weekGoal')}</h3>
                  <span className={styles.figure}>{dur(state.total)} <small>/ {dur(state.goal)}</small></span>
                </div>
                <div className={styles.path}>
                  <div className={styles.track}>
                    <motion.i initial={{ width: 0 }} animate={{ width: `${state.pct}%` }} transition={{ duration: .8, ease: 'easeOut' }} />
                  </div>
                  {CHESTS.map(chest => {
                    const there = state.pct >= chest.pct;
                    const done = taken(chest.id);
                    const ready = there && !done && game.canPlay;
                    const label = done ? 'grove.chestDone' : ready ? 'grove.chestOpen' : there ? 'grove.chestShare' : 'grove.chestWait';
                    return (
                      <Chest key={chest.id} at={chest.pct} size={34} tone="forest" coins={chest.coins}
                        done={done} ready={ready} open={justPaid === chest.id} busy={!!busy}
                        label={t(label, { pct: chest.pct, coins: chest.coins, mins: PLAY_SHARE })}
                        onOpen={() => collect(chest.id, chest.coins)} />
                    );
                  })}
                  <Chest at={100} size={44} tone="gold" coins={formatNumber(reward.coins)}
                    done={taken(GOAL)} ready={goalReady} open={justPaid === GOAL} busy={!!busy}
                    label={taken(GOAL) ? t('grove.collected') : `${t('grove.collect')} +${formatNumber(reward.coins)}`}
                    onOpen={() => collect(GOAL)} />
                </div>
                <p className={styles.note}>
                  {taken(GOAL) ? t('grove.collected')
                    : state.missingForMe > 0 ? t('grove.needShare', { count: state.missingForMe })
                    : reached ? t('grove.readyToCollect')
                    : t('grove.keepGoing', { time: missing })}
                </p>
                {onStartSession && !reached && (
                  <button type="button" className={styles.start} onClick={onStartSession}>
                    <Timer size={17} strokeWidth={2.3} aria-hidden="true" /> {t('grove.startSession')}
                  </button>
                )}
              </section>

              {/* Play: the mission, my bloom, the leaf game */}
              <ul className={styles.plays}>
                <li>
                  <span className={styles.icon} data-tone="mission"><Target size={18} aria-hidden="true" /></span>
                  <div className={styles.playText}>
                    <strong>{t('grove.mission')}</strong>
                    <span>{t(`grove.mission_${game.mission.id}`, { total: game.mission.total, share: MIN_SHARE })}</span>
                    <span className={styles.dots} role="img" aria-label={`${game.mission.done} / ${game.mission.total}`}>
                      {Array.from({ length: Math.min(12, game.mission.total) }, (_, i) => (
                        <i key={i} data-on={i < game.mission.done || undefined} />
                      ))}
                    </span>
                  </div>
                  <Prize coins={MISSION_COINS} done={taken(MISSION)} ready={game.mission.complete && game.canPlay}
                    busy={!!busy} onCollect={() => collect(MISSION, MISSION_COINS)} />
                </li>
                <li>
                  <span className={styles.icon} data-tone="bloom"><Flower2 size={18} aria-hidden="true" /></span>
                  <div className={styles.playText}>
                    <strong>{t('grove.bloomTitle')}</strong>
                    <span>{game.me.bloomed ? t('grove.bloomDone') : t('grove.bloomText', { count: BLOOM_DROPS - game.me.received })}</span>
                  </div>
                  <Prize coins={BLOOM_COINS} done={taken(BLOOM)} ready={game.me.bloomed}
                    busy={!!busy} onCollect={() => collect(BLOOM, BLOOM_COINS)} />
                </li>
                <li>
                  <span className={styles.icon} data-tone="leaf"><Leaf size={18} aria-hidden="true" /></span>
                  <div className={styles.playText}>
                    <strong>{t('grove.leafTitle')}</strong>
                    <span>{game.record
                      ? t('grove.leafRecord', { name: nameOf(game.record), count: game.record.leaves })
                      : t('grove.leafTeaser', { secs: LEAF_SECONDS })}</span>
                  </div>
                  <button type="button" className={styles.prize} data-state="play" onClick={play} disabled={playing}>
                    {t('grove.leafPlay')}
                  </button>
                </li>
              </ul>

              {/* The garden the won weeks leave */}
              <p className={styles.garden}>
                {game.wonCount > 0 ? t('grove.gardenWon', { count: game.wonCount }) : t('grove.gardenEmpty')}
                {game.next > 0 && ` ${t('grove.levelNext', { count: game.next })}`}
              </p>

              <details className={styles.rules}>
                <summary>{t('grove.how')} <ChevronDown size={15} aria-hidden="true" /></summary>
                <p>{t('grove.rule', { each: GOAL_PER_MEMBER, members: state.memberCount, share: MIN_SHARE })}</p>
                <p>{t('grove.howDrops', { mins: DROP_EVERY, need: BLOOM_DROPS })}</p>
                <p>{t('grove.howChests', { mins: PLAY_SHARE })}</p>
                <p>{t('grove.advantage', { rate: COINS_PER_SHARED_MINUTE, bonus: GOAL_BONUS })}</p>
                <p>{t('grove.resets')}</p>
              </details>
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

/** A present standing on the way to the goal, at `at` % of it. */
function Chest({ at, size, tone, coins, done, ready, open, busy, label, onOpen }) {
  return (
    <button type="button" className={styles.chest} style={{ left: `${at}%` }} aria-label={label} title={label}
      data-state={done ? 'done' : ready ? 'ready' : 'waiting'} disabled={!ready || busy} onClick={onOpen}>
      <GiftBox size={size} tone={tone} still={!ready} open={open} />
      {done && !open && <Check size={16} strokeWidth={3} aria-hidden="true" className={styles.tick} />}
      <span className={styles.worth}>{coins} <CoinIcon size={10} /></span>
    </button>
  );
}

/** A prize beside what wins it: waiting, ready to collect, or collected. */
function Prize({ coins, done, ready, busy, onCollect }) {
  const { t } = useTranslation();
  if (done) return <span className={styles.prize} data-state="done"><Check size={15} strokeWidth={3} aria-hidden="true" /> {t('grove.got')}</span>;
  return (
    <button type="button" className={styles.prize} data-state={ready ? 'ready' : 'waiting'} disabled={!ready || busy} onClick={onCollect}>
      {!ready && <Lock size={12} aria-hidden="true" />} +{coins} <CoinIcon size={12} />
    </button>
  );
}
