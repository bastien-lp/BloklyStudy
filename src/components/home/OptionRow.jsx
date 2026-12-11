/**
 * OptionRow — one row of options in a toolbar (paints, floors, fences…).
 * --------------------------------------------------------------------------
 * Each option is a code-drawn swatch (Swatches.jsx) with its name. An option
 * that is free or already bought applies at once. A paid one is a two-step
 * purchase: the first tap previews it in the scene and shows "Buy · price"
 * under the row; the second buys and applies it (or Cancel puts the scene
 * back). Prices come from lib/house/housePrices.js; an option bought once is
 * available everywhere afterwards (house.unlocks).
 *
 * Props:
 *   group      the option group (materials.OPTION_GROUPS / housePrices)
 *   ids        the options to show
 *   value      the option in use
 *   owns(id)   whether it is already available
 *   coins      the balance, to tell when a purchase is out of reach
 *   onApply(id), onBuy(id), onPreview(id | null)
 *   label      accessible name of the row
 */

import { useState } from 'react';
import { Lock, Check, X } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { optionPrice } from '../../lib/house/housePrices';
import { CoinIcon } from '../GardenScene';
import Swatch from './Swatches';

export default function OptionRow({ group, ids, value, owns, coins = 0, onApply, onBuy, onPreview, label }) {
  const { t, formatNumber } = useTranslation();
  const [armed, setArmed] = useState(null);
  const name = id => t(`homeScene.opt.${group}.${id}`);

  function pick(id) {
    if (owns(id)) {
      if (armed) onPreview?.(null);
      setArmed(null);
      if (id !== value) onApply(id);
      return;
    }
    setArmed(id);
    onPreview?.(id);
  }
  function cancel() {
    setArmed(null);
    onPreview?.(null);
  }
  function buy() {
    const id = armed;
    setArmed(null);
    onPreview?.(null);
    onBuy(id);
  }

  const price = armed ? optionPrice(group, armed) : 0;
  const short = price - coins;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div className="hv-opts" role="group" aria-label={label}>
        {ids.map(id => {
          const owned = owns(id);
          const selected = armed ? armed === id : value === id;
          return (
            <button key={id} type="button" className="hv-opt" aria-pressed={selected}
              onClick={() => pick(id)}
              aria-label={owned ? name(id) : `${name(id)} · ${t('homeScene.priceA11y', { count: optionPrice(group, id) })}`}>
              <span className="hv-opt-swatch">
                <Swatch group={group} id={id} />
                {!owned && (
                  <span className="hv-opt-lock" aria-hidden="true"><Lock size={10} strokeWidth={2.6} /></span>
                )}
              </span>
              <span className="hv-opt-name">{name(id)}</span>
              {!owned && (
                <span className="hv-opt-price" aria-hidden="true">
                  {formatNumber(optionPrice(group, id))} <CoinIcon size={10} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {armed && (
        <div className="hv-row hv-row-wrap" role="status">
          <span className="hv-grow hv-text">
            {short > 0
              ? t('homeScene.missing', { count: short })
              : t('homeScene.previewing', { name: name(armed) })}
          </span>
          <button type="button" className="hv-btn hv-btn-quiet" onClick={cancel}>
            <X size={15} strokeWidth={2.4} aria-hidden="true" /> {t('common.cancel')}
          </button>
          <button type="button" className="hv-btn" onClick={buy} disabled={short > 0}>
            <Check size={15} strokeWidth={2.6} aria-hidden="true" />
            {t('homeScene.buyFor')} · {formatNumber(price)} <CoinIcon size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
