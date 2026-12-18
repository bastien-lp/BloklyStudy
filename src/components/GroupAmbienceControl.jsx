/**
 * GroupAmbienceControl — picks my ambient sound during a shared session.
 * --------------------------------------------------------------------------
 * The same sounds as the solo timer (lib/ambience.js), in two pieces so each
 * view can place them where they fit (a group, a private conversation or an
 * open session all use GroupSessionPanel, which uses these):
 *   - <AmbienceToggle>: a small button that shows and hides the picker; it
 *     shows the sound chosen, with a moving equaliser while it plays;
 *   - <AmbiencePanel> : the sounds as tiles, the volume (with a mute button)
 *     and what happens next — playing now, starting with the session, or
 *     waiting for the host to resume.
 * The choice is mine only (focus/groupAmbience.js): the other participants do
 * not hear it. GroupSessionEngine plays it while the session runs (work and
 * break phases, not in the lobby, not paused).
 *
 * `live` tells the views' state to both pieces: 'playing' | 'waiting' | 'paused'.
 */

import { useRef } from 'react';
import { motion } from 'motion/react';
import {
  AudioLines, Headphones, Volume1, Volume2, X,
  VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { AMBIENCES, NEEDS_HEADPHONES } from '../lib/ambience';
import { useGroupAmbience } from '../focus/groupAmbience';
import styles from './GroupAmbienceControl.module.css';

/** Maps an ambience's `icon` name to its lucide component (as on the study page). */
const AMBIENCE_ICONS = { VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain };

/** Three bars that bounce while a sound plays (still with reduced motion). */
function Equalizer({ on }) {
  return (
    <span className={styles.eq} data-on={on || undefined} aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}

/** The button that opens the picker. */
export function AmbienceToggle({ open, onToggle, size = 'sm', live = 'playing' }) {
  const { t } = useTranslation();
  const [{ sound }] = useGroupAmbience();
  const chosen = AMBIENCES.find(a => a.id === sound && a.id !== 'none');
  const Icon = chosen ? AMBIENCE_ICONS[chosen.icon] : AudioLines;
  return (
    <button type="button" className={styles.toggle} data-size={size} data-on={open || chosen ? '' : undefined}
      onClick={onToggle} aria-expanded={open} title={t('ambience.title')}>
      {Icon && <Icon size={size === 'md' ? 16 : 14} strokeWidth={2.2} aria-hidden="true" />}
      <span>{chosen ? t(chosen.labelKey) : t('study.ambiance')}</span>
      {chosen && <Equalizer on={live === 'playing'} />}
    </button>
  );
}

/** The sounds, the volume, and when the sound plays. */
export function AmbiencePanel({ style, live = 'playing', onClose }) {
  const { t } = useTranslation();
  const [{ sound, volume }, setAmbience] = useGroupAmbience();
  // The volume to give back when the sound is turned on again.
  const lastVolume = useRef(volume > 0 ? volume : 0.5);

  /** Mute keeps the volume it cut, to give it back. */
  function toggleMute() {
    if (volume > 0) {
      lastVolume.current = volume;
      setAmbience({ volume: 0 });
    } else {
      setAmbience({ volume: lastVolume.current || 0.5 });
    }
  }

  const silent = sound === 'none';
  const muted = volume === 0;
  const status = silent ? null : live;
  const VolumeIcon = muted ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <motion.div className={styles.panel} style={style}
      initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2, ease: 'easeOut' }}>
      <div className={styles.head}>
        <span className={styles.headIcon} aria-hidden="true"><AudioLines size={18} strokeWidth={2.2} /></span>
        <div className={styles.headText}>
          <strong>{t('ambience.title')}</strong>
          <span>{t('ambience.private')}</span>
        </div>
        {status && (
          <span className={styles.status} data-state={status}>
            <Equalizer on={status === 'playing'} />
            {t(`ambience.state_${status}`)}
          </span>
        )}
        {onClose && (
          <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
            <X size={16} strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className={styles.tiles} role="group" aria-label={t('study.ambiance')}>
        {AMBIENCES.map(a => {
          const active = sound === a.id;
          const Icon = AMBIENCE_ICONS[a.icon];
          return (
            <button key={a.id} type="button" className={styles.tile} data-active={active || undefined}
              onClick={() => setAmbience({ sound: a.id })} aria-pressed={active}
              title={NEEDS_HEADPHONES.includes(a.id) ? t('study.soundHeadphones') : undefined}>
              <span className={styles.tileIcon}>
                {Icon && <Icon size={18} strokeWidth={2} aria-hidden="true" />}
              </span>
              <span className={styles.tileLabel}>{t(a.labelKey)}</span>
              {active && a.id !== 'none' && <Equalizer on={live === 'playing' && !muted} />}
            </button>
          );
        })}
      </div>

      <div className={styles.volume} data-off={silent || undefined}>
        <button type="button" className={styles.mute} disabled={silent}
          onClick={toggleMute}
          aria-label={muted ? t('ambience.unmute') : t('ambience.mute')} title={muted ? t('ambience.unmute') : t('ambience.mute')}>
          <VolumeIcon size={17} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <input type="range" min="0" max="1" step="0.05" value={volume} disabled={silent}
          className={styles.range} style={{ '--fill': `${volume * 100}%` }} aria-label={t('study.volume')}
          onChange={e => setAmbience({ volume: parseFloat(e.target.value) })} />
        <span className={styles.percent}>{Math.round(volume * 100)} %</span>
      </div>

      {/* Binaural beats only work when each ear hears its own tone. */}
      {NEEDS_HEADPHONES.includes(sound) && (
        <p className={styles.note}><Headphones size={13} strokeWidth={2.2} aria-hidden="true" /> {t('study.soundHeadphones')}</p>
      )}
      {status && status !== 'playing' && <p className={styles.note}>{t(`ambience.hint_${status}`)}</p>}
    </motion.div>
  );
}
