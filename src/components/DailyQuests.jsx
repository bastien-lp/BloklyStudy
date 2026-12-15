/**
 * DailyQuests — the three goals of the day, and the present they open.
 * --------------------------------------------------------------------------
 * Presentation only: the list, the progress and what can be collected come
 * from lib/dailyQuests (questState), the moves are the page's job.
 *
 * Each quest is a medallion whose ring fills with the progress, its sentence,
 * and one action: go there, collect, or nothing left to do. Once a day, one
 * of them can be swapped. The three collected open the present, worth more
 * each day in a row: the lanterns under it light up one full day at a time.
 *
 * Props: { state, busy (a move is being saved), onClaim(id, el), onGift(el),
 *   onSwap(id), onGo(tab) } — `el` is the button pressed, for the coins to fly from.
 */

import { motion } from 'motion/react';
import {
  ArrowRight, BookOpenCheck, CalendarCheck2, CalendarPlus, Check, GraduationCap, Hourglass, Layers, ListChecks,
  Play, RefreshCw, Repeat, Target, Users,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { GIFT_DAYS } from '../lib/dailyQuests';
import { CoinIcon } from './GardenScene';
import GiftBox from './GiftBox';
import styles from './DailyQuests.module.css';

const ICONS = {
  focus25: Play, focus60: Target, focus90: Target, full2: Layers, long45: Hourglass,
  review1: Repeat, review3: Repeat, exam25: GraduationCap, subjects2: BookOpenCheck,
  block1: CalendarCheck2, plan2: CalendarPlus, todo3: ListChecks, together25: Users,
};
const RING = 2 * Math.PI * 21;

/** One quest. */
function Quest({ quest, busy, onClaim, onSwap, onGo }) {
  const { t } = useTranslation();
  const Icon = ICONS[quest.id] || Target;
  const label = t(`quests.q_${quest.id}`, { goal: quest.goal, ...quest.about });
  return (
    <li className={styles.quest} data-kind={quest.kind} data-done={quest.done || undefined} data-claimed={quest.claimed || undefined}>
      <span className={styles.medal} aria-hidden="true">
        <svg viewBox="0 0 48 48">
          <circle cx="24" cy="24" r="21" className={styles.rail} />
          <motion.circle cx="24" cy="24" r="21" className={styles.ring} strokeDasharray={RING}
            initial={false} animate={{ strokeDashoffset: RING * (1 - quest.current / quest.goal) }}
            transition={{ duration: .7, ease: 'easeOut' }} />
        </svg>
        {quest.claimed ? <Check size={20} strokeWidth={3} /> : <Icon size={19} strokeWidth={2.1} />}
      </span>

      <div className={styles.text}>
        <p className={styles.label}>{label}</p>
        <p className={styles.meta}>
          <span className={styles.count}>
            {t(quest.mins ? 'quests.countMins' : 'quests.count', { current: quest.current, goal: quest.goal })}
          </span>
          {!quest.done && <span className={styles.worth}>+{quest.coins} <CoinIcon size={13} /></span>}
          {quest.swappable && (
            <button type="button" className={styles.swap} onClick={() => onSwap(quest.id)} disabled={busy}
              title={t('quests.swapHint')} aria-label={`${t('quests.swap')} · ${label}`}>
              <RefreshCw size={13} strokeWidth={2.4} aria-hidden="true" /> {t('quests.swap')}
            </button>
          )}
        </p>
      </div>

      {quest.claimed ? (
        <span className={styles.got}>{t('quests.claimed')}</span>
      ) : quest.claimable ? (
        <motion.button type="button" className={styles.claim} disabled={busy} onClick={e => onClaim(quest.id, e.currentTarget)}
          initial={{ scale: .85 }} animate={{ scale: 1 }} whileTap={{ scale: .95 }}>
          +{quest.coins} <CoinIcon size={15} />
          <span className={styles.sr}> {t('quests.claim')}</span>
        </motion.button>
      ) : (
        <button type="button" className={styles.go} onClick={() => onGo(quest.go)} aria-label={`${t('quests.go')} · ${label}`}>
          <ArrowRight size={19} strokeWidth={2.3} aria-hidden="true" />
        </button>
      )}
    </li>
  );
}

export default function DailyQuests({ state, busy, onClaim, onGift, onSwap, onGo }) {
  const { t } = useTranslation();
  const { quests, gift } = state;
  const done = quests.filter(q => q.done).length;

  return (
    <section className={styles.board} aria-labelledby="daily-quests">
      <div className={styles.list}>
        <header className={styles.head}>
          <h2 id="daily-quests">{t('quests.title')}</h2>
          <p>{state.allDone ? t('quests.allDone') : t('quests.progress', { done, total: quests.length })}</p>
        </header>
        <ul>
          {quests.map(quest => (
            <Quest key={quest.id} quest={quest} busy={busy} onClaim={onClaim} onSwap={onSwap} onGo={onGo} />
          ))}
        </ul>
      </div>

      <div className={styles.gift} data-ready={gift.ready || undefined}>
        <GiftBox tone="gold" size={76} open={gift.taken} still={!gift.ready} />
        <div className={styles.giftText}>
          <h3>{t('quests.giftTitle')}</h3>
          <p>{gift.taken ? t('quests.giftTaken')
            : gift.ready ? t('quests.giftReady')
            : t('quests.giftLeft', { count: gift.left })}</p>
        </div>
        {!gift.taken && (gift.ready ? (
          <motion.button type="button" className={styles.claim} disabled={busy} onClick={e => onGift(e.currentTarget)}
            initial={{ scale: .85 }} animate={{ scale: 1 }} whileTap={{ scale: .95 }}>
            {t('quests.giftOpen')} · +{gift.coins} <CoinIcon size={15} />
          </motion.button>
        ) : (
          <span className={styles.worth}>+{gift.coins} <CoinIcon size={15} /></span>
        ))}
        <div className={styles.streak}>
          <span className={styles.lanterns} aria-hidden="true">
            {Array.from({ length: GIFT_DAYS }, (_, i) => <i key={i} data-lit={i < gift.streak || undefined} />)}
          </span>
          <span>{gift.streak > 0 ? t('quests.streak', { count: gift.streak }) : t('quests.streakNone')}</span>
        </div>
      </div>
    </section>
  );
}
