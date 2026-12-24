/**
 * OverviewTab — "Vue d'ensemble", the console's first screen.
 * --------------------------------------------------------------------------
 * Everything an administrator checks first, on one screen:
 *   - key figures from the public `leaderboard` (the only per-account
 *     collection readable in bulk), who is online now (lib/onlineNow), and
 *     server-side counts (groups, public decks), none of which download the
 *     documents they count;
 *   - "À traiter": reports waiting, contact messages not handled, and the
 *     app's switches (maintenance, closed features, banner), each a shortcut
 *     to the screen that handles it;
 *   - two small charts: the accounts by level, and the day of each account's
 *     last focus session over two weeks (`updatedAt`, stamped by every
 *     leaderboard sync — the closest thing to an activity signal it carries);
 *   - the top accounts of all time and of today, and the reviews' average.
 * Each source is read on its own: one refusal leaves the others on screen.
 */

import { useMemo } from 'react';
import {
  collection, doc, getCountFromServer, getDoc, getDocs, query, where,
} from '../../firebase/firestore';
import {
  AlertTriangle, BookOpen, Flame, Inbox, MessageSquare, Radio, RefreshCw, Star, Trophy,
  Users as UsersIcon, Wrench, Zap, Megaphone, ToggleRight, CheckCircle2,
} from 'lucide-react';
import { db } from '../../firebase/config';
import { levelFromXp } from '../../data/levels';
import { readFeatures, FEATURES, isEnabled } from '../../lib/features';
import { useOnlineCount } from '../../lib/onlineNow';
import { DAY_MS, DEV, dayOf, fmt, millisOf, useLoader } from '../../lib/devConsole';
import { Avatar, Bars, Empty, Kpi, Panel, Spinner, ToolButton, Chip } from '../devUI';

/** A read that may be refused: its value, or null. */
const safe = p => p.catch(() => null);
const countOf = q => safe(getCountFromServer(q).then(s => s.data().count));

/** Level groups of the chart (levels run from 1 to 70). */
const LEVEL_BUCKETS = [
  [1, 1], [2, 2], [3, 3], [4, 4], [5, 6], [7, 9], [10, 14], [15, 19], [20, 29], [30, 49], [50, 70],
];

async function fetchOverview() {
  const [users, groups, decks, pendingReports, openContacts, reviews, config] = await Promise.all([
    getDocs(collection(db, 'leaderboard')).then(s => s.docs.map(d => ({ id: d.id, ...d.data() }))),
    countOf(collection(db, 'groups')),
    countOf(collection(db, 'public_decks')),
    countOf(query(collection(db, 'reports'), where('status', '==', 'pending'))),
    countOf(query(collection(db, 'contactMessages'), where('handled', '==', false))),
    safe(getDocs(collection(db, 'reviews')).then(s => s.docs.map(d => d.data()))),
    safe(getDoc(doc(db, 'config', 'app')).then(s => (s.exists() ? s.data() : {}))),
  ]);

  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const totalXp = users.reduce((s, u) => s + (Number(u.xp) || 0), 0);
  const activeToday = users.filter(u => dayOf(u.updatedAt) === today).length;
  const activeWeek = users.filter(u => {
    const d = dayOf(u.updatedAt);
    return d ? now - Date.parse(d) < 7 * DAY_MS : false;
  }).length;
  const todays = users.filter(u => u.todayKey === today && (Number(u.xpToday) || 0) > 0);
  const xpToday = todays.reduce((s, u) => s + (Number(u.xpToday) || 0), 0);

  const levels = LEVEL_BUCKETS.map(([lo, hi]) => ({
    label: lo === hi ? String(lo) : `${lo}–${hi}`,
    hint: lo === hi ? `Niveau ${lo}` : `Niveaux ${lo} à ${hi}`,
    value: users.filter(u => { const l = levelFromXp(Number(u.xp) || 0).level; return l >= lo && l <= hi; }).length,
  }));

  // the last 14 days, oldest first (UTC days, like `updatedAt`)
  const lastSeen = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY_MS);
    const key = d.toISOString().slice(0, 10);
    return {
      label: String(d.getUTCDate()),
      hint: d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
      value: users.filter(u => dayOf(u.updatedAt) === key).length,
    };
  });

  const rated = (reviews || []).filter(r => Number(r.rating) > 0);
  const lastReview = (reviews || []).reduce((m, r) => Math.max(m, millisOf(r.createdAt)), 0);
  const features = config ? readFeatures(config) : {};

  return {
    total: users.length, totalXp, activeToday, activeWeek, xpToday,
    groups, decks, pendingReports, openContacts,
    reviews: reviews ? { count: reviews.length, average: rated.length ? rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length : 0, last: lastReview } : null,
    config: config ? {
      maintenance: config.maintenance === true,
      banner: typeof config.systemMessage === 'string' ? config.systemMessage.trim() : '',
      closed: FEATURES.filter(f => !isEnabled(features, f.id)).length,
    } : null,
    levels, lastSeen,
    top: [...users].sort((a, b) => (b.xp || 0) - (a.xp || 0)).slice(0, 5),
    topToday: todays.sort((a, b) => (b.xpToday || 0) - (a.xpToday || 0)).slice(0, 5),
  };
}

