/**
 * CreateGroupModal — creating a study group, in two steps.
 * --------------------------------------------------------------------------
 * 1. THE GROUP: what it is for (a purpose sets a fitting emblem and a short
 *    description, both still editable), the emblem, the name, the
 *    description, and the friends to invite.
 * 2. READY: the join code, to copy or share, and "Open the group".
 *
 * Invitations use what already exists: each chosen friend receives the code in
 * a private message (`privateMessages/{convId}/messages`, the same fields as
 * any message: uid, pseudo, text, sentAt, reactions) with the usual push
 * notification. Nobody is added to the group on their behalf: they join with
 * the code, as anyone does.
 *
 * The group document is written exactly as before (`groups/{id}`: id, name,
 * desc, emoji, code, createdBy, createdByPseudo, createdAt, typing, members,
 * memberIds). The emblem stays an emoji glyph in `emoji` (GroupEmblem draws
 * it as an icon).
 *
 * Props: { user, photoURL, friends, onOpen(group), onClose }
 */

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  X, Target, BookOpen, Lightbulb, Coffee, GraduationCap, Check, Copy, Share2, ArrowRight, UserPlus, Sparkles,
} from 'lucide-react';
import { addDoc, collection, doc, setDoc } from '../../firebase/firestore';
import { db } from '../../firebase/config';
import { useTranslation } from '../../i18n';
import { reportSaveError, notify } from '../../lib/notify';
import { convIdFor } from '../../lib/privateMessages';
import { notifyUser } from '../../lib/notifications';
import GroupEmblem from '../GroupEmblem';
import { EMBLEM_GLYPHS } from '../groupEmblems';
import styles from './CreateGroupModal.module.css';
import { AvatarFill } from '../UserAvatar';

/** What a group is for: each one suggests an emblem and a description. */
const PURPOSES = [
  { id: 'exam',    Icon: Target,        emoji: '🎯', descKey: 'groups.purposeExamDesc' },
  { id: 'subject', Icon: BookOpen,      emoji: '📚', descKey: 'groups.purposeSubjectDesc' },
  { id: 'class',   Icon: GraduationCap, emoji: '👥', descKey: 'groups.purposeClassDesc' },
  { id: 'project', Icon: Lightbulb,     emoji: '\u{1F4A1}', descKey: 'groups.purposeProjectDesc' },
  { id: 'friends', Icon: Coffee,        emoji: '☕', descKey: 'groups.purposeFriendsDesc' },
];

