/**
 * Leaderboard — XP rankings (all time / this week / today), with a podium,
 * the list, and the player's own row pinned when outside the top 20.
 * --------------------------------------------------------------------------
 * Moved from the former Stats page; it now lives in the Social tab
 * (PageGroups). Reads the `leaderboard` collection (top rows per tab,
 * server-side) and `leaderboard/{uid}` for the pinned row. Nothing is written.
 *
 * The day and the week pay coins to their first three (lib/podium): the steps
 * carry the prizes and a line says what counts. They are collected the day
 * after, through PodiumReward.
 *
 * Default export <RankingPanel> loads the player's own pseudo and photo from
 * `users/{uid}/data/main`, then draws <Leaderboard>.
 *
 * Props: { user, onOpenConv }
 */

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, getDoc, collection, getDocs, getCountFromServer, query, orderBy, limit, where } from '../firebase/firestore';
import { db } from '../firebase/config';
import UserProfileModal from './UserProfileModal';
import { useTranslation } from '../i18n';
import { Zap, Crown, Gift } from 'lucide-react';
import { dayKey, weekKey } from '../lib/dayKeys';
import { reportSaveError } from '../lib/notify';
import { resolveOwnPhoto } from '../lib/profilePhoto';
import { MIN_XP, PRIZES } from '../lib/podium';
import { GRACE_MS } from '../lib/focusPresence';
import { DAY_CAP_MIN } from '../lib/leaderboard';
import { CoinIcon } from './GardenScene';

// Podium metals. Small tinted accents rather than full backgrounds, so they
// stay readable whatever theme the player picked.
const PODIUM = [
  { metal: '#E3B341', height: 118 },  // 1st
  { metal: '#AEB7C2', height: 92 },   // 2nd
  { metal: '#C98A5B', height: 74 },   // 3rd
];

/** Deterministic avatar colour — same formula as before, so nobody's colour moves. */
const avatarHue = uid => (uid?.charCodeAt(0) * 47 || 0) % 360;

/**
 * A player's round avatar, with an accent ring when it's the current user.
 * `photoURL` comes from the `leaderboard/{uid}` document, which carries a
 * photo when it is a plain link (a Google account picture). An uploaded photo
 * is deliberately not published there (see lib/leaderboard.js), so those
 * players keep their initials here and their photo everywhere else.
 */
function PlayerAvatar({ uid, pseudo, size, isMe, ring, photoURL }) {
  const hue = avatarHue(uid);
  const shadow = isMe
    ? '0 0 0 2px var(--accent), 0 0 12px var(--accent-glow)'
    : ring ? `0 0 0 2px ${ring}` : 'none';
  if (photoURL) {
    return (
      <img src={photoURL} alt="" style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0,
        objectFit: 'cover', display: 'block', boxShadow: shadow }} />
    );
  }
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.42, fontWeight: 700, color: '#fff',
      background: `linear-gradient(150deg, hsl(${hue},62%,58%), hsl(${hue},58%,42%))`,
      boxShadow: shadow }}>
      {(pseudo || '?')[0].toUpperCase()}
    </div>
  );
}

/** The small "You" pill next to the current user's name. */
function YouPill({ label }) {
  return (
    <span style={{ flexShrink: 0, padding: '1px 7px', borderRadius: 99, fontSize: '.58rem', fontWeight: 800,
      letterSpacing: '.02em', background: 'var(--accent)', color: 'var(--bg-base)' }}>
      {label}
    </span>
  );
}

/**
 * The current user's row: the one line of the ranking that must be found at a
 * glance. Used in place inside the list, and pinned below it when the user is
 * outside the top 20.
 */
function MyRankRow({ rank, uid, pseudo, photoURL, xp, format, youLabel, caption }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .3, ease: 'easeOut' }}
      style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, margin: '6px 0',
        padding: '11px 14px 11px 12px', borderRadius: 14,
        background: 'linear-gradient(90deg, var(--accent-subtle), var(--bg-card-hover) 90%)',
        boxShadow: 'inset 0 0 0 1.5px var(--accent), 0 10px 24px -14px var(--accent-glow)' }}>
      <span style={{ minWidth: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '.74rem', fontWeight: 800, fontVariantNumeric: 'tabular-nums', padding: '0 4px', boxSizing: 'border-box',
        background: 'var(--accent)', color: 'var(--bg-base)' }}>{rank}</span>
      <PlayerAvatar uid={uid} pseudo={pseudo} size={36} isMe photoURL={photoURL} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: '.86rem', fontWeight: 800, color: 'var(--text-primary)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pseudo}</span>
          <YouPill label={youLabel} />
        </div>
        {caption && <div style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>{caption}</div>}
      </div>
      <XpValue value={xp} size=".82rem" format={format} />
    </motion.div>
  );
}

