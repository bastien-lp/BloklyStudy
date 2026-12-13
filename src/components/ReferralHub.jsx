/**
 * ReferralHub — everything the referral shows, mounted once in AppPage.
 * --------------------------------------------------------------------------
 * The rules and the storage are in lib/referral.js; this file is what a
 * student sees:
 *   - <InviteSheet>  : the link, copy in one tap, the phone's share sheet,
 *                      "X friends invited · Y validated". Opened from anywhere
 *                      with openInviteSheet() (top bar, profile, reminders);
 *   - <PendingStrip> : for a friend who was invited, the two steps left
 *                      (confirm the e-mail address, focus 5 minutes);
 *   - <MomentCard>   : the reminder after a good session or a new level (at
 *                      most once a day), and the coins arriving — for the
 *                      friend when validated, for the referrer when collected.
 *
 * What it runs, for a real account only (a guest never sees any of it):
 *   on arrival  — record a sign-up made through a link, see where my own
 *                 invitation stands (validate it if it can be), and collect
 *                 the rewards of friends validated since my last visit;
 *   after every banked focus session — validate my invitation if pending;
 *   when the tab comes back — collect again (at most every 5 minutes), and
 *                 re-check a pending invitation waiting for the e-mail link.
 *
 * Props: { user, pseudo }
 */

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Gift, Copy, Check, Share2, X, CircleCheck, Circle } from 'lucide-react';
import { useTranslation } from '../i18n';
import { Button } from './ui';
import { RADIUS, PAGE_MAX_W } from './ui/scale';
import { CoinIcon } from './GardenScene';
import { notify } from '../lib/notify';
import { inviteLink } from '../lib/referralLink';
import {
  REFERRAL_COINS, QUALIFY_MINUTES, ensureMyCode, loadReferralStats, registerReferral, myReferralState,
  qualifyReferral, claimReferralRewards, usesPassword, resendVerificationEmail, refreshEmailVerified,
  takeDailyInviteNudge, onInviteSheetRequest, onFocusBanked, onLevelUp,
} from '../lib/referral';

/** Collect the rewards again when the tab comes back, at most this often. */
const CLAIM_EVERY_MS = 5 * 60_000;
/** A session at least this long is "a good session" (the invite reminder). */
const NUDGE_MIN_SESSION = 20;
/** How long the reminder and the coins stay on screen. */
const MOMENT_MS = 9000;
/** Where the cards float: under the top bar and the tab bar. */
const CARD_TOP = 'calc(56px + 52px)';

/** Validates my invitation if it can be, then reads where it stands. */
async function runValidation(user) {
  const coins = await qualifyReferral(user);
  const state = await myReferralState(user).catch(() => null);
  return { coins, state };
}

