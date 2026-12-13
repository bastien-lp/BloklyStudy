/**
 * GroupAmbienceControl — picks my ambient sound during a group session.
 * --------------------------------------------------------------------------
 * The same sounds as the solo timer (lib/ambience.js), in two pieces so each
 * view can place them where they fit:
 *   - <AmbienceToggle>: a small button that shows and hides the picker; it
 *     names the sound playing, if any;
 *   - <AmbiencePanel> : the sounds and the volume.
 * The choice is mine only (focus/groupAmbience.js): the other participants do
 * not hear it. GroupSessionEngine plays it while the session runs.
 */

import { motion } from 'motion/react';
import {
  AudioLines, Headphones, Volume1,
  VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { AMBIENCES, NEEDS_HEADPHONES } from '../lib/ambience';
import { useGroupAmbience } from '../focus/groupAmbience';
import { Button } from './ui';
import { RADIUS } from './ui/scale';

/** Maps an ambience's `icon` name to its lucide component (as on the study page). */
const AMBIENCE_ICONS = { VolumeX, CloudRain, Waves, Flame, Trees, Droplets, Moon, Coffee, Brain };

/** The button that opens the picker. */
export function AmbienceToggle({ open, onToggle, size = 'sm' }) {
  const { t } = useTranslation();
  const [{ sound }] = useGroupAmbience();
  const playing = AMBIENCES.find(a => a.id === sound && a.id !== 'none');
  return (
    <Button size={size} icon={AudioLines} onClick={onToggle} aria-expanded={open}
      title={t('study.ambiance')}
      style={open || playing ? { background: 'var(--accent-subtle)', color: 'var(--accent)' } : undefined}>
      {playing ? t(playing.labelKey) : t('study.ambiance')}
    </Button>
  );
}

/** The sounds and the volume. */
export function AmbiencePanel({ style }) {
  const { t } = useTranslation();
  const [{ sound, volume }, setAmbience] = useGroupAmbience();
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .2, ease: 'easeOut' }}
      style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420, ...style }}>
      {/* Three by three, as on the study page: nine sounds, no orphan row. */}
      <div role="group" aria-label={t('study.ambiance')}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        {AMBIENCES.map(a => {
          const active = sound === a.id;
          const Icon = AMBIENCE_ICONS[a.icon];
          return (
            <motion.button key={a.id} type="button" onClick={() => setAmbience({ sound: a.id })} aria-pressed={active}
              whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }}
              title={NEEDS_HEADPHONES.includes(a.id) ? t('study.soundHeadphones') : undefined}
              style={{ padding: '9px 4px', borderRadius: RADIUS.sm, border: 'none', cursor: 'pointer',
                background: active ? 'var(--accent-subtle)' : 'var(--bg-card-hover)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, transition: 'background .15s' }}>
              {Icon && <Icon size={15} strokeWidth={1.9} aria-hidden="true" style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }} />}
              <span style={{ fontSize: '.62rem', color: active ? 'var(--accent)' : 'var(--text-muted)', fontWeight: active ? 700 : 500 }}>
                {t(a.labelKey)}
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Binaural beats only work when each ear hears its own tone. */}
      {NEEDS_HEADPHONES.includes(sound) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '.64rem', color: 'var(--text-muted)' }}>
          <Headphones size={11} strokeWidth={2} aria-hidden="true" />
          {t('study.soundHeadphones')}
        </div>
      )}

      <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Volume1 size={15} strokeWidth={2} aria-hidden="true" style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <input type="range" min="0" max="1" step="0.05" value={volume} aria-label={t('study.volume')}
          onChange={e => setAmbience({ volume: parseFloat(e.target.value) })}
          style={{ flex: 1, accentColor: 'var(--accent)', cursor: 'pointer', margin: 0 }} />
        <span style={{ fontSize: '.66rem', color: 'var(--text-muted)', minWidth: 30, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
          {Math.round(volume * 100)}%
        </span>
      </label>

      <div style={{ fontSize: '.64rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
        {t('groups.sessionAmbienceNote')}
      </div>
    </motion.div>
  );
}
