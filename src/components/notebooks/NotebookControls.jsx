/**
 * NotebookControls — the small controls the notebook bars are made of.
 * --------------------------------------------------------------------------
 *   Divider       a thin vertical rule between groups
 *   Swatch        a colour dot
 *   SizeSlider    thickness on a logarithmic scale, with a true-size preview
 *   PopoverButton an icon button opening a panel (closed by a press outside)
 *   ColorPicker   the full palette: the toolbar's colours and the user's own
 *                 (both can be changed and removed), presets, any colour
 *   Switch        an on / off row of a settings panel
 */

import { useEffect, useRef, useState } from 'react';
import { Palette, Plus, X, Check, Pencil } from 'lucide-react';
import { useTranslation } from '../../i18n';
import {
  COLOR_PRESETS, RECENT_MAX, pickColor, addCustomColor, replaceColor, removeColor, appendColor,
} from '../../lib/notebookSettings';
import { iconBtn, popoverStyle, smallHeading, useDismiss } from './notebookUi';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function Divider() {
  return <span style={{ width: 1, height: 24, background: 'var(--border)', flexShrink: 0 }} />;
}

export function Swatch({ color, selected, onClick, label, size = 26 }) {
  return (
    <button onClick={onClick} aria-pressed={selected} aria-label={label || color} title={label || color}
      style={{ width: size, height: size, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0,
        background: color,
        boxShadow: selected ? '0 0 0 2px var(--bg-nav), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.18)' }} />
  );
}

/** Thickness on a logarithmic scale (fine control for thin lines), with a true-size preview. */
export function SizeSlider({ range: [lo, hi], value, onChange, color, pxPerUnit, label, width = 150 }) {
  const toSlider = s => Math.round((1000 * Math.log(clamp(s, lo, hi) / lo)) / Math.log(hi / lo));
  const fromSlider = v => Number((lo * Math.pow(hi / lo, v / 1000)).toFixed(2));
  const dot = clamp(value * pxPerUnit, 2, 30);
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <span aria-hidden="true" style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {/* The outer ring keeps a dark colour visible on the dark bar. */}
        <span style={{ width: dot, height: dot, borderRadius: '50%', background: color, boxShadow: '0 0 0 1.5px var(--border-strong)' }} />
      </span>
      <input type="range" min="0" max="1000" value={toSlider(value)} aria-label={label} title={label}
        onChange={e => onChange(fromSlider(Number(e.target.value)))}
        style={{ width, accentColor: 'var(--accent)' }} />
    </label>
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

/** A colour of an editable list: a tap changes it (system picker), the cross removes it. */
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
 * the presets and the user's own colours. In edit mode a colour of the
 * toolbar or of the user's own changes on a tap and goes with its cross.
 */
function PaletteGrid({ tool, settings, onSettings, current, onPick }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const pickerRef = useRef(null);   // "any colour": added to the user's colours, and picked
  const changeRef = useRef(null);   // changes (or adds) a colour of a list
  const target = useRef(null);      // what changeRef is for: { list: 'bar' | 'custom', index } or { list, add: true }

  // The native `change` event fires once the system picker closes (React's
  // onChange would fire for every colour crossed on the way).
  useEffect(() => {
    const el = pickerRef.current;
    const onChange = () => {
      onSettings(s => (onPick ? addCustomColor(s, el.value) : pickColor(addCustomColor(s, el.value), tool, el.value)));
      onPick?.(el.value);
    };
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, [tool, onSettings, onPick]);

  useEffect(() => {
    const el = changeRef.current;
    const onChange = () => {
      const to = target.current;
      target.current = null;
      if (!to) return;
      onSettings(s => (to.add ? appendColor(s, tool, to.list, el.value) : replaceColor(s, tool, to.list, to.index, el.value)));
    };
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, [tool, onSettings]);

  /** Opens the system picker to change colour `index` of a list (or to add one). */
  const openPicker = (to, color) => {
    target.current = to;
    changeRef.current.value = color || '#000000';
    changeRef.current.click();
  };

  const grid = { display: 'grid', gridTemplateColumns: 'repeat(7, 26px)', gap: 8 };
  const choose = c => (onPick ? onPick(c) : onSettings(s => pickColor(s, tool, c)));
  const bar = settings.recent[tool];
  const addButton = list => (
    <button onClick={() => openPicker({ list, add: true }, current)} aria-label={t('notebooks.addColor')} title={t('notebooks.addColor')}
      style={{ width: 26, height: 26, borderRadius: '50%', border: '1.5px dashed var(--border-strong)', background: 'transparent',
        cursor: 'pointer', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
      <Plus size={13} strokeWidth={2.6} />
    </button>
  );
  const list = (name, colors) => colors.map((c, i) => (editing
    ? <EditableSwatch key={`${c}-${i}`} color={c} onChange={() => openPicker({ list: name, index: i }, c)}
        onRemove={() => onSettings(s => removeColor(s, tool, name, i))} />
    : <Swatch key={`${c}-${i}`} color={c} selected={c === current} onClick={() => choose(c)} />));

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
      {editing && <span style={{ fontSize: '.7rem', color: 'var(--text-muted)', maxWidth: 240 }}>{t('notebooks.paletteEditHint')}</span>}
      <div style={grid}>
        {list('bar', bar)}
        {editing && bar.length < RECENT_MAX && addButton('bar')}
      </div>
      <span style={smallHeading}>{t('notebooks.presetColors')}</span>
      <div style={grid}>
        {COLOR_PRESETS[tool].map(c => <Swatch key={c} color={c} selected={c === current} onClick={() => choose(c)} />)}
      </div>
      <span style={smallHeading}>{t('notebooks.myColors')}</span>
      <div style={grid}>
        {list('custom', settings.custom)}
        <label title={t('notebooks.anyColor')} aria-label={t('notebooks.anyColor')}
          style={{ position: 'relative', width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)',
            background: 'conic-gradient(#f44, #fd4, #4d4, #4dd, #44f, #d4d, #f44)' }}>
          <span style={{ width: 16, height: 16, borderRadius: '50%', background: 'var(--bg-modal)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Plus size={12} strokeWidth={3} />
          </span>
          <input ref={pickerRef} type="color" defaultValue={current || '#000000'}
            style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
        </label>
      </div>
      {/* Changes a colour of a list; opened by a tap on it (kept in the page, so the system picker can open). */}
      <input ref={changeRef} type="color" tabIndex={-1} aria-hidden="true"
        style={{ position: 'absolute', left: 12, bottom: 12, width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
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
