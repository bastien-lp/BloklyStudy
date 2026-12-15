/**
 * DevPanel — administration console (administrators only).
 * --------------------------------------------------------------------------
 * Opened from the logo (triple-click + code) and gated on an admin uid, which
 * is what the Firestore rules actually enforce: showing these controls to
 * anyone else would only produce writes the server refuses.
 *
 * What it does:
 *   - Stats   : live figures derived from the public `leaderboard` collection
 *   - En ligne: who is connected right now and what each account uses
 *   - Users   : inspect and adjust a player's XP / level / streak, and their
 *               coin balance (users/{uid}/data/reserve.coins); give or take
 *               back the two donation badges; leave a present of coins at
 *               their house (reserve.gifts, lib/houseGifts). These writes need
 *               the Firestore rules to let an administrator in `reserve` and
 *               `leaderboard`
 *   - Groups  : inspect groups, and delete one with its messages
 *   - Themes  : unlock every theme for the current session (local only)
 *   - Config  : the announcement banner, the maintenance switch, which
 *               features of the app are open, and a push notification sent
 *               to everyone with a registered device (through the worker:
 *               lib/notifications.js sendBroadcast; tested on my own
 *               devices first, sent after typing a confirmation word)
 *
 * Two deliberate choices:
 *   - Text stays in French and is NOT routed through i18n. This console is
 *     seen by administrators only, never by a student, so translating it into
 *     four locales would be upkeep with no reader.
 *   - Surfaces use the theme tokens so the console follows the app's theme,
 *     but the chrome keeps a fixed orange: this is a destructive surface and
 *     it should never blend into the ordinary UI.
 *
 * Every write reports its failure (`reportSaveError`) instead of being
 * swallowed — a silent no-op is the worst possible outcome for an admin tool.
 */

import { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  collection, getDocs, getCountFromServer, doc, updateDoc, deleteDoc,
  getDoc, setDoc, writeBatch, query, limit as qLimit, runTransaction,
} from '../firebase/firestore';
import {
  BarChart3, Users as UsersIcon, MessageSquare, Palette, Settings, Radio,
  RefreshCw, Search, Copy, Trash2, Save, X, AlertTriangle, Megaphone, Wrench, ToggleRight,
  Send, BellRing, Gift, HeartHandshake,
} from 'lucide-react';
import { auth, db } from '../firebase/config';
import { THEMES, FONTS } from '../themes/themes';
import { badgeById, knownBadges } from '../data/badges';
import { levelFromXp } from '../data/levels';
import { hasHarvester } from '../lib/bambooGarden';
import { reportSaveError, notify } from '../lib/notify';
import { GIFT_MAX, readGifts, sendHouseGift } from '../lib/houseGifts';
import { sendPrivateMessage } from '../lib/privateMessages';
import { broadcastReach, sendBroadcast, sendTestNotification } from '../lib/notifications';
import { useTranslation } from '../i18n';
import { FEATURES, FEATURE_IDS, readFeatures, isEnabled } from '../lib/features';
import { DEV, fmt, inputStyle } from '../lib/devConsole';
import { StatCard, Chip, Spinner, Empty, ToolButton } from './devUI';
import DevLive from './DevLive';
import GroupEmblem from './GroupEmblem';
import BadgeIcon from './BadgeIcon';

/** The badges that thank a donation (data/badges "Support"): given by hand. */
const DONATION_BADGES = [
  { id: 'soutien', label: 'Soutien' },
  { id: 'grand_mecene', label: 'Grand mécène' },
];

/** ISO day key for a Firestore ISO string, or '' when absent. */
const dayOf = iso => (typeof iso === 'string' ? iso.slice(0, 10) : '');

/**
 * How many members a group has. `members` is a MAP (uid → info) and
 * `memberIds` the array — reading `.length` off the map, as this panel used
 * to, always yielded 0.
 */
function memberCount(g) {
  if (Array.isArray(g?.memberIds)) return g.memberIds.length;
  if (g?.members && typeof g.members === 'object') return Object.keys(g.members).length;
  return 0;
}

/**
 * Irreversible action guard. The operator must type the exact confirmation
 * word before the button arms — a single mis-click cannot destroy anything.
 */
function DangerZone({ title, description, confirmWord, actionLabel, onConfirm, busy, disabled = false, icon = Trash2 }) {
  const [typed, setTyped] = useState('');
  const armed = typed.trim() === confirmWord;

  return (
    <div style={{
      marginTop: 'auto', padding: 12, borderRadius: 12,
      background: 'var(--bg-card)', border: '1px solid var(--danger)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
        <AlertTriangle size={13} strokeWidth={2.4} style={{ color: 'var(--danger)' }} />
        <span style={{ fontSize: '.7rem', fontWeight: 800, color: 'var(--danger)' }}>{title}</span>
      </div>
      <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 8 }}>
        {description}
      </div>
      <div style={{ fontSize: '.65rem', color: 'var(--text-muted)', marginBottom: 5 }}>
        Tape <b style={{ color: 'var(--danger)' }}>{confirmWord}</b> pour confirmer.
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input value={typed} onChange={e => setTyped(e.target.value)}
          placeholder={confirmWord} style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
        <ToolButton icon={icon} tone="var(--danger)" disabled={!armed || busy || disabled}
          onClick={() => { onConfirm(); setTyped(''); }}>
          {busy ? '…' : actionLabel}
        </ToolButton>
      </div>
    </div>
  );
}

// ── Data loading ────────────────────────────────────────────────────────────

/**
 * Fetch once on mount, plus a manual refresh.
 *
 * The fetchers are plain async functions declared at module level, and the
 * effect's synchronous path performs NO setState — every state change happens
 * in a promise callback. That is what keeps mounting from triggering the
 * cascading re-render React warns about.
 */
