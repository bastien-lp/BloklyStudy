/**
 * NotebookToolOptions — the notebook editor's options bar.
 * --------------------------------------------------------------------------
 * What the current tool can change:
 *   pen          style, colour (15 toolbar colours + the full palette), thickness
 *                (three quick sizes + slider + the value in px),
 *                dashes (a tap: on / off; the chevron: dash length, spacing)
 *   highlighter  colour, thickness
 *   eraser       precise / whole strokes, size
 *   shape        type, fill, dashes, colour, thickness
 *   text         ready-made style (title, heading, quote, caption…), font (by
 *                kind: standard, display, handwritten), bold, italic,
 *                underline, strikethrough, capitals, alignment, line spacing,
 *                highlight, the mathematical symbols (lib/mathSymbols),
 *                colour, size
 *   lasso        free loop or rectangle; with a selection: colour, thickness,
 *                dashes, shape type / fill, text formatting, lock, duplicate,
 *                delete, deselect. A locked selection only offers to unlock
 *                it (or to let it go).
 *   capture      whether the page's background is part of the picture, and
 *                how the tool works (frame a zone, tap a page to paste it)
 *   mask         the colour of new masks, reveal / cover them all, how the
 *                tool works (frame a zone to hide it, tap a mask to reveal it)
 *   note         question or comment, and how the tool works
 * With a selection, the lasso also saves it as a stamp, or makes a flashcard
 * from it.
 * Controls that belong together share a capsule (notebookUi.capsule), the
 * one in use lifted out of it; the colours are one strip of paint chips
 * (NotebookControls.ColorStrip). Groups are told apart by space, not rules.
 * When the bar is short, the colours scroll sideways first; then it wraps
 * between groups of controls (never inside one), and a space left at the
 * end of a line is hidden (notebookUi.useLineEdges).
 * The bar is marked `data-text-tools`: a text box being typed in stays open
 * while these controls change it (see NotebookPage's TextEditor), and its
 * buttons do not take the focus away from it.
 *
 * Props: { tool, settings, onSettings(updater), pxPerUnit, selection, onSelection, onSymbol(symbol), onMasks(show) }
 *   selection: what is selected (NotebookEditor's selectionInfo) or null;
 *   onSelection: { recolor, size, shape, fill, dash, text, textSize, lock(on), duplicate, remove, clear,
 *                  saveStamp, flashcard };
 *   onMasks(true | false): reveals or covers every mask of the notebook.
 */

