/**
 * Leaderboard — XP rankings (all time / this week / today): a podium, the
 * list of the top 20, and the player's own row, pinned under the list when
 * they are further down.
 * --------------------------------------------------------------------------
 * Lives in the Social tab (PageGroups). Reads the `leaderboard` collection;
 * nothing is written here (lib/leaderboard keeps it in step).
 *
 * WHAT EACH TAB RANKS (one source per tab, the same one the prizes use):
 *   - all time  → `xp`
 *   - the week  → `board.wYYYYWww`, this ISO week's focus XP
 *   - the day   → `board.dYYYYMMDD`, today's focus XP
 * The day and week totals are read from `board` under the key of the current
 * day or week, never from `xpToday` / `xpThisWeek`: those keep yesterday's
 * figure until the player's next session, so ordering by them put stale
 * players on top and left the real ones out of the 60 rows read.
 *
 * THE PLAYER'S OWN RANK is exact on every tab, wherever they are: one
 * server-side count ("how many have more") minus the hidden accounts above.
 * Accounts hidden from the ranking (profile setting) are skipped everywhere,
 * so the numbers shown match the order the prizes are paid in (lib/podium).
 *
 * Faces are drawn with UserAvatar (lib/avatars), the same as everywhere else.
 * Every row but mine can help that player's bamboo with one of my drops
 * (grove/HelpBambooButton, lib/bamboo); the podium does it from the profile.
 * The day and the week pay coins to their first three (lib/podium); the
 * steps show them, locked while the player is under the minimum of focus.
 *
 * Default export <RankingPanel>. Props: { user, onOpenConv }
 */

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, getDoc, collection, getDocs, getCountFromServer, query, orderBy, limit, where } from '../firebase/firestore';
import { db } from '../firebase/config';
import UserProfileModal from './UserProfileModal';
import UserAvatar from './UserAvatar';
import HelpBambooButton from './grove/HelpBambooButton';
import { useTranslation } from '../i18n';
import { Zap, Crown, Hourglass, Lock, Sprout } from 'lucide-react';
import { boardKeys } from '../lib/leaderboard';
import { reportSaveError } from '../lib/notify';
import { MIN_XP, PRIZES } from '../lib/podium';
import { formatDuration } from '../lib/duration';
import { CoinIcon } from './GardenScene';
import InfoTip from './InfoTip';
import styles from './Leaderboard.module.css';

/** Rows shown in the list. */
const SHOWN = 20;
/** Rows read: a few more than shown, so hidden accounts never shorten the list. */
const READ = 32;
/** XP of one minute of focus (lib/focusBank). */
const XP_PER_MIN = 10;

// Podium metals: small tinted accents, readable whatever theme is picked.
const METALS = ['#E3B341', '#AEB7C2', '#C98A5B'];
const STEP_HEIGHT = [104, 80, 64];

/**
 * What a tab ranks: the Firestore field path, and how to read it on a row.
 * Computed when a tab loads, so a page left open past midnight reads the new day.
 */
function rankField(tab) {
  if (tab === 'alltime') return { path: 'xp', read: r => Number(r?.xp) || 0 };
  const keys = boardKeys();
  const key = tab === 'today' ? keys.today : keys.thisWeek;
  return { path: `board.${key}`, read: r => Number(r?.board?.[key]) || 0 };
}

/** The accounts hidden from the ranking, read once per session (a short list). */
let hiddenJob = null;
function hiddenAccounts() {
  if (!hiddenJob) {
    hiddenJob = getDocs(query(collection(db, 'leaderboard'), where('hidden', '==', true), limit(300)))
      .then(snap => snap.docs.map(d => ({ uid: d.id, ...d.data() })))
      .catch(() => { hiddenJob = null; return []; });
  }
  return hiddenJob;
}

/** The top rows of a tab, hidden accounts and empty totals left out. */
async function loadBoard(field) {
  const snap = await getDocs(query(collection(db, 'leaderboard'), orderBy(field.path, 'desc'), limit(READ)));
  const rows = [];
  snap.forEach(d => {
    const r = d.data();
    const value = field.read(r);
    if (!r.hidden && value > 0) rows.push({ uid: d.id, pseudo: r.pseudo || '', photoURL: r.photoURL || null, value });
  });
  return rows.slice(0, SHOWN);
}

