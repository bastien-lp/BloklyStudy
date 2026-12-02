/**
 * dockEdge — orientation rules of the floating dock (components/DraggableDock).
 * --------------------------------------------------------------------------
 * The dock rests on one screen edge: 'top' | 'right' | 'bottom' | 'left'.
 * It is horizontal on the top and bottom edges, vertical on the side ones.
 * Kept apart from the component so the dock's shortcuts (AppPage) can use the
 * same rules for their hover lift.
 */

/** Whether a dock on this edge is laid out vertically. */
export const isVertical = edge => edge === 'left' || edge === 'right';

/** Hover lift for a dock button: `px` away from the edge the dock rests on. */
export function dockLift(edge, px) {
  if (edge === 'top')   return { y: px };
  if (edge === 'left')  return { x: px };
  if (edge === 'right') return { x: -px };
  return { y: -px };
}
