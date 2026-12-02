/**
 * NotebookControls — the small controls the notebook bars are made of.
 * --------------------------------------------------------------------------
 *   Divider       a thin vertical rule between groups
 *   Swatch        a colour dot
 *   SizeSlider    thickness on a logarithmic scale, with a true-size preview
 *   PopoverButton an icon button opening a panel (closed by a press outside)
 *   ColorPicker   the full palette: presets, the user's colours, any colour
 *   Switch        an on / off row of a settings panel
 */

import { useEffect, useRef, useState } from 'react';
import { Palette, Plus } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { COLOR_PRESETS, pickColor, addCustomColor } from '../../lib/notebookSettings';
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

/** The content of the colour panel (see ColorPicker). */
function PaletteGrid({ tool, settings, onSettings, current, onPick }) {
  const { t } = useTranslation();
  const pickerRef = useRef(null);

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

  const grid = { display: 'grid', gridTemplateColumns: 'repeat(7, 26px)', gap: 8 };
  const choose = c => (onPick ? onPick(c) : onSettings(s => pickColor(s, tool, c)));
  return (
    <>
      <span style={smallHeading}>{t('notebooks.presetColors')}</span>
      <div style={grid}>
        {COLOR_PRESETS[tool].map(c => <Swatch key={c} color={c} selected={c === current} onClick={() => choose(c)} />)}
      </div>
      <span style={smallHeading}>{t('notebooks.myColors')}</span>
      <div style={grid}>
        {settings.custom.map(c => <Swatch key={c} color={c} selected={c === current} onClick={() => choose(c)} />)}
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
