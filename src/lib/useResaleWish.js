/**
 * useResaleWish — the aisle Panda wants today (lib/resale wishAisle), kept
 * current: checked again every half minute and when the page comes back into
 * view, so a shop left open past midnight in Brussels shows the new wish.
 */

import { useEffect, useState } from 'react';
import { wishAisle } from './resale';

const CHECK_MS = 30_000;

export function useResaleWish() {
  const [wish, setWish] = useState(() => wishAisle());
  useEffect(() => {
    const check = () => setWish(wishAisle());
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return wish;
}
