/**
 * useMediaQuery — whether a CSS media query matches, kept up to date.
 * --------------------------------------------------------------------------
 * For layouts that change their content (not only their look) with the
 * screen: what CSS alone can do stays in CSS. Reads `window.matchMedia`
 * through useSyncExternalStore, so a resize or a rotation re-renders the
 * component and nothing is stored in state by hand.
 *
 *   const wide = useMediaQuery('(min-width: 1000px)');
 */

import { useCallback, useSyncExternalStore } from 'react';

export function useMediaQuery(query) {
  const subscribe = useCallback(onChange => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
