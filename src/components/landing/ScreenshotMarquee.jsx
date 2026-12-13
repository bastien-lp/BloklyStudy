/**
 * ScreenshotMarquee — real screenshots of the app, scrolling right to left.
 * --------------------------------------------------------------------------
 * The shots are genuine 1440×900 captures of Blokly Study in the Aube theme,
 * taken in guest mode with demo data (public/landing/shots/{id}.webp). To
 * refresh one, capture the same page at the same size and overwrite the file.
 *
 * How the loop works: the strip is rendered twice side by side and the track
 * slides by exactly one strip (-50%) in a CSS animation, so the end joins the
 * start without a jump. The second copy is aria-hidden: assistive technology
 * and search engines read each screenshot once.
 *
 * Moving content needs a way to stop it (WCAG 2.2.2): the strip pauses while
 * hovered and has a pause / play button. With reduced motion it does not move
 * at all and becomes a row the visitor scrolls by hand.
 *
 * Styles: `.lp-marquee*` in components/landing/landing.css.
 */

import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { SHOT_IDS, keyPart } from './landingContent';
import { asset } from '../../lib/assets';
import { useTranslation } from '../../i18n';

/** Caption and alt text of a screenshot. */
const captionKey = id => `landing.shot${keyPart(id)}`;

/** One full strip of screenshots; the copy used for the seamless loop is hidden from assistive tech. */
function ShotStrip({ copy = false }) {
  const { t } = useTranslation();
  return (
    <ul className="lp-marquee-strip" aria-hidden={copy || undefined}>
      {SHOT_IDS.map(id => (
        <li key={id} className="lp-shot">
          <img
            src={asset(`landing/shots/${id}.webp`)}
            alt={copy ? '' : t(captionKey(id))}
            width="1440" height="900" loading="lazy" decoding="async"
          />
          <span className="lp-shot-caption">{t(captionKey(id))}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ScreenshotMarquee() {
  const { t } = useTranslation();
  const [paused, setPaused] = useState(false);
  const toggleLabel = paused ? t('landing.shotsPlay') : t('landing.shotsPause');

  return (
    <div className={`lp-marquee${paused ? ' is-paused' : ''}`}>
      <div className="lp-marquee-viewport">
        <div className="lp-marquee-track">
          <ShotStrip />
          <ShotStrip copy />
        </div>
      </div>
      <button type="button" className="lp-marquee-toggle" onClick={() => setPaused(p => !p)}>
        {paused
          ? <Play size={16} strokeWidth={2.2} aria-hidden="true" />
          : <Pause size={16} strokeWidth={2.2} aria-hidden="true" />}
        <span>{toggleLabel}</span>
      </button>
    </div>
  );
}
