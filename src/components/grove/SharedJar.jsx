/**
 * SharedJar — the week's jar of a group, two friends or the open sessions.
 * --------------------------------------------------------------------------
 * Every minute of shared focus drops one coin in it, whoever brought it; when
 * the week is over, each member who did JAR_SHARE minutes takes all of it.
 * Shows this week's jar filling up, how far I am from my share, and last
 * week's jar while it is there to collect. A jar with a limit says so. The rules are in lib/groupGrove
 * (jarState, claimJar).
 *
 * Props: { jar (jarState), fill (0..1), claimed, justPaid, busy, onCollect }
 *   claimed: last week's jar was already collected; justPaid: just now.
 *
 * <OpenSessionsJar user> is the same for the jar of the open sessions, with its
 * own reading: there is no group around it to do it.
 */

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { doc, getDoc } from '../../firebase/firestore';
import { db } from '../../firebase/config';
import { useTranslation } from '../../i18n';
import { formatDuration } from '../../lib/duration';
import { JAR_SHARE, OPEN_JAR, claimJar, jarKey, jarState, subscribeGrove } from '../../lib/groupGrove';
import { notify, reportSaveError } from '../../lib/notify';
import { CoinIcon } from '../GardenScene';
import InfoTip from '../InfoTip';
import CoinJar from './CoinJar';
import styles from './SharedJar.module.css';

export default function SharedJar({ jar, fill, claimed, justPaid = false, busy, onCollect }) {
  const { t, lang, formatNumber } = useTranslation();
  const dur = mins => formatDuration(mins / 60, lang);
  const share = Math.min(1, jar.mine / JAR_SHARE);
  const { last } = jar;
  const ready = last.earned && !claimed;

  return (
    <section className={styles.shared} aria-labelledby="shared-jar">
      <CoinJar fill={fill} size={132} open={justPaid} />
      <div className={styles.side}>
        <div className={styles.titleRow}>
          <h3 id="shared-jar">{t('jar.title')}</h3>
          <InfoTip label={t('jar.how')}>
            <p>{t('jar.rule')}</p>
            {jar.cap > 0 && <p>{t('jar.ruleCap', { coins: formatNumber(jar.cap) })}</p>}
            <p>{t('jar.ruleShare', { time: dur(JAR_SHARE) })}</p>
            <p>{t('jar.ruleEnd')}</p>
          </InfoTip>
        </div>
        <p className={styles.amount}>
          {formatNumber(jar.total)}
          {jar.cap > 0 && <small>/ {formatNumber(jar.cap)}</small>}
          <CoinIcon size={22} />
        </p>
        <p className={styles.mine}>
          {share >= 1
            ? <><Check size={14} strokeWidth={3} aria-hidden="true" /> {t('jar.shareDone')}</>
            : t('jar.shareLeft', { done: dur(jar.mine), need: dur(JAR_SHARE) })}
        </p>
        <span className={styles.track} data-done={share >= 1 || undefined}><i style={{ width: `${share * 100}%` }} /></span>
      </div>

      {ready ? (
        <button type="button" className={styles.collect} onClick={onCollect} disabled={busy}>
          {t('jar.collect')} · +{formatNumber(last.total)} <CoinIcon size={16} />
        </button>
      ) : last.total > 0 && (
        <p className={styles.last}>
          {claimed ? t('jar.lastTaken') : t('jar.lastMissed', { coins: formatNumber(last.total), done: dur(last.mine), need: dur(JAR_SHARE) })}
        </p>
      )}
    </section>
  );
}

/** How full the open sessions' jar looks: full at its limit, never empty once someone worked. */
const openFill = ({ total, cap }) => (total > 0 ? Math.max(.08, total / cap) : 0);

/** The jar every open session fills (Social → open sessions). Hidden while it cannot be read. */
export function OpenSessionsJar({ user }) {
  const { formatNumber } = useTranslation();
  const [entries, setEntries] = useState(null);
  const [claims, setClaims] = useState(null);
  const [busy, setBusy] = useState(false);
  const [justPaid, setJustPaid] = useState(false);

  useEffect(() => subscribeGrove(OPEN_JAR, setEntries), []);
  useEffect(() => {
    let alive = true;
    getDoc(doc(db, 'users', user.uid, 'data', 'reserve'))
      .then(snap => { if (alive) setClaims(snap.exists() ? snap.data().groveClaims || {} : {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, [user.uid]);

  if (!entries || !claims) return null;
  const jar = jarState(entries, null, user.uid);
  const key = jarKey(OPEN_JAR, jar.last.week);

  async function collect() {
    if (busy) return;
    setBusy(true);
    try {
      const got = await claimJar(user.uid, OPEN_JAR, jar.last.total);
      setClaims(c => ({ ...c, [key]: true }));
      if (got > 0) {
        setJustPaid(true);
        notify('grove.gotCoins', 'success', { params: { coins: formatNumber(got) } });
      }
    } catch (e) { reportSaveError(e, 'Open sessions — jar'); }
    setBusy(false);
  }

  return <SharedJar jar={jar} fill={openFill(jar)} claimed={!!claims[key]} justPaid={justPaid} busy={busy} onCollect={collect} />;
}
