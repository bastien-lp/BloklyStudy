/**
 * ArrangeToolbar — the "Aménager" toolbar of a room.
 * --------------------------------------------------------------------------
 * One tab per part of the room — its kind (the name it goes by), paint,
 * wallpaper, floor, skirting — and the option row of the open tab (OptionRow: free options apply at once, paid
 * ones are previewed first, then bought). A terrace only has a floor.
 *
 * Presentation only: changes go up through the callbacks, HomeView saves.
 *
 * Props:
 *   module           the room being arranged
 *   house            the whole house (what is already bought)
 *   coins
 *   onStyle(patch)   apply free / owned options
 *   onBuy(group, id) buy an option and apply it
 *   onKind(kind)     relabel the room
 *   onPreview(patch | null)  show an option before it is bought
 */

import { useState } from 'react';
import { useTranslation } from '../../i18n';
import {
  OPTION_GROUPS, KINDS,
} from '../../lib/house/materials';
import { ownsOption } from '../../lib/house/houseModel';
import OptionRow from './OptionRow';

const ROOM_TABS = ['kind', 'paint', 'wallpaper', 'flooring', 'skirting'];

export default function ArrangeToolbar({ module, house, coins, onStyle, onBuy, onKind, onPreview }) {
  const { t } = useTranslation();
  const tabs = module.terrace ? ['flooring'] : ROOM_TABS;
  const [tab, setTab] = useState(module.terrace ? 'flooring' : 'paint');
  const open = tabs.includes(tab) ? tab : tabs[0];

  return (
    <>
      <div className="hv-tabs" role="tablist" aria-label={t('homeScene.arrangeTabs')}>
        {tabs.map(g => (
          <button key={g} type="button" role="tab" className="hv-tab" aria-selected={open === g}
            onClick={() => { onPreview(null); setTab(g); }}>
            {t(`homeScene.group.${g}`)}
          </button>
        ))}
      </div>

      {open === 'kind' ? (
        <div className="hv-chips" role="group" aria-label={t('homeScene.group.kind')}>
          {KINDS.map(k => (
            <button key={k} type="button" className="hv-chip" aria-pressed={module.kind === k}
              onClick={() => module.kind !== k && onKind(k)}>
              {t(`homeScene.kind.${k}`)}
            </button>
          ))}
        </div>
      ) : (
        <OptionRow key={`${module.id}-${open}`} group={open} ids={OPTION_GROUPS[open].ids}
          value={module.style[open]} coins={coins} label={t(`homeScene.group.${open}`)}
          owns={id => ownsOption(house, open, id)}
          onApply={id => onStyle({ [open]: id })}
          onBuy={id => onBuy(open, id)}
          onPreview={id => onPreview(id == null ? null : { [open]: id })} />
      )}
    </>
  );
}
