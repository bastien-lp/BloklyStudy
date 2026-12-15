/**
 * ThemeEditor — the "Personnaliser" window: themes, fonts, plants, interface
 * settings and (for authorized accounts) a theme made to measure.
 * --------------------------------------------------------------------------
 * Works on a draft of the preferences; nothing reaches the app before
 * "Apply" (onSave). The Interface and Made-to-measure tabs show a live
 * miniature of the app beside their settings (AppPreview): pointing at or
 * focusing a setting outlines the part of the miniature it changes, so each
 * setting explains itself. The preferences keep their shape (blokly-prefs-v3):
 * only how they are presented changed; `navStyle` ('dock' | 'top': the
 * navigation at the bottom of the screen or as a bar at the top, Interface →
 * Tabs) was added, older saves take the default; picking one here also writes
 * `navChosen` (themes.js usesDock).
 *
 * Props: { prefs, userXp, onSave(draft), onClose, customAllowed }
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Lock, Check, Zap, Palette, Type, Sprout, PanelsTopLeft, SlidersHorizontal, CalendarDays, Layers, Timer,
  RotateCcw, Wand2, TriangleAlert, CircleCheck, X,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { PLANT_SPECIES } from '../lib/plantSpecies';
import { GardenPlant } from '../components/GardenScene';
import { SCENE } from '../lib/gardenPalette';
import { inkOn, relativeLuminance } from '../lib/contrast';
import {
  THEMES, FONTS, RADIUS_STYLES,
  RING_STYLES, DEFAULT_PREFERENCES, getTheme, isUnlocked, unlockLevelOf, unlockXpOf,
  THEME_EDITABLE_VARS, resolveThemeVars, usesDock
} from './themes';


// Coerce any CSS colour (hex, #rgb, rgb()/rgba()) to a 7-char hex string, so it
// can seed an <input type="color"> (which only accepts hex). Falls back to grey.
function toHex(c) {
  if (!c) return '#888888';
  const s = String(c).trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  if (/^#[0-9a-f]{8}$/i.test(s)) return s.slice(0, 7);
  if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s.slice(1).split('').map(x => x + x).join('');
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const [r, g, b] = m[1].split(',').map(n => Math.max(0, Math.min(255, parseInt(n, 10))));
    return '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
  }
  return '#888888';
}

/* ── Colour maths (readability check, palette from one colour) ─────────── */

const rgbOf = c => { const h = toHex(c).slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };

/** WCAG contrast ratio of two colours (1 to 21; 4.5 reads well). */
function contrast(a, b) {
  const [hi, lo] = [relativeLuminance(toHex(a)) ?? 0, relativeLuminance(toHex(b)) ?? 0].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** '#rrggbb' → [hue 0..360, saturation 0..1, lightness 0..1]. */
function toHsl(c) {
  const [r, g, b] = rgbOf(c).map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/** Hue (degrees), saturation and lightness (0..1) → '#rrggbb'. */
function hslHex(h, s, l) {
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, '0')).join('');
}

/**
 * A whole palette (custom colour overrides) from one colour and a light or
 * dark background: the backgrounds are faintly tinted with its hue, the text
 * keeps a strong contrast, the outlines are translucent. The signal colours
 * (success, error, caution) stay the theme's.
 */
function paletteFrom(color, base) {
  const [h, s, l] = toHsl(color);
  const tint = (sat, light) => hslHex(h, Math.min(s, sat), light);
  const rgba = (c, a) => `rgba(${rgbOf(c).join(',')},${a})`;
  if (base === 'light') {
    const accent = l > 0.55 ? hslHex(h, s, 0.45) : color; // dark enough to read on a light page
    const ink = tint(0.25, 0.2);
    return {
      '--bg-base': tint(0.35, 0.965), '--bg-nav': tint(0.3, 0.985), '--bg-modal': tint(0.25, 0.99),
      '--bg-card': tint(0.35, 0.935), '--bg-card-hover': tint(0.35, 0.905), '--bg-input': tint(0.25, 0.985),
      '--border': rgba(ink, 0.14), '--border-strong': rgba(ink, 0.24),
      '--text-primary': tint(0.25, 0.13), '--text-secondary': tint(0.12, 0.33),
      '--text-muted': tint(0.08, 0.5), '--text-placeholder': tint(0.08, 0.66),
      '--accent': accent, '--accent-subtle': rgba(accent, 0.12), '--accent-glow': rgba(accent, 0.3), '--xp-color': accent,
    };
  }
  const accent = l < 0.45 ? hslHex(h, s, 0.6) : color; // light enough to read on a dark page
  const light = tint(0.3, 0.85);
  return {
    '--bg-base': tint(0.25, 0.075), '--bg-nav': tint(0.25, 0.1), '--bg-modal': tint(0.22, 0.12),
    '--bg-card': tint(0.25, 0.14), '--bg-card-hover': tint(0.25, 0.18), '--bg-input': tint(0.2, 0.11),
    '--border': rgba(light, 0.1), '--border-strong': rgba(light, 0.18),
    '--text-primary': tint(0.2, 0.94), '--text-secondary': tint(0.12, 0.74),
    '--text-muted': tint(0.08, 0.55), '--text-placeholder': tint(0.08, 0.4),
    '--accent': accent, '--accent-subtle': rgba(accent, 0.16), '--accent-glow': rgba(accent, 0.38), '--xp-color': accent,
  };
}

/** The i18n key of an editable colour variable: '--bg-card-hover' → 'var_bg_card_hover'. */
const varKey = key => `themeEditor.var_${key.slice(2).replace(/-/g, '_')}`;

/* ── The live miniature ────────────────────────────────────────────────── */

// Corner radius of the miniature for each radius style (the app's, scaled down).
const MINI_RADIUS = { sharp: 2, normal: 8, bubbly: 16 };
// The tabs of the miniature, the first one open, each with its own colour.
/** A small picture of a screen with its navigation at the bottom (dock) or at the top. */
function NavPicture({ top }) {
  return (
    <span aria-hidden="true" style={{ position:'relative', width:34, height:24, borderRadius:5,
      border:'1.5px solid currentColor', opacity:.85, display:'block' }}>
      <span style={top
        ? { position:'absolute', left:2, right:2, top:2, height:4, borderRadius:2, background:'currentColor' }
        : { position:'absolute', left:'50%', bottom:2, width:18, height:5, marginLeft:-9, borderRadius:3, background:'currentColor' }} />
    </span>
  );
}

const MINI_TABS = [['previewTabPlanning', '#4A90D9', CalendarDays], ['previewTabCards', '#9B59B6', Layers], ['previewTabFocus', '#E67E22', Timer]];