/** My own total and exact rank on a tab (rank null when unranked or unknown). */
async function loadMine(uid, field) {
  const snap = await getDoc(doc(db, 'leaderboard', uid));
  const d = snap.exists() ? snap.data() : {};
  const value = field.read(d);
  const base = { value, hidden: !!d.hidden, pseudo: d.pseudo || '', rank: null };
  if (d.hidden || value <= 0) return base;
  try {
    const [above, hidden] = await Promise.all([
      getCountFromServer(query(collection(db, 'leaderboard'), where(field.path, '>', value))).then(c => c.data().count),
      hiddenAccounts(),
    ]);
    const hiddenAbove = hidden.filter(h => h.uid !== uid && field.read(h) > value).length;
    return { ...base, rank: Math.max(1, above - hiddenAbove + 1) };
  } catch {
    return base;
  }
}

/** Milliseconds until the day or the ISO week (Monday 00:00, local) turns over. */
function msUntilReset(tab, now = new Date()) {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  if (tab === 'week') end.setDate(end.getDate() + ((8 - end.getDay()) % 7));
  return end - now;
}

/** The lightning bolt that stands for XP everywhere in the ranking. */
function XpValue({ value, format, big = false }) {
  return (
    <span className={styles.xp} data-big={big || undefined}>
      <Zap size={big ? 13 : 12} strokeWidth={2.6} fill="currentColor" aria-hidden="true" />
      {format(value || 0)}
    </span>
  );
}

/** One seat of the podium (or an empty one, keeping the podium's shape). */
function Seat({ row, place, isMe, prize, locked, lockedLabel, format, youLabel, anon, freeLabel, onOpen }) {
  const metal = METALS[place];
  const first = place === 0;
  return (
    <motion.button type="button" className={styles.seat} style={{ '--metal': metal }}
      data-place={place + 1} data-me={isMe || undefined} data-empty={row ? undefined : ''}
      disabled={!row || isMe} onClick={() => row && onOpen(row)}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: [.1, 0, .18][place], duration: .42, ease: [.22, 1, .36, 1] }}>
      <span className={styles.crown} aria-hidden="true">
        {first && row && <Crown size={18} strokeWidth={2.2} fill="currentColor" />}
      </span>
      <span className={styles.faceWrap}>
        {row
          ? <UserAvatar uid={row.uid} pseudo={row.pseudo || anon} size={first ? 58 : 46} hint={row.photoURL}
              ring={isMe ? 'var(--accent)' : metal} />
          : <span className={styles.emptyFace} style={{ width: first ? 58 : 46, height: first ? 58 : 46 }} />}
      </span>
      <span className={styles.seatName}>{row ? row.pseudo || anon : freeLabel}</span>
      {row ? (
        <span className={styles.seatMeta}>
          {isMe && <span className={styles.you}>{youLabel}</span>}
          <XpValue value={row.value} format={format} />
        </span>
      ) : <span className={styles.seatMeta} aria-hidden="true">&nbsp;</span>}
      <motion.span className={styles.step} initial={{ height: 0 }} animate={{ height: STEP_HEIGHT[place] }}
        transition={{ delay: .08 + place * .06, duration: .55, ease: [.22, 1, .36, 1] }}>
        <span className={styles.stepRank}>{place + 1}</span>
        {prize != null && (
          <span className={styles.prize} data-locked={locked || undefined} title={locked ? lockedLabel : undefined}>
            {locked && <Lock size={10} strokeWidth={2.6} aria-hidden="true" />}
            +{format(prize)} <CoinIcon size={12} />
          </span>
        )}
      </motion.span>
    </motion.button>
  );
}

/** A row of the list; the player's own is highlighted and not clickable. */
function Row({ rank, row, isMe, best, caption, format, youLabel, anon, onOpen, index = 0, user = null }) {
  const share = best > 0 ? Math.max(.04, Math.min(1, row.value / best)) : 0;
  return (
    <motion.li className={styles.rowWrap} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 10) * .025, duration: .3, ease: 'easeOut' }}>
      <button type="button" className={styles.row} data-me={isMe || undefined} disabled={isMe}
        onClick={() => onOpen(row)}>
        <span className={styles.rank}>{rank}</span>
        <UserAvatar uid={row.uid} pseudo={row.pseudo || anon} size={34} hint={row.photoURL} />
        <span className={styles.who}>
          <span className={styles.rowName}>
            <span className={styles.ellipsis}>{row.pseudo || anon}</span>
            {isMe && <span className={styles.you}>{youLabel}</span>}
          </span>
          {caption
            ? <span className={styles.caption}>{caption}</span>
            : <span className={styles.bar} aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></span>}
        </span>
        <XpValue value={row.value} format={format} />
      </button>
      {/* "Aider son bambou": one of my drops for theirs (lib/bamboo); my own row keeps the room */}
      <span className={styles.help}>
        {!isMe && user && <HelpBambooButton user={user} targetUid={row.uid} name={row.pseudo || anon} variant="icon" />}
      </span>
    </motion.li>
  );
}

