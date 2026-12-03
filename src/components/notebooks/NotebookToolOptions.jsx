/**
 * NotebookToolOptions — the notebook editor's options bar.
 * --------------------------------------------------------------------------
 * What the current tool can change:
 *   pen          style, colour (15 toolbar colours + the full palette), thickness,
 *                dashes (on / off, dash length, spacing)
 *   highlighter  colour, thickness
 *   eraser       precise / whole strokes, size
 *   shape        type, fill, dashes, colour, thickness
 *   text         font, bold, italic, underline, alignment, highlight, the
 *                mathematical symbols (lib/mathSymbols), colour, size
 *   lasso        free loop or rectangle; with a selection: colour, thickness,
 *                dashes, shape type / fill, text formatting, lock, duplicate,
 *                delete, deselect. A locked selection only offers to unlock
 *                it (or to let it go).
 * The bar is marked `data-text-tools`: a text box being typed in stays open
 * while these controls change it (see NotebookPage's TextEditor), and its
 * buttons do not take the focus away from it.
 *
 * Props: { tool, settings, onSettings(updater), pxPerUnit, selection, onSelection, onSymbol(symbol) }
 *   selection: what is selected (NotebookEditor's selectionInfo) or null;
 *   onSelection: { recolor, size, shape, fill, dash, text, textSize, lock(on), duplicate, remove, clear }.
 */

import { useState } from 'react';
import {
  Copy, Trash2, X, Bold, Italic, Underline, TextAlignStart, TextAlignCenter, TextAlignEnd, PaintBucket, Lasso,
  SquareDashed, Ban, Lock, LockOpen, Sigma,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { MATH_SYMBOL_GROUPS, symbolLabel } from '../../lib/mathSymbols';
import { PEN_STYLE_IDS, SIZE_RANGE, dashOf } from '../../lib/ink';
import { SHAPE_TYPES } from '../../lib/shapes';
import { TEXT_FONTS } from '../../lib/notebookItems';
import { pickColor, TEXT_HIGHLIGHTS, DASH_RANGE } from '../../lib/notebookSettings';
import { Divider, Swatch, SizeSlider, ColorPicker, PopoverButton, Switch } from './NotebookControls';
import { iconBtn, menuItem, PEN_STYLE_UI, SHAPE_UI } from './notebookUi';

const FONT_KEYS = {
  system: 'notebooks.fontSystem', inter: 'notebooks.fontInter', serif: 'notebooks.fontSerif',
  mono: 'notebooks.fontMono', hand: 'notebooks.fontHand', round: 'notebooks.fontRound',
};

/** A dashed line, drawn like the lucide icons. */
function DashIcon({ size = 18, strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" aria-hidden="true">
      <path d="M3 12h3M10.5 12h3M18 12h3" />
    </svg>
  );
}

/** Dashes on or off, the length of the dashes and the space between them, with a preview. */
function DashControl({ on, pattern, onChange }) {
  const { t } = useTranslation();
  const [dash, gap] = pattern;
  const slider = (label, value, [lo, hi], set) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '.74rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
      <span style={{ width: 120 }}>{label}</span>
      <input type="range" min={lo} max={hi} step="0.5" value={value} aria-label={label}
        onChange={e => set(Number(e.target.value))} style={{ width: 120, accentColor: 'var(--accent)' }} />
    </label>
  );
  return (
    <PopoverButton icon={DashIcon} label={t('notebooks.dashes')} active={on}>
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 270 }}>
          <Switch checked={on} onChange={v => onChange({ on: v, pattern })} label={t('notebooks.dashes')} />
          {slider(t('notebooks.dashLength'), dash, DASH_RANGE.dash, v => onChange({ on: true, pattern: [v, gap] }))}
          {slider(t('notebooks.dashGap'), gap, DASH_RANGE.gap, v => onChange({ on: true, pattern: [dash, v] }))}
          <svg width="250" height="22" aria-hidden="true" style={{ alignSelf: 'center' }}>
            <line x1="12" y1="11" x2="238" y2="11" stroke="var(--text-primary)" strokeWidth="4" strokeLinecap="round"
              strokeDasharray={on ? dashOf({ dash: pattern, size: 4 }) : undefined} />
          </svg>
        </div>
      )}
    </PopoverButton>
  );
}

/**
 * The mathematical symbols, by group: a tap types one where the text box's
 * caret is (or in a new box, see NotebookEditor.insertSymbol). The panel
 * stays open, so several can follow one another.
 */
