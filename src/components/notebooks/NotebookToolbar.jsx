/**
 * NotebookToolbar — the notebook editor's two bars.
 * --------------------------------------------------------------------------
 * Main bar: back, title, tools, insert an image, the drawing instruments
 * menu, undo / redo, save status, "stylus only", zoom, add a page. Options bar, below it: what the current tool can change —
 * pen style, shape, colour (recent colours + the full palette), thickness,
 * eraser mode — or, with the lasso, what to do with the selection. All state
 * lives in the editor; this only shows it and reports changes.
 *
 * Props: see NotebookEditor (`tool`, `settings`, `onSettings(updater)`, …).
 */

import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, Highlighter, Eraser, Undo2, Redo2, ZoomIn, ZoomOut, Plus, PenLine, Check, AlertTriangle,
  PenTool, Pen, Paintbrush, Pencil, Palette, Lasso, Shapes, Minus, MoveRight, Square, Circle, Ellipse, Triangle,
  TriangleRight, Copy, Trash2, X, Type, ImagePlus, Ruler, DraftingCompass,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PEN_STYLE_IDS, SIZE_RANGE } from '../../lib/ink';
import { SHAPE_TYPES } from '../../lib/shapes';
import { COLOR_PRESETS, pickColor, addCustomColor } from '../../lib/notebookSettings';

/** Icon and label of each pen style. */
const PEN_STYLE_UI = {
  fountain:  { Icon: PenTool,    key: 'notebooks.styleFountain' },
  ballpoint: { Icon: Pen,        key: 'notebooks.styleBallpoint' },
  brush:     { Icon: Paintbrush, key: 'notebooks.styleBrush' },
  marker:    { Icon: PenLine,    key: 'notebooks.styleMarker' },
  pencil:    { Icon: Pencil,     key: 'notebooks.stylePencil' },
};

/** Icon and label of each shape. */
const SHAPE_UI = {
  line:          { Icon: Minus,         key: 'notebooks.shapeLine' },
  arrow:         { Icon: MoveRight,     key: 'notebooks.shapeArrow' },
  rect:          { Icon: Square,        key: 'notebooks.shapeRect' },
  circle:        { Icon: Circle,        key: 'notebooks.shapeCircle' },
  ellipse:       { Icon: Ellipse,       key: 'notebooks.shapeEllipse' },
  triangle:      { Icon: Triangle,      key: 'notebooks.shapeTriangle' },
  rightTriangle: { Icon: TriangleRight, key: 'notebooks.shapeRightTriangle' },
};

/** A protractor, drawn like the lucide icons (24 grid, 2 px rounded strokes). */
function ProtractorIcon({ size = 24, strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 18h20" />
      <path d="M3 18a9 9 0 0 1 18 0" />
      <path d="M12 18v-4M7.5 10.5l1.5 1.8M16.5 10.5L15 12.3" />
    </svg>
  );
}

