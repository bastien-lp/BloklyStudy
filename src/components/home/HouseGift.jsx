/**
 * HouseGift — a wrapped present waiting in front of the house.
 * --------------------------------------------------------------------------
 * Left by an administrator (lib/houseGifts), or for everyone for a few days
 * (lib/seasonGifts: a season gift brings its own texts). It sits over the
 * scene, shivers, and says who it is for; a tap unwraps it: the lid flies,
 * the coins jump out and are paid to the account. Several gifts are opened
 * one after the other.
 *
 * Props: { user, gifts (lib/houseGifts readGifts, season gifts first) }
 */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslation } from '../../i18n';
import { reportSaveError } from '../../lib/notify';
import { openHouseGift } from '../../lib/houseGifts';
import { openSeasonGift } from '../../lib/seasonGifts';
import { CoinIcon } from '../GardenScene';
import GiftBox from '../GiftBox';
import styles from './HouseGift.module.css';

/** How long an opened box stays, for its coins to be seen. */
const SHOWN_MS = 3600;

export default function HouseGift({ user, gifts }) {
  const { t, formatNumber, formatDate } = useTranslation();
  const [opened, setOpened] = useState(null); // the gift just opened, kept on screen for a moment
  const [busy, setBusy] = useState(false);
  // Set at once, before any re-render: a double tap must not open the box twice.
  const opening = useRef(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const gift = opened || gifts[0];

  async function unwrap() {
    if (opening.current || opened || !gift) return;
    opening.current = true;
    setBusy(true);
    try {
      const coins = await (gift.season ? openSeasonGift(user.uid, gift.id) : openHouseGift(user.uid, gift.id));
      if (coins > 0) {
        setOpened({ ...gift, coins });
        timer.current = setTimeout(() => setOpened(null), SHOWN_MS);
      }
    } catch (e) { reportSaveError(e, 'House gift'); }
    opening.current = false;
    setBusy(false);
  }

  // A season gift brings its own words; the last day it waits is given to its
  // text, kept on one line (no break between the day and the month).
  const text = gift && (gift.note || (opened
    ? t(gift.enjoyKey || 'houseGift.enjoy')
    : t(gift.textKey || 'houseGift.text', gift.lastDay ? { date: formatDate(gift.lastDay, { day: 'numeric', month: 'long' }).replace(/ /g, '\u00A0') } : undefined)));

  return (
    <AnimatePresence>
      {gift && (
        <motion.div key={gift.id} className={styles.spot}
          initial={{ y: -220, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, scale: .8 }}
          transition={{ type: 'spring', stiffness: 170, damping: 15, delay: opened ? 0 : .5 }}>
          <div className={styles.bubble} role="status">
            {opened
              ? <span className={styles.coins}>+{formatNumber(opened.coins)} <CoinIcon size={20} /></span>
              : <strong>{t(gift.titleKey || 'houseGift.title')}</strong>}
            <span>{text}</span>
          </div>
          <button type="button" className={styles.box} onClick={unwrap} disabled={busy || !!opened}
            aria-label={t('houseGift.open')}>
            <GiftBox size={92} open={!!opened} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
