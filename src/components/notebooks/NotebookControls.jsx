/**
 * NotebookControls — the small controls the notebook bars are made of.
 * --------------------------------------------------------------------------
 *   Divider       the space between two groups (hierarchy from spacing:
 *                 the groups themselves sit in capsules, notebookUi)
 *   Swatch        a colour dot
 *   ColorStrip    a tool's colours as one strip of paint chips, the one in
 *                 use lifted out of it
 *   SizeSlider    thickness on a logarithmic scale, with a true-size preview
 *                 and the value in px (page pixels: a page is 1000 px wide),
 *                 which can also be typed
 *   SizeSlots     three quick sizes of a tool, one tap each
 *   PopoverButton an icon button opening a panel (closed by a press outside)
 *   ColorPicker   the full palette: the toolbar's colours and the user's own
 *                 (both can be changed and removed), presets, and any colour
 *                 from the app's own mixer (square + hue bar + hex code),
 *                 which works the same with a finger, a pen or a mouse
 *   Switch        an on / off row of a settings panel
 */

import { useRef, useState } from 'react';
import { Palette, Plus, X, Check, Pencil } from 'lucide-react';
import { useTranslation } from '../../i18n';
import {
  COLOR_PRESETS, RECENT_MAX, pickColor, addCustomColor, replaceColor, removeColor, appendColor,
} from '../../lib/notebookSettings';
import { capsule, iconBtn, popoverStyle, smallHeading, useDismiss } from './notebookUi';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function Divider() {
  return <span data-divider="" aria-hidden="true" style={{ width: 8, height: 24, flexShrink: 0 }} />;
}

export function Swatch({ color, selected, onClick, label, size = 26 }) {
  return (
    <button onClick={onClick} aria-pressed={selected} aria-label={label || color} title={label || color}
      style={{ width: size, height: size, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0,
        background: color,
        boxShadow: selected ? '0 0 0 2px var(--bg-nav), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.18)' }} />
  );
}

/**
 * A tool's colours as one strip of paint chips (one object in the bar, not a
 * row of dots); a tap takes one, and the one in use stands out of the strip.
 * `stripRef` is the element that scrolls sideways when the bar is short.
 * Props: { colors, current, onPick(color), stripRef }
 */
export function ColorStrip({ colors, current, onPick, stripRef }) {
  const last = colors.length - 1;
  return (
    <div ref={stripRef} style={{ display: 'flex', alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none', minWidth: 0, padding: '6px 5px', margin: '-6px -5px' }}>
      {colors.map((c, i) => {
        const on = sameColor(c, current);
        return (
          <button key={c} onClick={() => onPick(c)} aria-pressed={on} aria-label={c} title={c}
            style={{
              width: 24, height: on ? 34 : 28, flexShrink: 0, border: 'none', padding: 0, cursor: 'pointer', background: c,
              position: 'relative', zIndex: on ? 1 : 0,
              borderRadius: on ? 8 : i === 0 ? '9px 0 0 9px' : i === last ? '0 9px 9px 0' : 0,
              // the strip's edge on light colours; the chip in use ringed with the bar's surface and the accent
              boxShadow: on ? '0 0 0 2px var(--bg-nav), 0 0 0 3.5px var(--accent), 0 4px 10px -4px rgba(0,0,0,.4)' : 'inset 0 1px 0 rgba(0,0,0,.12), inset 0 -1px 0 rgba(0,0,0,.12)',
              transition: 'height .15s, border-radius .15s',
            }} />
        );
      })}
    </div>
  );
}

/** A size as people read it: one decimal under 10, whole above. */
const roundSize = v => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v));

/**
 * Thickness on a logarithmic scale (fine control for thin lines), with a
 * true-size preview and its value in px, which can be typed too.
 */
