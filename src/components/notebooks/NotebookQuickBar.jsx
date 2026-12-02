/**
 * NotebookQuickBar — shortcuts within reach of the writing hand's other hand.
 * --------------------------------------------------------------------------
 * Web pages cannot hear the Apple Pencil's squeeze or double tap, so this
 * small bar on the edge of the pages does their job:
 *   - the eraser button: hold it (a finger of the other hand) and the pen
 *     erases while it is held; a quick tap switches between the eraser and
 *     the tool before it;
 *   - the quick menu: tools, recent colours, a few thicknesses;
 *   - undo / redo.
 * Hidden from the gestures settings (`settings.quickBar`).
 *
 * Props: { tool, onTool, settings, onSettings, eraserHeld, onEraserHold(down),
 *          history, onUndo, onRedo }
 */

import { Eraser, Undo2, Redo2, CircleEllipsis } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { pickColor } from '../../lib/notebookSettings';
import { PopoverButton, Swatch } from './NotebookControls';
import { iconBtn, smallHeading, toolList } from './notebookUi';

/** Thickness presets of the quick menu, per tool (page units). */
const SIZE_PRESETS = { pen: [1.5, 3.5, 7, 12], highlighter: [12, 24, 40], eraser: [8, 16, 32, 64] };

export default function NotebookQuickBar({
  tool, onTool, settings, onSettings, eraserHeld, onEraserHold, history, onUndo, onRedo,
}) {
  const { t } = useTranslation();
  const colorTool = tool === 'highlighter' ? 'highlighter' : ['pen', 'shape', 'text'].includes(tool) ? 'pen' : null;
  const sizeKey = SIZE_PRESETS[tool] ? tool : tool === 'shape' ? 'pen' : null;

  const release = e => {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    onEraserHold(false);
  };

  return (
    <div role="toolbar" aria-label={t('notebooks.quickBar')} aria-orientation="vertical"
      style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', zIndex: 6, padding: 5,
        display: 'flex', flexDirection: 'column', gap: 4, borderRadius: 16, touchAction: 'none',
        background: 'var(--bg-modal)', border: '1px solid var(--border)', boxShadow: '0 10px 30px -14px rgba(0,0,0,.6)' }}>
      <button aria-pressed={eraserHeld || tool === 'eraser'} aria-label={t('notebooks.holdToErase')} title={t('notebooks.holdToErase')}
        onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); onEraserHold(true); }}
        onPointerUp={release} onPointerCancel={release} onContextMenu={e => e.preventDefault()}
        style={{ ...iconBtn(eraserHeld || tool === 'eraser'), width: 42, height: 42, touchAction: 'none',
          WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
          ...(eraserHeld ? { background: 'var(--accent)', color: 'var(--bg-base)' } : null) }}>
        <Eraser size={19} strokeWidth={2} />
      </button>
      <PopoverButton icon={CircleEllipsis} label={t('notebooks.quickMenu')} place="right" buttonStyle={{ width: 42, height: 42 }}>
        {close => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 252 }}>
            <span style={smallHeading}>{t('notebooks.tools')}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 38px)', gap: 4 }}>
              {toolList(settings, t).map(({ id, Icon, label }) => (
                <button key={id} onClick={() => { onTool(id); close(); }} aria-pressed={tool === id} aria-label={label} title={label}
                  style={iconBtn(tool === id)}>
                  <Icon size={18} strokeWidth={2} />
                </button>
              ))}
            </div>
            {colorTool && (
              <>
                <span style={smallHeading}>{t('notebooks.color')}</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 26px)', gap: 8 }}>
                  {settings.recent[colorTool].map(c => (
                    <Swatch key={c} color={c} selected={c === settings.color[colorTool]}
                      onClick={() => onSettings(s => pickColor(s, colorTool, c))} />
                  ))}
                </div>
              </>
            )}
            {sizeKey && (
              <>
                <span style={smallHeading}>{t('notebooks.size')}</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {SIZE_PRESETS[sizeKey].map(v => {
                    const on = Math.abs(settings.size[sizeKey] - v) < 0.01;
                    return (
                      <button key={v} onClick={() => onSettings(s => ({ ...s, size: { ...s.size, [sizeKey]: v } }))}
                        aria-pressed={on} aria-label={`${t('notebooks.size')} ${v}`} style={iconBtn(on)}>
                        <span style={{ width: Math.min(24, 3 + v * (sizeKey === 'pen' ? 1.4 : 0.4)), aspectRatio: '1', borderRadius: '50%',
                          background: sizeKey === 'eraser' ? 'var(--text-muted)' : settings.color[colorTool] || 'var(--text-secondary)',
                          boxShadow: '0 0 0 1.5px var(--border-strong)' }} />
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </PopoverButton>
      <span aria-hidden="true" style={{ height: 1, margin: '2px 6px', background: 'var(--border)' }} />
      <button onClick={onUndo} disabled={!history.undo} aria-label={t('a11y.undo')} title={t('a11y.undo')}
        style={{ ...iconBtn(false), width: 42, height: 42, opacity: history.undo ? 1 : 0.35 }}>
        <Undo2 size={18} strokeWidth={2} />
      </button>
      <button onClick={onRedo} disabled={!history.redo} aria-label={t('a11y.redo')} title={t('a11y.redo')}
        style={{ ...iconBtn(false), width: 42, height: 42, opacity: history.redo ? 1 : 0.35 }}>
        <Redo2 size={18} strokeWidth={2} />
      </button>
    </div>
  );
}