function useLoader(fetcher, context) {
  const [state, setState] = useState({ data: null, loading: true, error: false });

  const run = useCallback(() => fetcher()
    .then(data => setState({ data, loading: false, error: false }))
    .catch(e => {
      reportSaveError(e, context);
      setState({ data: null, loading: false, error: true });
    }), [fetcher, context]);

  useEffect(() => { run(); }, [run]);

  // From an event handler, so a synchronous setState is fine here.
  const refresh = useCallback(() => {
    setState(s => ({ ...s, loading: true }));
    run();
  }, [run]);

  /** Patch the loaded data locally (after a delete, say) without refetching. */
  const patch = useCallback(fn => setState(s => ({ ...s, data: fn(s.data) })), []);

  return { ...state, refresh, patch };
}

/** All leaderboard documents, richest first. */
async function fetchLeaderboard() {
  const snap = await getDocs(collection(db, 'leaderboard'));
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => (b.xp || 0) - (a.xp || 0));
  return list;
}

/**
 * Console figures. Computed here rather than during render because it reads
 * the clock — a render must stay pure.
 */
async function fetchStats() {
  const users = await fetchLeaderboard();
  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();

  const totalXp = users.reduce((s, u) => s + (Number(u.xp) || 0), 0);
  // `updatedAt` is stamped by every leaderboard sync, i.e. by every finished
  // focus session — the closest thing to an activity signal this doc carries.
  const activeToday = users.filter(u => dayOf(u.updatedAt) === today).length;
  const activeWeek = users.filter(u => {
    const d = dayOf(u.updatedAt);
    return d ? (now - new Date(d).getTime()) < 7 * 86400e3 : false;
  }).length;
  // xpToday only means anything while its stored day key is still today.
  const xpToday = users.reduce(
    (s, u) => s + (u.todayKey === today ? (Number(u.xpToday) || 0) : 0), 0);

  return {
    total: users.length,
    totalXp,
    activeToday,
    activeWeek,
    xpToday,
    avgXp: users.length ? Math.round(totalXp / users.length) : 0,
    top: users.slice(0, 5),
  };
}

/** All group documents, biggest first. Messages are NOT read (see TabGroups). */
async function fetchGroups() {
  const snap = await getDocs(collection(db, 'groups'));
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => memberCount(b) - memberCount(a));
  return list;
}

/** The app-wide config document, with safe defaults when it does not exist. */
async function fetchConfig() {
  const snap = await getDoc(doc(db, 'config', 'app'));
  const d = snap.exists() ? snap.data() : {};
  return {
    systemMessage: typeof d.systemMessage === 'string' ? d.systemMessage : '',
    maintenance: d.maintenance === true,
    features: readFeatures(d),
  };
}

/** Two-column master/detail layout shared by the Users and Groups tabs. */
function MasterDetail({ list, detail }) {
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
      gap: 12, height: '100%', minHeight: 0,
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto', minHeight: 0 }}>
        {list}
      </div>
      <div style={{
        display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', minHeight: 0,
        padding: 14, borderRadius: 12, background: 'var(--bg-card)', border: '1px solid var(--border)',
      }}>
        {detail}
      </div>
    </div>
  );
}

// ── Tab: Stats ──────────────────────────────────────────────────────────────

/**
 * Figures derived from `leaderboard`, the only collection an admin can read in
 * bulk. Every metric below maps to a field that document really carries —
 * the previous version counted `lastSeen` and a `theme` that are never
 * written, so "active today" and "popular theme" were permanently wrong.
 */