export default function ReferralHub({ user, pseudo }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [mine, setMine] = useState(null);           // myReferralState(), once read
  const [stripHidden, setStripHidden] = useState(false);
  const [moment, setMoment] = useState(null);       // { kind: 'nudge', reason } | { kind: 'reward', coins, count?, names?, welcome? }
  const mineRef = useRef(null);
  useEffect(() => { mineRef.current = mine; });

  useEffect(() => {
    if (!user || user.isGuest) return undefined;
    let alive = true;
    let lastClaim = 0;

    async function validate() {
      const { coins, state } = await runValidation(user);
      if (!alive) return;
      if (state) setMine(state);
      if (coins > 0) setMoment({ kind: 'reward', coins, welcome: true });
    }
    async function collect() {
      lastClaim = Date.now();
      const got = await claimReferralRewards(user);
      if (alive && got) setMoment({ kind: 'reward', coins: got.coins, count: got.count, names: got.names });
    }
    function nudge(reason) {
      if (takeDailyInviteNudge()) setMoment(current => current ?? { kind: 'nudge', reason });
    }

    // Arrival.
    (async () => {
      await registerReferral(user);
      const state = await myReferralState(user).catch(() => null);
      if (!alive) return;
      if (state) setMine(state);
      if (state?.state === 'pending') await validate();
      await collect();
    })();

    const offBanked = onFocusBanked(mins => {
      if (mineRef.current?.state === 'pending') validate();
      if (mins >= NUDGE_MIN_SESSION) nudge('focus');
    });
    const offLevel = onLevelUp(() => nudge('level'));
    const offOpen = onInviteSheetRequest(() => setSheetOpen(true));

    function onBack() {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastClaim > CLAIM_EVERY_MS) collect();
      // Back from the confirmation e-mail, perhaps.
      const m = mineRef.current;
      if (m?.state === 'pending' && !m.emailOk) validate();
    }
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);

    return () => {
      alive = false;
      offBanked(); offLevel(); offOpen();
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
    };
  }, [user]);

  // The cards leave by themselves.
  useEffect(() => {
    if (!moment) return undefined;
    const id = setTimeout(() => setMoment(null), MOMENT_MS);
    return () => clearTimeout(id);
  }, [moment]);

  /** "I've confirmed": ask the server, then validate if everything is there. */
  async function checkEmail() {
    if (!(await refreshEmailVerified())) {
      notify('referral.notYet', 'info');
      return;
    }
    const { coins, state } = await runValidation(user);
    if (state) setMine(state);
    if (coins > 0) setMoment({ kind: 'reward', coins, welcome: true });
  }

  if (!user || user.isGuest) return null;

  return (
    <>
      {mine?.state === 'pending' && !stripHidden && (
        <PendingStrip user={user} mine={mine} onCheck={checkEmail} onHide={() => setStripHidden(true)} />
      )}

      <AnimatePresence>
        {moment && (
          <MomentCard key={moment.kind} moment={moment}
            onInvite={() => { setMoment(null); setSheetOpen(true); }}
            onClose={() => setMoment(null)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sheetOpen && <InviteSheet user={user} pseudo={pseudo} onClose={() => setSheetOpen(false)} />}
      </AnimatePresence>
    </>
  );
}

/* ── The invitation sheet ────────────────────────────────────────────────── */

function InviteSheet({ user, pseudo, onClose }) {
  const { t, formatNumber } = useTranslation();
  const [code, setCode] = useState(null);
  const [stats, setStats] = useState(null);
  const [status, setStatus] = useState('loading');   // loading | ready | error
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const linkRef = useRef(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    let alive = true;
    Promise.all([ensureMyCode(user, pseudo), loadReferralStats(user).catch(() => null)])
      .then(([myCode, myStats]) => {
        if (!alive) return;
        setCode(myCode); setStats(myStats); setStatus(myCode ? 'ready' : 'error');
      })
      .catch(e => {
        console.warn('[referral] invitation link unavailable', e);
        if (alive) setStatus('error');
      });
    return () => { alive = false; };
  }, [user, pseudo, attempt]);

  // Escape closes, as the other dialogs do.
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const link = code ? inviteLink(code) : '';

  async function copy() {
    try {
      // A browser that asks for permission can leave this waiting: give up after a moment.
      await Promise.race([
        navigator.clipboard.writeText(link),
        new Promise((_, fail) => setTimeout(() => fail(new Error('clipboard timeout')), 1500)),
      ]);
    } catch {
      // Older browsers: select the text and use the legacy copy command.
      linkRef.current?.select();
      try { document.execCommand('copy'); } catch { /* the text stays selected */ }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function share() {
    navigator.share({ title: 'Blokly Study', text: t('referral.shareText', { coins: REFERRAL_COINS }), url: link })
      .catch(() => { /* closed by the student */ });
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(10px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="invite-title"
        initial={{ y: 18, scale: .97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        style={{ width: 420, maxWidth: '100%', background: 'var(--bg-modal)', borderRadius: RADIUS.xl,
          boxShadow: '0 24px 60px -20px rgba(0,0,0,.6)', padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: 16 }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
            <Gift size={19} strokeWidth={2.2} />
          </span>
          <h2 id="invite-title" style={{ margin: 0, flex: 1, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {t('referral.title')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('referral.close')}
            style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* The reward, then how to get it. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <CoinIcon size={30} />
          <span style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
            {t('referral.eachCoins', { coins: formatNumber(REFERRAL_COINS) })}
          </span>
        </div>
        <p style={{ margin: 0, marginTop: -8, fontSize: '.8rem', lineHeight: 1.55, color: 'var(--text-secondary)' }}>
          {t('referral.lead', { minutes: QUALIFY_MINUTES, coins: formatNumber(REFERRAL_COINS) })}
        </p>

        {status === 'loading' && (
          <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', padding: '10px 0' }}>{t('referral.loading')}</div>
        )}

        {status === 'error' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
            <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>{t('referral.unavailable')}</div>
            <Button size="sm" onClick={() => { setStatus('loading'); setAttempt(a => a + 1); }}>{t('referral.retry')}</Button>
          </div>
        )}

        {status === 'ready' && (
          <>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: '.68rem', fontWeight: 700, color: 'var(--text-muted)' }}>{t('referral.yourLink')}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 5, paddingLeft: 12,
                borderRadius: RADIUS.pill, background: 'var(--bg-card-hover)' }}>
                <input ref={linkRef} readOnly value={link} onFocus={e => e.target.select()}
                  style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', outline: 'none',
                    color: 'var(--text-primary)', fontSize: '.8rem', fontFamily: 'inherit', fontWeight: 600 }} />
                <Button size="sm" variant="primary" icon={copied ? Check : Copy} onClick={copy}>
                  {copied ? t('referral.copied') : t('referral.copy')}
                </Button>
              </span>
            </label>

            {canShare && (
              <Button full icon={Share2} onClick={share}>{t('referral.share')}</Button>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: '.72rem', color: 'var(--text-muted)' }}>
              <span>{t('referral.yourCode', { code })}</span>
              {stats && (
                <span>
                  <strong style={{ color: 'var(--text-primary)' }}>{t('referral.invited', { count: stats.invited })}</strong>
                  {stats.invited > 0 && ` · ${t('referral.qualified', { count: stats.qualified })}`}
                </span>
              )}
            </div>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}

/* ── The invited friend's two steps ──────────────────────────────────────── */

function PendingStrip({ user, mine, onCheck, onHide }) {
  const { t, lang, formatNumber } = useTranslation();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const emailStep = usesPassword(user);

  async function resend() {
    setSending(true);
    try {
      await resendVerificationEmail(lang);
      setSent(true);
      notify('referral.resent', 'success');
    } catch {
      notify('referral.resendFailed', 'error');
    }
    setSending(false);
  }

  const steps = [
    ...(emailStep ? [{ id: 'email', done: mine.emailOk, label: t('referral.stepEmail') }] : []),
    { id: 'focus', done: mine.focusOk, label: t('referral.stepFocus', { minutes: QUALIFY_MINUTES }) },
  ];

  return (
    <div role="status" style={{ background: 'var(--accent-subtle)', borderBottom: '1px solid var(--border)',
      padding: '12px clamp(12px, 3vw, 22px)', color: 'var(--text-primary)' }}>
      {/* Lined up with the pages below. */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, maxWidth: PAGE_MAX_W, margin: '0 auto' }}>
        <CoinIcon size={20} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <p style={{ margin: 0, fontSize: '.78rem', lineHeight: 1.5 }}>
            <strong style={{ fontWeight: 800 }}>
              {mine.referrerName ? t('referral.pendingByName', { name: mine.referrerName }) : t('referral.pendingAnon')}
            </strong>
            <span style={{ color: 'var(--text-secondary)' }}> · {t('referral.pendingText', { coins: formatNumber(REFERRAL_COINS) })}</span>
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: '6px 16px' }}>
            {steps.map(s => (
              <li key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.76rem',
                color: s.done ? 'var(--text-muted)' : 'var(--text-primary)', fontWeight: s.done ? 500 : 700,
                textDecoration: s.done ? 'line-through' : 'none' }}>
                {s.done
                  ? <CircleCheck size={15} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
                  : <Circle size={15} strokeWidth={2.2} aria-hidden="true" style={{ opacity: .55 }} />}
                {s.label}
              </li>
            ))}
          </ul>
          {emailStep && !mine.emailOk && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Button size="sm" variant="primary" onClick={onCheck}>{t('referral.checkEmail')}</Button>
              <Button size="sm" variant="ghost" onClick={resend} disabled={sending || sent}>{t('referral.resend')}</Button>
            </div>
          )}
        </div>
        <button type="button" onClick={onHide} aria-label={t('referral.hide')}
          style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 2 }}>
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