/** Icon and label of each drawing instrument. */
const INSTRUMENT_UI = [
  { id: 'ruler',      Icon: Ruler,           key: 'notebooks.ruler' },
  { id: 'square',     Icon: TriangleRight,   key: 'notebooks.setSquare' },
  { id: 'protractor', Icon: ProtractorIcon,  key: 'notebooks.protractor' },
  { id: 'compass',    Icon: DraftingCompass, key: 'notebooks.compass' },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const iconBtn = active => ({
  width: 38, height: 38, borderRadius: 11, border: 'none', cursor: 'pointer', flexShrink: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  background: active ? 'var(--accent-subtle)' : 'transparent',
  color: active ? 'var(--accent)' : 'var(--text-secondary)',
});
const Divider = () => <span style={{ width: 1, height: 24, background: 'var(--border)', flexShrink: 0 }} />;

function Swatch({ color, selected, onClick, label }) {
  return (
    <button onClick={onClick} aria-pressed={selected} aria-label={label || color} title={label || color}
      style={{ width: 26, height: 26, borderRadius: '50%', border: 'none', cursor: 'pointer', padding: 0, flexShrink: 0,
        background: color,
        boxShadow: selected ? '0 0 0 2px var(--bg-nav), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(0,0,0,.18)' }} />
  );
}

/** Thickness on a logarithmic scale (fine control for thin lines), with a true-size preview. */
function SizeSlider({ range: [lo, hi], value, onChange, color, pxPerUnit, label }) {
  const toSlider = s => Math.round((1000 * Math.log(s / lo)) / Math.log(hi / lo));
  const fromSlider = v => Number((lo * Math.pow(hi / lo, v / 1000)).toFixed(2));
  const dot = clamp(value * pxPerUnit, 2, 30);
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
      <span aria-hidden="true" style={{ width: 32, height: 32, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        {/* The outer ring keeps a dark colour visible on the dark bar. */}
        <span style={{ width: dot, height: dot, borderRadius: '50%', background: color, boxShadow: '0 0 0 1.5px var(--border-strong)' }} />
      </span>
      <input type="range" min="0" max="1000" value={toSlider(value)} aria-label={label}
        onChange={e => onChange(fromSlider(Number(e.target.value)))}
        style={{ width: 150, accentColor: 'var(--accent)' }} />
    </label>
  );
}

/** The full palette: presets, the user's colours, and the system picker for any other. */
function ColorPalette({ tool, settings, onSettings, onClose, onPick }) {
  const { t } = useTranslation();
  const boxRef = useRef(null);
  const pickerRef = useRef(null);
  const current = settings.color[tool];

  useEffect(() => {
    const onDown = e => { if (!boxRef.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onClose]);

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

  const heading = { fontSize: '.64rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.08em' };
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(7, 26px)', gap: 8 };
  const choose = c => (onPick ? onPick(c) : onSettings(s => pickColor(s, tool, c)));

  return (
    <div ref={boxRef} role="dialog" aria-label={t('notebooks.palette')}
      style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 20, width: 'max-content', padding: 14,
        borderRadius: 16, background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
        boxShadow: '0 16px 40px -12px rgba(0,0,0,.55)', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span style={heading}>{t('notebooks.presetColors')}</span>
      <div style={grid}>
        {COLOR_PRESETS[tool].map(c => <Swatch key={c} color={c} selected={c === current} onClick={() => choose(c)} />)}
      </div>
      <span style={heading}>{t('notebooks.myColors')}</span>
      <div style={grid}>
        {settings.custom.map(c => <Swatch key={c} color={c} selected={c === current} onClick={() => choose(c)} />)}
        <label title={t('notebooks.anyColor')} aria-label={t('notebooks.anyColor')}
          style={{ position: 'relative', width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)',
            background: 'conic-gradient(#f44, #fd4, #4d4, #4dd, #44f, #d4d, #f44)' }}>
          <span style={{ width: 16, height: 16, borderRadius: '50%', background: 'var(--bg-modal)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Plus size={12} strokeWidth={3} />
          </span>
          <input ref={pickerRef} type="color" defaultValue={current}
            style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
        </label>
      </div>
    </div>
  );
}

/** The instruments menu: place one on the page, or put the one in use away. */
function GeometryMenu({ current, onPick, onClose }) {
  const { t } = useTranslation();
  const boxRef = useRef(null);
  useEffect(() => {
    const onDown = e => { if (!boxRef.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onClose]);
  return (
    <div ref={boxRef} role="menu" aria-label={t('notebooks.geometry')}
      style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 20, minWidth: 210, padding: 6,
        borderRadius: 14, background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
        boxShadow: '0 16px 40px -12px rgba(0,0,0,.55)', display: 'flex', flexDirection: 'column', gap: 2 }}>
      {INSTRUMENT_UI.map(({ id, Icon, key }) => {
        const on = current === id;
        return (
          <button key={id} role="menuitemcheckbox" aria-checked={on} onClick={() => { onPick(id); onClose(); }}
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 10, border: 'none',
              cursor: 'pointer', textAlign: 'left', fontSize: '.8rem', fontWeight: 600,
              background: on ? 'var(--accent-subtle)' : 'transparent', color: on ? 'var(--accent)' : 'var(--text-primary)' }}>
            <Icon size={17} strokeWidth={2} />
            <span style={{ flex: 1 }}>{t(key)}</span>
            {on && <span style={{ fontSize: '.68rem', fontWeight: 500, color: 'var(--text-muted)' }}>{t('notebooks.putAway')}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default function NotebookToolbar({
  title, onBack, tool, onTool, settings, onSettings, history, onUndo, onRedo, saveState,
  penOnly, onTogglePenOnly, zoom, onZoomIn, onZoomOut, onZoomReset, onAddPage, canAddPage, pxPerUnit,
  selectionCount, onDeleteSelection, onDuplicateSelection, onRecolorSelection, onClearSelection, onPickImage,
  instrumentType, onInstrument,
}) {
  const { t } = useTranslation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [geometryOpen, setGeometryOpen] = useState(false);
  const GeometryIcon = INSTRUMENT_UI.find(i => i.id === instrumentType)?.Icon || Ruler;
  const PenIcon = PEN_STYLE_UI[settings.penStyle].Icon;
  // Shapes and text use the pen's colour; text has its own size (the font size).
  const colorTool = tool === 'highlighter' ? 'highlighter' : ['pen', 'shape', 'text'].includes(tool) ? 'pen' : null;
  const sizeKey = tool === 'eraser' ? 'eraser' : tool === 'text' ? 'text' : colorTool;
  const ShapeIcon = SHAPE_UI[settings.shapeType].Icon;

  const tools = [
    { id: 'pen', Icon: PenIcon, label: t('notebooks.toolPen') },
    { id: 'highlighter', Icon: Highlighter, label: t('notebooks.toolHighlighter') },
    { id: 'eraser', Icon: Eraser, label: t('notebooks.toolEraser') },
    { id: 'lasso', Icon: Lasso, label: t('notebooks.toolLasso') },
    { id: 'shape', Icon: ShapeIcon || Shapes, label: t('notebooks.toolShape') },
    { id: 'text', Icon: Type, label: t('notebooks.toolText') },
  ];

  const bar = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px' };

  return (
    <div style={{ background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)', backdropFilter: 'blur(14px)', position: 'relative', zIndex: 5 }}>
      {/* Main bar */}
      <div style={bar}>
        <button onClick={onBack} aria-label={t('notebooks.back')} title={t('notebooks.back')} style={iconBtn(false)}>
          <ChevronLeft size={20} strokeWidth={2.2} />
        </button>
        <span style={{ fontSize: '.88rem', fontWeight: 700, color: 'var(--text-primary)', maxWidth: 200,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginRight: 6 }}>{title}</span>
        <Divider />
        {tools.map(({ id, Icon, label }) => (
          <button key={id} onClick={() => onTool(id)} aria-pressed={tool === id} aria-label={label} title={label} style={iconBtn(tool === id)}>
            <Icon size={18} strokeWidth={2} />
          </button>
        ))}
        <button onClick={onPickImage} aria-label={t('notebooks.insertImage')} title={t('notebooks.insertImage')} style={iconBtn(false)}>
          <ImagePlus size={18} strokeWidth={2} />
        </button>
        <div style={{ position: 'relative' }}>
          <button onClick={() => setGeometryOpen(v => !v)} aria-expanded={geometryOpen} aria-haspopup="menu"
            aria-label={t('notebooks.geometry')} title={t('notebooks.geometry')} style={iconBtn(Boolean(instrumentType) || geometryOpen)}>
            <GeometryIcon size={18} strokeWidth={2} />
          </button>
          {geometryOpen && <GeometryMenu current={instrumentType} onPick={onInstrument} onClose={() => setGeometryOpen(false)} />}
        </div>
        <Divider />
        <button onClick={onUndo} disabled={!history.undo} aria-label={t('a11y.undo')} title={t('a11y.undo')}
          style={{ ...iconBtn(false), opacity: history.undo ? 1 : 0.35 }}>
          <Undo2 size={18} strokeWidth={2} />
        </button>
        <button onClick={onRedo} disabled={!history.redo} aria-label={t('a11y.redo')} title={t('a11y.redo')}
          style={{ ...iconBtn(false), opacity: history.redo ? 1 : 0.35 }}>
          <Redo2 size={18} strokeWidth={2} />
        </button>

        <div style={{ flex: 1 }} />

        <span aria-live="polite" title={saveState === 'error' ? t('notebooks.saveFailed') : undefined}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.7rem', marginRight: 4,
            color: saveState === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
          {saveState === 'error' ? <AlertTriangle size={13} /> : saveState === 'saved' ? <Check size={13} /> : null}
          {saveState === 'saving' ? t('notebooks.saving') : saveState === 'saved' ? t('notebooks.saved') : t('notebooks.saveFailed')}
        </span>
        <button onClick={onTogglePenOnly} aria-pressed={penOnly} title={t('notebooks.penOnlyHint')}
          style={{ ...iconBtn(penOnly), width: 'auto', padding: '0 10px', gap: 6, fontSize: '.74rem', fontWeight: 600 }}>
          <PenLine size={16} strokeWidth={2} /> {t('notebooks.penOnly')}
        </button>
        <button onClick={onZoomOut} aria-label={t('notebooks.zoomOut')} title={t('notebooks.zoomOut')} style={iconBtn(false)}>
          <ZoomOut size={18} strokeWidth={2} />
        </button>
        <button onClick={onZoomReset} title={t('notebooks.zoomReset')}
          style={{ ...iconBtn(false), width: 'auto', padding: '0 4px', fontSize: '.72rem', fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(zoom * 100)}%
        </button>
        <button onClick={onZoomIn} aria-label={t('notebooks.zoomIn')} title={t('notebooks.zoomIn')} style={iconBtn(false)}>
          <ZoomIn size={18} strokeWidth={2} />
        </button>
        <button onClick={onAddPage} disabled={!canAddPage} aria-label={t('notebooks.addPage')} title={t('notebooks.addPage')} style={iconBtn(false)}>
          <Plus size={18} strokeWidth={2.2} />
        </button>
      </div>

      {/* Options of the current tool */}
      <div style={{ ...bar, borderTop: '1px solid var(--border)', minHeight: 50 }}>
        {tool === 'pen' && (
          <>
            <div role="group" aria-label={t('notebooks.penStyle')} style={{ display: 'flex', gap: 2 }}>
              {PEN_STYLE_IDS.map(id => {
                const { Icon, key } = PEN_STYLE_UI[id];
                return (
                  <button key={id} onClick={() => onSettings(s => ({ ...s, penStyle: id }))} aria-pressed={settings.penStyle === id}
                    aria-label={t(key)} title={t(key)} style={iconBtn(settings.penStyle === id)}>
                    <Icon size={17} strokeWidth={2} />
                  </button>
                );
              })}
            </div>
            <Divider />
          </>
        )}

        {tool === 'shape' && (
          <>
            <div role="group" aria-label={t('notebooks.toolShape')} style={{ display: 'flex', gap: 2 }}>
              {SHAPE_TYPES.map(id => {
                const { Icon, key } = SHAPE_UI[id];
                return (
                  <button key={id} onClick={() => onSettings(s => ({ ...s, shapeType: id }))} aria-pressed={settings.shapeType === id}
                    aria-label={t(key)} title={t(key)} style={iconBtn(settings.shapeType === id)}>
                    <Icon size={17} strokeWidth={2} />
                  </button>
                );
              })}
            </div>
            <Divider />
          </>
        )}

        {tool === 'lasso' && (
          selectionCount > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: 4 }}>
                {t('notebooks.selected', { count: selectionCount })}
              </span>
              <Divider />
              {settings.recent.pen.map(c => (
                <Swatch key={c} color={c} selected={false} onClick={() => onRecolorSelection(c)} />
              ))}
              <button onClick={() => setPaletteOpen(v => !v)} aria-expanded={paletteOpen}
                aria-label={t('notebooks.palette')} title={t('notebooks.palette')} style={iconBtn(paletteOpen)}>
                <Palette size={18} strokeWidth={2} />
              </button>
              {paletteOpen && (
                <ColorPalette tool="pen" settings={settings} onSettings={onSettings}
                  onPick={onRecolorSelection} onClose={() => setPaletteOpen(false)} />
              )}
              <Divider />
              <button onClick={onDuplicateSelection} aria-label={t('notebooks.duplicate')} title={t('notebooks.duplicate')} style={iconBtn(false)}>
                <Copy size={17} strokeWidth={2} />
              </button>
              <button onClick={onDeleteSelection} aria-label={t('common.delete')} title={t('common.delete')}
                style={{ ...iconBtn(false), color: 'var(--danger)' }}>
                <Trash2 size={17} strokeWidth={2} />
              </button>
              <button onClick={onClearSelection} aria-label={t('notebooks.deselect')} title={t('notebooks.deselect')} style={iconBtn(false)}>
                <X size={17} strokeWidth={2} />
              </button>
            </div>
          ) : (
            <span style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>{t('notebooks.lassoHint')}</span>
          )
        )}

        {colorTool && (
          <>
            <div role="group" aria-label={t('notebooks.color')} style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }}>
              {settings.recent[colorTool].map(c => (
                <Swatch key={c} color={c} selected={c === settings.color[colorTool]}
                  onClick={() => onSettings(s => pickColor(s, colorTool, c))} />
              ))}
              <button onClick={() => setPaletteOpen(v => !v)} aria-expanded={paletteOpen}
                aria-label={t('notebooks.palette')} title={t('notebooks.palette')} style={iconBtn(paletteOpen)}>
                <Palette size={18} strokeWidth={2} />
              </button>
              {paletteOpen && (
                <ColorPalette tool={colorTool} settings={settings} onSettings={onSettings} onClose={() => setPaletteOpen(false)} />
              )}
            </div>
            <Divider />
          </>
        )}

        {tool === 'eraser' && (
          <>
            <div role="group" aria-label={t('notebooks.eraserMode')}
              style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
              {[[true, 'notebooks.eraserPrecise'], [false, 'notebooks.eraserStroke']].map(([precise, key]) => (
                <button key={key} onClick={() => onSettings(s => ({ ...s, eraserPrecise: precise }))}
                  aria-pressed={settings.eraserPrecise === precise}
                  style={{ ...iconBtn(settings.eraserPrecise === precise), width: 'auto', height: 32, padding: '0 12px', fontSize: '.74rem', fontWeight: 600 }}>
                  {t(key)}
                </button>
              ))}
            </div>
            <Divider />
          </>
        )}

        {sizeKey && (
          <SizeSlider range={SIZE_RANGE[sizeKey]} value={settings.size[sizeKey]} pxPerUnit={pxPerUnit}
            color={sizeKey === 'eraser' ? 'var(--text-muted)' : settings.color[colorTool]} label={t(sizeKey === 'text' ? 'notebooks.textSize' : 'notebooks.size')}
            onChange={v => onSettings(s => ({ ...s, size: { ...s.size, [sizeKey]: v } }))} />
        )}
      </div>
    </div>
  );
}