/** The lightning bolt that stands in for XP everywhere in the ranking. */
function XpValue({ value, size = '.75rem', format }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3,
      fontSize: size, fontWeight: 700, color: 'var(--xp-color)' }}>
      <Zap size={12} strokeWidth={2.6} fill="currentColor" style={{ flexShrink: 0 }} />
      {format(value || 0)}
    </span>
  );
}

// ── Leaderboard ──────────────────────────────────────────────────────────────
export function Leaderboard({ user, myPhoto, myPseudo, onOpenConv }) {
  const { t, formatNumber } = useTranslation();
  const [tab, setTab]         = useState('alltime');
  const [allRows, setAllRows] = useState(null); // null = not loaded yet
  const [viewUid, setViewUid] = useState(null); // { uid, pseudo }
  const [mine, setMine]       = useState(null); // my own leaderboard doc + all-time rank, for the pinned row

  // Field ranked per tab.
  const KEY_BY_TAB = { today: 'xpToday', week: 'xpThisWeek', alltime: 'xp' };

  // Fetch only the top rows for the active tab, server-side. `orderBy(field)`
  // + `limit()` on a single field uses Firestore's automatic index (no manual
  // composite index needed), so this reads a page of docs instead of the whole
  // collection. Re-fetches when the tab changes.
  //
  // The windowed tabs over-fetch more than the others: a player whose last
  // session was yesterday still carries yesterday's `xpToday`, so they sort
  // high and are then dropped below. Reading 60 leaves enough survivors.
  useEffect(() => {
    let alive = true;
    const key = KEY_BY_TAB[tab] || 'xp';
    const size = tab === 'alltime' ? 25 : 60;
    getDocs(query(collection(db, 'leaderboard'), orderBy(key, 'desc'), limit(size)))
      .then(snap => { if (alive) { const all = []; snap.forEach(d => all.push(d.data())); setAllRows(all); } })
      .catch(e => { reportSaveError(e, 'Leaderboard — load'); if (alive) setAllRows([]); });
    return () => { alive = false; };
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    if (!allRows) return [];
    const key = KEY_BY_TAB[tab] || 'xp';
    let all = allRows.filter(r => !r.hidden);

    // A stored `xpToday` only counts if it was stamped with the current day —
    // otherwise it is last session's figure, whenever that was. Same for the
    // week. Comparing the stamp is what makes these tabs actually refresh.
    if (tab === 'today') {
      const today = dayKey();
      all = all.filter(r => r.todayKey === today && (r.xpToday || 0) > 0);
    } else if (tab === 'week') {
      const week = weekKey();
      all = all.filter(r => r.weekKey === week && (r.xpThisWeek || 0) > 0);
    }

    all.sort((a, b) => (b[key] || 0) - (a[key] || 0));
    return all.slice(0, 20);
  }, [allRows, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // My own standing, for when I'm outside the top 20. The all-time rank is one
  // server-side count ("how many have more XP than me"); the windowed tabs
  // hold stale values from past days, so there the pinned row just says 20+.
  useEffect(() => {
    if (!user?.uid) return undefined;
    let alive = true;
    getDoc(doc(db, 'leaderboard', user.uid))
      .then(async snap => {
        const d = snap.exists() ? snap.data() : {};
        const above = await getCountFromServer(query(collection(db, 'leaderboard'), where('xp', '>', d.xp || 0)))
          .then(c => c.data().count).catch(() => null);
        if (alive) setMine({ ...d, rank: above === null ? null : above + 1 });
      })
      .catch(() => { if (alive) setMine({}); });
    return () => { alive = false; };
  }, [user?.uid]);

  const loading = allRows === null;
  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);
  const meInList = rows.some(r => r.uid === user?.uid);
  const myWindowXp = !mine ? 0
    : tab === 'today' ? (mine.todayKey === dayKey() ? mine.xpToday || 0 : 0)
    : tab === 'week' ? (mine.weekKey === weekKey() ? mine.xpThisWeek || 0 : 0)
    : mine.xp || 0;
  const myPinnedRank = tab === 'alltime' && mine?.rank ? mine.rank : `${rows.length}+`;
  const xpOf = r => (tab === 'today' ? r?.xpToday : tab === 'week' ? r?.xpThisWeek : r?.xp) || 0;
  // The coins of the first three, for the day and the week only.
  const prizes = tab === 'today' ? PRIZES.day : tab === 'week' ? PRIZES.week : null;
  const openProfile = r => setViewUid({ uid: r.uid, pseudo: r.pseudo || t('stats.anon') });

  const tabs = [
    { v: 'alltime', l: t('stats.tabAllTime') },
    { v: 'week',    l: t('stats.tabWeek') },
    { v: 'today',   l: t('stats.tabToday') },
  ];

  return (
    <div>
      {/* Période classée */}
      <div style={{ display: 'inline-flex', gap: 2, padding: 3, borderRadius: 20,
        background: 'var(--bg-card-hover)', marginBottom: 16 }}>
        {tabs.map(tt => {
          const active = tab === tt.v;
          return (
            <button key={tt.v} onClick={() => setTab(tt.v)}
              style={{ position: 'relative', padding: '6px 14px', borderRadius: 16, border: 'none',
                background: 'transparent', cursor: 'pointer', fontSize: '.72rem',
                fontWeight: active ? 700 : 500, transition: 'color .2s',
                color: active ? 'var(--bg-base)' : 'var(--text-muted)' }}>
              {active && (
                <motion.span layoutId="lbTabPill" transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  style={{ position: 'absolute', inset: 0, borderRadius: 16, background: 'var(--accent)' }} />
              )}
              <span style={{ position: 'relative' }}>{tt.l}</span>
            </button>
          );
        })}
      </div>

      {prizes && (
        <p style={{ display: 'flex', alignItems: 'flex-start', gap: 9, margin: '0 0 14px', fontSize: '.74rem', lineHeight: 1.55,
          color: 'var(--text-secondary)', textWrap: 'pretty' }}>
          <Gift size={16} strokeWidth={2.2} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>{t(tab === 'today' ? 'podium.prizeDay' : 'podium.prizeWeek')}</strong>{' '}
            {t('podium.rule', { silence: GRACE_MS / 60_000, hours: DAY_CAP_MIN / 60,
              min: MIN_XP[tab === 'today' ? 'day' : 'week'] / 10 })}
          </span>
        </p>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)', fontSize: '.82rem' }}>{t('common.loading')}</div>
      ) : rows.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)', fontSize: '.82rem' }}>{t('stats.noPlayers')}</div>
      ) : (
        <>
          {/* Podium — 2e, 1er, 3e, les marches poussent depuis le sol */}
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 6,
            padding: '8px 0 20px' }}>
            {[top3[1], top3[0], top3[2]].map((r, i) => {
              const rank = i === 1 ? 0 : i === 0 ? 1 : 2;
              const { metal, height } = PODIUM[rank];
              const isMe = r?.uid === user?.uid;
              const isWinner = rank === 0;
              if (!r) return null;
              return (
                <motion.div key={r.uid}
                  initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: rank * .08, duration: .4, ease: 'easeOut' }}
                  onClick={() => !isMe && openProfile(r)}
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7,
                    width: 92, cursor: isMe ? 'default' : 'pointer' }}>

                  {/* Couronne du vainqueur */}
                  <div style={{ height: 18, display: 'flex', alignItems: 'flex-end' }}>
                    {isWinner && (
                      <motion.span
                        animate={{ y: [0, -2.5, 0] }}
                        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                        style={{ color: metal, display: 'flex' }}>
                        <Crown size={18} strokeWidth={2.2} fill="currentColor" />
                      </motion.span>
                    )}
                  </div>

                  <div style={{ position: 'relative' }}>
                    {/* halo doré derrière le premier */}
                    {isWinner && (
                      <span aria-hidden="true" style={{ position: 'absolute', inset: -12, borderRadius: '50%',
                        background: `radial-gradient(circle, ${metal}40 0%, transparent 70%)` }} />
                    )}
                    <div style={{ position: 'relative' }}>
                      <PlayerAvatar uid={r.uid} pseudo={r.pseudo} size={isWinner ? 48 : 40}
                        isMe={isMe} ring={isMe ? null : metal} photoURL={isMe ? myPhoto : r.photoURL || null} />
                    </div>
                  </div>

                  <span style={{ fontSize: '.68rem', maxWidth: 88, textAlign: 'center',
                    fontWeight: isMe ? 800 : 600, color: isMe ? 'var(--accent)' : 'var(--text-secondary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.pseudo || t('stats.anon')}
                  </span>
                  {isMe && <YouPill label={t('stats.youBadge')} />}
                  <XpValue value={xpOf(r)} size=".7rem" format={formatNumber} />

                  {/* La marche : chiffre gravé, teinte du métal */}
                  <motion.div
                    initial={{ height: 0 }} animate={{ height }}
                    transition={{ delay: .12 + rank * .08, duration: .5, ease: [.22, 1, .36, 1] }}
                    style={{ width: '100%', borderRadius: '10px 10px 0 0', overflow: 'hidden',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, paddingTop: 10,
                      background: `linear-gradient(180deg, ${metal}33 0%, ${metal}0d 100%)`,
                      boxShadow: `inset 0 3px 0 ${metal}` }}>
                    <span style={{ fontSize: '1.5rem', fontWeight: 900, lineHeight: 1, color: metal, opacity: .85 }}>
                      {rank + 1}
                    </span>
                    {prizes && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '.74rem', fontWeight: 800,
                        color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                        +{formatNumber(prizes[rank])} <CoinIcon size={13} />
                      </span>
                    )}
                  </motion.div>
                </motion.div>
              );
            })}
          </div>

          {/* Le reste du classement — lignes alternées, sans cadre par ligne */}
          <div style={{ borderRadius: 12, overflow: 'hidden' }}>
            {rest.map((r, i) => {
              const isMe = r.uid === user?.uid;
              if (isMe) {
                return (
                  <MyRankRow key={r.uid} rank={i + 4} uid={r.uid} pseudo={r.pseudo || t('stats.anon')} photoURL={myPhoto}
                    xp={xpOf(r)} format={formatNumber} youLabel={t('stats.youBadge')} />
                );
              }
              return (
                <motion.div key={r.uid}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 8) * .03 }}
                  onClick={() => !isMe && openProfile(r)}
                  style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10,
                    padding: '9px 12px', cursor: isMe ? 'default' : 'pointer',
                    background: isMe ? 'var(--accent-subtle)'
                      : i % 2 ? 'transparent' : 'var(--bg-card-hover)' }}>
                  {/* liseré d'accent sur sa propre ligne, plutôt qu'un cadre complet */}
                  {isMe && (
                    <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 6, bottom: 6,
                      width: 3, borderRadius: 3, background: 'var(--accent)' }} />
                  )}
                  <span style={{ minWidth: 26, textAlign: 'center', fontSize: '.72rem', fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: isMe ? 'var(--accent)' : 'var(--text-muted)' }}>{i + 4}</span>
                  <PlayerAvatar uid={r.uid} pseudo={r.pseudo} size={28} isMe={false} photoURL={r.photoURL || null} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: '.8rem',
                    fontWeight: isMe ? 700 : 500,
                    color: isMe ? 'var(--accent)' : 'var(--text-secondary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.pseudo || t('stats.anon')} {isMe ? t('stats.me') : ''}
                  </span>
                  <XpValue value={xpOf(r)} format={formatNumber} />
                </motion.div>
              );
            })}
          </div>

          {/* Outside the top 20: my own row stays visible, pinned under the list. */}
          {!meInList && mine && !mine.hidden && (
            <>
              <div aria-hidden="true" style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '.8rem',
                letterSpacing: '.3em', padding: '4px 0 0' }}>···</div>
              <MyRankRow rank={myPinnedRank} uid={user?.uid} pseudo={mine.pseudo || myPseudo || t('stats.anon')} photoURL={myPhoto}
                xp={myWindowXp} format={formatNumber} youLabel={t('stats.youBadge')} caption={t('stats.yourPosition')} />
            </>
          )}
        </>
      )}

      <AnimatePresence>
        {viewUid && (
          <UserProfileModal targetUid={viewUid.uid} targetPseudo={viewUid.pseudo}
            user={user} onOpenConv={onOpenConv} onClose={() => setViewUid(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}

/** The leaderboard, with the player's own pseudo and photo read once. */
export default function RankingPanel({ user, onOpenConv }) {
  const [me, setMe] = useState(null);

  useEffect(() => {
    if (!user?.uid) return undefined;
    let alive = true;
    getDoc(doc(db, 'users', user.uid, 'data', 'main'))
      .then(snap => {
        const data = snap.exists() ? snap.data() : {};
        if (alive) setMe({ photo: resolveOwnPhoto(data, user), pseudo: data.profile?.pseudo || user.displayName });
      })
      .catch(() => { if (alive) setMe({ photo: null, pseudo: user.displayName }); });
    return () => { alive = false; };
  }, [user]);

  return <Leaderboard user={user} onOpenConv={onOpenConv} myPhoto={me?.photo || null} myPseudo={me?.pseudo} />;
}
