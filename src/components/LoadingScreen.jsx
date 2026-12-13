/**
 * LoadingScreen — shown while Firebase says whether someone is signed in.
 * --------------------------------------------------------------------------
 * The stacked logo on the cream of the default theme (aube), its three dots
 * pulsing as the progress sign. It renders before any theme or translation is
 * loaded, so its colours are fixed and it carries no text of its own beyond an
 * accessible label.
 */

import BloklyLogo from './BloklyLogo';

export default function LoadingScreen() {
  return (
    <div role="status" aria-label="Blokly Study" style={{
      position: 'fixed', inset: 0, background: '#faf8f3',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      <BloklyLogo stacked pulse height={64} color="#1a1612" />
    </div>
  );
}
