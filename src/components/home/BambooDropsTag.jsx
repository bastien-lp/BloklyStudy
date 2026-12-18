/**
 * BambooDropsTag — the drops a bamboo received this week, inline.
 * --------------------------------------------------------------------------
 * The bamboo of the house is the student's one bamboo (lib/bamboo): the same
 * one that stands in every grove and that anyone can help with a drop of
 * water. This segment says how many drops it got this week out of the
 * BLOOM_DROPS that make it bloom (a flower once it has bloomed), and, in my
 * own house (`own`), how many drops I still have to give.
 *
 * It sits inside a line that is already there, so it reads at any zoom: the
 * pill under the bamboo of my house (HomeView), the header of someone's house
 * (HouseVisit). Its colour is the line's own (currentColor).
 *
 * Props: { care (lib/bamboo bambooState, or null: nothing drawn), own? }
 */

import { Droplet, Flower2, Gift } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { BLOOM_DROPS } from '../../lib/groveGame';

const ROW = { display: 'inline-flex', alignItems: 'center', gap: 4, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

export default function BambooDropsTag({ care, own = false }) {
  const { t } = useTranslation();
  if (!care) return null;
  const got = care.bloomed ? t('bamboo.bloomed') : t('bamboo.received', { count: care.received, need: BLOOM_DROPS });
  const toGive = own ? Math.max(0, care.drops ?? 0) : null;
  const label = toGive === null ? got : `${got} · ${t('bamboo.drops', { count: toGive })}`;
  return (
    <span role="img" aria-label={label} title={label} style={{ ...ROW, gap: 8, marginLeft: own ? 8 : 0 }}>
      <span style={ROW}>
        {care.bloomed
          ? <Flower2 size={13} strokeWidth={2.4} aria-hidden="true" />
          : <Droplet size={12} fill="currentColor" aria-hidden="true" />}
        {care.bloomed ? care.received : `${care.received}/${BLOOM_DROPS}`}
      </span>
      {toGive !== null && toGive > 0 && (
        <span style={ROW}>
          <Gift size={12} strokeWidth={2.4} aria-hidden="true" />
          {toGive}
        </span>
      )}
    </span>
  );
}