/** The timer ring as each ring style draws it (also the style buttons' picture). */
function RingGlyph({ styleId = 'default', size = 40 }) {
  const w = styleId === 'thick' ? 5 : styleId === 'thin' ? 1.5 : 3;
  const dash = styleId === 'dashes' ? '4 3' : styleId === 'dots' ? '1 4' : undefined;
  const c = 2 * Math.PI * 15;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }} aria-hidden="true">
      <circle cx={20} cy={20} r={15} fill="none" stroke="var(--border-strong)" strokeWidth={w} strokeDasharray={dash} strokeLinecap="round" />
      <circle cx={20} cy={20} r={15} fill="none" stroke="var(--accent)" strokeWidth={w} strokeDasharray={dash || c}
        strokeDashoffset={dash ? undefined : c * 0.3} strokeLinecap="round"
        style={{ filter: styleId === 'glow' ? 'drop-shadow(0 0 4px var(--accent))' : 'none' }} />
    </svg>
  );
}

/**
 * A miniature of the app drawn with the draft: its resolved colours (the same
 * computation as applyTheme), the radius, the outline width, the glow behind
 * the top, the bars' opacity, the open tab's colour and the timer ring.
 * Each part lists what changes it (a setting's part name or a colour
 * variable); the one in `focus` is outlined.
 */
function AppPreview({ draft, focus }) {
  const { t } = useTranslation();
  const vars = resolveThemeVars(draft);
  const r = MINI_RADIUS[draft.radius] ?? 8;
  const bw = draft.borderWidth ?? 1;
  const line = color => (bw > 0 ? `${bw}px solid ${color}` : 'none');
  const mark = (...parts) => (parts.includes(focus)
    ? { outline: '2px dashed var(--text-primary)', outlineOffset: 2, transition: 'outline-color .15s' } : null);
  const tabMode = draft.tabColorMode || 'individual';
  const bars = { opacity: draft.blockOpacity ?? 0.87 };

  return (
    <div style={{ ...vars, position: 'relative', background: 'var(--bg-base)', borderRadius: 14, overflow: 'hidden',
      fontFamily: 'var(--font-family)', padding: '0 0 12px', ...mark('--bg-base') }}>
      {/* The glow behind the top of the page */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: '0 0 auto', height: 190, pointerEvents: 'none',
        background: 'radial-gradient(ellipse 90% 100% at 50% 0%, var(--accent), transparent 75%)',
        opacity: (draft.auroraIntensity ?? 35) / 100, ...mark('glow') }} />

      {/* Top bar */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px',
        background: 'var(--bg-nav)', borderBottom: line('var(--border)'), ...bars, ...mark('bars', '--bg-nav') }}>
        <span style={{ fontSize: '.72rem', fontWeight: 800, color: 'var(--text-primary)', ...mark('text', '--text-primary') }}>Blokly</span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '2px 7px', borderRadius: 10,
          fontSize: '.56rem', fontWeight: 800, color: 'var(--xp-color)', background: 'var(--bg-card)', ...mark('--xp-color') }}>
          <Zap size={9} aria-hidden="true" /> 1 250 XP
        </span>
        <span style={{ width: 16, height: 16, borderRadius: '50%', background: 'var(--accent)', ...mark('--accent') }} />
      </div>

      {/* Tab bar: the open tab takes its colour from the tab setting */}
      <div style={{ position: 'relative', display: 'flex', gap: 3, padding: '5px 8px', background: 'var(--bg-nav)',
        borderBottom: line('var(--border)'), ...bars, ...mark('tabs', 'bars') }}>
        {MINI_TABS.map(([key, own, Icon], i) => {
          const color = tabMode === 'accent' ? 'var(--accent)' : tabMode === 'uniform' ? (draft.tabUniformColor || '#4A90D9') : own;
          const open = i === 0;
          return (
            <span key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 7px', borderRadius: Math.min(r, 8),
              fontSize: '.56rem', fontWeight: open ? 700 : 500, color: open ? color : 'var(--text-muted)',
              background: open ? (tabMode === 'accent' ? 'var(--accent-subtle)' : `color-mix(in srgb, ${color} 12%, transparent)`) : 'transparent' }}>
              <Icon size={9} aria-hidden="true" /> {t(`themeEditor.${key}`)}
            </span>
          );
        })}
      </div>

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 10px 0' }}>
        {/* A card */}
        <div style={{ background: 'var(--bg-card)', border: line('var(--border)'), borderRadius: r, padding: '8px 10px',
          ...mark('cards', 'borders', 'radius', '--bg-card', '--border') }}>
          <div style={{ fontSize: '.66rem', fontWeight: 700, color: 'var(--text-primary)', ...mark('text', '--text-primary') }}>
            {t('themeEditor.previewCardTitle')}
          </div>
          <div style={{ fontSize: '.58rem', color: 'var(--text-secondary)', marginTop: 2, ...mark('text', '--text-secondary') }}>
            {t('themeEditor.previewSecondary')}
          </div>
          <div style={{ fontSize: '.54rem', color: 'var(--text-muted)', marginTop: 1, ...mark('--text-muted') }}>{t('themeEditor.previewMuted')}</div>
          <div style={{ marginTop: 6, height: 4, borderRadius: 10, background: 'var(--border)', overflow: 'hidden', ...mark('--xp-color') }}>
            <div style={{ width: '64%', height: '100%', background: 'var(--xp-color)' }} />
          </div>
        </div>

        {/* A hovered card holding the timer */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'var(--bg-card-hover)', border: line('var(--border)'),
          borderRadius: r, padding: '6px 10px', ...mark('cards', 'borders', 'radius', '--bg-card-hover') }}>
          <span style={{ display: 'inline-flex', ...mark('ring') }}><RingGlyph styleId={draft.ringStyle || 'default'} size={38} /></span>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ display: 'inline-flex', alignSelf: 'flex-start', padding: '4px 10px', borderRadius: Math.min(r, 10),
              background: 'var(--accent)', color: inkOn(vars['--accent']), fontSize: '.58rem', fontWeight: 700, ...mark('--accent', 'radius') }}>
              {t('themeEditor.previewButton')}
            </span>
            <span style={{ display: 'flex', gap: 4 }}>
              <span style={{ padding: '2px 7px', borderRadius: 6, background: 'var(--accent-subtle)', color: 'var(--accent)',
                fontSize: '.52rem', fontWeight: 700, ...mark('--accent-subtle') }}>{t('themeEditor.previewActive')}</span>
              {[['--success', 'previewSuccess'], ['--danger', 'previewError'], ['--warning', 'previewWarning']].map(([v, key]) => (
                <span key={v} title={t(`themeEditor.${key}`)}
                  style={{ width: 10, height: 10, borderRadius: '50%', alignSelf: 'center', background: `var(${v})`, ...mark(v) }} />
              ))}
            </span>
          </span>
        </div>

        {/* A field and a window */}
        <div style={{ display: 'flex', gap: 8 }}>
          <div style={{ flex: 1, background: 'var(--bg-input)', border: line('var(--border-strong)'), borderRadius: Math.min(r, 10),
            padding: '6px 9px', fontSize: '.58rem', color: 'var(--text-placeholder)',
            ...mark('borders', 'radius', '--bg-input', '--text-placeholder', '--border-strong') }}>
            {t('themeEditor.previewInput')}
          </div>
          <div style={{ background: 'var(--bg-modal)', border: line('var(--border-strong)'), borderRadius: Math.min(r, 10),
            padding: '6px 9px', fontSize: '.58rem', color: 'var(--text-primary)', boxShadow: '0 4px 14px var(--accent-glow)',
            ...mark('borders', 'radius', '--bg-modal', '--accent-glow') }}>
            {t('themeEditor.previewWindow')}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The preview column: the miniature, and what to do with it. */
