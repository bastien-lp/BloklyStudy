/**
 * SocialNow — "Right now" at the top of Social → Messaging.
 * --------------------------------------------------------------------------
 * What is happening this minute among the student's people, so the Social tab
 * opens on something alive rather than on a list:
 *   - the student's groups that have a focus session gathering or running
 *     (lib/groupSession phaseAt), each with "Join", which opens the group
 *     (its session banner is where one joins);
 *   - the friends online now (RTDB `presence`), as avatars: a tap opens the
 *     private conversation.
 * Nothing new is read or written: the page passes what it already listens to.
 * When nothing is happening the strip is not drawn at all.
 *
 * Props: {
 *   groups       the student's groups (`groups/{id}` documents with their id)
 *   sessions     groupId → live session (focus/useGroupSession useLiveGroupSessions)
 *   friends      the friend list entries ({ uid, pseudo, photoURL? })
 *   online       the `presence` map (uid → entry)
 *   onOpenGroup(group), onOpenFriend(friend)
 * }
 */

import { Radio, ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslation } from '../../i18n';
import { phaseAt } from '../../lib/groupSession';
import GroupEmblem from '../GroupEmblem';
import styles from './SocialNow.module.css';

/** Same colour rule as the conversation list, so a friend keeps their colour. */
const friendHue = uid => (uid?.charCodeAt(0) * 47 || 0) % 360;

export default function SocialNow({ groups, sessions, friends, online, onOpenGroup, onOpenFriend }) {
  const { t } = useTranslation();

  const live = groups
    .map(g => ({ g, s: sessions[g.id] }))
    .map(x => ({ ...x, p: x.s ? phaseAt(x.s) : null }))
    .filter(x => x.p && x.p.phase !== 'done')
    // Running sessions before the ones still gathering.
    .sort((a, b) => (a.p.phase === 'lobby') - (b.p.phase === 'lobby'));
  const here = friends.filter(f => f.uid && online[f.uid]);

  if (!live.length && !here.length) return null;

  return (
    <section className={styles.now} aria-label={t('groups.nowTitle')}>
      <h2 className={styles.title}>
        <span className={styles.pulse} aria-hidden="true" />
        {t('groups.nowTitle')}
      </h2>

      {live.length > 0 && (
        <ul className={styles.live}>
          {live.map(({ g, s, p }) => (
            <li key={g.id}>
              <button type="button" className={styles.session} data-phase={p.phase} onClick={() => onOpenGroup(g)}>
                <span className={styles.emblem} aria-hidden="true"><GroupEmblem emoji={g.emoji} size={18} /></span>
                <span className={styles.sessionText}>
                  <span className={styles.sessionName}>{g.name}</span>
                  <span className={styles.sessionState}>
                    <Radio size={12} strokeWidth={2.4} aria-hidden="true" />
                    {p.phase === 'lobby'
                      ? t('groups.sessionLobbyBadge')
                      : p.phase === 'break'
                        ? t('groups.nowBreak', { round: p.round, rounds: s.rounds })
                        : t('groups.nowRound', { round: p.round, rounds: s.rounds })}
                  </span>
                </span>
                <span className={styles.join}>
                  {t('groups.join')} <ArrowRight size={13} strokeWidth={2.4} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {here.length > 0 && (
        <div className={styles.friends}>
          <span className={styles.friendsLabel}>{t('groups.nowOnline', { count: here.length })}</span>
          <ul className={styles.faces}>
            {here.map((f, i) => (
              <motion.li key={f.uid} initial={{ opacity: 0, scale: .85 }} animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: Math.min(i, 8) * .04 }}>
                <button type="button" className={styles.face} onClick={() => onOpenFriend(f)}
                  aria-label={t('groups.nowWrite', { name: f.pseudo || '' })} title={t('groups.nowWrite', { name: f.pseudo || '' })}>
                  <span className={styles.faceImg} style={{ '--h': friendHue(f.uid) }}>
                    {f.photoURL
                      ? <img src={f.photoURL} alt="" />
                      : <span aria-hidden="true">{(f.pseudo || '?')[0].toUpperCase()}</span>}
                  </span>
                  <span className={styles.faceName} aria-hidden="true">{f.pseudo}</span>
                </button>
              </motion.li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
