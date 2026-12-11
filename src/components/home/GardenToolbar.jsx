/**
 * GardenToolbar — the garden's looks, in Aménager.
 * --------------------------------------------------------------------------
 * The garden is edited like a room (HomeView): in Décorer, its objects are
 * set down from the student's things (DecorToolbar) and moved, turned and
 * resized in the scene; the bamboo has its own panel, opened by a tap on it.
 * This toolbar is Aménager: the garden's ground, fence, path and horizon, a
 * row of options each (OptionRow), bought once and tried on before.
 *
 * Presentation only. Props:
 *   house, coins
 *   onLook(patch), onBuyLook(group, id), onPreviewLook(patch | null)
 */

import { useState } from 'react';
import { useTranslation } from '../../i18n';
import { OPTION_GROUPS } from '../../lib/house/materials';
import { ownsOption } from '../../lib/house/houseModel';
import OptionRow from './OptionRow';

const LOOKS = ['ground', 'fence', 'path', 'horizon'];

export default function GardenToolbar({ house, coins, onLook, onBuyLook, onPreviewLook }) {
  const { t } = useTranslation();
  const [look, setLook] = useState(LOOKS[0]);

  return (
    <>
      <div className="hv-chips" role="group" aria-label={t('homeScene.garden')}>
        {LOOKS.map(id => (
          <button key={id} type="button" className="hv-chip" aria-pressed={look === id}
            onClick={() => { onPreviewLook(null); setLook(id); }}>
            {t(`homeScene.group.${id}`)}
          </button>
        ))}
      </div>
      <OptionRow key={look} group={look} ids={OPTION_GROUPS[look].ids} value={house.garden[look]}
        coins={coins} label={t(`homeScene.group.${look}`)}
        owns={id => ownsOption(house, look, id)}
        onApply={id => onLook({ [look]: id })}
        onBuy={id => onBuyLook(look, id)}
        onPreview={id => onPreviewLook(id == null ? null : { [look]: id })} />
    </>
  );
}
