/**
 * notebookUi — shared styles and behaviour of the notebook editor's controls.
 * --------------------------------------------------------------------------
 * Plain values and a hook (no components), so the component files around
 * them keep exporting components only: button and panel styles, the icons
 * and labels of the tools, pen styles and shapes.
 */

import { useEffect } from 'react';
import {
  Highlighter, Eraser, PenLine, PenTool, Pen, Paintbrush, Pencil, Feather, Lasso, Shapes, Minus, MoveRight, Square, Circle,
  Ellipse, Triangle, TriangleRight, Type, EyeOff, MessageSquarePlus,
} from 'lucide-react';

/** A square icon button; `active` tints it with the accent. */
export const iconBtn = active => ({
  width: 38, height: 38, borderRadius: 11, border: 'none', cursor: 'pointer', flexShrink: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  background: active ? 'var(--accent-subtle)' : 'transparent',
  color: active ? 'var(--accent)' : 'var(--text-secondary)',
});

/** A text field or a select of the notebook forms. */
export const fieldStyle = {
  padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--bg-input)',
  color: 'var(--text-primary)', fontSize: '.84rem', outline: 'none', fontFamily: 'inherit', minWidth: 0,
};

/** A floating panel under (or beside) the control that opened it. */
export const popoverStyle = {
  position: 'absolute', zIndex: 20, padding: 12, borderRadius: 16, width: 'max-content',
  background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
  boxShadow: '0 16px 40px -12px rgba(0,0,0,.55)', display: 'flex', flexDirection: 'column', gap: 10,
};

export const smallHeading = {
  fontSize: '.64rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.08em',
};

/** A row button of a menu (icon, label, optional detail on the right). */
export const menuItem = on => ({
  display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 10, border: 'none',
  cursor: 'pointer', textAlign: 'left', fontSize: '.8rem', fontWeight: 600, width: '100%',
  background: on ? 'var(--accent-subtle)' : 'transparent', color: on ? 'var(--accent)' : 'var(--text-primary)',
});

/** Calls `onClose` when the user presses anywhere outside the element of `ref`. */
export function useDismiss(ref, onClose, active = true) {
  useEffect(() => {
    if (!active) return;
    const onDown = e => { if (!ref.current?.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [ref, onClose, active]);
}

/** Icon and label of each pen style. */
export const PEN_STYLE_UI = {
  fountain:  { Icon: PenTool,    key: 'notebooks.styleFountain' },
  ballpoint: { Icon: Pen,        key: 'notebooks.styleBallpoint' },
  brush:     { Icon: Paintbrush, key: 'notebooks.styleBrush' },
  marker:    { Icon: PenLine,    key: 'notebooks.styleMarker' },
  pencil:    { Icon: Pencil,     key: 'notebooks.stylePencil' },
  calligraphy: { Icon: Feather,  key: 'notebooks.styleCalligraphy' },
};

/** Icon and label of each shape. */
export const SHAPE_UI = {
  line:          { Icon: Minus,         key: 'notebooks.shapeLine' },
  arrow:         { Icon: MoveRight,     key: 'notebooks.shapeArrow' },
  rect:          { Icon: Square,        key: 'notebooks.shapeRect' },
  circle:        { Icon: Circle,        key: 'notebooks.shapeCircle' },
  ellipse:       { Icon: Ellipse,       key: 'notebooks.shapeEllipse' },
  triangle:      { Icon: Triangle,      key: 'notebooks.shapeTriangle' },
  rightTriangle: { Icon: TriangleRight, key: 'notebooks.shapeRightTriangle' },
};

/** The tools of the main bar, in order. */
export function toolList(settings, t) {
  return [
    { id: 'pen', Icon: PEN_STYLE_UI[settings.penStyle].Icon, label: t('notebooks.toolPen') },
    { id: 'highlighter', Icon: Highlighter, label: t('notebooks.toolHighlighter') },
    { id: 'eraser', Icon: Eraser, label: t('notebooks.toolEraser') },
    { id: 'lasso', Icon: Lasso, label: t('notebooks.toolLasso') },
    { id: 'shape', Icon: SHAPE_UI[settings.shapeType]?.Icon || Shapes, label: t('notebooks.toolShape') },
    { id: 'text', Icon: Type, label: t('notebooks.toolText') },
    { id: 'mask', Icon: EyeOff, label: t('notebooks.toolMask') },
    { id: 'note', Icon: MessageSquarePlus, label: t('notebooks.toolNote') },
  ];
}

/** The width of a pinned note's popover (NotebookNotePopover), which the editor places. */
export const NOTE_POPOVER_W = 290;