function MathSymbols({ onSymbol }) {
  const { t } = useTranslation();
  const [groupId, setGroupId] = useState(MATH_SYMBOL_GROUPS[0].id);
  const group = MATH_SYMBOL_GROUPS.find(g => g.id === groupId);
  return (
    <PopoverButton icon={Sigma} label={t('notebooks.mathSymbols')}>
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 316 }}>
          <div role="tablist" aria-label={t('notebooks.mathSymbols')} style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {MATH_SYMBOL_GROUPS.map(g => (
              <button key={g.id} role="tab" aria-selected={g.id === groupId} onClick={() => setGroupId(g.id)}
                style={{ ...iconBtn(g.id === groupId), width: 'auto', height: 28, padding: '0 10px', fontSize: '.72rem', fontWeight: 700 }}>
                {t(g.key)}
              </button>
            ))}
          </div>
          <div role="tabpanel" style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 4 }}>
            {group.symbols.map(s => (
              <button key={s} onClick={() => onSymbol(s)} aria-label={s} title={s}
                style={{ height: 36, borderRadius: 9, border: 'none', cursor: 'pointer', padding: 0,
                  background: 'var(--bg-card-hover)', color: 'var(--text-primary)',
                  // Superscripts and subscripts are small glyphs: shown larger to be told apart.
                  fontSize: group.id === 'scripts' ? '1.5rem' : '1.1rem',
                  fontFamily: 'Cambria Math, STIX Two Math, Latin Modern Math, serif' }}>
                {symbolLabel(s)}
              </button>
            ))}
          </div>
        </div>
      )}
    </PopoverButton>
  );
}

function Group({ label, children, gap = 2 }) {
  return <div role="group" aria-label={label} style={{ display: 'flex', gap, alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>;
}

/** A toggle button with an icon. */
function Toggle({ on, onClick, label, Icon }) {
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={label} title={label} style={iconBtn(on)}>
      <Icon size={17} strokeWidth={2} />
    </button>
  );
}

/** The shape types, the current one pressed. */
function ShapeTypes({ current, onPick }) {
  const { t } = useTranslation();
  return (
    <Group label={t('notebooks.toolShape')}>
      {SHAPE_TYPES.map(id => {
        const { Icon, key } = SHAPE_UI[id];
        return <Toggle key={id} on={current === id} onClick={() => onPick(id)} label={t(key)} Icon={Icon} />;
      })}
    </Group>
  );
}

/** Font, bold, italic, underline, alignment and highlight of text; `onChange(patch)`. */
function TextFormat({ format, onChange }) {
  const { t } = useTranslation();
  const aligns = [['left', TextAlignStart, 'notebooks.alignLeft'], ['center', TextAlignCenter, 'notebooks.alignCenter'], ['right', TextAlignEnd, 'notebooks.alignRight']];
  return (
    <>
      <PopoverButton label={t('notebooks.font')}
        content={<span style={{ fontFamily: TEXT_FONTS[format.font], fontSize: '.84rem', whiteSpace: 'nowrap' }}>{t(FONT_KEYS[format.font])}</span>}
        buttonStyle={{ width: 'auto', padding: '0 12px', color: 'var(--text-primary)', background: 'var(--bg-card-hover)' }}>
        {close => (
          <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 190 }}>
            {Object.keys(TEXT_FONTS).map(id => (
              <button key={id} role="menuitemradio" aria-checked={format.font === id} onClick={() => { onChange({ font: id }); close(); }}
                style={{ ...menuItem(format.font === id), fontFamily: TEXT_FONTS[id], fontSize: id === 'hand' ? '1.05rem' : '.86rem' }}>
                {t(FONT_KEYS[id])}
              </button>
            ))}
          </div>
        )}
      </PopoverButton>
      <Group label={t('notebooks.textStyle')}>
        <Toggle on={format.bold} onClick={() => onChange({ bold: !format.bold })} label={t('notebooks.bold')} Icon={Bold} />
        <Toggle on={format.italic} onClick={() => onChange({ italic: !format.italic })} label={t('notebooks.italic')} Icon={Italic} />
        <Toggle on={format.underline} onClick={() => onChange({ underline: !format.underline })} label={t('notebooks.underline')} Icon={Underline} />
      </Group>
      <Group label={t('notebooks.align')}>
        {aligns.map(([id, Icon, key]) => <Toggle key={id} on={format.align === id} onClick={() => onChange({ align: id })} label={t(key)} Icon={Icon} />)}
      </Group>
      <Group label={t('notebooks.textHighlight')} gap={6}>
        <button onClick={() => onChange({ highlight: null })} aria-pressed={!format.highlight}
          aria-label={t('notebooks.noHighlight')} title={t('notebooks.noHighlight')}
          style={{ ...iconBtn(!format.highlight), width: 26, height: 26, borderRadius: '50%' }}>
          <Ban size={15} strokeWidth={2} />
        </button>
        {TEXT_HIGHLIGHTS.map(c => (
          <Swatch key={c} color={c} size={22} selected={format.highlight === c} label={t('notebooks.textHighlight')}
            onClick={() => onChange({ highlight: c })} />
        ))}
      </Group>
    </>
  );
}

