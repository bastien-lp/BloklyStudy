/**
 * ChatToolSheet — what one can do in a group conversation, above the composer.
 * --------------------------------------------------------------------------
 * Opened by the composer's "+" button. The GROUP SESSION comes first, on a
 * card of its own (it is the group's strongest moment: everyone working at the
 * same rhythm), with the action that fits its state — start one, join the one
 * gathering, or open the one running. The other tools follow as tiles, each
 * with a line saying what it is for.
 *
 * Presentation only: the parent decides which tools exist (feature flags) and
 * what each one does; this sheet only lays them out and closes itself on
 * Escape, on an outside click, or once a tool is picked.
 *
 * Props: {
 *   open, onClose
 *   session   null (sessions closed by the admin) or
 *             { state: 'none' | 'lobby' | 'work' | 'break' | 'paused',
 *               joined, title, detail }
 *   onSession()   start / join / open, as the state implies
 *   tools     [{ id, Icon, label, desc, tone, onClick }]
 *   duoWith   the friend's name in a private conversation: the words speak of
 *             two people instead of a group
 * }
 */

import { useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Timer, ArrowRight, Play, Maximize2, Users } from 'lucide-react';
import { useTranslation } from '../../i18n';
import styles from './ChatToolSheet.module.css';

export default function ChatToolSheet({ open, onClose, session, onSession, tools, duoWith = '' }) {
  const { t } = useTranslation();
  const heading = duoWith ? t('groups.duoToolsTitle', { name: duoWith }) : t('groups.toolsTitle');
  const reduce = useReducedMotion();

  // Escape closes. The latest onClose is read from a ref, so a parent that
  // re-renders often (the session countdown) does not re-bind the listener.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const onKey = e => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const live = session && session.state !== 'none';
  const cta = !session ? null
    : !live ? { Icon: Play, label: t('groups.toolsSessionStart') }
    : session.joined ? { Icon: Maximize2, label: t('groups.toolsSessionOpen') }
    : { Icon: Users, label: t('groups.sessionJoin') };

  const pick = fn => () => { onClose(); fn(); };

  return (
    <AnimatePresence>
      {open && (
        <>
          <div className={styles.catcher} onClick={onClose} aria-hidden="true" />
          <motion.div className={styles.sheet} role="dialog" aria-label={heading}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: .98 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: .98 }}
            transition={{ duration: .2, ease: [0.22, 1, 0.36, 1] }}>

            {session && (
              <button type="button" className={styles.featured} data-state={session.state}
                onClick={pick(onSession)}>
                <span className={styles.featIcon} aria-hidden="true">
                  <Timer size={22} strokeWidth={2.2} />
                  {live && <span className={styles.featDot} />}
                </span>
                <span className={styles.featText}>
                  <span className={styles.featKicker}>
                    {live ? t('groups.sessionLive') : t(duoWith ? 'groups.duoKicker' : 'groups.toolsSessionKicker')}
                  </span>
                  <span className={styles.featTitle}>
                    {live ? (session.title || t(duoWith ? 'groups.duoKicker' : 'groups.toolsSessionLiveTitle')) : t('groups.toolsSessionTitle')}
                  </span>
                  <span className={styles.featDesc}>{live ? session.detail : duoWith ? t('groups.duoDesc', { name: duoWith }) : t('groups.toolsSessionDesc')}</span>
                </span>
                <span className={styles.featCta}>
                  <cta.Icon size={14} aria-hidden="true" /> {cta.label}
                  <ArrowRight size={14} aria-hidden="true" className={styles.featArrow} />
                </span>
              </button>
            )}

            <p className={styles.heading}>{heading}</p>
            <ul className={styles.grid}>
              {tools.map(({ id, Icon, label, desc, tone, onClick }) => (
                <li key={id}>
                  <button type="button" className={styles.tool} style={{ '--tone': tone }} onClick={pick(onClick)}>
                    <span className={styles.toolIcon} aria-hidden="true"><Icon size={18} strokeWidth={2.2} /></span>
                    <span className={styles.toolText}>
                      <span className={styles.toolLabel}>{label}</span>
                      {desc && <span className={styles.toolDesc}>{desc}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
