/**
 * ThemesTab — "Thèmes": every theme and font of the catalogue, previewed.
 * --------------------------------------------------------------------------
 * Each theme is drawn as a miniature of the app in its own tokens, with the
 * XP it unlocks at; each font as a sample in its own face. "Tout débloquer"
 * unlocks everything for this tab only: nothing is written, and it is gone
 * at the next reload (onUnlockAll, from AppPage).
 */

import { useState } from 'react';
import { Lock, Palette, Type } from 'lucide-react';
import { THEMES, FONTS } from '../../themes/themes';
import { fmt } from '../../lib/devConsole';
import { Chip, Panel, Segmented, ToolButton } from '../devUI';

/** The XP a theme or font opens at (themes and fonts name it the same way). */
const unlockOf = item => Number(item.unlockXp ?? 0) || 0;

/** A small app screen in the theme's own colors. */
function ThemeCard({ th }) {
  const v = th.vars || {};
  return (
    <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-card)' }}>
      <div aria-hidden style={{ background: v['--bg-base'], padding: 10, display: 'flex', gap: 6, height: 92 }}>
        {/* the side rail */}
        <div style={{ width: 14, borderRadius: 6, background: v['--bg-nav'] || v['--bg-card'], display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, paddingTop: 5 }}>
          <span style={{ width: 6, height: 6, borderRadius: 3, background: v['--accent'] }} />
          <span style={{ width: 6, height: 6, borderRadius: 3, background: v['--text-muted'], opacity: .5 }} />
          <span style={{ width: 6, height: 6, borderRadius: 3, background: v['--text-muted'], opacity: .5 }} />
        </div>
        {/* two cards */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ flex: 1, borderRadius: 8, background: v['--bg-card'], border: `1px solid ${v['--border'] || 'transparent'}`, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ width: '55%', height: 5, borderRadius: 3, background: v['--text-primary'] }} />
            <span style={{ width: '80%', height: 4, borderRadius: 2, background: v['--text-muted'], opacity: .6 }} />
            <span style={{ marginTop: 'auto', width: 34, height: 9, borderRadius: 5, background: v['--accent'] }} />
          </div>
          <div style={{ display: 'flex', gap: 5, height: 20 }}>
            {[v['--accent'], v['--xp-color'] || v['--warning'], v['--success']].map((c, i) => (
              <span key={i} style={{ flex: 1, borderRadius: 6, background: v['--bg-card'], borderBottom: `3px solid ${c}` }} />
            ))}
          </div>
        </div>
      </div>
      <div style={{ padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: '.76rem', fontWeight: 800, color: 'var(--text-primary)' }}>{th.name}</span>
          {th.desc && <span style={{ display: 'block', fontSize: '.62rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{th.desc}</span>}
        </span>
        {unlockOf(th) > 0
          ? <Chip><Lock size={10} /> {fmt(unlockOf(th))} XP</Chip>
          : <Chip color="#27AE60">libre</Chip>}
      </div>
    </div>
  );
}

export default function ThemesTab({ onUnlockAll, allUnlocked }) {
  const [view, setView] = useState('themes');
  const themes = [...THEMES].sort((a, b) => unlockOf(a) - unlockOf(b));
  const fonts = [...FONTS].sort((a, b) => unlockOf(a) - unlockOf(b));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Panel icon={Palette}
        title={`${THEMES.length} thèmes · ${FONTS.length} polices`}
        hint="Local à cet onglet : rien n'est écrit en base, et le déblocage disparaît au rechargement."
        actions={(
          <ToolButton icon={Palette} solid={!allUnlocked} onClick={onUnlockAll} tone={allUnlocked ? '#27AE60' : undefined}>
            {allUnlocked ? 'Débloqué pour la session' : 'Tout débloquer (session)'}
          </ToolButton>
        )}>
        <Segmented label="themes-vue" value={view} onChange={setView}
          options={[{ v: 'themes', l: 'Thèmes', count: THEMES.length }, { v: 'fonts', l: 'Polices', count: FONTS.length }]} />
      </Panel>

      {view === 'themes' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 10 }}>
          {themes.map(th => <ThemeCard key={th.id} th={th} />)}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 10 }}>
          {fonts.map(f => (
            <div key={f.id} style={{ borderRadius: 16, padding: '12px 14px', background: 'var(--bg-card)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontFamily: f.family, fontSize: '1.45rem', color: 'var(--text-primary)', lineHeight: 1.1 }}>Aa Révise</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Type size={12} style={{ color: 'var(--text-muted)' }} />
                <span style={{ flex: 1, fontSize: '.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{f.name}</span>
                {unlockOf(f) > 0 ? <Chip><Lock size={10} /> {fmt(unlockOf(f))} XP</Chip> : <Chip color="#27AE60">libre</Chip>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
