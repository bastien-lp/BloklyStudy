/**
 * GardenTab — the bamboo panel of the garden view (Réserve > Home > garden).
 * --------------------------------------------------------------------------
 * Presentation only: it receives the bamboo and its callbacks, and never
 * talks to Firestore. The rules come from lib/bambooGarden.js (the
 * account's, see gardenRules); the bamboo itself is drawn in the home scene
 * (components/home/BambooStalk.jsx), right above this panel.
 *
 * What a student reads here, in order: how far the bamboo has grown (its
 * eight segments and the minutes banked), what cutting pays right now (it can
 * be cut at any time), the auto-harvester (buy it, or see it is on), and
 * which subjects fed the bamboo.
 *
 * Props:
 *   garden    { pool, by }
 *   rules     the account's garden rules (default: the standard ones)
 *   subjects  the main document's subjects (names and colours of the tints)
 *   coins     current balance, to know whether the harvester can be bought
 *   harvester whether the auto-harvester is bought
 *   cutting   true while a cut is being animated (the button rests)
 *   onCut()   cut the bamboo
 *   onBuyHarvester() buy the auto-harvester
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import { Scissors, Tractor, Check, X } from 'lucide-react';
import { useTranslation } from '../i18n';
import {
  COINS_PER_MINUTE, SEGMENTS, STANDARD_RULES,
  gardenState, cutValue, contributions,
} from '../lib/bambooGarden';
import { SCENE } from '../lib/gardenPalette';
import { CoinIcon } from './GardenScene';

export default function GardenTab({
  garden, rules = STANDARD_RULES, subjects = [], coins = 0, harvester = false, cutting = false,
  onCut, onBuyHarvester,
}) {
  const { t, formatNumber } = useTranslation();
  const [confirmHarvester, setConfirmHarvester] = useState(false);

  const state = gardenState(garden.pool, rules);
  const value = cutValue(garden.pool);
  const fed = contributions(garden.by, subjects);
  const harvesterPrice = rules.harvesterPrice;
  const canBuyHarvester = !harvester && coins >= harvesterPrice;
  const canCut = garden.pool > 0 && !cutting;
  const held = Math.min(garden.pool, state.capacity);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

      {/* ── Growth and cutting ── */}
      <div className="hv-row hv-row-wrap" style={{ gap: 12 }}>
        <div className="hv-grow" style={{ minWidth: 180 }}>
          <div className="hv-row" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
            <span className="hv-strong">
              {state.ripe ? t('garden.ripe') : t('garden.banked', { mins: held, total: state.capacity })}
            </span>
            <span className="hv-label">{t('garden.segments', { count: state.segments, total: SEGMENTS })}</span>
          </div>
          {/* one notch per segment of the stalk */}
          <div aria-hidden="true" style={{ display: 'flex', gap: 3 }}>
            {Array.from({ length: SEGMENTS }, (_, i) => {
              const fill = Math.max(0, Math.min(1, state.pct * SEGMENTS - i));
              return (
                <span key={i} style={{ flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', background: 'rgba(126,88,51,.18)' }}>
                  <motion.span initial={false} animate={{ width: `${fill * 100}%` }} transition={{ duration: .5, ease: 'easeOut' }}
                    style={{ display: 'block', height: '100%', borderRadius: 4,
                      background: state.ripe ? 'linear-gradient(90deg, #E7B54C, #D99A2B)' : `linear-gradient(90deg, ${SCENE.leafLight}, ${SCENE.leafDeep})` }} />
                </span>
              );
            })}
          </div>
          <div className="hv-text" style={{ marginTop: 6, fontSize: '.7rem' }}>
            {state.ripe
              ? t('garden.fullText')
              : t('garden.howTo', { minutes: state.capacity, coins: COINS_PER_MINUTE })}
            {state.overflow > 0 && ` · ${t('garden.overflow', { mins: state.overflow })}`}
          </div>
        </div>

        <button type="button" className="hv-btn" onClick={() => canCut && onCut()} disabled={!canCut}
          style={canCut ? { background: SCENE.leafDeep, color: SCENE.cream } : undefined}>
          <Scissors size={16} strokeWidth={2.2} aria-hidden="true" />
          {garden.pool > 0 ? t('garden.cut') : t('garden.nothingToCut')}
          {garden.pool > 0 && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, opacity: .95 }}>
              · {formatNumber(value)} <CoinIcon size={14} />
            </span>
          )}
        </button>
      </div>

      {/* ── The auto-harvester: bought once, then it cuts a full bamboo by itself ── */}
      <div className="hv-row hv-row-wrap" style={{ gap: 10 }}>
        <Tractor size={18} strokeWidth={2} color={SCENE.leaf} style={{ flexShrink: 0 }} aria-hidden="true" />
        <div className="hv-grow" style={{ minWidth: 160 }}>
          <div className="hv-strong" style={{ fontSize: '.78rem' }}>{t('garden.harvesterName')}</div>
          <div className="hv-text" style={{ fontSize: '.68rem' }}>{t('garden.harvesterText', { minutes: state.capacity })}</div>
        </div>
        {harvester ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.72rem', fontWeight: 700, color: SCENE.leaf }}>
            <Check size={14} strokeWidth={2.6} aria-hidden="true" /> {t('garden.harvesterOn')}
          </span>
        ) : confirmHarvester ? (
          <span className="hv-row">
            <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setConfirmHarvester(false)}
              aria-label={t('common.cancel')}>
              <X size={15} strokeWidth={2.4} aria-hidden="true" />
            </button>
            <button type="button" className="hv-btn" disabled={!canBuyHarvester}
              onClick={() => { setConfirmHarvester(false); if (canBuyHarvester) onBuyHarvester?.(); }}>
              <Check size={15} strokeWidth={2.6} aria-hidden="true" />
              {t('homeScene.buyFor')} · {formatNumber(harvesterPrice)} <CoinIcon size={13} />
            </button>
          </span>
        ) : (
          <button type="button" className="hv-btn hv-btn-quiet" onClick={() => setConfirmHarvester(true)}
            title={canBuyHarvester ? t('garden.harvesterName') : t('garden.needCoins', { count: harvesterPrice - coins })}>
            {t('garden.harvesterBuy')} · {formatNumber(harvesterPrice)} <CoinIcon size={13} />
          </button>
        )}
      </div>

      {/* ── Who fed the bamboo ── */}
      {fed.length > 0 ? (
        <div>
          <div className="hv-label" style={{ marginBottom: 6 }}>{t('garden.fedBy')}</div>
          <div style={{ display: 'flex', height: 6, borderRadius: 10, overflow: 'hidden', background: 'rgba(126,88,51,.14)' }}>
            {fed.map(c => (
              <motion.span key={c.id} initial={{ width: 0 }} animate={{ width: `${c.share * 100}%` }}
                transition={{ duration: .5, ease: 'easeOut' }}
                style={{ height: '100%', background: c.color || SCENE.leaf }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 7 }}>
            {fed.map(c => (
              <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '.7rem', color: 'var(--text-secondary)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.color || SCENE.leaf }} />
                {c.name || t('garden.otherSubject')}
                <strong style={{ color: 'var(--text-primary)' }}>{t('garden.minutesShort', { mins: c.mins })}</strong>
              </span>
            ))}
          </div>
        </div>
      ) : garden.pool === 0 && (
        <div className="hv-text" style={{ fontSize: '.72rem' }}>{t('garden.emptyText')}</div>
      )}
    </div>
  );
}