import { useRef, useState } from 'react';
import {
  Copy, Trash2, X, Bold, Italic, Underline, TextAlignStart, TextAlignCenter, TextAlignEnd, PaintBucket, Lasso,
  SquareDashed, Ban, Lock, LockOpen, Sigma, Grid3x3, Eye, EyeOff, HelpCircle, MessageSquare, Stamp, Layers, ChevronDown,
  Strikethrough, CaseUpper, UnfoldVertical, Check,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { MATH_SYMBOL_GROUPS, symbolLabel } from '../../lib/mathSymbols';
import { PEN_STYLE_IDS, SIZE_RANGE, dashOf } from '../../lib/ink';
import { SHAPE_TYPES } from '../../lib/shapes';
import { TEXT_FONTS, TEXT_FONT_GROUPS, TEXT_SPACINGS, TEXT_STYLES, TEXT_LINE, textStyleOf } from '../../lib/notebookItems';
import { pickColor, pickSizeSlot, setToolSize, TEXT_HIGHLIGHTS, DASH_RANGE } from '../../lib/notebookSettings';
import { MASK_COLORS } from '../../lib/notebookObjects';
import { Divider, Swatch, SizeSlider, SizeSlots, ColorPicker, ColorStrip, PopoverButton } from './NotebookControls';
import { capsule, headerSurface, iconBtn, menuItem, segBtn, PEN_STYLE_UI, SHAPE_UI, useLineEdges, useEdgeFade } from './notebookUi';

const FONT_KEYS = {
  system: 'notebooks.fontSystem', inter: 'notebooks.fontInter', serif: 'notebooks.fontSerif',
  mono: 'notebooks.fontMono', hand: 'notebooks.fontHand', round: 'notebooks.fontRound',
  arial: 'notebooks.fontArial', georgia: 'notebooks.fontGeorgia', fredoka: 'notebooks.fontFredoka',
  patua: 'notebooks.fontPatua', bebas: 'notebooks.fontBebas', righteous: 'notebooks.fontRighteous',
  school: 'notebooks.fontSchool', shadows: 'notebooks.fontShadows', amatic: 'notebooks.fontAmatic',
  pacifico: 'notebooks.fontPacifico', crafty: 'notebooks.fontCrafty',
};
const FONT_GROUP_KEYS = { standard: 'notebooks.fontsStandard', display: 'notebooks.fontsDisplay', hand: 'notebooks.fontsHand' };
const STYLE_KEYS = {
  title: 'notebooks.presetTitle', heading: 'notebooks.presetHeading', subheading: 'notebooks.presetSubheading',
  body: 'notebooks.presetBody', quote: 'notebooks.presetQuote', caption: 'notebooks.presetCaption',
  label: 'notebooks.presetLabel', code: 'notebooks.presetCode',
};
// Fonts drawn small for their size (handwritten ones) are shown larger in the menu.
const FONT_MENU_SIZE = { hand: '1.1rem', school: '.8rem', shadows: '1rem', amatic: '1.15rem', bebas: '1rem' };

/** A dashed line, drawn like the lucide icons. */
function DashIcon({ size = 18, strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" aria-hidden="true">
      <path d="M3 12h3M10.5 12h3M18 12h3" />
    </svg>
  );
}

/**
 * Dashes: a tap on the button turns them on or off; the chevron beside it
 * opens the length of the dashes and the space between them, with a preview
 * (changing them turns dashes on).
 */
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
    <span style={{ ...capsule, gap: 0 }}>
      <button onClick={() => onChange({ on: !on, pattern })} aria-pressed={on} aria-label={t('notebooks.dashes')}
        title={t(on ? 'notebooks.dashesOff' : 'notebooks.dashesOn')} style={segBtn(on)}>
        <DashIcon size={18} />
      </button>
      <PopoverButton icon={ChevronDown} label={t('notebooks.dashSettings')}
        buttonStyle={{ width: 20, height: 32, borderRadius: 8, background: 'transparent', color: on ? 'var(--accent)' : 'var(--text-muted)' }}>
        {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 270 }}>
          {slider(t('notebooks.dashLength'), dash, DASH_RANGE.dash, v => onChange({ on: true, pattern: [v, gap] }))}
          {slider(t('notebooks.dashGap'), gap, DASH_RANGE.gap, v => onChange({ on: true, pattern: [dash, v] }))}
          <svg width="250" height="22" aria-hidden="true" style={{ alignSelf: 'center' }}>
            <line x1="12" y1="11" x2="238" y2="11" stroke="var(--text-primary)" strokeWidth="4" strokeLinecap="round"
              strokeDasharray={dashOf({ dash: pattern, size: 4 })} />
          </svg>
        </div>
        )}
      </PopoverButton>
    </span>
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

/**
 * Controls that belong together: they stay on one line (the bar wraps between
 * groups, never inside one). `tray`: they share a capsule.
 */
function Group({ label, children, gap = 2, style, tray = false }) {
  return (
    <div role="group" aria-label={label}
      style={{ display: 'flex', gap, alignItems: 'center', flexWrap: 'nowrap', flexShrink: 0, ...(tray ? capsule : null), ...style }}>
      {children}
    </div>
  );
}

/** A toggle button with an icon, in a capsule (Group tray). */
function Toggle({ on, onClick, label, Icon }) {
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={label} title={label} style={segBtn(on)}>
      <Icon size={17} strokeWidth={2} />
    </button>
  );
}

