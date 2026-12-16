/**
 * LandingPage — the public home page (https://bloklystudy.app/, logged out).
 * --------------------------------------------------------------------------
 * Job: say clearly what Blokly Study is, show it, and let the visitor in —
 * with an account, or straight away in guest mode (firebase/guest.js), after a
 * dialog that warns that nothing is saved.
 *
 * Visual identity (CLAUDE.md §7): the Aube theme's palette (cream paper, warm
 * brown ink, russet accent), the logo's green / yellow / red blocks as accents,
 * the red panda and the Reserve's painted valley. A display serif (Fraunces)
 * for headings and a clean sans (DM Sans) for text. Hierarchy comes from type
 * and spacing; sections change rhythm (hero, moving strip of screenshots,
 * two-column catalogue, steps, diagrams, split, accordion) instead of
 * stacking boxes. All styling lives in components/landing/landing.css under
 * `.lp`.
 *
 * Sections, in order:
 *   hero (illustration: public/landing/hero-panda-*.webp)
 *   real screenshots scrolling right to left (ScreenshotMarquee)
 *   every feature, in eight families with dropdowns (FeatureCatalog)
 *   how it works · the methods (MethodArt) · the Reserve · reviews · FAQ
 *   closing call · footer
 *
 * Search engines and AI assistants: the page uses real headings and landmarks,
 * closed dropdowns keep their text in the HTML, and the same content is served
 * as static HTML in index.html (and public/llms.txt) for crawlers that do not
 * run JavaScript — keep them in step when the copy changes.
 *
 * Toggles to <AuthPage/> for log in / sign up, or opens the form a guest asked
 * for when leaving guest mode.
 */

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight, Monitor, WifiOff, Languages, Zap, Award, Palette, House, Star, Mail, Heart,
  TriangleAlert, Plus,
} from 'lucide-react';
import AuthPage from './AuthPage';
import LanguageSwitcher from '../components/LanguageSwitcher';
import BloklyLogo, { BloklyMark } from '../components/BloklyLogo';
import ScreenshotMarquee from '../components/landing/ScreenshotMarquee';
import FeatureCatalog from '../components/landing/FeatureCatalog';
import { FEATURE_COUNT } from '../components/landing/landingContent';
import { SpacedRepetitionArt, ActiveRecallArt, PomodoroArt } from '../components/landing/MethodArt';
import { useCommunityStats, usePublicReviews } from '../components/landing/useLandingData';
import { ANONYMOUS } from '../lib/appReviews';
import { startGuestSession, takeAuthIntent } from '../firebase/guest';
import { notify } from '../lib/notify';
import { asset } from '../lib/assets';
import { legalLink } from '../legal/links';
import { useTranslation } from '../i18n';
import '../components/landing/landing.css';

/** Fraunces and DM Sans, hosted with the site (public/fonts). */
const FONTS_HREF = asset('fonts/brand.css');
const CONTACT_EMAIL = 'bloklystudy@gmail.com';
const SUPPORT_URL = 'https://ko-fi.com/bloklystudy';

const METHODS = [
  { id: 'Spaced', Art: SpacedRepetitionArt },
  { id: 'Recall', Art: ActiveRecallArt },
  { id: 'Pomodoro', Art: PomodoroArt },
];

const RESERVE_POINTS = [
  { n: 1, Icon: Zap }, { n: 2, Icon: Award }, { n: 3, Icon: Palette }, { n: 4, Icon: House },
];

const FAQ_COUNT = 8;

/** Fade-and-rise as a section scrolls into view (once; MotionConfig honours reduced motion). */
const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.6, ease: [0.22, 0.7, 0.3, 1] },
};

/** Loads the landing page's two typefaces once. */
function useLandingFonts() {
  useEffect(() => {
    if (document.querySelector(`link[href="${FONTS_HREF}"]`)) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_HREF;
    document.head.appendChild(link);
  }, []);
}

/** The logo in a line: the three blocks and the spaced wordmark, as in the app's header. */
function Brand() {
  return (
    <a href="#top" className="lp-brand" aria-label="Blokly Study">
      <BloklyMark height={22} />
      <span className="lp-brand-name" aria-hidden="true">BLOKLY</span>
    </a>
  );
}

