/**
 * Live figures for the landing page — real numbers only, never invented.
 * --------------------------------------------------------------------------
 *   useCommunityStats() → { students, online }
 *     students: accounts on the leaderboard, counted by the server (one
 *               aggregate read instead of downloading the whole collection);
 *     online:   who is here right now (lib/onlineNow).
 *   usePublicReviews()  → { reviews, average, count }: the reviews their
 *     authors agreed to publish (`reviews` with consent === true). The app asks
 *     for one every two weeks, so only the latest of each account counts, among
 *     the last MAX_READ; the newest ones with a few words are shown.
 *
 * Both read the same public data the previous landing page read; nothing is
 * written. A figure that cannot be read stays 0 and the page simply hides it.
 */

import { useEffect, useState } from 'react';
import { collection, getCountFromServer, getDocs, limit, orderBy, query, where } from '../../firebase/firestore';
import { db } from '../../firebase/config';
import { useOnlineCount } from '../../lib/onlineNow';

export function useCommunityStats() {
  const [students, setStudents] = useState(0);
  const online = useOnlineCount();

  useEffect(() => {
    let alive = true;
    getCountFromServer(collection(db, 'leaderboard'))
      .then(snap => { if (alive) setStudents(snap.data().count || 0); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  return { students, online };
}

const MAX_READ = 30;
const MAX_REVIEWS = 6;
const NONE = { reviews: [], average: 0, count: 0 };
const millis = r => (r.createdAt?.toMillis ? r.createdAt.toMillis() : 0);

/** What to show of a list sorted newest first. */
function summarize(list) {
  const seen = new Set();
  const latest = list.filter(r => {
    if (!(Number(r.rating) > 0) || (r.uid && seen.has(r.uid))) return false;
    if (r.uid) seen.add(r.uid);
    return true;
  });
  return {
    reviews: latest.filter(r => typeof r.comment === 'string' && r.comment.trim()).slice(0, MAX_REVIEWS),
    average: latest.length ? latest.reduce((sum, r) => sum + Number(r.rating), 0) / latest.length : 0,
    count: latest.length,
  };
}

export function usePublicReviews() {
  const [summary, setSummary] = useState(NONE);

  useEffect(() => {
    let alive = true;
    (async () => {
      let list = [];
      try {
        const snap = await getDocs(query(collection(db, 'reviews'),
          where('consent', '==', true), orderBy('createdAt', 'desc'), limit(MAX_READ)));
        list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      } catch {
        // Missing composite index: filter and sort on the client instead.
        try {
          const snap = await getDocs(collection(db, 'reviews'));
          list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.consent === true)
            .sort((a, b) => millis(b) - millis(a))
            .slice(0, MAX_READ);
        } catch { /* unreadable: the section stays hidden */ }
      }
      if (alive) setSummary(summarize(list));
    })();
    return () => { alive = false; };
  }, []);

  return summary;
}
