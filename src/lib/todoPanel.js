/**
 * todoPanel — asks the planning page to lower its to-do panel.
 * --------------------------------------------------------------------------
 * The to-do list no longer has a tab: it hangs on a cord above the planning
 * (components/TodoCord). Links that used to open the "todo" tab (`?tab=todo`,
 * a notification, the service worker) now open the planning and call
 * `requestTodoPanel()`:
 *   - if the planning is not on screen yet, the request waits: the cord reads
 *     it when it mounts (`todoPanelRequested`) and then clears it;
 *   - if it is already on screen, the cord hears TODO_PANEL_EVENT at once.
 * Nothing is stored: a request lives only until the cord reads it.
 */

export const TODO_PANEL_EVENT = 'blokly:todo-panel';

let pending = false;

/** Ask the planning's cord to lower the to-do panel. */
export function requestTodoPanel() {
  pending = true;
  window.dispatchEvent(new Event(TODO_PANEL_EVENT));
}

/** Whether a request is waiting (reading does not clear it). */
export function todoPanelRequested() {
  return pending;
}

/** Forget the waiting request, once the cord has acted on it. */
export function clearTodoPanelRequest() {
  pending = false;
}