/** The two ways in, used by the hero and the closing band. */
function CallsToAction({ onSignup, onGuest, dark = false }) {
  const { t } = useTranslation();
  return (
    <div className="lp-ctas">
      <button type="button" className="lp-btn lp-btn--primary" onClick={onSignup}>
        {t('landing.ctaSignup')}
        <ArrowRight size={18} strokeWidth={2.4} className="lp-btn-arrow" aria-hidden="true" />
      </button>
      <button type="button" className={`lp-btn ${dark ? 'lp-btn--outline-light' : 'lp-btn--outline'}`} onClick={onGuest}>
        {t('landing.ctaGuest')}
      </button>
    </div>
  );
}

/** "Try without an account": says plainly that nothing will be saved before opening the app. */
function GuestDialog({ open, onCancel, onConfirm }) {
  const { t } = useTranslation();
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="lp-dialog" aria-labelledby="lp-guest-title" onClose={onCancel}
      onClick={e => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="lp-dialog-body">
        <h2 id="lp-guest-title">{t('landing.guestDialogTitle')}</h2>
        <p>{t('landing.guestDialogText')}</p>
        <p className="lp-dialog-warn">
          <TriangleAlert size={18} strokeWidth={2.2} aria-hidden="true" />
          <span>{t('landing.guestDialogWarn')}</span>
        </p>
        <p className="lp-muted">{t('landing.guestDialogLimits')}</p>
        <div className="lp-dialog-actions">
          <button type="button" className="lp-btn lp-btn--ghost" onClick={onCancel}>{t('landing.guestDialogCancel')}</button>
          <button type="button" className="lp-btn lp-btn--primary" onClick={onConfirm} autoFocus>
            {t('landing.guestDialogConfirm')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Stars({ rating }) {
  return (
    <span className="lp-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map(s => (
        <Star key={s} size={15} strokeWidth={1.8} fill={rating >= s ? 'currentColor' : 'none'} />
      ))}
    </span>
  );
}

