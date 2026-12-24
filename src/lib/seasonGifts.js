/**
 * seasonGifts — presents left in front of every house for a few days.
 * --------------------------------------------------------------------------
 * Written here, not sent: every account, guests included, finds the gift in
 * front of its house (components/home/HouseGift, beside the presents an
 * administrator sends one account, lib/houseGifts) from midnight on `from`
 * to midnight after `until`. Those are the student's own days (their device's
 * clock), like the shop's limited-time collections (lib/seasons). Opening it
 * pays `coins`, once.
 *
 * STORAGE (additive), in `users/{uid}/data/reserve`:
 *   seasonGifts { [id]: at }   when that gift was opened; written with the
 *                              coins by one transaction, so two taps or two
 *                              devices never pay it twice
 * A gift's id is never reused: another occasion gets a new id.
 * The texts are `houseGift.<texts>Title / Text / Enjoy` in the i18n file;
 * Text receives the last day as {date}.
 */

import { useEffect, useState } from 'react';
import { doc, increment, runTransaction } from '../firebase/firestore';
import { db } from '../firebase/config';

export const SEASON_GIFTS = [
  { id: 'christmas2026', coins: 2500, from: '2026-12-25', until: '2026-12-31', texts: 'christmas' },
];

/** "YYYY-MM-DD" → local midnight of that day, `plus` days later. */
function dayOf(date, plus = 0) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + plus);
}

const isOpen = (gift, now) => now >= dayOf(gift.from) && now < dayOf(gift.until, 1);

/**
 * The season gifts this reserve has not opened yet, open at `now`, shaped
 * like lib/houseGifts readGifts entries (plus their texts and last day).
 */
export function waitingSeasonGifts(reserve = {}, now = new Date()) {
  const opened = reserve?.seasonGifts || {};
  return SEASON_GIFTS.filter(g => isOpen(g, now) && !opened[g.id]).map(g => ({
    id: g.id, coins: g.coins, note: '', at: 0, season: true, lastDay: dayOf(g.until),
    titleKey: `houseGift.${g.texts}Title`, textKey: `houseGift.${g.texts}Text`, enjoyKey: `houseGift.${g.texts}Enjoy`,
  }));
}

/** Opens one of the season gifts. @returns {Promise<number>} the coins paid (0: already opened, or closed) */
export function openSeasonGift(uid, giftId, now = new Date()) {
  const gift = SEASON_GIFTS.find(g => g.id === giftId);
  if (!gift || !isOpen(gift, now)) return Promise.resolve(0);
  const ref = doc(db, 'users', uid, 'data', 'reserve');
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (snap.exists() && snap.data().seasonGifts?.[giftId]) return 0;
    tx.set(ref, { coins: increment(gift.coins), seasonGifts: { [giftId]: Date.now() } }, { merge: true });
    return gift.coins;
  });
}

/** The next moment a season gift opens or closes after `now`, or null. */
function nextChange(now) {
  const times = SEASON_GIFTS.flatMap(g => [dayOf(g.from), dayOf(g.until, 1)]).filter(d => d > now);
  return times.length ? Math.min(...times) : null;
}

/** Longest delay setTimeout accepts. */
const MAX_DELAY = 2 ** 31 - 1;

/**
 * The time the gifts are judged at: the page's opening, then again at each
 * midnight a gift opens or closes and whenever the tab comes back, so a page
 * left open overnight shows the gift without a reload.
 */
export function useSeasonGiftClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const arm = () => {
      clearTimeout(timer);
      const next = nextChange(new Date());
      if (next) timer = setTimeout(() => { setNow(new Date()); arm(); }, Math.min(next - Date.now() + 500, MAX_DELAY));
    };
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(new Date());
      arm();
    };
    arm();
    document.addEventListener('visibilitychange', onShow);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); };
  }, []);
  return now;
}
