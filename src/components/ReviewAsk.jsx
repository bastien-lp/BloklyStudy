/**
 * ReviewAsk — "what do you think of Blokly?", a big window at the opening.
 * --------------------------------------------------------------------------
 * Five stars, a few words, the account's name or "anonymous", and a very small
 * cross to be left alone. When it is due and where a review goes: lib/appReviews.
 *
 * It never gets in the way: it waits for the rewards (`ready`) and for any
 * other window or badge won to be closed, and gives up until the next visit if the student
 * is already typing, focusing or still busy GIVE_UP_MS after the opening.
 * Showing it is what counts as asking.
 *
 * Mounted once by AppPage, for signed-in accounts only.
 *
 * Props: { user, main (the account's main document, null until loaded), ready,
 *   onContact() (to the About page's contact form) }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Star, X } from 'lucide-react';
import { runningTimer } from '../focus/focusSession';
import { getMembership } from '../focus/groupFocus';
import { useTranslation } from '../i18n';
import { asset } from '../lib/assets';
import { REVIEW_MAX, isReviewDue, markReviewAsked, sendReview } from '../lib/appReviews';
import { reportSaveError } from '../lib/notify';
import styles from './ReviewAsk.module.css';

/** Lets the page settle, then looks for a free moment this often. */
const FIRST_LOOK_MS = 1500;
const LOOK_EVERY_MS = 1000;
const GIVE_UP_MS = 2 * 60_000;
const STARS = [1, 2, 3, 4, 5];
/** Up to this many stars, the thanks come with a way to say more. */
const UNHAPPY = 3;

/** Whether the student is in the middle of something. */
function isBusy() {
  const active = document.activeElement;
  return document.visibilityState === 'hidden'
    || !!document.querySelector('[aria-modal="true"], [data-celebration]')
    || !!(active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)))
    || !!runningTimer() || !!getMembership();
}

export default function ReviewAsk({ user, main, ready, onContact }) {
  const { t } = useTranslation();
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [pointed, setPointed] = useState(0); // the star under the pointer
  const [comment, setComment] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [state, setState] = useState('writing'); // writing | sending | sent
  const cardRef = useRef(null);
  const sentRef = useRef(false); // a double tap is one review
  const name = String(main?.profile?.pseudo || user.displayName || '').trim().slice(0, 40);

  const due = ready && !open && isReviewDue(user, main);
  useEffect(() => {
    if (!due) return undefined;
    const since = performance.now();
    let id = setTimeout(function look() {
      if (performance.now() - since > GIVE_UP_MS) return;
      if (isBusy()) { id = setTimeout(look, LOOK_EVERY_MS); return; }
      setOpen(true);
      markReviewAsked(user.uid).catch(e => reportSaveError(e, 'Review — asked'));
    }, FIRST_LOOK_MS);
    return () => clearTimeout(id);
  }, [due, user.uid]);

  useEffect(() => {
    if (!open) return undefined;
    cardRef.current?.focus({ preventScroll: true });
    const onKey = e => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function send(e) {
    e.preventDefault();
    if (!rating || sentRef.current) return;
    sentRef.current = true;
    setState('sending');
    try {
      await sendReview({ uid: user.uid, name, anonymous, rating, comment });
      setState('sent');
    } catch (err) {
      reportSaveError(err, 'Review — send');
      sentRef.current = false;
      setState('writing');
    }
  }

  const shownStars = pointed || rating;
  const signature = anonymous || !name ? t('reviewAsk.anonymousName') : name;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div ref={cardRef} tabIndex={-1} className={styles.card} role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}
            initial={{ y: 26, scale: .96 }} animate={{ y: 0, scale: 1 }} exit={{ y: 14, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 27 }}>
            <button type="button" className={styles.close} onClick={() => setOpen(false)} aria-label={t('reviewAsk.ignore')}>
              <X size={12} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <img src={asset('reserve/pets/pandaRoux.png')} alt="" className={styles.panda} />

            {state === 'sent' ? (
              <div className={styles.thanks} role="status">
                <h2 id={`${ids}-title`}>{t('reviewAsk.thanksTitle')}</h2>
                <p>{t(rating > UNHAPPY ? 'reviewAsk.thanksText' : 'reviewAsk.thanksUnhappy')}</p>
                {rating <= UNHAPPY && (
                  <button type="button" className={styles.quiet} onClick={() => { setOpen(false); onContact(); }}>
                    {t('reviewAsk.writeUs')}
                  </button>
                )}
                <button type="button" className={styles.send} onClick={() => setOpen(false)}>{t('common.close')}</button>
              </div>
            ) : (
              <form onSubmit={send}>
                <h2 id={`${ids}-title`}>{t('reviewAsk.title')}</h2>
                <p className={styles.intro}>{t('reviewAsk.intro')}</p>

                <fieldset className={styles.stars} onPointerLeave={() => setPointed(0)}>
                  <legend className={styles.sr}>{t('reviewAsk.rate')}</legend>
                  {STARS.map(n => (
                    <label key={n} onPointerEnter={e => e.pointerType === 'mouse' && setPointed(n)} data-on={n <= shownStars || undefined}>
                      <input type="radio" name={`${ids}-rating`} value={n} checked={rating === n} onChange={() => setRating(n)}
                        aria-label={t('reviewAsk.star', { count: n })} />
                      <Star aria-hidden="true" strokeWidth={1.5} />
                    </label>
                  ))}
                </fieldset>
                <p className={styles.word} aria-hidden="true">{shownStars ? t(`reviewAsk.word${shownStars}`) : t('reviewAsk.word0')}</p>

                <label className={styles.field}>
                  <span>{t('reviewAsk.comment')}</span>
                  <textarea rows={4} maxLength={REVIEW_MAX} value={comment} onChange={e => setComment(e.target.value)}
                    placeholder={t('reviewAsk.placeholder')} />
                </label>

                {name && (
                  <label className={styles.anonymous}>
                    <input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} />
                    {t('reviewAsk.anonymous')}
                  </label>
                )}
                <p className={styles.where}>{t('reviewAsk.where', { name: signature })}</p>

                <button type="submit" className={styles.send} disabled={!rating || state === 'sending'}>
                  {t(rating ? 'reviewAsk.send' : 'reviewAsk.pickFirst')}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