export function SizeSlider({ range: [lo, hi], value, onChange, color, pxPerUnit, label, width = 150 }) {
  const { t, formatNumber } = useTranslation();
  const [typed, setTyped] = useState(null); // the value field while it is typed in
  const toSlider = s => Math.round((1000 * Math.log(clamp(s, lo, hi) / lo)) / Math.log(hi / lo));
  const fromSlider = v => roundSize(lo * Math.pow(hi / lo, v / 1000));
  const dot = clamp(value * pxPerUnit, 2, 30);
  const commitTyped = text => {
    const v = Number(String(text).replace(',', '.'));
    if (Number.isFinite(v) && v > 0) onChange(clamp(v, lo, hi));
    setTyped(null);
  };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span aria-hidden="true" style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {/* The outer ring keeps a dark colour visible on the dark bar. */}
        <span style={{ width: dot, height: dot, borderRadius: '50%', background: color, boxShadow: '0 0 0 1.5px var(--border-strong)' }} />
      </span>
      <input type="range" min="0" max="1000" value={toSlider(value)} aria-label={label} title={label}
        onChange={e => onChange(fromSlider(Number(e.target.value)))}
        style={{ width, accentColor: 'var(--accent)' }} />
      <label title={t('notebooks.sizePxHint')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 3, height: 30, padding: '0 8px', borderRadius: 9,
          background: 'var(--bg-card-hover)', color: 'var(--text-primary)', fontSize: '.76rem', fontWeight: 700 }}>
        <input inputMode="decimal" aria-label={`${label} (px)`} value={typed ?? formatNumber(roundSize(value))}
          onFocus={e => { setTyped(String(roundSize(value))); e.target.select(); }}
          onChange={e => setTyped(e.target.value)}
          onBlur={e => commitTyped(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { setTyped(null); e.target.blur(); } }}
          style={{ width: `${Math.max(2, String(typed ?? roundSize(value)).length) + 0.5}ch`, border: 'none', outline: 'none', padding: 0,
            background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'right' }} />
        <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>px</span>
      </label>
    </span>
  );
}

/**
 * A tool's three quick sizes: a tap takes one. The one in use is ringed (and
 * the slider then changes it). Dots grow with the size, within the bar's room.
 * Props: { range, sizes, active, value, color, onPick(index), label }
 */