/* ── The reminder, and the coins arriving ────────────────────────────────── */

/** A few coins rising from the big one: brief, then gone. */
const SPARKS = [
  { x: -46, y: -34, d: 0 }, { x: 40, y: -40, d: .08 }, { x: -22, y: -56, d: .16 }, { x: 26, y: -62, d: .22 },
];

function MomentCard({ moment, onInvite, onClose }) {
  const { t, formatNumber } = useTranslation();
  const reward = moment.kind === 'reward';

  let text;
  if (!reward) text = t(moment.reason === 'level' ? 'referral.nudgeLevel' : 'referral.nudgeFocus', { coins: formatNumber(REFERRAL_COINS) });
  else if (moment.welcome) text = t('referral.rewardWelcome');
  else if (moment.count === 1 && moment.names?.[0]) text = t('referral.rewardByName', { name: moment.names[0] });
  else text = t('referral.rewardCount', { count: moment.count || 1 });

  return (
    <motion.aside role="status" aria-live="polite"
      initial={{ opacity: 0, y: -16, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }}
      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
      style={{ position: 'fixed', top: CARD_TOP, left: 12, right: 12, margin: '0 auto', maxWidth: 400, zIndex: 950,
        display: 'flex', alignItems: 'center', gap: 14, padding: '14px 14px 14px 16px', borderRadius: RADIUS.lg,
        background: 'var(--bg-modal)', boxShadow: '0 18px 44px -16px rgba(0,0,0,.55)' }}>

      <span aria-hidden="true" style={{ position: 'relative', width: 44, height: 44, flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {reward ? (
          <>
            {SPARKS.map((s, i) => (
              <motion.span key={i} style={{ position: 'absolute' }}
                initial={{ opacity: 0, x: 0, y: 0, scale: .6 }}
                animate={{ opacity: [0, 1, 0], x: s.x * .5, y: s.y * .6, scale: 1 }}
                transition={{ duration: 1.1, delay: .25 + s.d, ease: 'easeOut' }}>
                <CoinIcon size={13} />
              </motion.span>
            ))}
            <motion.span initial={{ scale: .3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 14 }}>
              <CoinIcon size={40} />
            </motion.span>
          </>
        ) : (
          <span style={{ width: 40, height: 40, borderRadius: '50%', display: 'flex', alignItems: 'center',
            justifyContent: 'center', background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
            <Gift size={19} strokeWidth={2.2} />
          </span>
        )}
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        {reward && (
          <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
            {t('referral.rewardTitle', { coins: formatNumber(moment.coins) })}
          </div>
        )}
        <div style={{ fontSize: '.78rem', lineHeight: 1.45, color: reward ? 'var(--text-secondary)' : 'var(--text-primary)',
          fontWeight: reward ? 500 : 600 }}>
          {text}
        </div>
        {!reward && (
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <Button size="sm" variant="primary" icon={Gift} onClick={onInvite}>{t('referral.inviteShort')}</Button>
            <Button size="sm" variant="ghost" onClick={onClose}>{t('referral.later')}</Button>
          </div>
        )}
      </div>

      <button type="button" onClick={onClose} aria-label={t('referral.close')}
        style={{ alignSelf: 'flex-start', border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 2 }}>
        <X size={16} />
      </button>
    </motion.aside>
  );
}