export default function LandingPage({ lang, onLangChange }) {
  const { t, formatNumber } = useTranslation();
  useLandingFonts();
  // A guest leaving guest mode asked for one of the forms (see firebase/guest.js).
  const [authTab, setAuthTab] = useState(() => takeAuthIntent());
  const [guestOpen, setGuestOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { students, online } = useCommunityStats();
  const { reviews, average, count: reviewCount } = usePublicReviews();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (authTab) return <AuthPage onBack={() => setAuthTab(null)} defaultTab={authTab} />;

  const openSignup = () => setAuthTab('signup');
  const openGuest = () => setGuestOpen(true);
  function enterGuestMode() {
    if (!startGuestSession({ name: t('guest.name'), lang })) {
      setGuestOpen(false);
      notify('landing.guestUnavailable', 'error');
    }
  }

  const year = new Date().getFullYear();

  return (
    <div className="lp" id="top">
      <a className="lp-skip" href="#main">{t('landing.skipToContent')}</a>

      {/* ── Navigation ── */}
      <header className={`lp-nav${scrolled ? ' lp-nav--scrolled' : ''}`}>
        <div className="lp-container lp-nav-row">
          <Brand />
          <nav className="lp-nav-links" aria-label={t('landing.footerProduct')}>
            <a href="#features">{t('landing.navFeatures')}</a>
            <a href="#method">{t('landing.navMethod')}</a>
            <a href="#faq">{t('landing.navFaq')}</a>
          </nav>
          <div className="lp-nav-actions">
            <LanguageSwitcher lang={lang} onChange={onLangChange} />
            <button type="button" className="lp-btn lp-btn--ghost lp-btn--sm" onClick={() => setAuthTab('login')}>
              {t('landing.login')}
            </button>
            <button type="button" className="lp-btn lp-btn--primary lp-btn--sm lp-hide-sm" onClick={openSignup}>
              {t('landing.signup')}
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ── Hero ── */}
        <section className="lp-hero lp-container" aria-labelledby="lp-hero-title">
          <motion.div className="lp-hero-text" {...reveal}>
            <h1 id="lp-hero-title">
              <span className="lp-kicker">{t('landing.heroKicker')}</span>
              {t('landing.heroTitle')}
            </h1>
            <p className="lp-lead">{t('landing.heroLead')}</p>
            <CallsToAction onSignup={openSignup} onGuest={openGuest} />
            <p className="lp-hint">{t('landing.guestHint')}</p>
            <ul className="lp-points">
              <li><Monitor size={16} aria-hidden="true" />{t('landing.heroPoint1')}</li>
              <li><WifiOff size={16} aria-hidden="true" />{t('landing.heroPoint2')}</li>
              <li><Languages size={16} aria-hidden="true" />{t('landing.heroPoint3')}</li>
            </ul>
            {(students > 0 || online > 0) && (
              <p className="lp-stats">
                {students > 0 && <span>{t('landing.statsStudents', { count: students })}</span>}
                {online > 0 && <span><i className="lp-live" aria-hidden="true" />{t('landing.statsOnline', { count: online })}</span>}
              </p>
            )}
          </motion.div>
          <motion.div className="lp-hero-visual" {...reveal} transition={{ ...reveal.transition, delay: 0.12 }}>
            <img
              className="lp-hero-art"
              src={asset('landing/hero-panda-1120.webp')}
              srcSet={`${asset('landing/hero-panda-560.webp')} 560w, ${asset('landing/hero-panda-1120.webp')} 1120w`}
              sizes="(max-width: 960px) min(440px, 90vw), 540px"
              width="1120" height="1013" alt={t('landing.heroArt')}
              fetchPriority="high" decoding="async"
            />
          </motion.div>
        </section>

        {/* ── The app itself: real screenshots, moving right to left ── */}
        <section className="lp-band lp-band--dark lp-shots" aria-labelledby="lp-shots-title">
          <motion.header className="lp-container lp-center-head" {...reveal}>
            <p className="lp-eyebrow">{t('landing.shotsEyebrow')}</p>
            <h2 id="lp-shots-title">{t('landing.shotsTitle')}</h2>
            <p className="lp-lead">{t('landing.shotsLead')}</p>
          </motion.header>
          <ScreenshotMarquee />
        </section>

        {/* ── Every feature, family by family ── */}
        <section id="features" className="lp-section lp-container" aria-labelledby="lp-features-title">
          <motion.header className="lp-catalog-head" {...reveal}>
            <p className="lp-eyebrow">{t('landing.featuresEyebrow')}</p>
            <h2 id="lp-features-title">{t('landing.featuresTitle')}</h2>
            <p className="lp-lead">{t('landing.featuresLead')}</p>
            <p className="lp-catalog-hint">
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              {t('landing.catalogHint', { count: FEATURE_COUNT })}
            </p>
          </motion.header>
          <FeatureCatalog />
        </section>

        {/* ── How it works ── */}
        <section id="method" className="lp-section lp-band lp-band--tint" aria-labelledby="lp-how-title">
          <div className="lp-container">
            <motion.header className="lp-center-head" {...reveal}>
              <p className="lp-eyebrow">{t('landing.howEyebrow')}</p>
              <h2 id="lp-how-title">{t('landing.howTitle')}</h2>
            </motion.header>
            <ol className="lp-steps">
              {[1, 2, 3].map(n => (
                <motion.li key={n} className="lp-step" {...reveal} transition={{ ...reveal.transition, delay: n * 0.08 }}>
                  <span className="lp-step-num" aria-hidden="true">{n}</span>
                  <h3>{t(`landing.step${n}Title`)}</h3>
                  <p>{t(`landing.step${n}Text`)}</p>
                </motion.li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── The methods behind it ── */}
        <section className="lp-section lp-container" aria-labelledby="lp-science-title">
          <motion.header className="lp-center-head" {...reveal}>
            <p className="lp-eyebrow">{t('landing.scienceEyebrow')}</p>
            <h2 id="lp-science-title">{t('landing.scienceTitle')}</h2>
          </motion.header>
          <div className="lp-methods">
            {METHODS.map(({ id, Art }, i) => (
              <motion.article key={id} className="lp-method" {...reveal} transition={{ ...reveal.transition, delay: i * 0.08 }}>
                <Art />
                <h3>{t(`landing.science${id}Title`)}</h3>
                <p>{t(`landing.science${id}Text`)}</p>
              </motion.article>
            ))}
          </div>
        </section>

        {/* ── Motivation: XP, badges, the Reserve ── */}
        <section className="lp-section lp-band lp-band--sage" aria-labelledby="lp-reserve-title">
          <div className="lp-container lp-reserve">
            <motion.div className="lp-reserve-visual" {...reveal}>
              <img className="lp-reserve-valley" src={asset('landing/reserve-valley.webp')} alt=""
                width="1000" height="315" loading="lazy" decoding="async" />
              <img className="lp-reserve-panda" src={asset('reserve/pets/pandaRoux.png')} alt={t('landing.reserveArt')}
                width="183" height="224" loading="lazy" decoding="async" />
            </motion.div>
            <motion.div {...reveal}>
              <p className="lp-eyebrow">{t('landing.reserveEyebrow')}</p>
              <h2 id="lp-reserve-title">{t('landing.reserveTitle')}</h2>
              <p className="lp-lead">{t('landing.reserveText')}</p>
              <ul className="lp-reserve-points">
                {RESERVE_POINTS.map(({ n, Icon }) => (
                  <li key={n}><span aria-hidden="true"><Icon size={18} strokeWidth={2} /></span>{t(`landing.reservePoint${n}`)}</li>
                ))}
              </ul>
            </motion.div>
          </div>
        </section>

        {/* ── Real reviews (published with consent), only when there are some ── */}
        {reviews.length > 0 && (
          <section className="lp-section lp-container" aria-labelledby="lp-reviews-title">
            <motion.header className="lp-center-head" {...reveal}>
              <h2 id="lp-reviews-title">{t('landing.reviewsTitle')}</h2>
              <p className="lp-muted lp-reviews-meta">
                <Stars rating={average} />
                <span>{t('landing.reviewsRating', { rating: formatNumber(Math.round(average * 10) / 10) })}</span>
                <span aria-hidden="true">·</span>
                <span>{t('landing.reviewsCount', { count: reviewCount })}</span>
              </p>
            </motion.header>
            <div className="lp-reviews">
              {reviews.map(r => (
                <motion.figure key={r.id} className="lp-review" {...reveal}>
                  <blockquote>{r.comment}</blockquote>
                  <figcaption>
                    <Stars rating={Number(r.rating) || 0} />
                    <span className="lp-review-name">{r.name === ANONYMOUS ? t('reviewAsk.anonymousName') : r.name}</span>
                    {r.school && <span className="lp-muted">{r.school}</span>}
                  </figcaption>
                </motion.figure>
              ))}
            </div>
          </section>
        )}

        {/* ── FAQ ── */}
        <section id="faq" className="lp-section lp-container lp-split" aria-labelledby="lp-faq-title">
          <motion.header className="lp-split-head" {...reveal}>
            <p className="lp-eyebrow">{t('landing.faqEyebrow')}</p>
            <h2 id="lp-faq-title">{t('landing.faqTitle')}</h2>
          </motion.header>
          <div className="lp-faq">
            {Array.from({ length: FAQ_COUNT }, (_, i) => i + 1).map(n => (
              <details key={n} className="lp-faq-item" name="lp-faq">
                <summary>
                  <h3>{t(`landing.faq${n}Q`)}</h3>
                  <Plus size={20} strokeWidth={2} aria-hidden="true" className="lp-faq-icon" />
                </summary>
                <p>{t(`landing.faq${n}A`)}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Closing call ── */}
        <section className="lp-band lp-band--dark lp-final" aria-labelledby="lp-final-title">
          <motion.div className="lp-container lp-final-inner" {...reveal}>
            <BloklyLogo stacked height={58} color="#F6EFE4" />
            <h2 id="lp-final-title">{t('landing.finalTitle')}</h2>
            <p>{t('landing.finalText')}</p>
            <CallsToAction onSignup={openSignup} onGuest={openGuest} dark />
          </motion.div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-grid">
          <div className="lp-footer-brand">
            <Brand />
            <p className="lp-muted">{t('landing.footerTagline')}</p>
          </div>
          <nav aria-label={t('landing.footerProduct')}>
            <h2>{t('landing.footerProduct')}</h2>
            <a href="#features">{t('landing.navFeatures')}</a>
            <a href="#method">{t('landing.navMethod')}</a>
            <a href="#faq">{t('landing.navFaq')}</a>
          </nav>
          <nav aria-label={t('landing.footerHelp')}>
            <h2>{t('landing.footerHelp')}</h2>
            <a href={`mailto:${CONTACT_EMAIL}`}><Mail size={15} aria-hidden="true" />{t('landing.footerContact')}</a>
            <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer"><Heart size={15} aria-hidden="true" />{t('landing.footerSupport')}</a>
          </nav>
          <div className="lp-footer-lang">
            <LanguageSwitcher lang={lang} onChange={onLangChange} />
          </div>
        </div>
        <div className="lp-container lp-copyright">
          <p>{t('landing.footerCopyright', { year })}</p>
          <a {...legalLink('privacy', lang)}>{t('legal.privacy')}</a>
          <a {...legalLink('notice', lang)}>{t('legal.notice')}</a>
        </div>
      </footer>

      <GuestDialog open={guestOpen} onCancel={() => setGuestOpen(false)} onConfirm={enterGuestMode} />
    </div>
  );
}
