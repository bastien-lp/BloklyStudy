/**
 * DevPanel — administration console (administrators only).
 * --------------------------------------------------------------------------
 * Opened from the logo (triple-click + code) and gated on an admin uid, which
 * is what the Firestore rules actually enforce: showing these controls to
 * anyone else would only produce writes the server refuses.
 *
 * This file is the console's frame: a side menu grouped by area (a row of
 * tabs on a phone), the title of the open screen, and the counters of what
 * waits (reports, contact messages). Each screen lives in components/dev/:
 *   Pilotage
 *     - Vue d'ensemble (OverviewTab): key figures, charts, what to handle
 *     - En ligne (DevLive): who is connected right now, what each one uses
 *   Communauté
 *     - Utilisateurs (UsersTab): find an account; XP / level / streak, coin
 *       balance, a present at their house, the two donation badges, a private
 *       message, removal from the ranking
 *     - Groupes (GroupsTab): inspect a group, delete it with its messages
 *     - Modération (ModerationTab): reports, contact messages, reviews
 *   Contenu
 *     - Cadeaux (GiftsTab): a present for many houses at once; the season
 *       gifts and shop collections calendar
 *     - Thèmes (ThemesTab): the catalogue; unlock all for this session (local)
 *   Réglages
 *     - Configuration (ConfigTab): banner, maintenance, open features, push
 *       notification to everyone (through the worker)
 * Keys: Escape closes; 1 to 8 open a screen when no field has the focus.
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

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { collection, getCountFromServer, query, where } from '../firebase/firestore';
import {
  Gift, LayoutDashboard, MessageSquare, Palette, Radio, Settings, ShieldAlert, ShieldCheck, Users as UsersIcon, X, Zap,
} from 'lucide-react';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { DEV, fmt, useMedia } from '../lib/devConsole';
import { Count } from './devUI';
import DevLive from './DevLive';
import OverviewTab from './dev/OverviewTab';
import UsersTab from './dev/UsersTab';
import GroupsTab from './dev/GroupsTab';
import ModerationTab from './dev/ModerationTab';
import GiftsTab from './dev/GiftsTab';
import ThemesTab from './dev/ThemesTab';
import ConfigTab from './dev/ConfigTab';

/** The menu: areas, then screens. `fill`: the screen scrolls its own lists. */
const NAV = [
  { area: 'Pilotage', items: [
    { v: 'overview', l: "Vue d'ensemble", Icon: LayoutDashboard, sub: "L'état de l'app en un coup d'œil." },
    { v: 'live', l: 'En ligne', Icon: Radio, sub: 'Qui est connecté maintenant, et ce que chacun utilise.' },
  ] },
  { area: 'Communauté', items: [
    { v: 'users', l: 'Utilisateurs', Icon: UsersIcon, fill: true, sub: 'Chercher un compte, ajuster sa progression et ses pièces, lui écrire.' },
    { v: 'groups', l: 'Groupes', Icon: MessageSquare, fill: true, sub: "Inspecter les groupes d'étude, en supprimer un." },
    { v: 'moderation', l: 'Modération', Icon: ShieldAlert, sub: 'Signalements, messages de contact et avis.' },
  ] },
  { area: 'Contenu', items: [
    { v: 'gifts', l: 'Cadeaux', Icon: Gift, sub: 'Offrir des pièces à beaucoup de maisons ; le calendrier des saisons.' },
    { v: 'themes', l: 'Thèmes', Icon: Palette, sub: 'Le catalogue des thèmes et des polices.' },
  ] },
  { area: 'Réglages', items: [
    { v: 'config', l: 'Configuration', Icon: Settings, sub: 'Bandeau, maintenance, fonctionnalités, notification push.' },
  ] },
];
const TABS = NAV.flatMap(g => g.items);

/** What waits for the administrator: server-side counts, nothing downloaded. */
async function fetchWaiting() {
  const count = q => getCountFromServer(q).then(s => s.data().count).catch(() => 0);
  const [reports, contacts] = await Promise.all([
    count(query(collection(db, 'reports'), where('status', '==', 'pending'))),
    count(query(collection(db, 'contactMessages'), where('handled', '==', false))),
  ]);
  return { reports, contacts };
}