/** A join code, as before: "BLK-" and four characters. */
function generateCode() {
  return 'BLK-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

const friendHue = uid => (uid?.charCodeAt(0) * 47 || 0) % 360;

export default function CreateGroupModal({ user, photoURL, friends = [], onOpen, onClose }) {
  const { t } = useTranslation();
  const [purpose, setPurpose] = useState(null);
  const [emoji, setEmoji] = useState('👥');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [descTouched, setDescTouched] = useState(false);
  const [invited, setInvited] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null); // the group, once written
  const [copied, setCopied] = useState(false);
  const pseudo = user.displayName || user.email?.split('@')[0] || 'Anonyme';

  function pickPurpose(p) {
    setPurpose(p.id);
    setEmoji(p.emoji);
    // A suggestion only: never over what the student already wrote.
    if (!descTouched) setDesc(t(p.descKey));
  }

  function toggleFriend(uid) {
    setInvited(prev => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid); else next.add(uid);
      return next;
    });
  }

  const inviteText = group => t('groups.inviteText', { name: group.name, code: group.code });

  async function handleCreate() {
    if (!name.trim() || busy) return;
    setBusy(true);
    const now = new Date().toISOString();
    const groupId = `${user.uid}_${Date.now()}`;
    const group = {
      id: groupId, name: name.trim(), desc: desc.trim(), emoji, code: generateCode(),
      createdBy: user.uid, createdByPseudo: pseudo,
      createdAt: now, typing: {},
      members: { [user.uid]: { pseudo, joinedAt: now, photoURL: photoURL || null } },
      memberIds: [user.uid],
    };
    try {
      await setDoc(doc(db, 'groups', groupId), group);
    } catch (e) {
      reportSaveError(e);
      setBusy(false);
      return;
    }
    // The invitations: one private message each, as if typed by the student.
    const chosen = friends.filter(f => invited.has(f.uid));
    await Promise.all(chosen.map(async f => {
      try {
        const ref = await addDoc(collection(db, 'privateMessages', convIdFor(user.uid, f.uid), 'messages'), {
          uid: user.uid, pseudo, text: inviteText(group), sentAt: new Date().toISOString(), reactions: {},
        });
        notifyUser(user, { kind: 'dm', toUid: f.uid, messageId: ref.id });
      } catch { /* one failed invitation must not hide the group */ }
    }));
    if (chosen.length) notify('groups.invitesSent', 'success', { params: { count: chosen.length } });
    setCreated(group);
    setBusy(false);
  }

  async function copyCode() {
    try {
      await navigator.clipboard?.writeText(created.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* the code stays readable on screen */ }
  }

  async function share() {
    try { await navigator.share({ title: created.name, text: inviteText(created) }); }
    catch { /* cancelled */ }
  }
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <motion.div className={styles.backdrop} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="cg-title"
        initial={{ scale: .95, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .97, opacity: 0 }}>

        <header className={styles.head}>
          <span className={styles.headEmblem} aria-hidden="true"><GroupEmblem emoji={emoji} size={22} /></span>
          <div className={styles.headText}>
            <h3 id="cg-title">{created ? t('groups.createdTitle') : t('groups.createGroup')}</h3>
            <p>{created ? created.name : t('groups.createSub')}</p>
          </div>
          <button type="button" className={styles.close} onClick={onClose} aria-label={t('common.close')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {created ? (
          <div className={styles.body}>
            <div className={styles.codeCard}>
              <span className={styles.codeLabel}>{t('groups.codeLabel')}</span>
              <span className={styles.code}>{created.code}</span>
              <div className={styles.codeActions}>
                <button type="button" onClick={copyCode}>
                  {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  {copied ? t('groups.codeCopied') : t('groups.copyCode')}
                </button>
                {canShare && (
                  <button type="button" onClick={share}>
                    <Share2 size={15} aria-hidden="true" /> {t('groups.shareCode')}
                  </button>
                )}
              </div>
            </div>
            <p className={styles.hint}>{t('groups.codeHint')}</p>
            <button type="button" className={styles.primary} onClick={() => onOpen(created)}>
              {t('groups.openGroup')} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className={styles.body}>
            <section>
              <h4 className={styles.label}>{t('groups.purposeLabel')}</h4>
              <div className={styles.purposes}>
                {PURPOSES.map(p => (
                  <button key={p.id} type="button" aria-pressed={purpose === p.id} onClick={() => pickPurpose(p)}>
                    <p.Icon size={16} aria-hidden="true" />
                    {t(`groups.purpose_${p.id}`)}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h4 className={styles.label}>{t('groups.icon')}</h4>
              <div className={styles.emblems}>
                {EMBLEM_GLYPHS.map(e => (
                  <button key={e} type="button" aria-pressed={emoji === e} onClick={() => setEmoji(e)}>
                    <GroupEmblem emoji={e} size={18} />
                  </button>
                ))}
              </div>
            </section>

            <section className={styles.fields}>
              <label>
                <span className={styles.label}>{t('groups.name')} *</span>
                <input value={name} onChange={e => setName(e.target.value)} maxLength={50}
                  placeholder={t('groups.namePlaceholder')} autoFocus />
              </label>
              <label>
                <span className={styles.label}>{t('groups.description')}</span>
                <textarea value={desc} rows={2} maxLength={160}
                  onChange={e => { setDesc(e.target.value); setDescTouched(true); }}
                  placeholder={t('groups.descPlaceholder')} />
              </label>
            </section>

            {friends.length > 0 && (
              <section>
                <h4 className={styles.label}>
                  <UserPlus size={13} aria-hidden="true" /> {t('groups.inviteLabel')}
                  {invited.size > 0 && <span className={styles.count}>{invited.size}</span>}
                </h4>
                <ul className={styles.friends}>
                  {friends.map(f => {
                    const on = invited.has(f.uid);
                    return (
                      <li key={f.uid}>
                        <button type="button" aria-pressed={on} onClick={() => toggleFriend(f.uid)}>
                          <span className={styles.face} style={{ '--h': friendHue(f.uid) }} aria-hidden="true">
                            <AvatarFill uid={f.uid} pseudo={f.pseudo} hint={f.photoURL || null} />
                            {on && <span className={styles.tick}><Check size={11} strokeWidth={3} /></span>}
                          </span>
                          <span className={styles.faceName}>{f.pseudo}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className={styles.hint}>{t('groups.inviteHint')}</p>
              </section>
            )}

            <div className={styles.footer}>
              <button type="button" className={styles.secondary} onClick={onClose}>{t('common.cancel')}</button>
              <button type="button" className={styles.primary} onClick={handleCreate} disabled={!name.trim() || busy}>
                <Sparkles size={16} aria-hidden="true" />
                {busy ? t('groups.creating') : t('groups.create')}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