function TabStats() {
  const { data: stats, loading, error, refresh } = useLoader(fetchStats, 'DevPanel — stats');

  if (loading) return <Spinner />;
  if (error || !stats) return <Empty>Lecture impossible. Vérifie tes droits et ta connexion.</Empty>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ToolButton icon={RefreshCw} onClick={refresh}>Rafraîchir</ToolButton>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 10 }}>
        <StatCard label="Comptes classés" value={fmt(stats.total)} />
        <StatCard label="XP total généré" value={fmt(stats.totalXp)} color="var(--xp-color)" />
        <StatCard label="Actifs aujourd'hui" value={fmt(stats.activeToday)} color="#27AE60"
          sub="session terminée aujourd'hui" />
        <StatCard label="Actifs sur 7 jours" value={fmt(stats.activeWeek)} color="#27AE60" />
        <StatCard label="XP gagné aujourd'hui" value={fmt(stats.xpToday)} color="var(--xp-color)" />
        <StatCard label="XP moyen par compte" value={fmt(stats.avgXp)} color="#9B59B6" />
      </div>

      <div>
        <div style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
          Top 5
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {stats.top.length === 0 && <Empty>Aucun compte classé.</Empty>}
          {stats.top.map((u, i) => (
            <div key={u.id} style={{
              display: 'flex', alignItems: 'center', gap: 10, padding: '7px 11px',
              borderRadius: 9, background: 'var(--bg-card)', border: '1px solid var(--border)',
            }}>
              <span style={{ fontSize: '.7rem', fontWeight: 800, color: 'var(--text-muted)', width: 18 }}>
                {i + 1}
              </span>
              <span style={{
                flex: 1, minWidth: 0, fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {u.pseudo || '—'}
              </span>
              {u.hidden && <Chip color="var(--text-muted)">masqué</Chip>}
              <span style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--xp-color)' }}>
                {fmt(u.xp)} XP
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Tab: Users ──────────────────────────────────────────────────────────────

function TabUsers() {
  const { data, loading, refresh, patch } = useLoader(fetchLeaderboard, 'DevPanel — users');
  const users = data || [];
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState({ xp: 0, level: 1, streak: 0 });
  const [dm, setDm] = useState('');          // body of the private message
  const [sendingDm, setSendingDm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [coinsForm, setCoinsForm] = useState('');   // the coin balance being edited
  const [savingCoins, setSavingCoins] = useState(false);
  const [giftForm, setGiftForm] = useState({ coins: '1000', note: '' });
  const [sendingGift, setSendingGift] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(null); // the donation badge being written

  async function openUser(uid) {
    setDetailLoading(true);
    setSelected({ uid });
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'data', 'main'));
      const d = snap.exists() ? snap.data() : {};
      setSelected({ uid, exists: snap.exists(), ...d });
      setForm({ xp: d.xp || 0, level: d.level || 1, streak: d.streak || 0 });
    } catch (e) {
      reportSaveError(e, 'DevPanel — user detail');
      setSelected({ uid, exists: false });
    }
    // The coins live in the reserve document, read on its own: a refusal
    // there must not hide the rest of the account. null = could not be read.
    let reserve = null;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'data', 'reserve'));
      const r = snap.exists() ? snap.data() : {};
      reserve = { coins: Number(r.coins) || 0, harvester: hasHarvester(r.purchasedCounts), gifts: readGifts(r).length };
    } catch (e) { reportSaveError(e, 'DevPanel — user reserve'); }
    setSelected(s => (s?.uid === uid ? { ...s, reserve } : s));
    setCoinsForm(String(reserve?.coins ?? 0));
    setDetailLoading(false);
  }

  /**
   * Sets the account's coin balance. Only `coins` is written (merge), so the
   * grove, the purchases and the house are left as they are.
   */
  async function saveCoins() {
    if (!selected?.uid || savingCoins) return;
    const coins = Math.max(0, parseInt(coinsForm, 10) || 0);
    setSavingCoins(true);
    try {
      await setDoc(doc(db, 'users', selected.uid, 'data', 'reserve'), { coins }, { merge: true });
      setSelected(s => ({ ...s, reserve: { ...(s.reserve || {}), coins } }));
      setCoinsForm(String(coins));
    } catch (e) { reportSaveError(e, 'DevPanel — save coins'); }
    setSavingCoins(false);
  }

  /** Leaves a wrapped present at the account's house; opening it pays the coins. */
  async function sendGift() {
    const coins = parseInt(giftForm.coins, 10) || 0;
    if (!selected?.uid || sendingGift || coins < 1) return;
    setSendingGift(true);
    try {
      await sendHouseGift(selected.uid, { coins, note: giftForm.note });
      setSelected(s => ({ ...s, reserve: { ...(s.reserve || {}), gifts: (s.reserve?.gifts || 0) + 1 } }));
      setGiftForm(f => ({ ...f, note: '' }));
      notify('system.giftSent', 'success');
    } catch (e) { reportSaveError(e, 'DevPanel — house gift'); }
    setSendingGift(false);
  }

  /**
   * Gives a donation badge with its bonus XP, or takes both back. Read and
   * written as one, so a session banked meanwhile is not lost and the bonus
   * is never counted twice.
   */
  async function toggleBadge(id) {
    if (!selected?.uid || badgeBusy) return;
    setBadgeBusy(id);
    const uid = selected.uid;
    const bonus = badgeById(id)?.xp || 0;
    try {
      const next = await runTransaction(db, async tx => {
        const ref = doc(db, 'users', uid, 'data', 'main');
        const d = (await tx.get(ref)).data() || {};
        const owned = Array.isArray(d.earnedBadges) ? d.earnedBadges : [];
        const had = owned.includes(id);
        const xp = Math.max(0, (Number(d.xp) || 0) + (had ? -bonus : bonus));
        const change = {
          earnedBadges: had ? owned.filter(b => b !== id) : [...owned, id],
          xp, level: levelFromXp(xp).level,
        };
        tx.update(ref, change);
        return change;
      });
      await setDoc(doc(db, 'leaderboard', uid), { xp: next.xp }, { merge: true });
      patch(list => (list || []).map(u => u.id === uid ? { ...u, xp: next.xp } : u));
      setSelected(s => (s?.uid === uid ? { ...s, ...next } : s));
      setForm(f => ({ ...f, xp: next.xp, level: next.level }));
    } catch (e) { reportSaveError(e, 'DevPanel — donation badge'); }
    setBadgeBusy(null);
  }

  /**
   * Write the adjusted values back. The level is DERIVED from the XP with the
   * same function the app uses, so an admin edit can no longer leave a player
   * on a level their XP does not support.
   */
  async function saveUser() {
    if (!selected?.uid) return;
    setSaving(true);
    const xp = Math.max(0, parseInt(form.xp, 10) || 0);
    const streak = Math.max(0, parseInt(form.streak, 10) || 0);
    const level = levelFromXp(xp).level;
    try {
      await updateDoc(doc(db, 'users', selected.uid, 'data', 'main'), { xp, level, streak });
      // Keep the public standing in step; it carries xp only.
      await setDoc(doc(db, 'leaderboard', selected.uid), { xp }, { merge: true });
      patch(list => (list || []).map(u => u.id === selected.uid ? { ...u, xp } : u));
      setSelected(s => ({ ...s, xp, level, streak }));
      setForm(f => ({ ...f, level }));
    } catch (e) { reportSaveError(e, 'DevPanel — save user'); }
    setSaving(false);
  }

  /**
   * Send a private message to the selected account, friendship or not.
   *
   * It lands in the ordinary conversation between the two accounts
   * (privateMessages/{convId}/messages) and reads as a normal message on the
   * other side — nothing marks it as coming from a panel. The recipient sees
   * the thread even without being a friend, because PageGroups always watches
   * the conversation with an administrator.
   *
   * Errors are surfaced, never swallowed: if the Firestore rules refuse a DM
   * between two accounts that are not friends, this is where it shows.
   */
  async function sendDm() {
    const me = auth.currentUser;
    if (!me || !selected?.uid || !dm.trim() || sendingDm) return;
    setSendingDm(true);
    try {
      await sendPrivateMessage({
        fromUid: me.uid,
        fromPseudo: me.displayName || me.email?.split('@')[0] || 'Admin',
        toUid: selected.uid,
        text: dm,
      });
      setDm('');
      notify('system.dmSent', 'success');
    } catch (e) {
      reportSaveError(e, 'DevPanel — private message');
    }
    setSendingDm(false);
  }

  async function removeFromLeaderboard(uid) {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'leaderboard', uid));
      patch(list => (list || []).filter(u => u.id !== uid));
      if (selected?.uid === uid) setSelected(null);
    } catch (e) { reportSaveError(e, 'DevPanel — remove from leaderboard'); }
    setBusy(false);
  }

  const q = search.trim().toLowerCase();
  const filtered = q
    ? users.filter(u => (u.pseudo || '').toLowerCase().includes(q) || u.id.toLowerCase().includes(q))
    : users;


  return (
    <MasterDetail
      list={
        <>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search size={13} style={{
                position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)',
                color: 'var(--text-muted)', pointerEvents: 'none',
              }} />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Pseudo ou uid…"
                style={{ ...inputStyle, width: '100%', paddingLeft: 28 }} />
            </div>
            <ToolButton icon={RefreshCw} onClick={refresh} />
          </div>

          {loading ? <Spinner /> : filtered.length === 0 ? (
            <Empty>Aucun compte ne correspond.</Empty>
          ) : filtered.map(u => {
            const active = selected?.uid === u.id;
            return (
              <motion.div key={u.id} whileHover={{ x: 2 }} onClick={() => openUser(u.id)}
                style={{
                  padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10,
                  background: active ? 'var(--accent-subtle)' : 'var(--bg-card)',
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                }}>
                <div style={{
                  width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                  background: `hsl(${(u.id.charCodeAt(0) * 47) % 360},60%,50%)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '.75rem', fontWeight: 700, color: '#fff',
                }}>
                  {(u.pseudo || '?')[0].toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {u.pseudo || '—'}
                  </div>
                  <div style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>
                    {fmt(u.xp)} XP{u.updatedAt ? ` · vu ${dayOf(u.updatedAt)}` : ''}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </>
      }
      detail={
        !selected ? (
          <Empty>Sélectionne un compte.</Empty>
        ) : detailLoading ? (
          <Spinner />
        ) : (
          <>
            <div>
              <div style={{ fontSize: '.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {users.find(u => u.id === selected.uid)?.pseudo || '—'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <code style={{
                  fontSize: '.62rem', color: 'var(--text-muted)', wordBreak: 'break-all',
                  flex: 1, minWidth: 0,
                }}>
                  {selected.uid}
                </code>
                <ToolButton icon={Copy}
                  onClick={() => navigator.clipboard?.writeText(selected.uid).catch(() => {})} />
              </div>
            </div>

            {selected.exists === false && (
              <div style={{
                padding: 10, borderRadius: 9, fontSize: '.7rem', lineHeight: 1.5,
                background: 'var(--bg-input)', border: '1px solid var(--danger)', color: 'var(--danger)',
              }}>
                Ce compte est classé mais n'a pas de document <code>data/main</code> —
                rien à modifier ici.
              </div>
            )}

            {selected.exists !== false && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { k: 'xp', label: 'XP', color: 'var(--xp-color)' },
                  { k: 'streak', label: 'Série (jours)', color: '#E67E22' },
                ].map(({ k, label, color }) => (
                  <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', width: 90, flexShrink: 0 }}>
                      {label}
                    </span>
                    <input type="number" value={form[k]}
                      onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                      style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
                    <span style={{ fontSize: '.66rem', color, fontWeight: 700, width: 70, textAlign: 'right' }}>
                      {fmt(selected[k] || 0)}
                    </span>
                  </div>
                ))}

                <div style={{ fontSize: '.66rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  Niveau calculé depuis l'XP : <b style={{ color: 'var(--accent)' }}>
                    {levelFromXp(Math.max(0, parseInt(form.xp, 10) || 0)).level}
                  </b> (actuel : {selected.level || 1}). Il est réécrit à l'enregistrement,
                  pour qu'XP et niveau ne puissent pas diverger.
                </div>

                <ToolButton icon={Save} onClick={saveUser} disabled={saving} tone="var(--accent)">
                  {saving ? 'Enregistrement…' : 'Appliquer'}
                </ToolButton>
              </div>
            )}

            {/* Coins: the reserve's balance, set to an exact value (the quick
                buttons only change the field; nothing is written before Apply). */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>Pièces (réserve)</span>
              {selected.reserve ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="number" min="0" value={coinsForm}
                      onChange={e => setCoinsForm(e.target.value)}
                      style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
                    <span style={{ fontSize: '.66rem', color: '#C9A227', fontWeight: 700, width: 70, textAlign: 'right' }}>
                      {fmt(selected.reserve.coins)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {[1000, 10000, 50000].map(n => (
                      <ToolButton key={n} onClick={() => setCoinsForm(v => String(Math.max(0, parseInt(v, 10) || 0) + n))}>
                        +{fmt(n)}
                      </ToolButton>
                    ))}
                    <ToolButton onClick={() => setCoinsForm('0')}>0</ToolButton>
                  </div>
                  <div style={{ fontSize: '.66rem', color: 'var(--text-muted)' }}>
                    Récolteuse automatique : <b style={{ color: 'var(--text-secondary)' }}>
                      {selected.reserve.harvester ? 'achetée' : 'pas achetée'}</b>
                  </div>
                  <ToolButton icon={Save} onClick={saveCoins} disabled={savingCoins} tone="var(--accent)">
                    {savingCoins ? 'Enregistrement…' : 'Appliquer les pièces'}
                  </ToolButton>
                </>
              ) : (
                <div style={{ fontSize: '.7rem', color: 'var(--danger)' }}>
                  La réserve de ce compte n'a pas pu être lue (droits Firestore ?).
                </div>
              )}
            </div>

            {/* A present at their house: it waits there until they open it. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>
                Cadeau dans la maison{selected.reserve?.gifts > 0 ? ` · ${selected.reserve.gifts} en attente d'ouverture` : ''}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input type="number" min="1" max={GIFT_MAX} value={giftForm.coins} aria-label="Pièces du cadeau"
                  onChange={e => setGiftForm(f => ({ ...f, coins: e.target.value }))}
                  style={{ ...inputStyle, width: 90 }} />
                <input value={giftForm.note} maxLength={140} placeholder="Petit mot (facultatif)" aria-label="Petit mot"
                  onChange={e => setGiftForm(f => ({ ...f, note: e.target.value }))}
                  style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
              </div>
              <ToolButton icon={Gift} onClick={sendGift} disabled={sendingGift || !(parseInt(giftForm.coins, 10) > 0)} tone="var(--accent)">
                {sendingGift ? 'Envoi…' : 'Déposer le cadeau'}
              </ToolButton>
            </div>

            {/* Donation badges, with the bonus XP they carry. */}
            {selected.exists && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>Badges de don</span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {DONATION_BADGES.map(({ id, label }) => {
                    const has = selected.earnedBadges?.includes(id);
                    const bonus = badgeById(id)?.xp || 0;
                    return (
                      <ToolButton key={id} icon={HeartHandshake} onClick={() => toggleBadge(id)} disabled={!!badgeBusy}
                        tone={has ? undefined : 'var(--accent)'}>
                        {has ? `Retirer « ${label} »` : `Donner « ${label} » (+${fmt(bonus)} XP)`}
                      </ToolButton>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Private message — available whatever the account holds, since
                it writes to the conversation, not to the user document. */}
            {selected.uid !== auth.currentUser?.uid && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>Message privé</span>
                <textarea value={dm} onChange={e => setDm(e.target.value)} rows={3}
                  placeholder="Écrire à ce compte…"
                  onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendDm(); }}
                  style={{ ...inputStyle, width: '100%', resize: 'vertical', boxSizing: 'border-box' }} />
                <ToolButton icon={Send} onClick={sendDm} disabled={!dm.trim() || sendingDm} tone="var(--accent)">
                  {sendingDm ? 'Envoi…' : 'Envoyer'}
                </ToolButton>
              </div>
            )}

            {knownBadges(selected.earnedBadges).length > 0 && (
              <div>
                <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  {knownBadges(selected.earnedBadges).length} badge(s) du catalogue actuel
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {knownBadges(selected.earnedBadges).map(b => (
                    <Chip key={b}><BadgeIcon id={b} size={18} /> {b}</Chip>
                  ))}
                </div>
              </div>
            )}

            {selected.subjects?.length > 0 && (
              <div>
                <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  {selected.subjects.length} matière(s)
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {selected.subjects.map((s, i) => <Chip key={i} color={s.color}>{s.name}</Chip>)}
                </div>
              </div>
            )}

            <DangerZone
              title="Retirer du classement"
              description="Supprime uniquement le document leaderboard. Les données du compte (planning, flashcards, XP) ne sont pas touchées ; elles reviendront au classement à la prochaine session terminée."
              confirmWord="RETIRER"
              actionLabel="Retirer"
              busy={busy}
              onConfirm={() => removeFromLeaderboard(selected.uid)}
            />
          </>
        )
      }
    />
  );
}

// ── Tab: Groups ─────────────────────────────────────────────────────────────

function TabGroups() {
  // Only the group documents are read. The previous version downloaded EVERY
  // message of EVERY group just to show a count — on a live app that is a very
  // expensive page load. Counting is now on demand and aggregated server-side
  // (see `countMessages`).
  const { data, loading, refresh, patch } = useLoader(fetchGroups, 'DevPanel — groups');
  const groups = data || [];
  const [selected, setSelected] = useState(null);
  const [counting, setCounting] = useState(false);
  const [msgCount, setMsgCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  function openGroup(g) {
    setSelected(g);
    setMsgCount(null);
  }

  /** Server-side count: one aggregate query, no documents transferred. */
  async function countMessages(gid) {
    setCounting(true);
    try {
      const snap = await getCountFromServer(collection(db, 'groups', gid, 'messages'));
      setMsgCount(snap.data().count);
    } catch (e) { reportSaveError(e, 'DevPanel — count messages'); }
    setCounting(false);
  }

  /**
   * Delete a group AND its messages. Deleting only the parent document (what
   * this panel used to do) leaves the whole conversation stranded in the
   * database, invisible and unbillable-to-nobody but still stored.
   */
  async function deleteGroup(gid) {
    setBusy(true);
    try {
      // Firestore has no recursive delete from the client: page through the
      // subcollection in batches until it is empty.
      for (;;) {
        const snap = await getDocs(query(collection(db, 'groups', gid, 'messages'), qLimit(300)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < 300) break;
      }
      await deleteDoc(doc(db, 'groups', gid));
      patch(list => (list || []).filter(g => g.id !== gid));
      setSelected(null);
      setMsgCount(null);
    } catch (e) { reportSaveError(e, 'DevPanel — delete group'); }
    setBusy(false);
  }

  const q = search.trim().toLowerCase();
  const filtered = q
    ? groups.filter(g => (g.name || '').toLowerCase().includes(q) || (g.code || '').toLowerCase().includes(q))
    : groups;

  return (
    <MasterDetail
      list={
        <>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search size={13} style={{
                position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)',
                color: 'var(--text-muted)', pointerEvents: 'none',
              }} />
              <input value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Nom ou code…"
                style={{ ...inputStyle, width: '100%', paddingLeft: 28 }} />
            </div>
            <ToolButton icon={RefreshCw} onClick={refresh} />
          </div>

          {loading ? <Spinner /> : filtered.length === 0 ? (
            <Empty>Aucun groupe.</Empty>
          ) : filtered.map(g => {
            const active = selected?.id === g.id;
            return (
              <motion.div key={g.id} whileHover={{ x: 2 }} onClick={() => openGroup(g)}
                style={{
                  padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10,
                  background: active ? 'var(--accent-subtle)' : 'var(--bg-card)',
                  border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                }}>
                <div style={{ display: 'flex', flexShrink: 0, color: 'var(--accent)' }}><GroupEmblem emoji={g.emoji} size={20} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: '.82rem', fontWeight: 600, color: 'var(--text-primary)',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}>
                    {g.name || 'Sans nom'}
                  </div>
                  <div style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>
                    {memberCount(g)} membre(s)
                    {g.createdAt && ` · ${dayOf(g.createdAt) || new Date(g.createdAt).toLocaleDateString('fr-FR')}`}
                  </div>
                </div>
                {g.private && <Chip color="var(--danger)">privé</Chip>}
              </motion.div>
            );
          })}
        </>
      }
      detail={
        !selected ? (
          <Empty>Sélectionne un groupe.</Empty>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', color: 'var(--accent)' }}><GroupEmblem emoji={selected.emoji} size={26} /></div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {selected.name || 'Sans nom'}
                </div>
                <div style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>
                  code {selected.code || '—'}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <StatCard label="Membres" value={memberCount(selected)} />
              <StatCard label="Messages"
                value={msgCount === null ? '—' : fmt(msgCount)}
                color="#9B59B6"
                sub={msgCount === null ? 'non compté' : undefined} />
            </div>

            <ToolButton icon={MessageSquare} onClick={() => countMessages(selected.id)} disabled={counting}>
              {counting ? 'Comptage…' : 'Compter les messages'}
            </ToolButton>

            {selected.members && typeof selected.members === 'object' && (
              <div>
                <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  Membres
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {Object.entries(selected.members).map(([uid, m]) => (
                    <Chip key={uid} color={uid === selected.createdBy ? 'var(--accent)' : 'var(--text-secondary)'}>
                      {m?.pseudo || uid.slice(0, 6)}{uid === selected.createdBy ? ' · hôte' : ''}
                    </Chip>
                  ))}
                </div>
              </div>
            )}

            <DangerZone
              title="Supprimer le groupe"
              description="Supprime le groupe ET tous ses messages, définitivement. Les membres perdront la conversation."
              confirmWord="SUPPRIMER"
              actionLabel="Supprimer"
              busy={busy}
              onConfirm={() => deleteGroup(selected.id)}
            />
          </>
        )
      }
    />
  );
}

// ── Tab: Themes ─────────────────────────────────────────────────────────────

function TabThemes({ onUnlockAll, allUnlocked }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>
          {THEMES.length} thèmes · {FONTS.length} polices
        </div>
        <ToolButton icon={Palette} onClick={onUnlockAll} tone={allUnlocked ? '#27AE60' : 'var(--accent)'}>
          {allUnlocked ? 'Débloqué pour la session' : 'Tout débloquer (session)'}
        </ToolButton>
      </div>
      <div style={{ fontSize: '.66rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Local à cet onglet : rien n'est écrit en base, et le déblocage disparaît au rechargement.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 8 }}>
        {THEMES.map(th => (
          <div key={th.id} style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)' }}>
            <div style={{ background: th.vars['--bg-base'], padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', gap: 3 }}>
                {[th.vars['--accent'], '#27AE60', '#F1C40F'].map((c, i) => (
                  <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: c }} />
                ))}
              </div>
              <div style={{ fontSize: '.68rem', fontWeight: 700, color: th.vars['--text-primary'] || '#fff' }}>
                {th.name}
              </div>
              <div style={{ fontSize: '.58rem', color: th.vars['--text-muted'] || 'rgba(255,255,255,.4)' }}>
                {th.minLevel ? `niveau ${th.minLevel}` : 'libre'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** What each flag is called in the console (administrators only — see header). */
const FEATURE_LABELS = {
  planning: 'Planning', todo: 'To-do (corde du planning)', progress: 'Cours → Statistiques et Progression', confidence: 'Confiance',
  syntheses: 'Cours → documents d’une matière', flashcards: 'Cours → flashcards', repetition: 'Cours → Rév. J', exams: 'Examens (frise + calculateur)',
  stats: 'Stats (aperçu dans Cours → Statistiques)', reserve: 'Home (jardin et maison)', groups: 'Social (groupes)', journal: 'Cours → Journal',
  whoarewe: 'À propos',
  autoPlan: 'Plan de révision automatique',
  calendarImport: 'Import de calendrier',
  documents: 'Documents partagés',
  library: 'Bibliothèque de synthèses',
  pdfFlashcards: 'Flashcards depuis un PDF',
  quiz: 'Quiz de groupe en direct',
  mcq: 'QCM (solo et quiz de groupe)',
  groupSessions: 'Sessions de focus partagées',
  groupGrove: 'Bambouseraie de groupe',
  dailyQuests: 'Quêtes du jour',
  notifications: 'Notifications push',
  publicDecks: 'Decks de flashcards publics',
};

// ── Tab: Config ─────────────────────────────────────────────────────────────

/**
 * Announcement banner + maintenance switch. These now genuinely drive the app
 * (see `lib/appConfig` and `App.jsx`); until this pass the document was
 * written and never read, so both controls did nothing at all.
 */
function TabConfig() {
  const { data, loading } = useLoader(fetchConfig, 'DevPanel — read config');
  // Edits live in a draft that starts empty, so the loaded values can be shown
  // without copying them into state from an effect.
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const current = draft || data || { systemMessage: '', maintenance: false, features: {} };
  const msg = current.systemMessage;
  const maintenance = current.maintenance;
  const features = current.features || {};
  /** Opens or closes one feature in the draft. */
  const setFeature = (id, open) => setDraft({
    ...current,
    features: { ...features, [id]: open },
  });
  const setMsg = v => setDraft({ ...current, systemMessage: v });
  const setMaintenance = fn =>
    setDraft({ ...current, maintenance: typeof fn === 'function' ? fn(maintenance) : fn });

  async function save() {
    setSaving(true);
    try {
      // Every feature is written, open ones included. A merge write merges a
      // map KEY BY KEY: a key simply left out of the object would keep its old
      // value in the document, so reopening a feature would do nothing at all.
      // Only `false` closes anything (lib/features.js), so the `true`s are
      // harmless and they are what makes reopening work.
      const allFeatures = Object.fromEntries(FEATURE_IDS.map(id => [id, isEnabled(features, id)]));
      await setDoc(doc(db, 'config', 'app'),
        { systemMessage: msg, maintenance, features: allFeatures }, { merge: true });
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (e) { reportSaveError(e, 'DevPanel — save config'); }
    setSaving(false);
  }

  const closedCount = FEATURES.filter(f => !isEnabled(features, f.id)).length;

  if (loading) return <Spinner />;

  const card = {
    borderRadius: 12, padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: 10,
    background: 'var(--bg-card)', border: '1px solid var(--border)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 520 }}>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Megaphone size={14} strokeWidth={2.2} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Message système
          </span>
        </div>
        <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          S'affiche en bandeau en haut de l'app, pour tout le monde. Chacun peut le masquer ;
          il réapparaît dès que tu modifies le texte. Laisse vide pour ne rien afficher.
        </div>
        <textarea value={msg} onChange={e => setMsg(e.target.value)} rows={3}
          placeholder="ex : maintenance prévue ce soir à 22 h"
          style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
      </div>

      <div style={{ ...card, border: `1px solid ${maintenance ? 'var(--danger)' : 'var(--border)'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Wrench size={14} strokeWidth={2.2} style={{ color: maintenance ? 'var(--danger)' : 'var(--text-muted)' }} />
              <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Mode maintenance
              </span>
            </div>
            <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.5 }}>
              Ferme l'app à tous les comptes non administrateurs. Toi, tu continues d'entrer
              et un bandeau rouge te rappelle qu'elle est fermée.
            </div>
          </div>
          <motion.button whileTap={{ scale: .9 }} onClick={() => setMaintenance(m => !m)}
            aria-pressed={maintenance} aria-label="Mode maintenance"
            style={{
              width: 44, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer',
              position: 'relative', flexShrink: 0,
              background: maintenance ? 'var(--danger)' : 'var(--bg-input)',
              transition: 'background .2s',
            }}>
            <motion.div animate={{ x: maintenance ? 22 : 2 }}
              style={{ position: 'absolute', top: 2, width: 20, height: 20, borderRadius: '50%', background: '#fff' }} />
          </motion.button>
        </div>

        {maintenance && (
          <div style={{
            padding: 9, borderRadius: 8, fontSize: '.68rem', lineHeight: 1.5,
            background: 'var(--bg-input)', color: 'var(--danger)',
          }}>
            Une fois enregistré, tes utilisateurs ne pourront plus ouvrir l'app.
            Pense à écrire un message système pour leur dire quand revenir.
          </div>
        )}
      </div>

      {/* Which parts of the app are open */}
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <ToggleRight size={15} strokeWidth={2.2} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Fonctionnalités
          </span>
          {closedCount > 0 && <Chip color="var(--danger)">{closedCount} fermée{closedCount > 1 ? 's' : ''}</Chip>}
        </div>
        <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Une fonctionnalité fermée disparaît pour tes utilisateurs : l'onglet quitte la barre,
          l'outil n'apparaît plus. Rien n'est supprimé — les données restent en place et
          reviennent telles quelles à la réouverture. Toi, tu continues de la voir, en grisé.
        </div>

        {['pages', 'tools'].map(group => (
          <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: '.66rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '.06em' }}>
              {group === 'pages' ? 'ONGLETS' : 'OUTILS'}
            </div>
            {FEATURES.filter(f => f.group === group).map(f => {
              const open = isEnabled(features, f.id);
              return (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: '.76rem',
                    color: open ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                    {FEATURE_LABELS[f.id] || f.id}
                  </span>
                  <span style={{ fontSize: '.64rem', color: open ? 'var(--text-muted)' : 'var(--danger)', whiteSpace: 'nowrap' }}>
                    {open ? 'ouverte' : 'fermée'}
                  </span>
                  <motion.button whileTap={{ scale: .9 }} onClick={() => setFeature(f.id, !open)}
                    aria-pressed={open} aria-label={FEATURE_LABELS[f.id] || f.id}
                    style={{ width: 40, height: 22, borderRadius: 11, border: 'none', cursor: 'pointer',
                      position: 'relative', flexShrink: 0,
                      background: open ? '#27AE60' : 'var(--bg-input)', transition: 'background .2s' }}>
                    <motion.div animate={{ x: open ? 20 : 2 }}
                      style={{ position: 'absolute', top: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff' }} />
                  </motion.button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <ToolButton icon={Save} onClick={save} disabled={saving}
        tone={saved ? '#27AE60' : 'var(--accent)'}>
        {saving ? 'Enregistrement…' : saved ? 'Enregistré' : 'Appliquer'}
      </ToolButton>

      <BroadcastCard card={card} />
    </div>
  );
}

/** What a refusal of the worker means, for the operator. */
function broadcastError(e) {
  switch (e?.code) {
    case 'forbidden': return "Refusé : ce compte n'est pas dans ADMIN_UIDS du worker.";
    case 'broadcast_pending': return 'Une annonce précédente part encore. Réessaie dans quelques minutes.';
    case 'push_unavailable': return "Les notifications push ne sont pas configurées sur le worker.";
    case 'not_found': return "Le worker en ligne ne connaît pas encore cet envoi : déploie-le (dossier worker, npm run deploy).";
    case 'no_device': return 'Aucun appareil enregistré sur ton compte : active les notifications dans ton profil.';
    case 'bad_request': return 'Le message est vide.';
    default: return "Échec de l'envoi (réseau, ou worker injoignable).";
  }
}

/**
 * A push notification to everyone with a registered device. The worker
 * queues one per person and sends them within a few minutes, app closed
 * included; only one announcement can be on its way at a time. "Test" sends
 * the same text to my own devices; sending to everyone needs the
 * confirmation word, as it cannot be taken back.
 */
function BroadcastCard({ card }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [reach, setReach] = useState(null);       // { users, devices, pending } once read
  const [reachError, setReachError] = useState('');
  const [busy, setBusy] = useState('');           // '' | 'test' | 'send'
  const [result, setResult] = useState(null);     // { ok, text }

  // Who it reaches: read on mount and after a send (state set in the promise only).
  const loadReach = useCallback(() => {
    const user = auth.currentUser;
    if (!user) return;
    broadcastReach(user)
      .then(r => { setReach(r); setReachError(''); })
      .catch(e => setReachError(broadcastError(e)));
  }, []);
  useEffect(() => { loadReach(); }, [loadReach]);

  const ready = body.trim().length > 0;

  async function test() {
    if (!ready || busy) return;
    setBusy('test');
    setResult(null);
    try {
      const r = await sendTestNotification(auth.currentUser, title.trim() || 'Blokly Study', body.trim());
      setResult({ ok: true, text: `Envoyée sur ${fmt(r.delivered)} de tes appareils.` });
    } catch (e) { setResult({ ok: false, text: broadcastError(e) }); }
    setBusy('');
  }

  async function sendAll() {
    if (!ready || busy) return;
    setBusy('send');
    setResult(null);
    try {
      const r = await sendBroadcast(auth.currentUser, title.trim(), body.trim());
      setResult({ ok: true, text: `Envoi lancé : ${fmt(r.queued)} personne(s), ${fmt(r.devices)} appareil(s). Tout part dans les prochaines minutes.` });
      setTitle('');
      setBody('');
      loadReach();
    } catch (e) { setResult({ ok: false, text: broadcastError(e) }); }
    setBusy('');
  }

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
        <BellRing size={14} strokeWidth={2.2} style={{ color: 'var(--accent)' }} />
        <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          Notification push à tous
        </span>
        {reach && <Chip>{fmt(reach.users)} personne{reach.users > 1 ? 's' : ''}</Chip>}
      </div>
      <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        Envoie un message sur le téléphone ou l'ordinateur de tous ceux qui ont accepté les
        notifications{reach ? ` (${fmt(reach.users)} personnes, ${fmt(reach.devices)} appareils)` : ''}.
        Il arrive dans les minutes qui suivent, même app fermée, et ouvre Blokly au toucher.
        Teste-le d'abord sur tes appareils.
      </div>
      {reachError && <div style={{ fontSize: '.68rem', color: 'var(--danger)', lineHeight: 1.5 }}>{reachError}</div>}
      {reach?.pending > 0 && (
        <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>
          Une annonce part encore : {fmt(reach.pending)} restante{reach.pending > 1 ? 's' : ''}.
        </div>
      )}
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={80}
        placeholder="Titre (facultatif, sinon « Blokly Study »)" aria-label="Titre de la notification"
        style={{ ...inputStyle, width: '100%' }} />
      <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} maxLength={240}
        placeholder="ex : La maison fait peau neuve ! Viens la découvrir." aria-label="Message de la notification"
        style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>{body.length}/240</span>
        <ToolButton icon={Send} onClick={test} disabled={!ready || !!busy}>
          {busy === 'test' ? 'Envoi…' : 'Tester sur mes appareils'}
        </ToolButton>
      </div>
      <DangerZone title="Envoyer à tout le monde" icon={BellRing}
        description="Impossible à annuler une fois lancé. Une seule annonce peut partir à la fois."
        confirmWord="ENVOYER" actionLabel={reach ? `Envoyer à ${fmt(reach.users)}` : 'Envoyer'}
        onConfirm={sendAll} busy={busy === 'send'} disabled={!ready || !!busy} />
      {result && (
        <div role="status" style={{ fontSize: '.7rem', lineHeight: 1.5, color: result.ok ? '#27AE60' : 'var(--danger)' }}>
          {result.text}
        </div>
      )}
    </div>
  );
}

// ── Main ────────────────────────────────────────────────────────────────────

const TABS = [
  { v: 'stats',  l: 'Stats',        Icon: BarChart3 },
  { v: 'live',   l: 'En ligne',     Icon: Radio },
  { v: 'users',  l: 'Utilisateurs', Icon: UsersIcon },
  { v: 'groups', l: 'Groupes',      Icon: MessageSquare },
  { v: 'themes', l: 'Thèmes',       Icon: Palette },
  { v: 'config', l: 'Config',       Icon: Settings },
];

export default function DevPanel({ onClose, userXp, onUnlockAll }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState('stats');
  const [allUnlocked, setAllUnlocked] = useState(false);

  // Escape closes the console, like every other modal in the app.
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999, padding: '1rem',
        background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(16px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
      <motion.div initial={{ scale: .95, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .96, y: 16 }}
        style={{
          width: 940, maxWidth: '100%', height: '86vh', borderRadius: 20,
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          background: 'var(--bg-modal)', border: `1px solid ${DEV}55`,
          boxShadow: `0 32px 80px ${DEV}22`,
        }}>

        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0,
          padding: '0.9rem 1.3rem', borderBottom: `1px solid ${DEV}33`,
          background: `${DEV}0d`,
        }}>
          <Wrench size={18} strokeWidth={2.2} style={{ color: DEV, flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '.95rem', fontWeight: 800, color: DEV }}>Console d'administration</div>
            <div style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>
              Accès administrateur · les écritures sont réelles et immédiates
            </div>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: '.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
              {fmt(userXp)} XP
            </span>
            <button onClick={onClose} aria-label={t('common.close')}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'transparent', border: `1px solid ${DEV}55`, borderRadius: 8,
                color: DEV, cursor: 'pointer', padding: '5px 8px',
              }}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{
          display: 'flex', flexShrink: 0, overflowX: 'auto',
          borderBottom: '1px solid var(--border)', background: 'var(--bg-card)',
        }}>
          {TABS.map(({ v, l, Icon }) => (
            <button key={v} onClick={() => setTab(v)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
                padding: '10px 16px', border: 'none', cursor: 'pointer', background: 'transparent',
                fontSize: '.76rem', fontWeight: 700,
                color: tab === v ? DEV : 'var(--text-muted)',
                borderBottom: `2px solid ${tab === v ? DEV : 'transparent'}`,
              }}>
              <Icon size={13} strokeWidth={2.2} />
              {l}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.1rem 1.3rem' }}>
          {tab === 'stats' && <TabStats />}
          {tab === 'live' && <DevLive />}
          {tab === 'users' && <TabUsers />}
          {tab === 'groups' && <TabGroups />}
          {tab === 'themes' && (
            <TabThemes allUnlocked={allUnlocked}
              onUnlockAll={() => { setAllUnlocked(true); onUnlockAll(); }} />
          )}
          {tab === 'config' && <TabConfig />}
        </div>
      </motion.div>
    </motion.div>
  );
}