/** Loading placeholder: the shape of the podium and a few rows. */
function Skeleton() {
  return (
    <div aria-hidden="true">
      <div className={styles.podium}>
        {[1, 0, 2].map(p => (
          <div key={p} className={styles.seat} data-skel="">
            <span className={`${styles.skel} ${styles.skelFace}`} style={{ width: p ? 46 : 58, height: p ? 46 : 58 }} />
            <span className={styles.skel} style={{ width: '70%', height: 10 }} />
            <span className={`${styles.skel} ${styles.step}`} style={{ height: STEP_HEIGHT[p] }} />
          </div>
        ))}
      </div>
      <div className={styles.list} style={{ marginTop: 14 }}>
        {[0, 1, 2, 3].map(i => <div key={i} className={styles.skel} style={{ height: 44, borderRadius: 14, opacity: 1 - i * .18 }} />)}
      </div>
    </div>
  );
}

// ── Leaderboard ──────────────────────────────────────────────────────────────
export function Leaderboard({ user, onOpenConv }) {
  const { t, lang, formatNumber } = useTranslation();
  const [tab, setTab] = useState('alltime');
  const [boards, setBoards] = useState({}); // tab → rows (kept, so going back to a tab is instant)
  const [mine, setMine] = useState({});     // tab → { value, rank, hidden, pseudo }
  const [viewUid, setViewUid] = useState(null);
  const [reload, setReload] = useState(0);  // bumped when the page comes back to the front
  const [, setClock] = useState(0);         // re-renders the countdown every minute

  const uid = user?.uid;
  const canRank = !!uid && !user?.isGuest;

  useEffect(() => {
    let alive = true;
    const field = rankField(tab);
    loadBoard(field)
      .then(rows => { if (alive) setBoards(b => ({ ...b, [tab]: rows })); })
      .catch(e => { reportSaveError(e, 'Leaderboard — load'); if (alive) setBoards(b => ({ ...b, [tab]: b[tab] || [] })); });
    if (canRank) {
      loadMine(uid, field)
        .then(m => { if (alive) setMine(x => ({ ...x, [tab]: m })); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [tab, uid, canRank, reload]);

  // Back from a session in another tab or app: the standings may have moved.
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') setReload(n => n + 1); };
    document.addEventListener('visibilitychange', onShow);
    const id = setInterval(() => setClock(n => n + 1), 60000);
    return () => { document.removeEventListener('visibilitychange', onShow); clearInterval(id); };
  }, []);

  const rows = boards[tab];
  const me = mine[tab];
  const loading = rows === undefined;
  const anon = t('stats.anon');
  const youLabel = t('stats.youBadge');
  const period = tab === 'today' ? 'day' : tab === 'week' ? 'week' : null;
  const prizes = period ? PRIZES[period] : null;
  const minTime = p => formatDuration(MIN_XP[p] / XP_PER_MIN / 60, lang);
  const openProfile = r => setViewUid({ uid: r.uid, pseudo: r.pseudo || anon });

  const myIndex = rows ? rows.findIndex(r => r.uid === uid) : -1;
  const best = rows?.[0]?.value || 0;

  /** Under my own row: how far the next place is (or my lead). */
  function myCaption(index) {
    if (!rows) return null;
    if (index === 0) {
      const second = rows[1];
      return second ? t('ranking.leading', { xp: formatNumber(rows[0].value - second.value) }) : null;
    }
    const above = rows[index - 1];
    const gap = above.value - rows[index].value;
    return gap > 0
      ? t('ranking.behind', { xp: formatNumber(gap), name: above.pseudo || anon })
      : t('ranking.tied', { name: above.pseudo || anon });
  }

  // The time left before the day or the week starts over.
  const left = period ? msUntilReset(tab) : 0;
  const leftHours = left / 3600000;
  const leftLabel = leftHours >= 24
    ? t('ranking.daysLeft', { d: Math.floor(leftHours / 24), h: Math.floor(leftHours % 24) })
    : formatDuration(Math.max(1 / 60, leftHours), lang);

  const tabs = [
    { v: 'alltime', l: t('stats.tabAllTime') },
    { v: 'week',    l: t('stats.tabWeek') },
    { v: 'today',   l: t('stats.tabToday') },
  ];

  const pinned = canRank && me && !me.hidden && rows && myIndex < 0;
  const lastShown = rows?.[rows.length - 1];

  return (
    <div className={styles.board}>
      <div className={styles.head}>
        <div className={styles.tabs} role="tablist" aria-label={t('groups.tabRanking')}>
          {tabs.map(tt => {
            const active = tab === tt.v;
            return (
              <button key={tt.v} type="button" role="tab" aria-selected={active} className={styles.tab}
                onClick={() => setTab(tt.v)}>
                {active && (
                  <motion.span layoutId="lbTabPill" className={styles.tabPill}
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }} />
                )}
                <span className={styles.tabLabel}>{tt.l}</span>
              </button>
            );
          })}
        </div>
        <InfoTip label={t('podium.howTo')}>
          {['day', 'week'].map(p => (
            <p key={p}>
              <strong>{t(p === 'day' ? 'podium.prizeDay' : 'podium.prizeWeek')}</strong>{' '}
              {t('podium.rule', { prizes: PRIZES[p].map(n => formatNumber(n)).join(' · '), time: minTime(p) })}
            </p>
          ))}
          <p>{t('podium.when')}</p>
        </InfoTip>
        {period && (
          <span className={styles.ends}>
            <Hourglass size={13} strokeWidth={2.2} aria-hidden="true" />
            {t('ranking.endsIn', { time: leftLabel })}
          </span>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: .16 }}>
          {loading ? <Skeleton /> : rows.length === 0 ? (
            <div className={styles.empty}>
              <span className={styles.emptyIcon}><Sprout size={26} strokeWidth={2} aria-hidden="true" /></span>
              <span className={styles.emptyTitle}>
                {tab === 'today' ? t('ranking.emptyToday') : tab === 'week' ? t('ranking.emptyWeek') : t('stats.noPlayers')}
              </span>
              {period && <span>{t('ranking.emptyCta')}</span>}
            </div>
          ) : (
            <>
              <div className={styles.podium}>
                {[1, 0, 2].map(place => {
                  const row = rows[place] || null;
                  return (
                    <Seat key={row?.uid || `free${place}`} row={row} place={place} isMe={!!row && row.uid === uid}
                      prize={prizes ? prizes[place] : null}
                      locked={!!prizes && (!row || row.value < MIN_XP[period])}
                      lockedLabel={period ? t('ranking.prizeFrom', { time: minTime(period) }) : ''}
                      format={formatNumber} youLabel={youLabel} anon={anon} freeLabel={t('ranking.freeSeat')}
                      onOpen={openProfile} />
                  );
                })}
              </div>
              {myIndex >= 0 && myIndex < 3 && myCaption(myIndex) && (
                <p className={styles.podiumNote}>{myCaption(myIndex)}</p>
              )}

              {rows.length > 3 && (
                <ol className={styles.list} start={4} aria-label={t('groups.tabRanking')}>
                  {rows.slice(3).map((r, i) => (
                    <Row key={r.uid} index={i} rank={i + 4} row={r} isMe={r.uid === uid} best={best} user={canRank ? user : null}
                      caption={r.uid === uid ? myCaption(i + 3) : null}
                      format={formatNumber} youLabel={youLabel} anon={anon} onOpen={openProfile} />
                  ))}
                </ol>
              )}

              {/* Further down: my own row stays in sight, with my real rank. */}
              {pinned && (
                <div className={styles.pinned}>
                  <ol className={styles.list}>
                    <Row rank={me.rank ?? (me.value > 0 ? `${rows.length}+` : '–')}
                      row={{ uid, pseudo: me.pseudo || user?.displayName || '', photoURL: null, value: me.value }}
                      isMe best={best} format={formatNumber} youLabel={youLabel} anon={anon} onOpen={() => {}}
                      caption={me.value <= 0 && period
                        ? (period === 'day' ? t('ranking.notRankedDay') : t('ranking.notRankedWeek'))
                        : rows.length >= SHOWN && lastShown
                          ? t('ranking.toTop', { xp: formatNumber(Math.max(1, lastShown.value - me.value)), n: SHOWN })
                          : t('stats.yourPosition')} />
                  </ol>
                </div>
              )}
            </>
          )}
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {viewUid && (
          <UserProfileModal targetUid={viewUid.uid} targetPseudo={viewUid.pseudo}
            user={user} onOpenConv={onOpenConv} onClose={() => setViewUid(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/** The ranking panel of the Social tab. */
export default function RankingPanel({ user, onOpenConv }) {
  return <Leaderboard user={user} onOpenConv={onOpenConv} />;
}
