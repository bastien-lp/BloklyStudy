/**
 * UsersTab — "Utilisateurs": find an account and act on it.
 * --------------------------------------------------------------------------
 * The list comes from the public `leaderboard` (every account that finished
 * a focus session): search by name or uid, filter by activity, sort by XP,
 * last session or name. Opening an account reads its `data/main` and its
 * `data/reserve` on their own (a refusal on one leaves the other).
 *
 * What can be done, each written at once (the console's writes are real):
 *   - progression: XP and streak; the level is derived from the XP with the
 *     app's own function, so XP and level can never disagree;
 *   - reserve: the exact coin balance (only `coins` is written), and a
 *     present at their house (reserve.gifts, lib/houseGifts);
 *   - the two donation badges with their bonus XP (one transaction);
 *   - a private message, which lands in the ordinary conversation;
 *   - removal from the ranking (the leaderboard document only).
 * On a phone the list and the account take turns on screen.
 */

import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, runTransaction } from '../../firebase/firestore';
import {
  ArrowLeft, Copy, Gift, HeartHandshake, Coins, RefreshCw, Save, Send, TrendingUp, Users as UsersIcon, BookOpen, Award, Check,
} from 'lucide-react';
import { auth, db } from '../../firebase/config';
import { badgeById, knownBadges } from '../../data/badges';
import { levelFromXp } from '../../data/levels';
import { hasHarvester } from '../../lib/bambooGarden';
import { reportSaveError, notify } from '../../lib/notify';
import { GIFT_MAX, readGifts, sendHouseGift } from '../../lib/houseGifts';
import { sendPrivateMessage } from '../../lib/privateMessages';
import { DAY_MS, DEV, agoLabel, dayOf, fmt, inputStyle, useLoader, useMedia } from '../../lib/devConsole';
import {
  Avatar, Chip, DangerZone, Empty, Field, Panel, SearchInput, Segmented, Spinner, ToolButton,
} from '../devUI';
import BadgeIcon from '../BadgeIcon';

/** The badges that thank a donation (data/badges "Support"): given by hand. */
const DONATION_BADGES = [
  { id: 'soutien', label: 'Soutien' },
  { id: 'grand_mecene', label: 'Grand mécène' },
];

const FILTERS = [
  { v: 'all', l: 'Tous' },
  { v: 'today', l: "Aujourd'hui" },
  { v: 'week', l: '7 jours' },
  { v: 'asleep', l: 'Inactifs 30 j' },
  { v: 'hidden', l: 'Masqués' },
];
const SORTS = [
  { v: 'xp', l: 'XP' },
  { v: 'recent', l: 'Récents' },
  { v: 'name', l: 'Nom' },
];

