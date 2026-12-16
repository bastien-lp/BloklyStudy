/**
 * BlockedChat — the private conversation with someone I blocked: closed.
 * --------------------------------------------------------------------------
 * Shown by PageGroups instead of PrivateChat, so nothing of the other person
 * gets through while they are blocked: no message, no "is typing", no shared
 * session or quiz. The messages are still there, and come back on unblocking.
 *
 * Props: { user, friend, onClose }
 */

import { useState } from 'react';
import { ArrowLeft, Ban } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { unblockPerson } from '../../lib/blocks';
import { reportSaveError } from '../../lib/notify';
import { Button, EmptyState } from '../ui';
import chat from './Chat.module.css';

export default function BlockedChat({ user, friend, onClose }) {
  const { t, lang } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function unblock() {
    setBusy(true);
    try { await unblockPerson(user, friend.uid, lang); } catch (e) {
      reportSaveError(e, 'Safety — unblock');
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', height: '76vh' }} className="group-chat-row">
      <div className={`group-chat-inner ${chat.shell}`}>
        <div className={chat.head}>
          <button type="button" className={chat.back} onClick={onClose} aria-label={t('common.back')} title={t('common.back')}>
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <span className={chat.headName}>{friend.pseudo}</span>
        </div>
        <EmptyState icon={Ban} style={{ margin: 'auto' }}
          title={t('safety.chatBlocked', { pseudo: friend.pseudo })} description={t('safety.chatBlockedText')}
          action={<Button disabled={busy} onClick={unblock}>{t('safety.unblock')}</Button>} />
      </div>
    </div>
  );
}
