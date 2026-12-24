/**
 * devUI — the building blocks of the administration console.
 * --------------------------------------------------------------------------
 * One look for every console screen: soft cards (Panel), key figures (Kpi),
 * buttons (ToolButton), switches (Toggle), tabs inside a screen (Segmented),
 * avatars, a search field, a small bar chart (Bars) and the guard on
 * irreversible actions (DangerZone). Surfaces use the theme tokens, so the
 * console follows the app's theme; its chrome keeps the fixed orange DEV, a
 * reminder that the writes here are real. Text stays in French
 * (administrators only — see the header of DevPanel.jsx).
 *
 * StatCard, Chip, Spinner, Empty and ToolButton keep their former props, so
 * the "En ligne" tab (DevLive) takes the new look without changes.
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Search, Trash2 } from 'lucide-react';
import { DEV, avatarHue, fmt, inputStyle } from '../lib/devConsole';

/** Ink on the solid orange: dark, for contrast (white on this orange is too faint). */
const ON_DEV = '#241000';

/** A card with an optional header (icon, title, hint, actions on the right). */
export function Panel({ title, icon: Icon, hint, actions, children, tone = DEV, style, bodyStyle }) {
  return (
    <section style={{
      display: 'flex', flexDirection: 'column', gap: 12, padding: 16, borderRadius: 16, minWidth: 0,
      background: 'var(--bg-card)', border: '1px solid var(--border)', ...style,
    }}>
      {(title || actions) && (
        <header style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          {Icon && (
            <span style={{
              width: 30, height: 30, borderRadius: 9, flexShrink: 0, display: 'flex', alignItems: 'center',
              justifyContent: 'center', background: `color-mix(in srgb, ${tone} 14%, transparent)`, color: tone,
            }}>
              <Icon size={15} strokeWidth={2.2} />
            </span>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            {title && <h3 style={{ margin: 0, fontSize: '.86rem', fontWeight: 800, color: 'var(--text-primary)' }}>{title}</h3>}
            {hint && <p style={{ margin: '3px 0 0', fontSize: '.7rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>{hint}</p>}
          </div>
          {actions && <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{actions}</div>}
        </header>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, ...bodyStyle }}>{children}</div>
    </section>
  );
}

/** A key figure: an icon in a soft disc, the number, what it counts. */
export function Kpi({ icon: Icon, label, value, sub, tone = DEV, onClick }) {
  const Tag = onClick ? motion.button : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick}
      {...(onClick ? { whileHover: { y: -2 }, whileTap: { scale: .98 } } : {})}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '14px 15px', borderRadius: 16, minWidth: 0,
        background: 'var(--bg-card)', border: '1px solid var(--border)', textAlign: 'left',
        font: 'inherit', color: 'inherit', cursor: onClick ? 'pointer' : 'default',
      }}>
      {Icon && (
        <span style={{
          width: 38, height: 38, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'center', background: `color-mix(in srgb, ${tone} 15%, transparent)`, color: tone,
        }}>
          <Icon size={18} strokeWidth={2.2} />
        </span>
      )}
      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span style={{ fontSize: '1.3rem', fontWeight: 900, lineHeight: 1.1, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
          {value}
        </span>
        <span style={{ fontSize: '.68rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: 3 }}>{label}</span>
        {sub && <span style={{ fontSize: '.62rem', color: 'var(--text-muted)', opacity: .8, marginTop: 1 }}>{sub}</span>}
      </span>
    </Tag>
  );
}

/** A figure without icon (kept for the "En ligne" tab and small grids). */
export function StatCard({ label, value, color = 'var(--text-primary)', sub }) {
  return (
    <div style={{
      padding: '13px 14px', borderRadius: 14, minWidth: 0,
      background: 'var(--bg-card)', border: '1px solid var(--border)',
    }}>
      <div style={{ fontSize: '1.35rem', fontWeight: 900, color, lineHeight: 1.1, wordBreak: 'break-word', fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </div>
      <div style={{ fontSize: '.66rem', fontWeight: 600, color: 'var(--text-muted)', marginTop: 5 }}>{label}</div>
      {sub && <div style={{ fontSize: '.6rem', color: 'var(--text-muted)', opacity: .75, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

export function Chip({ children, color = 'var(--text-secondary)' }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', borderRadius: 999,
      fontSize: '.62rem', fontWeight: 700, whiteSpace: 'nowrap', color,
      background: `color-mix(in srgb, ${color} 12%, transparent)`,
    }}>
      {children}
    </span>
  );
}

/** A count pill (navigation, segmented tabs). */
export function Count({ n, tone = DEV }) {
  if (!n) return null;
  return (
    <span style={{
      minWidth: 18, height: 18, padding: '0 5px', borderRadius: 999, boxSizing: 'border-box',
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontSize: '.6rem', fontWeight: 800, background: tone, color: ON_DEV,
    }}>
      {n > 99 ? '99+' : n}
    </span>
  );
}

export function Spinner({ label = 'Chargement…' }) {
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '2.5rem', color: 'var(--text-muted)', fontSize: '.8rem' }}>
      <motion.span aria-hidden="true" animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: .9, ease: 'linear' }}
        style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid var(--border-strong)', borderTopColor: DEV }} />
      {label}
    </div>
  );
}

export function Empty({ children, icon: Icon }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center',
      color: 'var(--text-muted)', padding: '2.2rem 1rem', fontSize: '.8rem', lineHeight: 1.5,
    }}>
      {Icon && <Icon size={26} strokeWidth={1.8} style={{ opacity: .55 }} />}
      {children}
    </div>
  );
}

/**
 * Icon + label button. `tone` colours a quiet button (border and text);
 * `solid` fills it with the console orange, for the main action of a card.
 */
export function ToolButton({ icon: Icon, children, onClick, disabled, tone, solid = false, title, type = 'button' }) {
  const fill = solid ? (tone || DEV) : null;
  return (
    <motion.button type={type} title={title} aria-label={!children ? title : undefined}
      whileHover={disabled ? {} : { y: -1 }} whileTap={disabled ? {} : { scale: .97 }}
      onClick={onClick} disabled={disabled}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        padding: children ? '7px 13px' : '7px 9px', minHeight: 34, borderRadius: 10,
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .5 : 1,
        border: `1px solid ${fill || tone || 'var(--border-strong)'}`,
        background: fill || 'var(--bg-card)', color: fill ? ON_DEV : (tone || 'var(--text-secondary)'),
        fontSize: '.74rem', fontWeight: 800, fontFamily: 'inherit', whiteSpace: 'nowrap',
      }}>
      {Icon && <Icon size={14} strokeWidth={2.3} />}
      {children}
    </motion.button>
  );
}