/** All leaderboard documents. */
async function fetchUsers() {
  const snap = await getDocs(collection(db, 'leaderboard'));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

const lastMs = u => (dayOf(u.updatedAt) ? Date.parse(u.updatedAt) || 0 : 0);

export default function UsersTab() {
  const { data, loading, refresh, patch } = useLoader(fetchUsers, 'DevPanel — users');
  const narrow = useMedia('(max-width: 820px)');
  const users = useMemo(() => data || [], [data]);
  const [now] = useState(() => Date.now());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('xp');
  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [form, setForm] = useState({ xp: 0, streak: 0 });
  const [saving, setSaving] = useState(false);
  const [coinsForm, setCoinsForm] = useState('');
  const [savingCoins, setSavingCoins] = useState(false);
  const [giftForm, setGiftForm] = useState({ coins: '1000', note: '' });
  const [sendingGift, setSendingGift] = useState(false);
  const [badgeBusy, setBadgeBusy] = useState(null);
  const [dm, setDm] = useState('');
  const [sendingDm, setSendingDm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = users.filter(u => !q || (u.pseudo || '').toLowerCase().includes(q) || u.id.toLowerCase().includes(q));
    const age = u => (lastMs(u) ? now - lastMs(u) : Infinity);
    if (filter === 'today') out = out.filter(u => dayOf(u.updatedAt) === new Date(now).toISOString().slice(0, 10));
    if (filter === 'week') out = out.filter(u => age(u) < 7 * DAY_MS);
    if (filter === 'asleep') out = out.filter(u => age(u) >= 30 * DAY_MS);
    if (filter === 'hidden') out = out.filter(u => u.hidden);
    const by = {
      xp: (a, b) => (b.xp || 0) - (a.xp || 0),
      recent: (a, b) => lastMs(b) - lastMs(a),
      name: (a, b) => (a.pseudo || '').localeCompare(b.pseudo || '', 'fr'),
    }[sort];
    return [...out].sort(by);
  }, [users, search, filter, sort, now]);

  const standing = selected ? users.find(u => u.id === selected.uid) : null;

  async function openUser(uid) {
    setDetailLoading(true);
    setSelected({ uid });
    setDm('');
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'data', 'main'));
      const d = snap.exists() ? snap.data() : {};
      setSelected({ uid, exists: snap.exists(), ...d });
      setForm({ xp: d.xp || 0, streak: d.streak || 0 });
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

  /** XP and streak; the level is derived from the XP and rewritten with them. */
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
      patch(l => (l || []).map(u => (u.id === selected.uid ? { ...u, xp } : u)));
      setSelected(s => ({ ...s, xp, level, streak }));
      notify('system.saved', 'success');
    } catch (e) { reportSaveError(e, 'DevPanel — save user'); }
    setSaving(false);
  }

  /** The reserve's balance, set to an exact value (only `coins` is written). */
  async function saveCoins() {
    if (!selected?.uid || savingCoins) return;
    const coins = Math.max(0, parseInt(coinsForm, 10) || 0);
    setSavingCoins(true);
    try {
      await setDoc(doc(db, 'users', selected.uid, 'data', 'reserve'), { coins }, { merge: true });
      setSelected(s => ({ ...s, reserve: { ...(s.reserve || {}), coins } }));
      setCoinsForm(String(coins));
      notify('system.saved', 'success');
    } catch (e) { reportSaveError(e, 'DevPanel — save coins'); }
    setSavingCoins(false);
  }

  /** A wrapped present at their house; opening it pays the coins. */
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
        const change = { earnedBadges: had ? owned.filter(b => b !== id) : [...owned, id], xp, level: levelFromXp(xp).level };
        tx.update(ref, change);
        return change;
      });
      await setDoc(doc(db, 'leaderboard', uid), { xp: next.xp }, { merge: true });
      patch(l => (l || []).map(u => (u.id === uid ? { ...u, xp: next.xp } : u)));
      setSelected(s => (s?.uid === uid ? { ...s, ...next } : s));
      setForm(f => ({ ...f, xp: next.xp }));
    } catch (e) { reportSaveError(e, 'DevPanel — donation badge'); }
    setBadgeBusy(null);
  }

  /**
   * A private message to the account, friendship or not. It lands in the
   * ordinary conversation between the two accounts and reads as a normal
   * message (PageGroups always watches the conversation with an administrator).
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
    } catch (e) { reportSaveError(e, 'DevPanel — private message'); }
    setSendingDm(false);
  }

  async function removeFromLeaderboard(uid) {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'leaderboard', uid));
      patch(l => (l || []).filter(u => u.id !== uid));
      if (selected?.uid === uid) setSelected(null);
    } catch (e) { reportSaveError(e, 'DevPanel — remove from leaderboard'); }
    setBusy(false);
  }

  function copyUid() {
    navigator.clipboard?.writeText(selected.uid).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  }

  const showList = !narrow || !selected;
  const showDetail = !narrow || !!selected;
  const typedXp = Math.max(0, parseInt(form.xp, 10) || 0);
  const earned = knownBadges(selected?.earnedBadges);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(280px, 360px) minmax(0, 1fr)', gap: 14, height: '100%', minHeight: 0 }}>
      {showList && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Pseudo ou uid…" />
            <ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" />
          </div>
          <Segmented label="filtre-comptes" options={FILTERS} value={filter} onChange={setFilter} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{fmt(list.length)} compte{list.length > 1 ? 's' : ''}</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.68rem', color: 'var(--text-muted)' }}>
              Trier
              <select value={sort} onChange={e => setSort(e.target.value)} style={{ ...inputStyle, padding: '4px 8px', fontSize: '.72rem' }}>
                {SORTS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
              </select>
            </label>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto', minHeight: 0, paddingRight: 2 }}>
            {loading && !data ? <Spinner /> : list.length === 0 ? (
              <Empty icon={UsersIcon}>Aucun compte ne correspond.</Empty>
            ) : list.map(u => {
              const active = selected?.uid === u.id;
              const level = levelFromXp(Number(u.xp) || 0).level;
              return (
                <motion.button key={u.id} type="button" whileHover={{ x: 2 }} onClick={() => openUser(u.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 12, width: '100%',
                    textAlign: 'left', font: 'inherit', cursor: 'pointer',
                    background: active ? `color-mix(in srgb, ${DEV} 10%, var(--bg-card))` : 'var(--bg-card)',
                    border: `1px solid ${active ? `color-mix(in srgb, ${DEV} 55%, transparent)` : 'var(--border)'}`,
                  }}>
                  <Avatar uid={u.id} pseudo={u.pseudo} photo={u.photoURL} size={34} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {u.pseudo || '—'}
                    </span>
                    <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)', marginTop: 1 }}>
                      Niv. {level} · {fmt(u.xp)} XP · {agoLabel(lastMs(u), now)}
                    </span>
                  </span>
                  {u.hidden && <Chip>masqué</Chip>}
                </motion.button>
              );
            })}
          </div>
        </div>
      )}

      {showDetail && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', minHeight: 0, paddingRight: 2 }}>
          {!selected ? (
            <Panel><Empty icon={UsersIcon}>Choisis un compte dans la liste.</Empty></Panel>
          ) : (
            <>
              {/* Who it is */}
              <Panel style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${DEV} 10%, var(--bg-card)), var(--bg-card) 60%)` }}>
                {narrow && (
                  <div><ToolButton icon={ArrowLeft} onClick={() => setSelected(null)}>Tous les comptes</ToolButton></div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <Avatar uid={selected.uid} pseudo={standing?.pseudo} photo={standing?.photoURL} size={52} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {standing?.pseudo || '—'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <code style={{ fontSize: '.62rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected.uid}</code>
                      <ToolButton icon={copied ? Check : Copy} onClick={copyUid} title="Copier l'uid" />
                    </div>
                  </div>
                </div>
                {!detailLoading && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Chip color={DEV}>Niveau {selected.level || levelFromXp(Number(selected.xp) || 0).level}</Chip>
                    <Chip color="#C9A227">{fmt(selected.xp)} XP</Chip>
                    <Chip color="#E67E22">Série {fmt(selected.streak)} j</Chip>
                    {standing?.updatedAt && <Chip>Dernière session {agoLabel(lastMs(standing), now)}</Chip>}
                    {standing?.todayKey === new Date(now).toISOString().slice(0, 10) && standing?.xpToday > 0 && <Chip color="#27AE60">+{fmt(standing.xpToday)} XP aujourd'hui</Chip>}
                    {selected.reserve && <Chip color="#C9A227">{fmt(selected.reserve.coins)} pièces</Chip>}
                  </div>
                )}
              </Panel>

              {detailLoading ? <Spinner /> : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, alignItems: 'start' }}>
                  {selected.exists === false ? (
                    <Panel title="Progression" icon={TrendingUp}>
                      <div style={{ fontSize: '.72rem', lineHeight: 1.5, color: 'var(--danger)' }}>
                        Ce compte est classé mais n'a pas de document <code>data/main</code> : rien à modifier ici.
                      </div>
                    </Panel>
                  ) : (
                    <Panel title="Progression" icon={TrendingUp}
                      hint={`Niveau calculé depuis l'XP : ${levelFromXp(typedXp).level} (actuel : ${selected.level || 1}). Il est réécrit avec l'XP.`}>
                      <Field label="XP">
                        <input type="number" min="0" value={form.xp} onChange={e => setForm(f => ({ ...f, xp: e.target.value }))}
                          style={{ ...inputStyle, width: '100%' }} />
                      </Field>
                      <Field label="Série (jours)">
                        <input type="number" min="0" value={form.streak} onChange={e => setForm(f => ({ ...f, streak: e.target.value }))}
                          style={{ ...inputStyle, width: '100%' }} />
                      </Field>
                      <ToolButton icon={Save} solid onClick={saveUser} disabled={saving}>{saving ? 'Enregistrement…' : 'Appliquer'}</ToolButton>
                    </Panel>
                  )}

                  <Panel title="Pièces" icon={Coins} tone="#C9A227"
                    hint={selected.reserve ? `Récolte automatique ${selected.reserve.harvester ? 'achetée' : 'pas achetée'}. Seul le solde est écrit.` : undefined}>
                    {selected.reserve ? (
                      <>
                        <Field label="Solde exact">
                          <input type="number" min="0" value={coinsForm} onChange={e => setCoinsForm(e.target.value)}
                            style={{ ...inputStyle, width: '100%' }} />
                        </Field>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {[1000, 10000, 50000].map(n => (
                            <ToolButton key={n} onClick={() => setCoinsForm(v => String(Math.max(0, parseInt(v, 10) || 0) + n))}>+{fmt(n)}</ToolButton>
                          ))}
                          <ToolButton onClick={() => setCoinsForm('0')}>0</ToolButton>
                        </div>
                        <ToolButton icon={Save} solid onClick={saveCoins} disabled={savingCoins}>{savingCoins ? 'Enregistrement…' : 'Appliquer le solde'}</ToolButton>
                      </>
                    ) : (
                      <div style={{ fontSize: '.72rem', color: 'var(--danger)' }}>La réserve de ce compte n'a pas pu être lue (droits Firestore ?).</div>
                    )}
                  </Panel>

                  <Panel title="Cadeau dans sa maison" icon={Gift}
                    hint={`Une boîte l'attend devant sa maison ; l'ouvrir lui verse les pièces.${selected.reserve?.gifts > 0 ? ` ${selected.reserve.gifts} déjà en attente.` : ''}`}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <input type="number" min="1" max={GIFT_MAX} value={giftForm.coins} aria-label="Pièces du cadeau"
                        onChange={e => setGiftForm(f => ({ ...f, coins: e.target.value }))} style={{ ...inputStyle, width: 100 }} />
                      <input value={giftForm.note} maxLength={140} placeholder="Petit mot (facultatif)" aria-label="Petit mot"
                        onChange={e => setGiftForm(f => ({ ...f, note: e.target.value }))} style={{ ...inputStyle, flex: 1, minWidth: 120 }} />
                    </div>
                    <ToolButton icon={Gift} solid onClick={sendGift} disabled={sendingGift || !(parseInt(giftForm.coins, 10) > 0)}>
                      {sendingGift ? 'Envoi…' : 'Déposer le cadeau'}
                    </ToolButton>
                  </Panel>

                  {selected.uid !== auth.currentUser?.uid && (
                    <Panel title="Message privé" icon={Send} hint="Arrive dans votre conversation, comme un message normal. Ctrl + Entrée pour envoyer.">
                      <textarea value={dm} onChange={e => setDm(e.target.value)} rows={3} placeholder="Écrire à ce compte…"
                        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendDm(); }}
                        style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
                      <ToolButton icon={Send} solid onClick={sendDm} disabled={!dm.trim() || sendingDm}>{sendingDm ? 'Envoi…' : 'Envoyer'}</ToolButton>
                    </Panel>
                  )}

                  {selected.exists && (
                    <Panel title="Badges" icon={Award} tone="#8E5BB5"
                      hint="Les deux badges de don se donnent à la main, avec leur bonus d'XP. Les autres se gagnent dans l'app.">
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {DONATION_BADGES.map(({ id, label }) => {
                          const has = selected.earnedBadges?.includes(id);
                          return (
                            <ToolButton key={id} icon={HeartHandshake} onClick={() => toggleBadge(id)} disabled={!!badgeBusy}
                              tone={has ? 'var(--danger)' : DEV}>
                              {has ? `Retirer « ${label} »` : `Donner « ${label} » (+${fmt(badgeById(id)?.xp || 0)} XP)`}
                            </ToolButton>
                          );
                        })}
                      </div>
                      {earned.length > 0 && (
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {earned.map(b => (
                            <span key={b} title={b} style={{ display: 'inline-flex', padding: 3, borderRadius: 8, background: 'var(--bg-input)' }}>
                              <BadgeIcon id={b} size={22} />
                            </span>
                          ))}
                        </div>
                      )}
                      <div style={{ fontSize: '.66rem', color: 'var(--text-muted)' }}>{earned.length} badge{earned.length > 1 ? 's' : ''} du catalogue actuel</div>
                    </Panel>
                  )}

                  {selected.subjects?.length > 0 && (
                    <Panel title={`${selected.subjects.length} matière${selected.subjects.length > 1 ? 's' : ''}`} icon={BookOpen} tone="#3B82C4">
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {selected.subjects.map((s, i) => <Chip key={i} color={s.color || 'var(--text-secondary)'}>{s.name}</Chip>)}
                      </div>
                    </Panel>
                  )}
                </div>
              )}

              {!detailLoading && (
                <DangerZone
                  title="Retirer du classement"
                  description="Supprime uniquement le document leaderboard. Les données du compte (planning, flashcards, XP) ne sont pas touchées ; il revient au classement à sa prochaine session terminée."
                  confirmWord="RETIRER" actionLabel="Retirer" busy={busy}
                  onConfirm={() => removeFromLeaderboard(selected.uid)} />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
