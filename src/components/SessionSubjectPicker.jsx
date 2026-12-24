/**
 * SessionSubjectPicker — "what am I working on?" in a shared session.
 * --------------------------------------------------------------------------
 * Group, duo and open sessions used to bank their minutes without a subject,
 * so they never reached the per-subject statistics. Each participant now
 * picks their OWN subject (nobody else sees it): it is kept on the local
 * membership (focus/groupFocus `subjId`) and handed to bankFocusSession when
 * the session is banked (lib/groupSessionBank), exactly as the solo timer does.
 *
 * Until a choice is made, the subject of my last focus session is suggested
 * (as the solo timer does), or none when I have no subject yet.
 *
 * Reads my subjects from `users/{uid}/data/main` (a listener on a document the
 * app already listens to: served from the same cache). Nothing is written to
 * the database here.
 *
 * Props: { compact? (smaller, for the bar), style? }
 */

import { useEffect, useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { auth, db } from '../firebase/config';
import { GUEST_UID, isGuestSession } from '../firebase/guest';
import { getMembership, setMembershipSubject, subscribeGroupFocus } from '../focus/groupFocus';
import { useTranslation } from '../i18n';
import { activeSubjects } from '../lib/subjectArchive';
import styles from './SessionSubjectPicker.module.css';

/** My subjects and the subject of my last focus session, live. */
function useMySubjects() {
  const [state, setState] = useState({ subjects: null, last: '' });
  useEffect(() => {
    const uid = auth.currentUser?.uid || (isGuestSession() ? GUEST_UID : null);
    if (!uid) return undefined;
    return onSnapshot(doc(db, 'users', uid, 'data', 'main'), snap => {
      const d = snap.exists() ? snap.data() : {};
      // archived subjects are not offered (lib/subjectArchive)
      const subjects = activeSubjects(d.subjects).filter(s => s.id != null);
      const sessions = Array.isArray(d.sessions) ? d.sessions : [];
      const known = id => subjects.some(s => String(s.id) === String(id));
      const last = [...sessions].reverse().find(s => s?.subjId && known(s.subjId));
      setState({ subjects, last: last ? String(last.subjId) : '' });
    }, () => setState(s => ({ ...s, subjects: s.subjects || [] })));
  }, []);
  return state;
}

/** The membership's subject, kept in step with the store. */
function useMembershipSubject() {
  const [subj, setSubj] = useState(() => getMembership()?.subjId);
  useEffect(() => subscribeGroupFocus(m => setSubj(m?.subjId)), []);
  return subj;
}

export default function SessionSubjectPicker({ compact = false, style }) {
  const { t } = useTranslation();
  const { subjects, last } = useMySubjects();
  const chosen = useMembershipSubject();

  // First time in this session: suggest the subject I worked on last.
  useEffect(() => {
    if (chosen === undefined && subjects && getMembership()) setMembershipSubject(last || '');
  }, [chosen, subjects, last]);

  if (!subjects || !getMembership()) return null;
  const value = chosen && subjects.some(s => String(s.id) === String(chosen)) ? String(chosen) : '';
  const current = subjects.find(s => String(s.id) === value);

  return (
    <label className={styles.picker} data-compact={compact || undefined} style={{ ...style, '--subj': current?.color || 'var(--text-muted)' }}
      title={t('sessionSubject.hint')}>
      <span className={styles.icon} aria-hidden="true">
        {current ? <span className={styles.dot} /> : <BookOpen size={13} strokeWidth={2.2} />}
      </span>
      <span className={styles.srOnly}>{t('sessionSubject.label')}</span>
      <select className={styles.select} value={value} onChange={e => setMembershipSubject(e.target.value)}>
        <option value="">{t('sessionSubject.none')}</option>
        {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name || '—'}</option>)}
      </select>
      <ChevronDown size={13} strokeWidth={2.4} className={styles.chevron} aria-hidden="true" />
    </label>
  );
}