/** An on/off switch, for settings that are saved with the card's button. */
export function Toggle({ on, onChange, label, tone = '#27AE60' }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{
        width: 42, height: 24, borderRadius: 12, border: 'none', cursor: 'pointer', position: 'relative', flexShrink: 0,
        background: on ? tone : 'var(--bg-input)', boxShadow: on ? 'none' : 'inset 0 0 0 1px var(--border-strong)',
        transition: 'background .2s',
      }}>
      <motion.span animate={{ x: on ? 20 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        style={{ position: 'absolute', top: 2, left: 0, width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
    </button>
  );
}

/** Small tabs inside a screen: [{ v, l, count }]. */
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="tablist" aria-label={label} style={{
      display: 'inline-flex', gap: 2, padding: 3, borderRadius: 12, maxWidth: '100%', overflowX: 'auto',
      background: 'var(--bg-input)', border: '1px solid var(--border)',
    }}>
      {options.map(o => {
        const on = o.v === value;
        return (
          <button key={o.v} type="button" role="tab" aria-selected={on} onClick={() => onChange(o.v)}
            style={{
              position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px',
              borderRadius: 9, border: 'none', cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit',
              fontSize: '.74rem', fontWeight: 700, background: 'transparent',
              color: on ? 'var(--text-primary)' : 'var(--text-muted)',
            }}>
            {on && (
              <motion.span layoutId={`seg-${label}`} transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                style={{ position: 'absolute', inset: 0, borderRadius: 9, background: 'var(--bg-card)', boxShadow: '0 1px 4px rgba(0,0,0,.18)' }} />
            )}
            <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {o.l}
              {o.count > 0 && <Count n={o.count} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** An account's face: their photo, or their initial on their colour. */
export function Avatar({ uid, pseudo, photo, size = 32 }) {
  if (photo) {
    return <img src={photo} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
  }
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      background: `hsl(${avatarHue(uid)},55%,48%)`,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.4, fontWeight: 800, color: '#fff',
    }}>
      {(pseudo || '?')[0].toUpperCase()}
    </span>
  );
}

export function SearchInput({ value, onChange, placeholder, label }) {
  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <Search size={14} aria-hidden="true" style={{
        position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none',
      }} />
      <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        aria-label={label || placeholder} style={{ ...inputStyle, width: '100%', paddingLeft: 32 }} />
    </div>
  );
}

/** A labelled row: what it is on the left, the control on the right. */
export function Field({ label, hint, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 140px', minWidth: 0 }}>
        <div style={{ fontSize: '.76rem', fontWeight: 600, color: 'var(--text-primary)' }}>{label}</div>
        {hint && <div style={{ fontSize: '.64rem', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>{hint}</div>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 180px', minWidth: 0, justifyContent: 'flex-end' }}>
        {children}
      </div>
    </div>
  );
}

/**
 * A small single-series bar chart: one hue, thin bars rounded at the top and
 * anchored to the baseline, 2 px apart, a faint baseline, the labels under
 * the bars in text ink, and the value of a bar on hover or focus. The whole
 * chart is described for screen readers by `summary`.
 * data: [{ label, value, hint? }]
 */
export function Bars({ data, height = 120, color = DEV, unit = '', summary }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map(d => d.value));
  const every = Math.ceil(data.length / 8); // at most ~8 labels under the bars
  const empty = data.every(d => !d.value);
  return (
    <figure role="img" aria-label={summary} style={{ margin: 0 }}>
      <div style={{ position: 'relative', height, display: 'flex', alignItems: 'flex-end', gap: 2, borderBottom: '1px solid var(--border)' }}>
        {empty && (
          <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '.7rem', color: 'var(--text-muted)' }}>
            Aucune donnée sur la période.
          </span>
        )}
        {data.map((d, i) => (
          <div key={d.label} tabIndex={0} aria-label={`${d.label} : ${fmt(d.value)}${unit}`}
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(h => (h === i ? null : h))}
            onFocus={() => setHover(i)} onBlur={() => setHover(h => (h === i ? null : h))}
            style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', position: 'relative', outline: 'none', cursor: 'default' }}>
            <motion.div initial={{ height: 0 }} animate={{ height: `${(d.value / max) * 100}%` }}
              transition={{ duration: .5, delay: i * .02, ease: [0.22, 1, 0.36, 1] }}
              style={{
                width: '100%', minHeight: d.value > 0 ? 2 : 0, borderRadius: '4px 4px 0 0', background: color,
                opacity: hover === null || hover === i ? 1 : .45, transition: 'opacity .15s',
              }} />
            {hover === i && (
              <div role="tooltip" style={{
                position: 'absolute', bottom: `calc(${(d.value / max) * 100}% + 6px)`, left: '50%', transform: 'translateX(-50%)',
                padding: '4px 8px', borderRadius: 8, whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 2,
                background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 4px 14px rgba(0,0,0,.25)',
                fontSize: '.66rem', fontWeight: 700, color: 'var(--text-primary)',
              }}>
                {d.hint || d.label} · {fmt(d.value)}{unit}
              </div>
            )}
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 2, marginTop: 5 }}>
        {data.map((d, i) => (
          <span key={d.label} aria-hidden="true" style={{
            // counted from the last bar, so the most recent one is always labelled
            flex: '1 1 0', minWidth: 0, display: 'flex', justifyContent: 'center', fontSize: '.58rem', color: 'var(--text-muted)', whiteSpace: 'nowrap',
            visibility: (data.length - 1 - i) % every === 0 ? 'visible' : 'hidden',
          }}>
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  );
}

/**
 * Irreversible action guard. The operator types the exact confirmation word
 * before the button arms — a single mis-click cannot destroy anything.
 */
export function DangerZone({ title, description, confirmWord, actionLabel, onConfirm, busy, disabled = false, icon = Trash2 }) {
  const [typed, setTyped] = useState('');
  const armed = typed.trim() === confirmWord;
  return (
    <div style={{
      padding: 14, borderRadius: 14,
      background: 'color-mix(in srgb, var(--danger) 6%, transparent)',
      border: '1px solid color-mix(in srgb, var(--danger) 45%, transparent)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
        <AlertTriangle size={14} strokeWidth={2.4} style={{ color: 'var(--danger)' }} />
        <span style={{ fontSize: '.76rem', fontWeight: 800, color: 'var(--danger)' }}>{title}</span>
      </div>
      <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', lineHeight: 1.55, marginBottom: 9 }}>{description}</div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={`Tape ${confirmWord}`}
          aria-label={`Tape ${confirmWord} pour confirmer`}
          style={{ ...inputStyle, flex: '1 1 140px', minWidth: 0 }} />
        <ToolButton icon={icon} tone="var(--danger)" disabled={!armed || busy || disabled}
          onClick={() => { onConfirm(); setTyped(''); }}>
          {busy ? '…' : actionLabel}
        </ToolButton>
      </div>
    </div>
  );
}