export default function NotebookToolOptions({ tool, settings, onSettings, pxPerUnit, selection, onSelection, onSymbol }) {
  const { t } = useTranslation();
  // Shapes and text use the pen's colour; text has its own size (the font size).
  const colorTool = tool === 'highlighter' ? 'highlighter' : ['pen', 'shape', 'text'].includes(tool) ? 'pen' : null;
  const sizeKey = tool === 'eraser' ? 'eraser' : tool === 'text' ? 'text' : colorTool;
  const set = (key, v) => onSettings(s => ({ ...s, [key]: v }));

  const bar = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '6px 12px' };
  // Buttons keep the focus where it is (a text box being typed in).
  const keepFocus = e => { if (e.target.closest('button')) e.preventDefault(); };

  const colors = (
    <Group label={t('notebooks.color')} gap={6}>
      {settings.recent[colorTool]?.map(c => (
        <Swatch key={c} color={c} size={24} selected={c === settings.color[colorTool]}
          onClick={() => onSettings(s => pickColor(s, colorTool, c))} />
      ))}
      <ColorPicker tool={colorTool} settings={settings} onSettings={onSettings} />
    </Group>
  );

  return (
    <div data-text-tools="" onMouseDown={keepFocus}
      style={{ background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)', backdropFilter: 'blur(14px)',
        position: 'relative', zIndex: 4 }}>
      <div style={{ ...bar, minHeight: 50 }}>
        {tool === 'pen' && (
          <>
            <Group label={t('notebooks.penStyle')}>
              {PEN_STYLE_IDS.map(id => {
                const { Icon, key } = PEN_STYLE_UI[id];
                return <Toggle key={id} on={settings.penStyle === id} onClick={() => set('penStyle', id)} label={t(key)} Icon={Icon} />;
              })}
            </Group>
            <DashControl on={settings.penDash} pattern={settings.dashPattern}
              onChange={({ on, pattern }) => onSettings(s => ({ ...s, penDash: on, dashPattern: pattern }))} />
            <Divider />
          </>
        )}

        {tool === 'shape' && (
          <>
            <ShapeTypes current={settings.shapeType} onPick={id => set('shapeType', id)} />
            <Toggle on={settings.shapeFill} onClick={() => set('shapeFill', !settings.shapeFill)} label={t('notebooks.shapeFill')} Icon={PaintBucket} />
            <DashControl on={settings.shapeDash} pattern={settings.dashPattern}
              onChange={({ on, pattern }) => onSettings(s => ({ ...s, shapeDash: on, dashPattern: pattern }))} />
            <Divider />
          </>
        )}

        {tool === 'text' && (
          <>
            <TextFormat format={settings.text} onChange={patch => onSettings(s => ({ ...s, text: { ...s.text, ...patch } }))} />
            <MathSymbols onSymbol={onSymbol} />
            <Divider />
          </>
        )}

        {tool === 'lasso' && (
          <>
            <Group label={t('notebooks.selectMode')}>
              <Toggle on={!settings.selectRect} onClick={() => set('selectRect', false)} label={t('notebooks.selectFree')} Icon={Lasso} />
              <Toggle on={settings.selectRect} onClick={() => set('selectRect', true)} label={t('notebooks.selectRect')} Icon={SquareDashed} />
            </Group>
            <Divider />
            {selection?.locked ? (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.78rem', fontWeight: 600,
                  color: 'var(--text-secondary)', marginRight: 4 }}>
                  <Lock size={15} strokeWidth={2.2} aria-hidden="true" />
                  {t('notebooks.lockedHint')}
                </span>
                <button onClick={() => onSelection.lock(false)}
                  style={{ ...iconBtn(true), width: 'auto', height: 34, padding: '0 12px', gap: 6, fontSize: '.76rem', fontWeight: 700 }}>
                  <LockOpen size={16} strokeWidth={2.2} />
                  {t('notebooks.unlock')}
                </button>
                <button onClick={onSelection.clear} aria-label={t('notebooks.deselect')} title={t('notebooks.deselect')} style={iconBtn(false)}>
                  <X size={17} strokeWidth={2} />
                </button>
              </>
            ) : selection ? (
              <>
                <span style={{ fontSize: '.78rem', fontWeight: 600, color: 'var(--text-secondary)', marginRight: 4 }}>
                  {t('notebooks.selected', { count: selection.count })}
                </span>
                {(selection.strokes > 0 || selection.text) && (
                  <Group label={t('notebooks.color')} gap={6}>
                    {settings.recent.pen.map(c => (
                      <Swatch key={c} color={c} size={24} selected={c === selection.color} onClick={() => onSelection.recolor(c)} />
                    ))}
                    <ColorPicker tool="pen" settings={settings} onSettings={onSettings} onPick={onSelection.recolor} current={selection.color} />
                  </Group>
                )}
                {selection.sizeTool && (
                  <SizeSlider range={SIZE_RANGE[selection.sizeTool]} value={selection.size} pxPerUnit={pxPerUnit} width={120}
                    color={selection.color || 'var(--text-muted)'} label={t('notebooks.size')} onChange={onSelection.size} />
                )}
                {selection.dash && <DashControl on={selection.dash.on} pattern={selection.dash.pattern} onChange={onSelection.dash} />}
                {selection.shapes && (
                  <>
                    <Divider />
                    <ShapeTypes current={selection.shapes.shape} onPick={onSelection.shape} />
                    <Toggle on={Boolean(selection.shapes.fill)} label={t('notebooks.shapeFill')} Icon={PaintBucket}
                      onClick={() => onSelection.fill(selection.shapes.fill ? null : selection.color)} />
                  </>
                )}
                {selection.text && (
                  <>
                    <Divider />
                    <TextFormat format={selection.text} onChange={onSelection.text} />
                    <SizeSlider range={SIZE_RANGE.text} value={selection.text.size} pxPerUnit={pxPerUnit * 0.25} width={110}
                      color={selection.color || 'var(--text-muted)'} label={t('notebooks.textSize')} onChange={onSelection.textSize} />
                  </>
                )}
                <Divider />
                <button onClick={() => onSelection.lock(true)} aria-label={t('notebooks.lock')} title={t('notebooks.lockHint')} style={iconBtn(false)}>
                  <Lock size={17} strokeWidth={2} />
                </button>
                <button onClick={onSelection.duplicate} aria-label={t('notebooks.duplicate')} title={t('notebooks.duplicate')} style={iconBtn(false)}>
                  <Copy size={17} strokeWidth={2} />
                </button>
                <button onClick={onSelection.remove} aria-label={t('common.delete')} title={t('common.delete')}
                  style={{ ...iconBtn(false), color: 'var(--danger)' }}>
                  <Trash2 size={17} strokeWidth={2} />
                </button>
                <button onClick={onSelection.clear} aria-label={t('notebooks.deselect')} title={t('notebooks.deselect')} style={iconBtn(false)}>
                  <X size={17} strokeWidth={2} />
                </button>
              </>
            ) : (
              <span style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>{t('notebooks.lassoHint')}</span>
            )}
          </>
        )}

        {colorTool && (
          <>
            {colors}
            <Divider />
          </>
        )}

        {tool === 'eraser' && (
          <>
            <div role="group" aria-label={t('notebooks.eraserMode')}
              style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--bg-card-hover)' }}>
              {[[true, 'notebooks.eraserPrecise'], [false, 'notebooks.eraserStroke']].map(([precise, key]) => (
                <button key={key} onClick={() => set('eraserPrecise', precise)} aria-pressed={settings.eraserPrecise === precise}
                  style={{ ...iconBtn(settings.eraserPrecise === precise), width: 'auto', height: 32, padding: '0 12px', fontSize: '.74rem', fontWeight: 600 }}>
                  {t(key)}
                </button>
              ))}
            </div>
            <Divider />
          </>
        )}

        {sizeKey && (
          <SizeSlider range={SIZE_RANGE[sizeKey]} value={settings.size[sizeKey]} pxPerUnit={sizeKey === 'text' ? pxPerUnit * 0.25 : pxPerUnit}
            color={sizeKey === 'eraser' ? 'var(--text-muted)' : settings.color[colorTool]}
            label={t(sizeKey === 'text' ? 'notebooks.textSize' : 'notebooks.size')}
            onChange={v => onSettings(s => ({ ...s, size: { ...s.size, [sizeKey]: v } }))} />
        )}
      </div>
    </div>
  );
}