export function SizeSlots({ range: [lo, hi], sizes, active, value, color, onPick, label }) {
  const { t, formatNumber } = useTranslation();
  const dotOf = s => 4 + 14 * (Math.log(s / lo) / Math.log(hi / lo));
  return (
    <div role="radiogroup" aria-label={label} style={capsule}>
      {sizes.map((s, i) => {
        const on = i === active && Math.abs(s - value) < 0.01;
        const name = t('notebooks.sizeSlot', { n: i + 1, size: formatNumber(roundSize(s)) });
        return (
          <button key={i} type="button" role="radio" aria-checked={on} aria-label={name} title={name} onClick={() => onPick(i)}
            style={{ width: 32, height: 32, borderRadius: 10, border: 'none', cursor: 'pointer', padding: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: on ? 'var(--bg-nav)' : 'transparent',
              boxShadow: on ? '0 1px 3px rgba(0,0,0,.16), inset 0 0 0 1.5px var(--accent)' : 'none' }}>
            <span aria-hidden="true" style={{ width: dotOf(s), height: dotOf(s), borderRadius: '50%', background: color,
              boxShadow: '0 0 0 1.5px var(--border-strong)' }} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * An icon button that opens a panel below it (or to its right). `children(close)`
 * renders the panel; a press outside the button and the panel closes it.
 * `content` replaces the icon (e.g. the name of a font).
 */
export function PopoverButton({ icon: Icon, content, label, active = false, children, place = 'below', align = 'left', buttonStyle }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useDismiss(boxRef, () => setOpen(false), open);
  const where = place === 'right'
    ? { left: 'calc(100% + 10px)', top: 0 }
    : { top: 'calc(100% + 8px)', [align === 'right' ? 'right' : 'left']: 0 };
  return (
    <div ref={boxRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button onClick={() => setOpen(v => !v)} aria-expanded={open} aria-haspopup="dialog" aria-label={label} title={label}
        style={{ ...iconBtn(active || open), ...buttonStyle }}>
        {Icon && <Icon size={18} strokeWidth={2} />}
        {content}
      </button>
      {open && (
        <div role="dialog" aria-label={label} style={{ ...popoverStyle, ...where }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- colours */

const sameColor = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const HEX = /^#?([0-9a-f]{6})$/i;

/** '#rrggbb' → [hue 0..360, saturation 0..1, value 0..1]. */
function hexToHsv(hex) {
  const m = HEX.exec(hex || '');
  if (!m) return [210, 0.8, 0.85];
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}

/** [hue, saturation, value] → '#RRGGBB'. */
function hsvToHex([h, s, v]) {
  const f = k => {
    const x = (k + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(x, 4 - x, 1))));
  };
  return `#${[f(5), f(3), f(1)].map(c => c.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

const MIXER_W = 230;

/**
 * A pad a finger, a pen or a mouse drags on (the colour square, the hue bar):
 * `onMove(x, y)` gets the position as fractions 0..1 of its size.
 */
function DragPad({ onMove, label, style, children }) {
  const at = e => {
    const r = e.currentTarget.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
  };
  return (
    <div role="presentation" aria-label={label}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); }}
      style={{ position: 'relative', touchAction: 'none', cursor: 'crosshair', ...style }}>
      {children}
    </div>
  );
}

const knob = { position: 'absolute', width: 18, height: 18, borderRadius: '50%', transform: 'translate(-50%, -50%)',
  border: '3px solid #fff', boxShadow: '0 0 0 1px rgba(0,0,0,.35), 0 2px 6px rgba(0,0,0,.35)', pointerEvents: 'none' };

/**
 * The colour mixer, drawn by the app itself (the system picker cannot be
 * relied on with a finger or a pen on a tablet): a saturation / brightness
 * square, a hue bar and the hex code. `onDone(hex)` or `onCancel()`.
 */
function ColorMixer({ initial, title, doneLabel, onDone, onCancel }) {
  const { t } = useTranslation();
  const [hsv, setHsv] = useState(() => hexToHsv(initial));
  const [typed, setTyped] = useState(null); // the hex field while it is typed in
  const hex = hsvToHex(hsv);
  const [h, s, v] = hsv;
  const typedValid = typed === null || HEX.test(typed);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: MIXER_W }}>
      <span style={smallHeading}>{title}</span>
      <DragPad label={t('notebooks.mixerShade')} onMove={(x, y) => { setTyped(null); setHsv([h, x, 1 - y]); }}
        style={{ height: 150, borderRadius: 12,
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${h}, 100%, 50%)` }}>
        <span style={{ ...knob, left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: hex }} />
      </DragPad>
      <DragPad label={t('notebooks.mixerHue')} onMove={x => { setTyped(null); setHsv([x * 359.9, s, v]); }}
        style={{ height: 18, borderRadius: 9, margin: '0 9px',
          background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}>
        <span style={{ ...knob, left: `${(h / 360) * 100}%`, top: '50%', background: `hsl(${h}, 100%, 50%)` }} />
      </DragPad>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span aria-hidden="true" style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', flexShrink: 0,
          boxShadow: 'inset 0 0 0 1px var(--border-strong)' }}>
          <span title={t('notebooks.mixerBefore')} style={{ width: 22, height: 34, background: initial || hex }} />
          <span style={{ width: 34, height: 34, background: hex }} />
        </span>
        <input value={typed ?? hex} maxLength={7} spellCheck={false} autoCapitalize="characters" aria-label={t('notebooks.mixerHex')}
          aria-invalid={!typedValid}
          onChange={e => {
            const text = e.target.value.trim();
            setTyped(text);
            if (HEX.test(text)) setHsv(hexToHsv(text.startsWith('#') ? text : `#${text}`));
          }}
          onBlur={() => setTyped(null)}
          style={{ flex: 1, minWidth: 0, height: 34, padding: '0 10px', borderRadius: 10, fontSize: '.84rem', fontWeight: 600,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', letterSpacing: '.04em',
            background: 'var(--bg-input)', color: 'var(--text-primary)',
            border: `1px solid ${typedValid ? 'var(--border-strong)' : 'var(--danger)'}`, outline: 'none' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button onClick={onCancel}
          style={{ ...iconBtn(false), width: 'auto', height: 34, padding: '0 14px', fontSize: '.78rem', fontWeight: 700 }}>
          {t('common.cancel')}
        </button>
        <button onClick={() => onDone(hex)}
          style={{ ...iconBtn(true), width: 'auto', height: 34, padding: '0 14px', gap: 6, fontSize: '.78rem', fontWeight: 700 }}>
          <Check size={15} strokeWidth={2.6} />
          {doneLabel}
        </button>
      </div>
    </div>
  );
}

/** A colour of an editable list: a tap changes it (in the mixer), the cross removes it. */
function EditableSwatch({ color, onChange, onRemove }) {
  const { t } = useTranslation();
  return (
    <span style={{ position: 'relative', width: 26, height: 26 }}>
      <Swatch color={color} selected={false} onClick={onChange} label={t('notebooks.changeColor')} />
      <button onClick={onRemove} aria-label={t('notebooks.removeColor')} title={t('notebooks.removeColor')}
        style={{ position: 'absolute', top: -6, right: -6, width: 17, height: 17, borderRadius: '50%', border: '2px solid var(--bg-modal)',
          padding: 0, cursor: 'pointer', background: 'var(--danger)', color: 'var(--bg-base)',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
        <X size={10} strokeWidth={3.2} />
      </button>
    </span>
  );
}

/**
 * The content of the colour panel (see ColorPicker): the toolbar's colours,
 * the presets the toolbar does not already show and the user's own colours.
 * In edit mode a colour of the toolbar or of the user's own changes on a tap
 * and goes with its cross. New and changed colours come from the ColorMixer,
 * shown in the same panel in place of the grids.
 */
function PaletteGrid({ tool, settings, onSettings, current, onPick }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  // What the mixer is open for: { kind: 'pick' } (a new colour of the user's,
  // picked at once), { kind: 'add', list } or { kind: 'change', list, index }.
  const [mixing, setMixing] = useState(null);

  const choose = c => (onPick ? onPick(c) : onSettings(s => pickColor(s, tool, c)));

  if (mixing) {
    const done = c => {
      if (mixing.kind === 'pick') {
        onSettings(s => (onPick ? addCustomColor(s, c) : pickColor(addCustomColor(s, c), tool, c)));
        onPick?.(c);
      } else if (mixing.kind === 'add') {
        onSettings(s => appendColor(s, tool, mixing.list, c));
      } else {
        onSettings(s => replaceColor(s, tool, mixing.list, mixing.index, c));
      }
      setMixing(null);
    };
    return (
      <ColorMixer initial={mixing.from || current} onDone={done} onCancel={() => setMixing(null)}
        title={t(mixing.kind === 'change' ? 'notebooks.changeColor' : 'notebooks.addColor')}
        doneLabel={t(mixing.kind === 'change' ? 'notebooks.mixerApply' : 'notebooks.mixerAdd')} />
    );
  }

  const grid = { display: 'grid', gridTemplateColumns: 'repeat(7, 26px)', gap: 8 };
  const bar = settings.recent[tool];
  const presets = COLOR_PRESETS[tool].filter(c => !bar.some(b => sameColor(b, c)));
  const addButton = (onClick, label) => (
    <button onClick={onClick} aria-label={label} title={label}
      style={{ width: 26, height: 26, borderRadius: '50%', border: '1.5px dashed var(--border-strong)', background: 'transparent',
        cursor: 'pointer', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
      <Plus size={13} strokeWidth={2.6} />
    </button>
  );
  const list = (name, colors) => colors.map((c, i) => (editing
    ? <EditableSwatch key={`${c}-${i}`} color={c} onChange={() => setMixing({ kind: 'change', list: name, index: i, from: c })}
        onRemove={() => onSettings(s => removeColor(s, tool, name, i))} />
    : <Swatch key={`${c}-${i}`} color={c} selected={sameColor(c, current)} onClick={() => choose(c)} />));

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ ...smallHeading, flex: 1 }}>{t('notebooks.toolbarColors', { count: bar.length })}</span>
        <button onClick={() => setEditing(v => !v)} aria-pressed={editing}
          style={{ ...iconBtn(editing), width: 'auto', height: 28, padding: '0 10px', gap: 5, fontSize: '.72rem', fontWeight: 700 }}>
          {editing ? <Check size={13} strokeWidth={2.6} /> : <Pencil size={13} strokeWidth={2.4} />}
          {editing ? t('notebooks.paletteDone') : t('notebooks.paletteEdit')}
        </button>
      </div>
      {editing && <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', maxWidth: MIXER_W }}>{t('notebooks.paletteEditHint')}</span>}
      <div style={grid}>
        {list('bar', bar)}
        {editing && bar.length < RECENT_MAX && addButton(() => setMixing({ kind: 'add', list: 'bar' }), t('notebooks.addColor'))}
      </div>
      {presets.length > 0 && (
        <>
          <span style={smallHeading}>{t('notebooks.presetColors')}</span>
          <div style={grid}>
            {presets.map(c => <Swatch key={c} color={c} selected={sameColor(c, current)} onClick={() => choose(c)} />)}
          </div>
        </>
      )}
      <span style={smallHeading}>{t('notebooks.myColors')}</span>
      <div style={grid}>
        {list('custom', settings.custom)}
        <button onClick={() => setMixing({ kind: 'pick' })} title={t('notebooks.anyColor')} aria-label={t('notebooks.anyColor')}
          style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', padding: 0, cursor: 'pointer', display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)',
            background: 'conic-gradient(#f44, #fd4, #4d4, #4dd, #44f, #d4d, #f44)' }}>
          <span style={{ width: 16, height: 16, borderRadius: '50%', background: 'var(--bg-modal)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Plus size={12} strokeWidth={3} />
          </span>
        </button>
      </div>
      {settings.custom.length === 0 && (
        <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', maxWidth: MIXER_W, marginTop: -4 }}>{t('notebooks.myColorsHint')}</span>
      )}
    </>
  );
}

/**
 * The palette button: presets, the user's colours and the system picker for
 * any other. Picks the colour of `tool`, or hands it to `onPick` instead.
 */
export function ColorPicker({ tool, settings, onSettings, onPick, current, place, label }) {
  const { t } = useTranslation();
  return (
    <PopoverButton icon={Palette} label={label || t('notebooks.palette')} place={place}>
      {() => <PaletteGrid tool={tool} settings={settings} onSettings={onSettings} onPick={onPick}
        current={current ?? settings.color[tool]} />}
    </PopoverButton>
  );
}

/** An on / off setting, as a row with a switch. */
export function Switch({ checked, onChange, label, hint }) {
  return (
    <button role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 6px', border: 'none', borderRadius: 10,
        background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--text-primary)' }}>
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: '.8rem', fontWeight: 600 }}>{label}</span>
        {hint && <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', maxWidth: 240 }}>{hint}</span>}
      </span>
      <span aria-hidden="true" style={{ width: 36, height: 22, borderRadius: 11, flexShrink: 0, position: 'relative',
        background: checked ? 'var(--accent)' : 'var(--text-muted)', transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 3, left: checked ? 17 : 3, width: 16, height: 16, borderRadius: '50%',
          background: 'var(--bg-base)', transition: 'left .15s' }} />
      </span>
    </button>
  );
}
