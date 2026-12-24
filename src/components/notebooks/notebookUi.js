/**
 * notebookUi — shared styles and behaviour of the notebook editor's controls.
 * --------------------------------------------------------------------------
 * Plain values and hooks (no components), so the component files around
 * them keep exporting components only: button, capsule and panel styles, the icons
 * and labels of the tools, pen styles and shapes, and how the bars fit their
 * width (useFitMode, useLineEdges, useEdgeFade).
 */

import { useEffect, useLayoutEffect, useState } from 'react';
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
  transition: 'background .15s, color .15s',
});

/**
 * A capsule: controls that belong together share one soft tray, so the bars
 * read as a few objects (the tools, the pen styles, the sizes, the zoom)
 * rather than a long line of loose icons. Groups are told apart by the trays
 * and the space between them, not by rules.
 */
export const capsule = {
  display: 'inline-flex', alignItems: 'center', gap: 2, padding: 3, borderRadius: 13, flexShrink: 0,
  background: 'var(--bg-card-hover)',
};

/**
 * A button inside a capsule: the one in use is lifted out of the tray (the
 * bar's own surface, a soft shadow) and takes the accent.
 */
export const segBtn = active => ({
  width: 34, height: 32, borderRadius: 10, border: 'none', cursor: 'pointer', flexShrink: 0, padding: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', position: 'relative',
  background: active ? 'var(--bg-nav)' : 'transparent',
  boxShadow: active ? '0 1px 3px rgba(0,0,0,.16), inset 0 0 0 1px var(--border)' : 'none',
  color: active ? 'var(--accent)' : 'var(--text-secondary)',
  transition: 'background .15s, box-shadow .15s, color .15s',
});

/** The surface of the editor's header (the tool bar and the options under it). */
export const headerSurface = {
  background: 'var(--bg-nav)', backdropFilter: 'blur(14px)', position: 'relative',
};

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

/**
 * The width a one-row flex bar needs: its items at their own width (a
 * growing spacer at its minimum), the gaps and the padding. Not the
 * scroll width: a menu open from the bar must not count.
 */
function rowWidth(row) {
  const cs = getComputedStyle(row);
  const kids = [...row.children];
  let w = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + (parseFloat(cs.columnGap) || 0) * Math.max(0, kids.length - 1);
  for (const k of kids) {
    const ks = getComputedStyle(k);
    w += parseFloat(ks.flexGrow) > 0 ? parseFloat(ks.minWidth) || 0 : k.offsetWidth;
  }
  return w;
}

/**
 * The roomiest of `modes` (from the roomiest to the most compact) whose
 * layout fits on one row. `boxRef`: the bar, whose width is watched; `rowRef`:
 * its one-row content, rendered in every mode but the last, which must
 * always fit (on more rows). After every width change the roomiest mode is
 * tried again, then the next one while the row overflows, measured before the
 * screen is painted, so nothing flickers. Works whatever the length of the
 * labels in the language shown.
 */
export function useFitMode(boxRef, rowRef, modes) {
  const [fit, setFit] = useState({ mode: modes[0], width: 0 });
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => {
      setFit(f => (f.width === el.clientWidth ? f : { mode: modes[0], width: el.clientWidth }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [boxRef]); // eslint-disable-line react-hooks/exhaustive-deps
  // Measuring the layout, then choosing another one before the paint (what
  // layout effects are for). After every render on purpose, with no list:
  // the labels change (the save status, the language). It stops at the last
  // mode, which is never measured.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const row = rowRef.current;
    const i = modes.indexOf(fit.mode);
    if (!row || i >= modes.length - 1 || rowWidth(row) <= row.clientWidth + 1) return;
    setFit(f => ({ ...f, mode: modes[i + 1] }));
  });
  return fit.mode;
}

/**
 * Hides the dividers (`[data-divider]`) of a wrapping bar that end up at the
 * start or the end of a line: a divider only makes sense between two things.
 * Runs after every render (the bar's content changes with the tool).
 */
export function useLineEdges(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      for (const d of el.querySelectorAll('[data-divider]')) {
        const prev = d.previousElementSibling, next = d.nextElementSibling;
        const top = d.offsetTop;
        const alone = !prev || !next || Math.abs(prev.offsetTop + prev.offsetHeight / 2 - (top + d.offsetHeight / 2)) > 4
          || Math.abs(next.offsetTop + next.offsetHeight / 2 - (top + d.offsetHeight / 2)) > 4;
        d.style.visibility = alone ? 'hidden' : '';
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  });
}

/**
 * Fades the edges of a strip that scrolls sideways where more is hidden
 * (`ref`: the scrolling element), so a cut-off item reads as "there is more",
 * not as a stray mark. Follows its scrolling, its size and its content.
 */
export function useEdgeFade(ref) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      const mask = left || right
        ? `linear-gradient(to right, ${left ? 'transparent, #000 24px' : '#000'}, ${right ? '#000 calc(100% - 24px), transparent' : '#000'})`
        : '';
      el.style.maskImage = mask;
      el.style.webkitMaskImage = mask;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', update); };
  });
}
