/**
 * QuietMessage — the messages of a conversation that are not shown as written.
 * --------------------------------------------------------------------------
 *   ErasedMessage   its author deleted their account (lib/erased): the place is
 *                   kept, the author and the text are gone;
 *   HiddenMessage   its author is blocked (lib/blocks): folded for me only, one
 *                   tap shows it.
 * The same two cases inside a reply's quote: lib/messageQuote.
 */

import { EyeOff } from 'lucide-react';
import { useTranslation } from '../../i18n';
import chat from './Chat.module.css';

export function ErasedMessage({ msg, first, time }) {
  const { t } = useTranslation();
  return (
    <div id={`msg-${msg.id}`} className={chat.row} data-first={first ? '' : undefined}>
      {first && <span className={chat.quietAuthor}>{t('account.deletedName')}</span>}
      <div className={chat.quiet}>{t('account.deletedMessage')}</div>
      {time && <div className={chat.time}>{time}</div>}
    </div>
  );
}

export function HiddenMessage({ msg, onShow }) {
  const { t } = useTranslation();
  return (
    <div id={`msg-${msg.id}`} className={chat.row}>
      <button type="button" className={chat.quiet} onClick={() => onShow(msg.id)}>
        <EyeOff size={13} strokeWidth={2.2} aria-hidden="true" />
        {t('safety.hiddenMessage')} — <span className={chat.quietAction}>{t('safety.show')}</span>
      </button>
    </div>
  );
}