/** One line of the "À traiter" list: an icon, what, and a shortcut. */
function TodoRow({ icon: Icon, tone, children, action, onAction }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px', borderRadius: 12, background: 'var(--bg-input)' }}>
      <Icon size={16} strokeWidth={2.2} style={{ color: tone, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: '.76rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>{children}</span>
      {action && <ToolButton onClick={onAction}>{action}</ToolButton>}
    </div>
  );
}

/** A ranked list of accounts with a figure on the right. */
function Ranking({ list, value, empty }) {
  if (!list.length) return <Empty>{empty}</Empty>;
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
      {list.map((u, i) => (
        <li key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px' }}>
          <span style={{ width: 18, textAlign: 'center', fontSize: '.72rem', fontWeight: 900, color: i === 0 ? DEV : 'var(--text-muted)' }}>{i + 1}</span>
          <Avatar uid={u.id} pseudo={u.pseudo} photo={u.photoURL} size={26} />
          <span style={{ flex: 1, minWidth: 0, fontSize: '.78rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {u.pseudo || '—'}
          </span>
          {u.hidden && <Chip>masqué</Chip>}
          <span style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{value(u)}</span>
        </li>
      ))}
    </ol>
  );
}

export default function OverviewTab({ onGo }) {
  const { data: o, loading, error, refresh } = useLoader(fetchOverview, 'DevPanel — overview');
  const online = useOnlineCount();

  const todo = useMemo(() => {
    if (!o) return [];
    const rows = [];
    if (o.pendingReports > 0) rows.push({ key: 'r', icon: AlertTriangle, tone: 'var(--danger)', text: `${fmt(o.pendingReports)} signalement${o.pendingReports > 1 ? 's' : ''} en attente`, action: 'Traiter', to: 'moderation' });
    if (o.openContacts > 0) rows.push({ key: 'c', icon: Inbox, tone: DEV, text: `${fmt(o.openContacts)} message${o.openContacts > 1 ? 's' : ''} de contact à traiter`, action: 'Lire', to: 'moderation' });
    if (o.config?.maintenance) rows.push({ key: 'm', icon: Wrench, tone: 'var(--danger)', text: "Le mode maintenance est activé : l'app est fermée aux utilisateurs.", action: 'Réglages', to: 'config' });
    if (o.config?.closed > 0) rows.push({ key: 'f', icon: ToggleRight, tone: 'var(--text-secondary)', text: `${o.config.closed} fonctionnalité${o.config.closed > 1 ? 's' : ''} fermée${o.config.closed > 1 ? 's' : ''}`, action: 'Voir', to: 'config' });
    if (o.config?.banner) rows.push({ key: 'b', icon: Megaphone, tone: 'var(--text-secondary)', text: `Bandeau affiché : « ${o.config.banner.slice(0, 70)}${o.config.banner.length > 70 ? '…' : ''} »`, action: 'Modifier', to: 'config' });
    return rows;
  }, [o]);

  if (loading && !o) return <Spinner />;
  if (error || !o) return <Empty icon={AlertTriangle}>Lecture impossible. Vérifie tes droits et ta connexion.</Empty>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
        <Kpi icon={UsersIcon} label="Comptes classés" value={fmt(o.total)} onClick={() => onGo('users')} />
        <Kpi icon={Radio} label="En ligne maintenant" value={fmt(online)} tone="#27AE60" onClick={() => onGo('live')} />
        <Kpi icon={Flame} label="Actifs aujourd'hui" value={fmt(o.activeToday)} sub={`${fmt(o.activeWeek)} sur 7 jours`} tone="#E67E22" />
        <Kpi icon={Zap} label="XP gagné aujourd'hui" value={fmt(o.xpToday)} sub={`${fmt(o.totalXp)} au total`} tone="#C9A227" />
        <Kpi icon={MessageSquare} label="Groupes" value={o.groups === null ? '—' : fmt(o.groups)} tone="#3B82C4" onClick={() => onGo('groups')} />
        <Kpi icon={BookOpen} label="Decks publics" value={o.decks === null ? '—' : fmt(o.decks)} tone="#8E5BB5" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <Panel title="À traiter" icon={CheckCircle2}
          actions={<ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" />}>
          {todo.length === 0 ? (
            <Empty icon={CheckCircle2}>Rien en attente : pas de signalement ni de message ouvert, l'app est ouverte.</Empty>
          ) : todo.map(r => (
            <TodoRow key={r.key} icon={r.icon} tone={r.tone} action={r.action} onAction={() => onGo(r.to)}>{r.text}</TodoRow>
          ))}
        </Panel>

        <Panel title="Dernière session des comptes" icon={Flame} tone="#E67E22"
          hint="Combien de comptes ont terminé leur dernière session ce jour-là (14 derniers jours).">
          <Bars data={o.lastSeen} color="#E67E22"
            summary={`Dernière session par jour sur 14 jours : ${o.lastSeen.map(d => `${d.hint} ${d.value}`).join(', ')}`} />
        </Panel>

        <Panel title="Niveaux des comptes" icon={Trophy}
          hint="Combien de comptes classés à chaque niveau.">
          <Bars data={o.levels}
            summary={`Comptes par niveau : ${o.levels.map(d => `${d.hint} ${d.value}`).join(', ')}`} />
        </Panel>

        <Panel title="Meilleurs comptes" icon={Trophy} tone="#C9A227">
          <Ranking list={o.top} value={u => `${fmt(u.xp)} XP`} empty="Aucun compte classé." />
        </Panel>

        <Panel title="Les plus actifs aujourd'hui" icon={Zap} tone="#C9A227">
          <Ranking list={o.topToday} value={u => `+${fmt(u.xpToday)} XP`} empty="Personne n'a encore gagné d'XP aujourd'hui." />
        </Panel>

        <Panel title="Avis" icon={Star} tone="#C9A227"
          actions={<ToolButton onClick={() => onGo('moderation')}>Gérer</ToolButton>}>
          {o.reviews ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                {o.reviews.average ? o.reviews.average.toFixed(1).replace('.', ',') : '—'}
              </span>
              <span style={{ fontSize: '.76rem', color: 'var(--text-muted)' }}>
                sur 5 · {fmt(o.reviews.count)} avis
                {o.reviews.last ? ` · dernier le ${new Date(o.reviews.last).toLocaleDateString('fr-FR')}` : ''}
              </span>
            </div>
          ) : <Empty>Les avis n'ont pas pu être lus.</Empty>}
        </Panel>
      </div>
    </div>
  );
}