/** The shape types, the current one pressed. */
function ShapeTypes({ current, onPick }) {
  const { t } = useTranslation();
  return (
    <Group label={t('notebooks.toolShape')} tray>
      {SHAPE_TYPES.map(id => {
        const { Icon, key } = SHAPE_UI[id];
        return <Toggle key={id} on={current === id} onClick={() => onPick(id)} label={t(key)} Icon={Icon} />;
      })}
    </Group>
  );
}

/**
 * The format of text: ready-made style, font, bold, italic, underline,
 * strikethrough, capitals, alignment, line spacing and highlight.
 * `format` carries the size too; `onChange(patch)` may change it (a style).
 */
function TextFormat({ format, onChange }) {
  const { t, formatNumber } = useTranslation();
  const aligns = [['left', TextAlignStart, 'notebooks.alignLeft'], ['center', TextAlignCenter, 'notebooks.alignCenter'], ['right', TextAlignEnd, 'notebooks.alignRight']];
  const pill = { width: 'auto', padding: '0 12px', gap: 6, color: 'var(--text-primary)', background: 'var(--bg-card-hover)' };
  const preset = textStyleOf(format);
  const spacing = format.lines || TEXT_LINE;
  return (
    <>
      <PopoverButton label={t('notebooks.preset')}
        content={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.8rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
          {preset ? t(STYLE_KEYS[preset]) : t('notebooks.presetCustom')}<ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
        </span>}
        buttonStyle={pill}>
        {close => (
          <div role="menu" aria-label={t('notebooks.preset')} style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 230 }}>
            {Object.keys(TEXT_STYLES).map(id => {
              const st = TEXT_STYLES[id];
              const font = TEXT_FONTS[st.font || format.font];
              return (
                <button key={id} role="menuitemradio" aria-checked={preset === id} onClick={() => { onChange({ ...st }); close(); }}
                  style={{ ...menuItem(preset === id), display: 'flex', alignItems: 'center', gap: 10, minHeight: 38 }}>
                  <span style={{ flex: 1, fontFamily: font, fontSize: `${Math.min(1.5, Math.max(0.72, st.size / 26))}rem`,
                    fontWeight: st.bold ? 700 : 400, fontStyle: st.italic ? 'italic' : 'normal', textTransform: st.caps ? 'uppercase' : 'none',
                    letterSpacing: st.caps ? '.06em' : 'normal', lineHeight: 1.15 }}>
                    {t(STYLE_KEYS[id])}
                  </span>
                  <span style={{ fontSize: '.66rem', color: 'var(--text-muted)', fontWeight: 600 }}>{formatNumber(st.size)} px</span>
                </button>
              );
            })}
          </div>
        )}
      </PopoverButton>
      <PopoverButton label={t('notebooks.font')}
        content={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: TEXT_FONTS[format.font], fontSize: '.84rem', whiteSpace: 'nowrap' }}>
          {t(FONT_KEYS[format.font])}<ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" style={{ fontFamily: 'initial' }} />
        </span>}
        buttonStyle={pill}>
        {close => (
          <div role="menu" aria-label={t('notebooks.font')}
            style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 210, maxHeight: 'min(60vh, 420px)', overflowY: 'auto' }}>
            {TEXT_FONT_GROUPS.map(g => (
              <div key={g.id} role="group" aria-label={t(FONT_GROUP_KEYS[g.id])} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontSize: '.62rem', fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--text-muted)',
                  padding: '8px 10px 2px' }}>{t(FONT_GROUP_KEYS[g.id])}</span>
                {g.fonts.map(id => (
                  <button key={id} role="menuitemradio" aria-checked={format.font === id} onClick={() => { onChange({ font: id }); close(); }}
                    style={{ ...menuItem(format.font === id), display: 'flex', alignItems: 'center', gap: 8,
                      fontFamily: TEXT_FONTS[id], fontSize: FONT_MENU_SIZE[id] || '.88rem', fontWeight: 400 }}>
                    <span style={{ flex: 1 }}>{t(FONT_KEYS[id])}</span>
                    {format.font === id && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </PopoverButton>
      <Group label={t('notebooks.textStyle')} tray>
        <Toggle on={format.bold} onClick={() => onChange({ bold: !format.bold })} label={t('notebooks.bold')} Icon={Bold} />
        <Toggle on={format.italic} onClick={() => onChange({ italic: !format.italic })} label={t('notebooks.italic')} Icon={Italic} />
        <Toggle on={format.underline} onClick={() => onChange({ underline: !format.underline })} label={t('notebooks.underline')} Icon={Underline} />
        <Toggle on={format.strike} onClick={() => onChange({ strike: !format.strike })} label={t('notebooks.strike')} Icon={Strikethrough} />
        <Toggle on={format.caps} onClick={() => onChange({ caps: !format.caps })} label={t('notebooks.caps')} Icon={CaseUpper} />
      </Group>
      <Group label={t('notebooks.align')} tray>
        {aligns.map(([id, Icon, key]) => <Toggle key={id} on={format.align === id} onClick={() => onChange({ align: id })} label={t(key)} Icon={Icon} />)}
      </Group>
      <PopoverButton icon={UnfoldVertical} label={t('notebooks.lineSpacing')} active={spacing !== TEXT_LINE}>
        {close => (
          <div role="menu" aria-label={t('notebooks.lineSpacing')} style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 170 }}>
            {TEXT_SPACINGS.map(v => (
              <button key={v} role="menuitemradio" aria-checked={spacing === v} onClick={() => { onChange({ lines: v }); close(); }}
                style={{ ...menuItem(spacing === v), display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
                  {[0, 1, 2].map(i => <line key={i} x1="2" x2="20" y1={3 + i * 6 * (v / 1.6)} y2={3 + i * 6 * (v / 1.6)}
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" />)}
                </svg>
                <span style={{ flex: 1 }}>{t(`notebooks.spacing${TEXT_SPACINGS.indexOf(v)}`)}</span>
                <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>{formatNumber(v)}</span>
              </button>
            ))}
          </div>
        )}
      </PopoverButton>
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

export default function NotebookToolOptions({ tool, settings, onSettings, pxPerUnit, selection, onSelection, onSymbol, onMasks }) {
  const { t } = useTranslation();
  const barRef = useRef(null);
  const stripRef = useRef(null);
  useLineEdges(barRef);
  useEdgeFade(stripRef);
  // Shapes and text use the pen's colour; text has its own size (the font size).
  const colorTool = tool === 'highlighter' ? 'highlighter' : ['pen', 'shape', 'text'].includes(tool) ? 'pen' : null;
  const sizeKey = tool === 'eraser' ? 'eraser' : tool === 'text' ? 'text' : colorTool;
  const set = (key, v) => onSettings(s => ({ ...s, [key]: v }));

  const bar = { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '2px 12px 8px' };
  const labelled = on => ({ ...iconBtn(on), width: 'auto', padding: '0 12px', gap: 6, fontSize: '.74rem', fontWeight: 600 });
  const segLabelled = on => ({ ...segBtn(on), width: 'auto', padding: '0 12px', gap: 6, fontSize: '.74rem', fontWeight: 600 });
  const hint = { fontSize: '.78rem', color: 'var(--text-muted)' };
  // Buttons keep the focus where it is (a text box being typed in).
  const keepFocus = e => { if (e.target.closest('button')) e.preventDefault(); };

  // The recent colours give way first when the bar is short: they scroll
  // sideways (the palette stays in view) before anything moves to a new line.
  const colors = (
    <Group label={t('notebooks.color')} gap={8} style={{ flex: '1 1 132px', minWidth: 0, maxWidth: 'max-content' }}>
      <ColorStrip stripRef={stripRef} colors={settings.recent[colorTool] || []} current={settings.color[colorTool]}
        onPick={c => onSettings(s => pickColor(s, colorTool, c))} />
      <ColorPicker tool={colorTool} settings={settings} onSettings={onSettings} />
    </Group>
  );

  return (
    <div data-text-tools="" onMouseDown={keepFocus}
      style={{ ...headerSurface, zIndex: 4, boxShadow: '0 1px 0 var(--border), 0 10px 18px -16px rgba(0,0,0,.45)' }}>
      <div ref={barRef} style={{ ...bar, minHeight: 50 }}>
        {tool === 'pen' && (
          <>
            <Group label={t('notebooks.penStyle')} tray>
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
            <Group label={t('notebooks.shapeFill')} tray>
              <Toggle on={settings.shapeFill} onClick={() => set('shapeFill', !settings.shapeFill)} label={t('notebooks.shapeFill')} Icon={PaintBucket} />
            </Group>
            <DashControl on={settings.shapeDash} pattern={settings.dashPattern}
              onChange={({ on, pattern }) => onSettings(s => ({ ...s, shapeDash: on, dashPattern: pattern }))} />
            <Divider />
          </>
        )}

        {tool === 'text' && (
          <>
            <TextFormat format={{ ...settings.text, size: settings.size.text }}
              onChange={({ size, ...patch }) => onSettings(s => ({
                ...s, text: { ...s.text, ...patch }, ...(size ? { size: { ...s.size, text: size } } : null),
              }))} />
            <MathSymbols onSymbol={onSymbol} />
            <Divider />
          </>
        )}

        {tool === 'lasso' && (
          <>
            <Group label={t('notebooks.selectMode')} tray>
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
                  <Group label={t('notebooks.color')} gap={8} style={{ flex: '1 1 150px', minWidth: 0, maxWidth: 'max-content' }}>
                    <ColorStrip colors={settings.recent.pen} current={selection.color} onPick={onSelection.recolor} />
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
                    <Group label={t('notebooks.shapeFill')} tray>
                      <Toggle on={Boolean(selection.shapes.fill)} label={t('notebooks.shapeFill')} Icon={PaintBucket}
                        onClick={() => onSelection.fill(selection.shapes.fill ? null : selection.color)} />
                    </Group>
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
                <Group label={t('notebooks.selected', { count: selection.count })} tray>
                  <button onClick={onSelection.saveStamp} aria-label={t('notebooks.saveStamp')} title={t('notebooks.saveStamp')} style={segBtn(false)}>
                    <Stamp size={17} strokeWidth={2} />
                  </button>
                  <button onClick={onSelection.flashcard} aria-label={t('notebooks.makeFlashcard')} title={t('notebooks.makeFlashcard')} style={segBtn(false)}>
                    <Layers size={17} strokeWidth={2} />
                  </button>
                  <button onClick={() => onSelection.lock(true)} aria-label={t('notebooks.lock')} title={t('notebooks.lockHint')} style={segBtn(false)}>
                    <Lock size={17} strokeWidth={2} />
                  </button>
                  <button onClick={onSelection.duplicate} aria-label={t('notebooks.duplicate')} title={t('notebooks.duplicate')} style={segBtn(false)}>
                    <Copy size={17} strokeWidth={2} />
                  </button>
                  <button onClick={onSelection.remove} aria-label={t('common.delete')} title={t('common.delete')}
                    style={{ ...segBtn(false), color: 'var(--danger)' }}>
                    <Trash2 size={17} strokeWidth={2} />
                  </button>
                </Group>
                <button onClick={onSelection.clear} aria-label={t('notebooks.deselect')} title={t('notebooks.deselect')} style={iconBtn(false)}>
                  <X size={17} strokeWidth={2} />
                </button>
              </>
            ) : (
              <span style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>{t('notebooks.lassoHint')}</span>
            )}
          </>
        )}

        {tool === 'capture' && (
          <>
            <button onClick={() => set('capturePaper', !settings.capturePaper)} aria-pressed={settings.capturePaper}
              title={t('notebooks.capturePaperHint')}
              style={{ ...iconBtn(settings.capturePaper), width: 'auto', padding: '0 12px', gap: 6, fontSize: '.74rem', fontWeight: 600 }}>
              <Grid3x3 size={16} strokeWidth={2} /> {t('notebooks.capturePaper')}
            </button>
            <Divider />
            <span style={hint}>{t('notebooks.captureHint')}</span>
          </>
        )}

        {tool === 'mask' && (
          <>
            <Group label={t('notebooks.color')} gap={6}>
              {MASK_COLORS.map(c => <Swatch key={c} color={c} size={24} selected={c === settings.maskColor} onClick={() => set('maskColor', c)} />)}
            </Group>
            <Divider />
            <button onClick={() => onMasks(true)} style={labelled(false)}><Eye size={16} strokeWidth={2} /> {t('notebooks.masksReveal')}</button>
            <button onClick={() => onMasks(false)} style={labelled(false)}><EyeOff size={16} strokeWidth={2} /> {t('notebooks.masksCover')}</button>
            <Divider />
            <span style={hint}>{t('notebooks.maskHint')}</span>
          </>
        )}

        {tool === 'note' && (
          <>
            <Group label={t('notebooks.noteKind')} tray>
              <button onClick={() => set('noteKind', 'question')} aria-pressed={settings.noteKind === 'question'} style={segLabelled(settings.noteKind === 'question')}>
                <HelpCircle size={16} strokeWidth={2} /> {t('notebooks.noteQuestion')}
              </button>
              <button onClick={() => set('noteKind', 'comment')} aria-pressed={settings.noteKind === 'comment'} style={segLabelled(settings.noteKind === 'comment')}>
                <MessageSquare size={16} strokeWidth={2} /> {t('notebooks.noteComment')}
              </button>
            </Group>
            <Divider />
            <span style={hint}>{t('notebooks.noteHint')}</span>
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
              style={capsule}>
              {[[true, 'notebooks.eraserPrecise'], [false, 'notebooks.eraserStroke']].map(([precise, key]) => (
                <button key={key} onClick={() => set('eraserPrecise', precise)} aria-pressed={settings.eraserPrecise === precise}
                  style={{ ...segBtn(settings.eraserPrecise === precise), width: 'auto', padding: '0 12px', fontSize: '.74rem', fontWeight: 600 }}>
                  {t(key)}
                </button>
              ))}
            </div>
            <Divider />
          </>
        )}

        {sizeKey && (
          <Group label={t(sizeKey === 'text' ? 'notebooks.textSize' : 'notebooks.size')} gap={6}>
            <SizeSlots range={SIZE_RANGE[sizeKey]} sizes={settings.sizeSlots[sizeKey]} active={settings.sizeSlot[sizeKey]}
              value={settings.size[sizeKey]} color={sizeKey === 'eraser' ? 'var(--text-muted)' : settings.color[colorTool]}
              label={t('notebooks.sizeSlots')} onPick={i => onSettings(s => pickSizeSlot(s, sizeKey, i))} />
            <SizeSlider range={SIZE_RANGE[sizeKey]} value={settings.size[sizeKey]} pxPerUnit={sizeKey === 'text' ? pxPerUnit * 0.25 : pxPerUnit}
              color={sizeKey === 'eraser' ? 'var(--text-muted)' : settings.color[colorTool]}
              label={t(sizeKey === 'text' ? 'notebooks.textSize' : 'notebooks.size')} width={100}
              onChange={v => onSettings(s => setToolSize(s, sizeKey, v))} />
          </Group>
        )}
      </div>
    </div>
  );
}
