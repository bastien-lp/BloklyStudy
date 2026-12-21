/**
 * useSeason — the collection on sale right now, kept up to date.
 * --------------------------------------------------------------------------
 * Returns { season, left } (lib/seasons), or null when none is on sale. An app
 * left open over midnight sees the collection open, count down and close by
 * itself: the hook looks again at each midnight, and when the tab comes back
 * to the front (a sleeping computer fires no timer).
 */

import { useEffect, useState } from 'react';
import { daysLeft, openSeason } from './seasons';

const look = () => {
  const season = openSeason();
  return season ? { season, left: daysLeft(season) } : null;
};
const same = (a, b) => a?.season === b?.season && a?.left === b?.left;

export function useSeason() {
  const [state, setState] = useState(look);
  useEffect(() => {
    let timer;
    const refresh = () => {
      setState(prev => { const next = look(); return same(prev, next) ? prev : next; });
      clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refresh, midnight - now + 1000);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return state;
}
