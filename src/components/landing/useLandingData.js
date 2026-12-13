/**
 * Live figures for the landing page — real numbers only, never invented.
 * --------------------------------------------------------------------------
 *   useCommunityStats() → { students, online }
 *     students: accounts on the leaderboard, counted by the server (one
 *               aggregate read instead of downloading the whole collection);
 *     online:   entries in the Realtime Database `presence` node.
 *   usePublicReviews()  → the latest reviews their authors agreed to publish
 *     (`reviews` with consent === true), newest first.
 *
 * Both read the same public data the previous landing page read; nothing is
 * written. A figure that cannot be read stays 0 and the page simply hides it.
 */

import { useEffect, useState } from 'react';
import { collection, getCountFromServer, getDocs, limit, orderBy, query, where } from '../../firebase/firestore';
import { ref as dbRef, onValue } from '../../firebase/database';
import { db, rtdb } from '../../firebase/config';

export function useCommunityStats() {
  const [students, setStudents] = useState(0);
  const [online, setOnline] = useState(0);

  useEffect(() => {
    let alive = true;
    getCountFromServer(collection(db, 'leaderboard'))
      .then(snap => { if (alive) setStudents(snap.data().count || 0); })
      .catch(() => {});
    const stop = onValue(dbRef(rtdb, 'presence'),
      snap => { if (alive) setOnline(Object.keys(snap.val() || {}).length); },
      () => {});
    return () => { alive = false; stop(); };
  }, []);

  return { students, online };
}

const MAX_REVIEWS = 6;
const millis = r => (r.createdAt?.toMillis ? r.createdAt.toMillis() : 0);

export function usePublicReviews() {
  const [reviews, setReviews] = useState([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let list = [];
      try {
        const snap = await getDocs(query(collection(db, 'reviews'),
          where('consent', '==', true), orderBy('createdAt', 'desc'), limit(MAX_REVIEWS)));
        list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      } catch {
        // Missing composite index: filter and sort on the client instead.
        try {
          const snap = await getDocs(collection(db, 'reviews'));
          list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
            .filter(r => r.consent === true)
            .sort((a, b) => millis(b) - millis(a))
            .slice(0, MAX_REVIEWS);
        } catch { /* unreadable: the section stays hidden */ }
      }
      if (alive) setReviews(list.filter(r => typeof r.comment === 'string' && r.comment.trim()));
    })();
    return () => { alive = false; };
  }, []);

  return reviews;
}
