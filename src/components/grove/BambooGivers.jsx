/**
 * BambooGivers — who watered my bamboo this week, in one quiet line.
 * --------------------------------------------------------------------------
 * A small stack of faces, then "Watered by Lina ×2, Tom and 2 others". Shown
 * in the bamboo's panel of the house (GardenTab), under its drops. Names and
 * faces come from each account's public card (lib/avatars), the same as on
 * every other screen; a name not known yet reads "Someone".
 *
 * Props: { gifts: [{ uid, n }] (lib/bamboo bambooState.gifts, most drops first) }
 */

import UserAvatar from '../UserAvatar';
import { useCardName } from '../../lib/avatars';
import { useTranslation } from '../../i18n';

const MAX_FACES = 5;
const MAX_NAMES = 3;

/** One giver's face, with their initial until the photo is known. */
function GiverFace({ uid, first }) {
  const name = useCardName(uid);
  return (
    <UserAvatar uid={uid} pseudo={name} size={20} ring="var(--bg-modal)"
      style={{ marginLeft: first ? 0 : -6 }} />
  );
}

/** One giver's name, and how many drops they gave when more than one. */
function GiverName({ uid, n }) {
  const { t } = useTranslation();
  const name = useCardName(uid);
  return (
    <span style={{ color: 'var(--text-primary)', fontWeight: 700 }}>
      {name || t('bamboo.someone')}
      {n > 1 && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}> ×{n}</span>}
    </span>
  );
}

export default function BambooGivers({ gifts = [] }) {
  const { t } = useTranslation();
  if (!gifts.length) return null;
  const named = gifts.slice(0, MAX_NAMES);
  const others = gifts.length - named.length;
  return (
    <div className="hv-row" style={{ gap: 8, fontSize: '.68rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
        {gifts.slice(0, MAX_FACES).map((g, i) => <GiverFace key={g.uid} uid={g.uid} first={i === 0} />)}
      </span>
      <span className="hv-grow">
        {t('bamboo.wateredBy')}{' '}
        {named.map((g, i) => (
          <span key={g.uid}>
            {i > 0 && (i === named.length - 1 && !others ? ` ${t('bamboo.and')} ` : ', ')}
            <GiverName uid={g.uid} n={g.n} />
          </span>
        ))}
        {others > 0 && ` ${t('bamboo.andMore', { count: others })}`}
      </span>
    </div>
  );
}