function PreviewColumn({ draft, focus }) {
  const { t } = useTranslation();
  return (
    <div className="te-preview">
      <div style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>{t('themeEditor.previewLabel')}</div>
      <AppPreview draft={draft} focus={focus} />
      <p style={{ margin: '8px 2px 0', fontSize: '.64rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
        {t('themeEditor.previewHint')} {t('themeEditor.previewNothingApplied')}
      </p>
    </div>
  );
}

/* ── Building blocks of the settings ──────────────────────────────────── */

/**
 * One setting: a title, a line saying what it changes, its controls. Pointing
 * at it or moving the focus into it outlines its part in the preview.
 */
function Setting({ part, onFocusPart, title, hint, children }) {
  return (
    <div onMouseEnter={() => onFocusPart(part)} onMouseLeave={() => onFocusPart(null)}
      onFocus={() => onFocusPart(part)} onBlur={() => onFocusPart(null)}
      style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div>
        <div style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</div>
        {hint && <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/** A group of settings under a heading (hierarchy from type and space, no box). */
function SettingsGroup({ title, children }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h3 style={{ margin: 0, fontSize: '.68rem', fontWeight: 800, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '.09em' }}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * One choice among a few, as buttons side by side; each may carry a small
 * picture (`visual`) and a second line (`desc`).
 */
function Choice({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {options.map(o => {
        const on = value === o.v;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.v)}
            style={{ flex: '1 1 0', minWidth: 84, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
              padding: '9px 8px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
              border: `1.5px solid ${on ? 'var(--accent)' : 'var(--border)'}`,
              background: on ? 'var(--accent-subtle)' : 'transparent', color: on ? 'var(--accent)' : 'var(--text-secondary)',
              transition: 'background .15s, border-color .15s' }}>
            {o.visual}
            <span style={{ fontSize: '.7rem', fontWeight: on ? 700 : 600, textAlign: 'center', lineHeight: 1.25 }}>{o.l}</span>
            {o.desc && <span style={{ fontSize: '.58rem', color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.3 }}>{o.desc}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A slider with what each end means written under it. */
function Range({ label, value, min, max, step = 1, onChange, from, to, shown }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          style={{ flex: 1, accentColor: 'var(--accent)', cursor: 'pointer' }} />
        <span style={{ fontSize: '.72rem', color: 'var(--accent)', fontWeight: 700, minWidth: 38, textAlign: 'right',
          fontVariantNumeric: 'tabular-nums' }}>{shown}</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.62rem', color: 'var(--text-muted)', paddingRight: 48 }}>
        <span>{from}</span><span>{to}</span>
      </div>
    </div>
  );
}

/** A colour well: a swatch that opens the system colour picker. */
function ColorWell({ value, onChange, label, size = 30 }) {
  return (
    <label title={label} style={{ position: 'relative', width: size, height: size, flexShrink: 0, cursor: 'pointer' }}>
      <span style={{ display: 'block', width: size, height: size, borderRadius: 9, background: value,
        border: '2px solid var(--border-strong)', boxSizing: 'border-box' }} />
      <input type="color" aria-label={label} value={toHex(value)} onChange={e => onChange(e.target.value)}
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
    </label>
  );
}

/**
 * One colour of the theme made to measure: its well, what it is and where it
 * shows, and (once changed) a way back to the theme's colour. Pointing at it
 * outlines where it is used in the preview.
 */
function ColorVarRow({ item, overridden, value, onPick, onReset, onFocusPart }) {
  const { t } = useTranslation();
  const name = t(varKey(item.key));
  return (
    <div onMouseEnter={() => onFocusPart(item.key)} onMouseLeave={() => onFocusPart(null)}
      onFocus={() => onFocusPart(item.key)} onBlur={() => onFocusPart(null)}
      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px', borderRadius: 10 }}>
      <ColorWell value={value} onChange={onPick} label={name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '.72rem', color: 'var(--text-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
          {name}
          {overridden && <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent)' }} />}
        </div>
        <div style={{ fontSize: '.62rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t(`${varKey(item.key)}_hint`)}
        </div>
      </div>
      {overridden && (
        <button type="button" onClick={onReset} aria-label={t('themeEditor.resetColor')} title={t('themeEditor.resetColor')}
          style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text-muted)',
            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ThemeCard({ theme, selected, userXp, onClick }) {
  const { t } = useTranslation();
  const locked  = !isUnlocked(theme, userXp);
  const active  = selected === theme.id;
  const vars    = theme.vars;

  return (
    <motion.button
      whileHover={!locked ? {scale:1.04, y:-2} : {}}
      whileTap={!locked ? {scale:.97} : {}}
      onClick={() => !locked && onClick(theme.id)}
      title={locked ? t('themeEditor.unlockAtLevel', { level: unlockLevelOf(theme) }) : theme.desc}
      style={{
        padding:0, borderRadius:12, border:'none', cursor:locked?'not-allowed':'pointer',
        outline: active ? '2px solid #4A90D9' : '1px solid rgba(255,255,255,.1)',
        outlineOffset: active ? 2 : 0,
        opacity: locked ? .5 : 1,
        overflow:'hidden', position:'relative',
        transition:'all .2s',
      }}>

      {/* Mini preview */}
      <div style={{ background:vars['--bg-base'], padding:'8px 8px 6px' }}>
        {/* Fake topbar */}
        <div style={{ background:vars['--bg-nav'], borderRadius:6, padding:'3px 6px',
          marginBottom:5, display:'flex', alignItems:'center', gap:4,
          border:`1px solid ${vars['--border']}` }}>
          <div style={{ width:8,height:2,borderRadius:2,background:'#E74C3C' }}/>
          <div style={{ width:8,height:2,borderRadius:2,background:'#F1C40F' }}/>
          <div style={{ width:8,height:2,borderRadius:2,background:'#27AE60' }}/>
          <div style={{ marginLeft:'auto', width:8,height:8,borderRadius:'50%',
            background:vars['--accent'] }}/>
        </div>
        {/* Fake cards */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:3 }}>
          {[vars['--accent'],'#27AE60','#F1C40F','#E74C3C'].map((c,i)=>(
            <div key={i} style={{ height:16, borderRadius:4,
              background:vars['--bg-card'], border:`1px solid ${vars['--border']}`,
              display:'flex', alignItems:'center', justifyContent:'center' }}>
              <div style={{ width:10,height:2,borderRadius:2,background:c }}/>
            </div>
          ))}
        </div>
        {/* Fake XP bar */}
        <div style={{ marginTop:4, height:3, borderRadius:10,
          background:vars['--border'], overflow:'hidden' }}>
          <div style={{ width:'60%', height:'100%', borderRadius:10,
            background:vars['--xp-color'] }}/>
        </div>
      </div>

      {/* Label */}
      <div style={{ background:vars['--bg-nav'], padding:'5px 6px',
        borderTop:`1px solid ${vars['--border']}`,
        display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span style={{ fontSize:'.58rem', fontWeight:700,
          color:vars['--text-primary'], overflow:'hidden', textOverflow:'ellipsis',
          whiteSpace:'nowrap', maxWidth:60 }}>
          {theme.name}
        </span>
        {locked && (
          <span style={{ fontSize:'.5rem', color:vars['--text-muted'], display:'inline-flex', alignItems:'center', gap:2 }}>
            <Lock size={8} aria-hidden="true" /> {t('themeEditor.lockedAt', { level: unlockLevelOf(theme) })}
          </span>
        )}
      </div>

      {active && (
        <div style={{ position:'absolute', top:4, right:4, width:14, height:14,
          borderRadius:'50%', background:'#4A90D9', border:'2px solid #fff',
          display:'flex', alignItems:'center', justifyContent:'center',
          color:'#fff' }}><Check size={8} strokeWidth={3.5} aria-hidden="true" /></div>
      )}
    </motion.button>
  );
}

function FontCard({ font, selected, userXp, onClick }) {
  const { t } = useTranslation();
  const locked = !isUnlocked(font, userXp);
  const active = selected === font.id;

  return (
    <motion.button
      whileHover={!locked?{scale:1.03}:{}}
      whileTap={!locked?{scale:.97}:{}}
      onClick={() => !locked && onClick(font.id)}
      className="font-preview"
      style={{
        padding:'10px 8px', borderRadius:10, border:'none', cursor:locked?'not-allowed':'pointer',
        background: active?'var(--accent-subtle)':'var(--bg-card)',
        outline: active?'2px solid var(--accent)':'1px solid var(--border)',
        opacity: locked?.45:1, transition:'all .2s',
        display:'flex', flexDirection:'column', alignItems:'center', gap:4,
        fontFamily: font.family,
      }}>
      <span style={{ fontFamily:font.family, fontSize:'1.4rem', color:'var(--text-primary)', fontWeight:700, lineHeight:1 }}>Aa</span>
      <span style={{ fontFamily:font.family, fontSize:'.65rem', color:active?'var(--accent)':'var(--text-muted)',
        fontWeight:active?700:400, textAlign:'center', lineHeight:1.3,
        fontStyle: font.family.includes('cursive') ? 'italic' : 'normal' }}>
        {font.name}
      </span>
      {locked && (
        <span style={{ fontSize:'.5rem', color:'var(--text-muted)', display:'inline-flex', alignItems:'center', gap:2 }}>
          <Lock size={8} aria-hidden="true" /> {t('themeEditor.lockedAt', { level: unlockLevelOf(font) })}
        </span>
      )}
    </motion.button>
  );
}

/**
 * One species, drawn fully grown on its patch of sky. Same unlock rules as a
 * font: the level decides, nothing is bought.
 */
function PlantCard({ species, selected, userXp, onClick }) {
  const { t } = useTranslation();
  const locked = !isUnlocked(species, userXp);
  const active = selected === species.id;

  return (
    <motion.button
      whileHover={!locked?{scale:1.03}:{}}
      whileTap={!locked?{scale:.97}:{}}
      onClick={() => !locked && onClick(species.id)}
      aria-pressed={active}
      style={{
        position:'relative', padding:'8px 8px 10px', borderRadius:12, border:'none',
        cursor:locked?'not-allowed':'pointer', overflow:'hidden',
        background:`linear-gradient(180deg, ${SCENE.skyTop} 0%, ${SCENE.skyMid} 62%, ${SCENE.skyLow} 100%)`,
        outline: active?'2px solid var(--accent)':'1px solid var(--border)',
        opacity: locked?.5:1, transition:'all .2s',
        display:'flex', flexDirection:'column', alignItems:'center', gap:4,
      }}>
      <div style={{ width:'74%', pointerEvents:'none' }}>
        <GardenPlant species={species.id} pct={1} idle={false} />
      </div>
      <span style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'3px 10px', borderRadius:8,
        background:`linear-gradient(180deg, ${SCENE.barkLight}, ${SCENE.bark})`,
        boxShadow:'inset 0 1px 0 rgba(255,236,205,.28)' }}>
        <span aria-hidden="true" style={{ width:7, height:7, borderRadius:'50%', background:species.swatch,
          boxShadow:'0 0 0 2px rgba(255,244,231,.35)' }} />
        <span style={{ fontSize:'.68rem', fontWeight:700, color:SCENE.cream, whiteSpace:'nowrap' }}>
          {t(`garden.species_${species.id}`)}
        </span>
      </span>
      {locked && (
        <span style={{ fontSize:'.52rem', fontWeight:700, color:SCENE.ink, display:'inline-flex', alignItems:'center', gap:2 }}>
          <Lock size={9} aria-hidden="true" /> {t('themeEditor.lockedAt', { level: unlockLevelOf(species) })}
        </span>
      )}
    </motion.button>
  );
}

// The colours of the theme made to measure, by what they paint.
const CUSTOM_GROUPS = [
  { key: 'groupBackgrounds', test: k => k.startsWith('--bg') },
  { key: 'groupText',        test: k => k.startsWith('--text') },
  { key: 'groupAccent',      test: k => k.startsWith('--accent') || k === '--xp-color' },
  { key: 'groupBorders',     test: k => k.startsWith('--border') },
  { key: 'groupSignals',     test: k => ['--success', '--danger', '--warning'].includes(k) },
];

export default function ThemeEditor({ prefs, userXp=0, onSave, onClose, customAllowed=false }) {
  const { t, formatNumber } = useTranslation();
  const [draft, setDraft] = useState({...DEFAULT_PREFERENCES, ...prefs});
  const [tab, setTab]     = useState('themes');
  const [saving, setSaving] = useState(false);
  const [styleFilter, setStyleFilter] = useState('all');
  const [focus, setFocus] = useState(null);           // the part of the preview to outline
  const [quick, setQuick] = useState({ color: '#C8642D', base: 'dark' }); // the made-to-measure quick start

  function update(key, val) { setDraft(d=>({...d,[key]:val})); }

  // Set one custom colour override.
  function setCustomVar(key, value) {
    setDraft(d => ({ ...d, customVars: { ...(d.customVars || {}), [key]: value } }));
  }

  // Remove one custom override (clears the whole map if it becomes empty).
  function resetCustomVar(key) {
    setDraft(d => {
      const next = { ...(d.customVars || {}) };
      delete next[key];
      return { ...d, customVars: Object.keys(next).length ? next : null };
    });
  }

  // Quick start: a whole palette from one colour, over what was set (signal colours kept).
  function generatePalette() {
    setDraft(d => ({ ...d, customVars: { ...(d.customVars || {}), ...paletteFrom(quick.color, quick.base) } }));
  }

  // Quand on change de thème, reset les sliders aurora/blocs/cartes selon le style
  function updateTheme(themeId) {
    const t = THEMES.find(th => th.id === themeId);
    const light = t?.style === 'light' || t?.style === 'pastel';
    setDraft(d => ({
      ...d,
      themeId,
      auroraIntensity: light ? 0   : 35,
      blockOpacity:    light ? 1.0 : 0.87,
      cardOpacity:     light ? 0   : 0.5,
    }));
  }

  async function handleSave() {
    setSaving(true);
    await onSave(draft);
    setSaving(false);
    onClose();
  }

  const filteredThemes = styleFilter==='all'
    ? THEMES
    : THEMES.filter(t=>t.style===styleFilter);

  // Fonts are shown in unlock order: everything already available first, then
  // the next thing to earn. Ties keep the catalogue's own order.
  const sortedFonts = [...FONTS].sort((a,b)=>unlockXpOf(a)-unlockXpOf(b));
  const sortedPlants = [...PLANT_SPECIES].sort((a,b)=>unlockXpOf(a)-unlockXpOf(b));

  const tabs = [
    { v:'themes', l:t('themeEditor.tabThemes'), Icon:Palette },
    { v:'fonts',  l:t('themeEditor.tabFonts'),  Icon:Type },
    { v:'plants', l:t('themeEditor.tabPlants'), Icon:Sprout },
    { v:'layout', l:t('themeEditor.tabLayout'), Icon:PanelsTopLeft },
    // "Custom" tab is reserved for authorized accounts (see customAllowed prop).
    ...(customAllowed ? [{ v:'custom', l:t('themeEditor.tabCustom'), Icon:SlidersHorizontal }] : []),
  ];

  // Resolved draft colours (swatch seeds, readability check).
  const resolvedVars = resolveThemeVars(draft);
  const customCount = Object.keys(draft.customVars || {}).length;

  // Interface settings, read with the same fallbacks the app uses.
  const textAuto = !draft.textColor || draft.textColor === 'auto';
  const textReadable = textAuto || contrast(draft.textColor, resolvedVars['--bg-base']) >= 4.5;
  const borderMode = draft.cardBorderColor || 'neutral';
  const borderPicked = borderMode.startsWith('#');
  const tabMode = draft.tabColorMode || 'individual';
  const part = p => ({ part: p, onFocusPart: setFocus });

  // Next unlock
  const allUnlockable = [...THEMES, ...FONTS, ...PLANT_SPECIES].filter(i=>!isUnlocked(i,userXp)&&unlockLevelOf(i)>1);
  const nextUnlock = allUnlockable.sort((a,b)=>unlockXpOf(a)-unlockXpOf(b))[0];

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
      style={{ position:'fixed',inset:0,background:'rgba(0,0,0,.85)',
        backdropFilter:'blur(18px)',zIndex:500,
        display:'flex',alignItems:'center',justifyContent:'center',padding:'1rem' }}
      onClick={e=>e.target===e.currentTarget&&onClose()}>
      <style>{`
        .te-split { display:flex; gap:26px; align-items:flex-start; }
        .te-split-main { flex:1 1 0; min-width:0; display:flex; flex-direction:column; gap:26px; }
        .te-preview { flex:0 0 280px; position:sticky; top:0; }
        @media (max-width:720px) {
          .te-split { flex-direction:column; gap:18px; }
          .te-preview { order:-1; position:static; width:100%; flex-basis:auto; }
        }
        @media (max-width:600px) {
          .te-modal { border-radius:16px !important; max-height:95vh !important; }
          .te-tabs button { padding:6px 8px !important; font-size:.7rem !important; }
          .te-body { padding:.8rem !important; }
          .te-footer { padding:.7rem .8rem !important; }
        }
      `}</style>
      <motion.div initial={{scale:.94,y:20}} animate={{scale:1,y:0}} exit={{scale:.94,y:20}}
        className="te-modal"
        style={{ background:'var(--bg-modal)',border:'1px solid var(--border-strong)',borderRadius:22,
          width:820,maxWidth:'100%',maxHeight:'90vh',display:'flex',flexDirection:'column',
          overflow:'hidden',boxShadow:'0 32px 80px rgba(0,0,0,.6)' }}>

        {/* Header */}
        <div style={{ padding:'1.2rem 1.5rem',borderBottom:'1px solid var(--border)',
          display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0 }}>
          <div>
            <div style={{ fontSize:'1rem',fontWeight:800,color:'var(--text-primary)',display:'flex',alignItems:'center',gap:8 }}>
              <Palette size={18} color="var(--accent)" aria-hidden="true" /> {t('themeEditor.title')}
            </div>
            <div style={{ fontSize:'.68rem',color:'var(--text-muted)',marginTop:2,display:'flex',alignItems:'center',gap:4 }}>
              <Zap size={11} color="var(--xp-color)" aria-hidden="true" /> {t('themeEditor.xpHint', { xp: formatNumber(userXp) })}
            </div>
          </div>
          {nextUnlock && (
            <div style={{ padding:'6px 12px',borderRadius:10,
              background:'var(--accent-subtle)',border:'1px solid var(--accent-border, rgba(74,144,217,.2))',
              fontSize:'.68rem',color:'var(--accent)',textAlign:'right' }}>
              {t('themeEditor.nextUnlock')} : {nextUnlock.name || t(`garden.species_${nextUnlock.id}`)}<br/>
              <span style={{ color:'var(--text-muted)' }}>
                {t('themeEditor.atLevel', { level: unlockLevelOf(nextUnlock) })}
              </span>
            </div>
          )}
          <button onClick={onClose} aria-label={t('common.close')}
            style={{ background:'transparent',border:'none',color:'var(--text-muted)',
              cursor:'pointer',marginLeft:8,display:'inline-flex',padding:4 }}><X size={20} aria-hidden="true" /></button>
        </div>

        {/* Tabs */}
        <div className="te-tabs" style={{ display:'flex',gap:4,padding:'10px 1.5rem 0',flexShrink:0,borderBottom:'1px solid var(--border)',overflowX:'auto',scrollbarWidth:'none' }}>
          {tabs.map(t=>(
            <button key={t.v} onClick={()=>setTab(t.v)}
              style={{ padding:'8px 16px',borderRadius:'8px 8px 0 0',border:'none',cursor:'pointer',
                fontSize:'.78rem',fontWeight:500,whiteSpace:'nowrap',
                background:tab===t.v?'var(--bg-card)':'transparent',
                color:tab===t.v?'var(--text-primary)':'var(--text-muted)',
                borderBottom:tab===t.v?'2px solid var(--accent)':'2px solid transparent',
                transition:'all .15s', display:'flex', alignItems:'center', gap:6 }}>
              <t.Icon size={14} color={tab===t.v ? 'var(--accent)' : 'currentColor'} aria-hidden="true" />
              {t.l}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="te-body" style={{ flex:1,overflowY:'auto',padding:'1.2rem 1.5rem',
          display:'flex',flexDirection:'column',gap:20,background:'var(--bg-base)' }}>

          {/* ── THÈMES ── */}
          {tab==='themes' && (
            <>
              {/* Style filter */}
              <div style={{ display:'flex',gap:6,flexWrap:'wrap' }}>
                {[{v:'all',l:t('themeEditor.filterAll')},
                  {v:'dark',l:t('themeEditor.filterDark')},
                  {v:'light',l:t('themeEditor.filterLight')},
                  {v:'fluo',l:t('themeEditor.filterNeon')},
                  {v:'pastel',l:t('themeEditor.filterPastel')}
                ].map(f=>(
                  <button key={f.v} onClick={()=>setStyleFilter(f.v)}
                    style={{ padding:'5px 14px',borderRadius:20,border:'none',cursor:'pointer',
                      fontSize:'.75rem',fontWeight:styleFilter===f.v?700:400,
                      background:styleFilter===f.v?'var(--accent-subtle)':'var(--bg-card)',
                      color:styleFilter===f.v?'var(--accent)':'var(--text-muted)',
                      outline:styleFilter===f.v?'1px solid var(--accent)':'1px solid var(--border)',
                      transition:'all .15s' }}>
                    {f.l}
                  </button>
                ))}
              </div>

              <div style={{ display:'grid',
                gridTemplateColumns:'repeat(auto-fill,minmax(110px,1fr))',gap:8 }}>
                {filteredThemes.slice().sort((a,b)=>unlockLevelOf(a)-unlockLevelOf(b)).map(theme=>(
                  <ThemeCard key={theme.id} theme={theme}
                    selected={draft.themeId} userXp={userXp}
                    onClick={updateTheme} />
                ))}
              </div>
            </>
          )}

          {/* ── POLICES ── */}
          {tab==='fonts' && (
            <div style={{ display:'grid',
              gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))',gap:8 }}>
              {sortedFonts.map(font=>(
                <FontCard key={font.id} font={font}
                  selected={draft.fontId} userXp={userXp}
                  onClick={v=>update('fontId',v)} />
              ))}
            </div>
          )}

          {/* ── PLANTES ── */}
          {tab==='plants' && (
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              <div style={{ fontSize:'.7rem', color:'var(--text-muted)', lineHeight:1.5 }}>
                {t('themeEditor.plantsHint')}
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))', gap:8 }}>
                {sortedPlants.map(species=>(
                  <PlantCard key={species.id} species={species}
                    selected={draft.plantId} userXp={userXp}
                    onClick={v=>update('plantId',v)} />
                ))}
              </div>
            </div>
          )}

          {/* ── INTERFACE: settings beside the live preview ── */}
          {tab==='layout' && (
            <div className="te-split">
              <div className="te-split-main">
                <p style={{ margin:0, fontSize:'.74rem', color:'var(--text-secondary)', lineHeight:1.5 }}>{t('themeEditor.layoutIntro')}</p>

                <SettingsGroup title={t('themeEditor.secShape')}>
                  <Setting {...part('radius')} title={t('themeEditor.corners')} hint={t('themeEditor.secShapeHint')}>
                    <Choice label={t('themeEditor.corners')} value={draft.radius || 'normal'} onChange={v=>update('radius',v)}
                      options={RADIUS_STYLES.map(rs => ({ v: rs.id, l: t(`themeEditor.radius_${rs.id}`),
                        visual: <span aria-hidden="true" style={{ width:30, height:20, borderRadius:MINI_RADIUS[rs.id],
                          border:'2px solid currentColor', boxSizing:'border-box' }} /> }))} />
                  </Setting>
                </SettingsGroup>

                <SettingsGroup title={t('themeEditor.secCards')}>
                  <Setting {...part('cards')} title={t('themeEditor.cardTint')} hint={t('themeEditor.cardTintHint')}>
                    <Range label={t('themeEditor.cardTint')} value={Math.round((draft.cardOpacity ?? 0.5) * 100)} min={0} max={100}
                      onChange={v=>update('cardOpacity',v/100)} shown={`${Math.round((draft.cardOpacity ?? 0.5) * 100)}%`}
                      from={t('themeEditor.tintSubtle')} to={t('themeEditor.tintStrong')} />
                  </Setting>
                  <Setting {...part('borders')} title={t('themeEditor.cardBorder')}>
                    <div style={{ display:'flex', gap:6, alignItems:'stretch', flexWrap:'wrap' }}>
                      <div style={{ flex:'2 1 200px' }}>
                        <Choice label={t('themeEditor.cardBorder')} value={borderPicked ? 'pick' : borderMode}
                          onChange={v=>update('cardBorderColor', v === 'pick' ? (borderPicked ? borderMode : toHex(resolvedVars['--accent'])) : v)}
                          options={[
                            { v:'neutral', l:t('themeEditor.neutral'), visual:<span aria-hidden="true" style={{ width:18, height:12, borderRadius:4, border:'2px solid var(--text-muted)' }} /> },
                            { v:'accent', l:t('themeEditor.borderThemeColor'), visual:<span aria-hidden="true" style={{ width:18, height:12, borderRadius:4, border:'2px solid var(--accent)' }} /> },
                            { v:'pick', l:t('themeEditor.borderPick'), visual:<span aria-hidden="true" style={{ width:18, height:12, borderRadius:4, border:`2px solid ${borderPicked ? borderMode : 'var(--text-muted)'}` }} /> },
                          ]} />
                      </div>
                      {borderPicked && (
                        <div style={{ display:'flex', alignItems:'center' }}>
                          <ColorWell value={borderMode} onChange={v=>update('cardBorderColor',v)} label={t('themeEditor.borderPick')} size={36} />
                        </div>
                      )}
                    </div>
                  </Setting>
                  <Setting {...part('borders')} title={t('themeEditor.borderWidthLabel')}>
                    <Range label={t('themeEditor.borderWidthLabel')} value={draft.borderWidth ?? 1} min={0} max={3} step={0.5}
                      onChange={v=>update('borderWidth',v)} shown={`${draft.borderWidth ?? 1} px`}
                      from={t('themeEditor.borderNone')} to={t('themeEditor.thick')} />
                  </Setting>
                </SettingsGroup>

                <SettingsGroup title={t('themeEditor.secBackground')}>
                  <Setting {...part('glow')} title={t('themeEditor.glow')} hint={t('themeEditor.glowHint')}>
                    <Range label={t('themeEditor.glow')} value={draft.auroraIntensity ?? 35} min={0} max={100}
                      onChange={v=>update('auroraIntensity',v)} shown={`${draft.auroraIntensity ?? 35}%`}
                      from={t('themeEditor.glowNone')} to={t('themeEditor.glowStrong')} />
                  </Setting>
                  <Setting {...part('bars')} title={t('themeEditor.bars')} hint={t('themeEditor.barsHint')}>
                    <Range label={t('themeEditor.bars')} value={Math.round((draft.blockOpacity ?? 0.87) * 100)} min={40} max={100}
                      onChange={v=>update('blockOpacity',v/100)} shown={`${Math.round((draft.blockOpacity ?? 0.87) * 100)}%`}
                      from={t('themeEditor.barsSeeThrough')} to={t('themeEditor.barsSolid')} />
                  </Setting>
                </SettingsGroup>

                <SettingsGroup title={t('themeEditor.secText')}>
                  <Setting {...part('text')} title={t('themeEditor.textColor')} hint={t('themeEditor.secTextHint')}>
                    <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap' }}>
                      <div style={{ flex:'1 1 220px' }}>
                        <Choice label={t('themeEditor.textColor')} value={textAuto ? 'auto' : 'custom'}
                          onChange={v=>update('textColor', v === 'auto' ? 'auto' : toHex(resolvedVars['--text-primary']))}
                          options={[
                            { v:'auto', l:t('themeEditor.textAuto'), desc:t('themeEditor.textAutoHint') },
                            { v:'custom', l:t('themeEditor.textCustom'), desc:t('themeEditor.textCustomHint') },
                          ]} />
                      </div>
                      {!textAuto && <ColorWell value={draft.textColor} onChange={v=>update('textColor',v)} label={t('themeEditor.textColor')} size={36} />}
                    </div>
                    {!textAuto && (
                      <div role="status" style={{ display:'flex', alignItems:'center', gap:6, fontSize:'.68rem', fontWeight:600,
                        color: textReadable ? 'var(--success)' : 'var(--warning)' }}>
                        {textReadable ? <CircleCheck size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
                        {textReadable ? t('themeEditor.contrastOk') : t('themeEditor.contrastLow')}
                      </div>
                    )}
                  </Setting>
                </SettingsGroup>

                <SettingsGroup title={t('themeEditor.secTabs')}>
                  <Setting {...part('tabs')} title={t('themeEditor.navTitle')} hint={t('themeEditor.navHint')}>
                    <Choice label={t('themeEditor.navTitle')} value={usesDock(draft) ? 'dock' : 'top'} onChange={v=>setDraft(d=>({...d, navStyle:v, navChosen:true}))}
                      options={[
                        { v:'dock', l:t('themeEditor.navDock'), desc:t('themeEditor.navDockDesc'), visual:<NavPicture /> },
                        { v:'top', l:t('themeEditor.navTop'), desc:t('themeEditor.navTopDesc'), visual:<NavPicture top /> },
                      ]} />
                  </Setting>
                  <Setting {...part('tabs')} title={t('themeEditor.tabColor')} hint={t('themeEditor.secTabsHint')}>
                    <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap' }}>
                      <div style={{ flex:'1 1 280px' }}>
                        <Choice label={t('themeEditor.tabColor')} value={tabMode} onChange={v=>update('tabColorMode',v)}
                          options={[
                            { v:'individual', l:t('themeEditor.tabIndividual'), desc:t('themeEditor.tabIndividualDesc'),
                              visual:<span aria-hidden="true" style={{ display:'flex', gap:3 }}>{MINI_TABS.map(([k, c]) => <span key={k} style={{ width:8, height:8, borderRadius:'50%', background:c }} />)}</span> },
                            { v:'accent', l:t('themeEditor.tabAccent'), desc:t('themeEditor.tabAccentDesc'),
                              visual:<span aria-hidden="true" style={{ display:'flex', gap:3 }}>{MINI_TABS.map(([k]) => <span key={k} style={{ width:8, height:8, borderRadius:'50%', background:'var(--accent)' }} />)}</span> },
                            { v:'uniform', l:t('themeEditor.tabUniform'), desc:t('themeEditor.tabUniformDesc'),
                              visual:<span aria-hidden="true" style={{ display:'flex', gap:3 }}>{MINI_TABS.map(([k]) => <span key={k} style={{ width:8, height:8, borderRadius:'50%', background:draft.tabUniformColor || '#4A90D9' }} />)}</span> },
                          ]} />
                      </div>
                      {tabMode === 'uniform' && (
                        <ColorWell value={draft.tabUniformColor || '#4A90D9'} onChange={v=>update('tabUniformColor',v)} label={t('themeEditor.tabUniform')} size={36} />
                      )}
                    </div>
                  </Setting>
                </SettingsGroup>

                <SettingsGroup title={t('themeEditor.secTimer')}>
                  <Setting {...part('ring')} title={t('themeEditor.ringStyle')} hint={t('themeEditor.secTimerHint')}>
                    <div role="radiogroup" aria-label={t('themeEditor.ringStyle')}
                      style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:6 }}>
                      {RING_STYLES.map(rs => {
                        const on = (draft.ringStyle || 'default') === rs.id;
                        return (
                          <button key={rs.id} type="button" role="radio" aria-checked={on} onClick={()=>update('ringStyle',rs.id)}
                            style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4, padding:'8px 6px', borderRadius:11,
                              cursor:'pointer', fontFamily:'inherit', border:`1.5px solid ${on ? 'var(--accent)' : 'var(--border)'}`,
                              background: on ? 'var(--accent-subtle)' : 'transparent', color: on ? 'var(--accent)' : 'var(--text-secondary)' }}>
                            <RingGlyph styleId={rs.id} size={34} />
                            <span style={{ fontSize:'.66rem', fontWeight: on ? 700 : 600 }}>{t(`themeEditor.ring_${rs.id}`)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </Setting>
                </SettingsGroup>
              </div>
              <PreviewColumn draft={draft} focus={focus} />
            </div>
          )}

          {/* ── MADE TO MEASURE (authorized accounts only) ── */}
          {tab==='custom' && customAllowed && (
            <div className="te-split">
              <div className="te-split-main">
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap' }}>
                  <div style={{ flex:'1 1 240px' }}>
                    <div style={{ fontSize:'.9rem', fontWeight:800, color:'var(--text-primary)' }}>{t('themeEditor.customTitle')}</div>
                    <div style={{ fontSize:'.7rem', color:'var(--text-muted)', marginTop:3, lineHeight:1.5 }}>{t('themeEditor.customHint')}</div>
                  </div>
                  {customCount > 0 && (
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                      <span style={{ fontSize:'.68rem', color:'var(--accent)', fontWeight:700 }}>{t('themeEditor.changedCount', { count: customCount })}</span>
                      <button type="button" onClick={()=>update('customVars',null)}
                        style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'6px 11px', borderRadius:9, border:'1px solid var(--border)',
                          background:'transparent', color:'var(--text-secondary)', cursor:'pointer', fontSize:'.7rem', fontWeight:600, fontFamily:'inherit' }}>
                        <RotateCcw size={13} aria-hidden="true" /> {t('themeEditor.resetAll')}
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick start: one colour and a background make the whole palette */}
                <SettingsGroup title={t('themeEditor.quickTitle')}>
                  <div style={{ fontSize:'.7rem', color:'var(--text-muted)', marginTop:-8, lineHeight:1.5 }}>{t('themeEditor.quickHint')}</div>
                  <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
                    <span style={{ display:'inline-flex', alignItems:'center', gap:8, fontSize:'.72rem', fontWeight:600, color:'var(--text-secondary)' }}>
                      <ColorWell value={quick.color} onChange={c=>setQuick(q=>({ ...q, color:c }))} label={t('themeEditor.quickColor')} size={36} />
                      {t('themeEditor.quickColor')}
                    </span>
                    <div style={{ flex:'1 1 200px' }}>
                      <Choice label={t('themeEditor.quickTitle')} value={quick.base} onChange={b=>setQuick(q=>({ ...q, base:b }))}
                        options={[{ v:'dark', l:t('themeEditor.baseDark') }, { v:'light', l:t('themeEditor.baseLight') }]} />
                    </div>
                    <button type="button" onClick={generatePalette}
                      style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'10px 16px', borderRadius:11, border:'none',
                        background:'var(--accent)', color:inkOn(resolvedVars['--accent']), cursor:'pointer', fontSize:'.76rem', fontWeight:700,
                        fontFamily:'inherit' }}>
                      <Wand2 size={15} aria-hidden="true" /> {t('themeEditor.quickGenerate')}
                    </button>
                  </div>
                </SettingsGroup>

                {/* Every colour, by what it paints */}
                <SettingsGroup title={t('themeEditor.fineTitle')}>
                  {CUSTOM_GROUPS.map(group => {
                    const items = THEME_EDITABLE_VARS.filter(v => group.test(v.key));
                    if (!items.length) return null;
                    return (
                      <div key={group.key}>
                        <div style={{ fontSize:'.72rem', fontWeight:700, color:'var(--text-secondary)', marginBottom:4 }}>{t(`themeEditor.${group.key}`)}</div>
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', columnGap:10 }}>
                          {items.map(item => {
                            const overridden = draft.customVars?.[item.key] != null;
                            return (
                              <ColorVarRow key={item.key} item={item} overridden={overridden}
                                value={overridden ? draft.customVars[item.key] : resolvedVars[item.key]}
                                onPick={v => setCustomVar(item.key, v)} onReset={() => resetCustomVar(item.key)} onFocusPart={setFocus} />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </SettingsGroup>
              </div>
              <PreviewColumn draft={draft} focus={focus} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="te-footer" style={{ padding:'1rem 1.5rem',borderTop:'1px solid var(--border)',
          display:'flex',gap:8,alignItems:'center',flexShrink:0,flexWrap:'wrap' }}>
          <button onClick={()=>setDraft({...DEFAULT_PREFERENCES})}
            style={{ padding:'9px 14px',borderRadius:10,border:'1px solid var(--border)',
              background:'transparent',color:'var(--text-muted)',cursor:'pointer',
              fontSize:'.78rem' }}>
            {t('themeEditor.reset')}
          </button>
          <div style={{ flex:1,fontSize:'.68rem',color:'var(--text-muted)',minWidth:60 }}>
            <span aria-hidden="true" style={{ display:'inline-block', width:8, height:8, borderRadius:'50%', marginRight:6,
              verticalAlign:'middle', background:getTheme(draft.themeId).vars['--accent'] }} />
            {getTheme(draft.themeId).name}
            {' · '}{FONTS.find(f=>f.id===draft.fontId)?.name||'Inter'}
          </div>
          <button onClick={onClose}
            style={{ padding:'9px 18px',borderRadius:10,border:'1px solid var(--border)',
              background:'transparent',color:'var(--text-secondary)',cursor:'pointer',
              fontSize:'.82rem' }}>
            {t('common.cancel')}
          </button>
          <motion.button whileHover={{scale:1.02}} whileTap={{scale:.98}}
            onClick={handleSave} disabled={saving}
            style={{ padding:'9px 24px',borderRadius:10,border:'none',
              background:'linear-gradient(135deg,#4A90D9,#6366f1)',
              color:'#fff',fontWeight:700,cursor:'pointer',fontSize:'.85rem',
              boxShadow:'0 4px 20px rgba(74,144,217,.3)' }}>
            {saving?'…':t('themeEditor.apply')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}