/** Whether a key press happens while typing (shortcuts must then stay quiet). */
const typing = el => !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function NavItem({ item, active, count, onPick, index, compact }) {
  const { Icon } = item;
  return (
    <button type="button" onClick={() => onPick(item.v)} aria-current={active ? 'page' : undefined}
      title={compact ? undefined : `${item.l} (${index + 1})`}
      style={{
        position: 'relative', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0,
        width: compact ? 'auto' : '100%', padding: compact ? '8px 12px' : '9px 12px', borderRadius: 12,
        border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', whiteSpace: 'nowrap',
        background: 'transparent', color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
        fontSize: '.8rem', fontWeight: active ? 800 : 600,
      }}>
      {active && (
        <motion.span layoutId={compact ? 'dev-nav-compact' : 'dev-nav'} transition={{ type: 'spring', stiffness: 480, damping: 38 }}
          style={{
            position: 'absolute', inset: 0, borderRadius: 12,
            background: `color-mix(in srgb, ${DEV} 13%, var(--bg-card))`,
            boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${DEV} 35%, transparent)`,
          }} />
      )}
      <Icon size={16} strokeWidth={2.2} style={{ position: 'relative', color: active ? DEV : 'var(--text-muted)', flexShrink: 0 }} />
      <span style={{ position: 'relative', flex: compact ? 'none' : 1 }}>{item.l}</span>
      {count > 0 && <span style={{ position: 'relative' }}><Count n={count} /></span>}
    </button>
  );
}

export default function DevPanel({ onClose, userXp, onUnlockAll }) {
  const { t } = useTranslation();
  const wide = useMedia('(min-width: 860px)');
  const [tab, setTab] = useState('overview');
  const [allUnlocked, setAllUnlocked] = useState(false);
  const [waiting, setWaiting] = useState({ reports: 0, contacts: 0 });

  // The counters, read on opening and each time the screen changes (a report
  // handled in Modération must leave the badge when one moves on).
  useEffect(() => {
    let live = true;
    fetchWaiting().then(w => { if (live) setWaiting(w); });
    return () => { live = false; };
  }, [tab]);

  // Escape closes the console, like every other modal in the app; 1 to 8
  // open a screen, unless a field is being typed in.
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= TABS.length) setTab(TABS[n - 1].v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const current = TABS.find(x => x.v === tab) || TABS[0];
  const countOf = v => (v === 'moderation' ? waiting.reports + waiting.contacts : 0);

  const screen = (
    <>
      {tab === 'overview' && <OverviewTab onGo={setTab} />}
      {tab === 'live' && <DevLive />}
      {tab === 'users' && <UsersTab />}
      {tab === 'groups' && <GroupsTab />}
      {tab === 'moderation' && <ModerationTab counts={waiting} />}
      {tab === 'gifts' && <GiftsTab />}
      {tab === 'themes' && (
        <ThemesTab allUnlocked={allUnlocked} onUnlockAll={() => { setAllUnlocked(true); onUnlockAll(); }} />
      )}
      {tab === 'config' && <ConfigTab />}
    </>
  );

  const closeButton = (
    <button type="button" onClick={onClose} aria-label={t('common.close')}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, flexShrink: 0,
        background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: 11,
        color: 'var(--text-secondary)', cursor: 'pointer',
      }}>
      <X size={16} />
    </button>
  );

  const brand = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <span style={{
        width: 34, height: 34, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: `linear-gradient(140deg, ${DEV}, color-mix(in srgb, ${DEV} 60%, #b8320a))`,
        boxShadow: `0 6px 16px color-mix(in srgb, ${DEV} 35%, transparent)`,
      }}>
        <ShieldCheck size={18} strokeWidth={2.3} style={{ color: '#241000' }} />
      </span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: '.9rem', fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '-.01em' }}>Console</span>
        <span style={{ display: 'block', fontSize: '.62rem', fontWeight: 700, color: DEV, letterSpacing: '.06em' }}>ADMINISTRATION</span>
      </span>
    </div>
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      role="dialog" aria-modal="true" aria-label="Console d'administration"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999, padding: wide ? '2vh 1.2rem' : 0,
        background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(14px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
      <motion.div initial={{ scale: .97, y: 14 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .97, y: 14 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        style={{
          width: wide ? 1240 : '100%', maxWidth: '100%', height: wide ? '96vh' : '100%', maxHeight: wide ? 920 : 'none',
          borderRadius: wide ? 22 : 0, overflow: 'hidden',
          display: 'grid', gridTemplateColumns: wide ? '236px 1fr' : '1fr', gridTemplateRows: wide ? '1fr' : 'auto auto 1fr',
          background: 'var(--bg-modal)', border: wide ? `1px solid color-mix(in srgb, ${DEV} 35%, transparent)` : 'none',
          boxShadow: wide ? `0 40px 90px rgba(0,0,0,.35), 0 0 0 6px color-mix(in srgb, ${DEV} 7%, transparent)` : 'none',
        }}>

        {wide ? (
          /* Side menu */
          <aside style={{
            display: 'flex', flexDirection: 'column', gap: 14, minHeight: 0, padding: '18px 12px 14px',
            background: `linear-gradient(180deg, color-mix(in srgb, ${DEV} 7%, var(--bg-card)), var(--bg-card) 55%)`,
            borderRight: '1px solid var(--border)',
          }}>
            <div style={{ padding: '0 6px' }}>{brand}</div>
            <nav aria-label="Écrans de la console" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {NAV.map(group => (
                <div key={group.area} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ padding: '0 12px 4px', fontSize: '.6rem', fontWeight: 800, letterSpacing: '.1em', color: 'var(--text-muted)' }}>
                    {group.area.toUpperCase()}
                  </span>
                  {group.items.map(item => (
                    <NavItem key={item.v} item={item} active={tab === item.v} count={countOf(item.v)}
                      onPick={setTab} index={TABS.indexOf(item)} />
                  ))}
                </div>
              ))}
            </nav>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 8px 0', borderTop: '1px solid var(--border)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.7rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                <Zap size={13} style={{ color: 'var(--xp-color, #C9A227)' }} /> {fmt(userXp)} XP sur ton compte
              </span>
              <span style={{ fontSize: '.62rem', lineHeight: 1.45, color: 'var(--text-muted)' }}>
                Les écritures sont réelles et immédiates. Touches 1 à {TABS.length} pour changer d'écran, Échap pour fermer.
              </span>
            </div>
          </aside>
        ) : (
          <>
            {/* Phone: a header, then the screens in one scrolling row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px 8px', background: `color-mix(in srgb, ${DEV} 6%, var(--bg-card))` }}>
              <div style={{ flex: 1, minWidth: 0 }}>{brand}</div>
              <span style={{ fontSize: '.66rem', fontWeight: 700, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{fmt(userXp)} XP</span>
              {closeButton}
            </div>
            <nav aria-label="Écrans de la console" style={{
              display: 'flex', gap: 2, overflowX: 'auto', padding: '4px 10px 8px', scrollbarWidth: 'none',
              background: `color-mix(in srgb, ${DEV} 6%, var(--bg-card))`, borderBottom: '1px solid var(--border)',
            }}>
              {TABS.map((item, i) => (
                <NavItem key={item.v} item={item} active={tab === item.v} count={countOf(item.v)} onPick={setTab} index={i} compact />
              ))}
            </nav>
          </>
        )}

        {/* The open screen */}
        <main style={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
          {wide && (
            <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 24px 12px', flexShrink: 0 }}>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)', letterSpacing: '-.015em' }}>{current.l}</span>
                <span style={{ display: 'block', fontSize: '.74rem', color: 'var(--text-muted)', marginTop: 2 }}>{current.sub}</span>
              </span>
              {closeButton}
            </header>
          )}
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}
            style={{
              flex: 1, minHeight: 0,
              overflowY: current.fill ? 'hidden' : 'auto',
              padding: wide ? '4px 24px 22px' : '14px 14px 18px',
              display: current.fill ? 'flex' : 'block', flexDirection: 'column',
            }}>
            {screen}
          </motion.div>
        </main>
      </motion.div>
    </motion.div>
  );
}
