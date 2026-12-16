/**
 * What a reply shows of the message it answers.
 * --------------------------------------------------------------------------
 * A quote only stores a name and a line of text ({ id, pseudo, preview }), so
 * the two cases where a message is not shown as written are read from the name:
 * its author deleted their account (lib/erased), or is blocked (lib/blocks).
 */

import { ERASED_NAME } from './erased';

/**
 * @param {{ pseudo: string, preview: string }} replyTo
 * @param {Set<string>} [hiddenNames]  the names of the blocked people of this group
 * @returns {{ name: string, text: string }}
 */
export function quoteFor(replyTo, hiddenNames, t) {
  if (replyTo.pseudo === ERASED_NAME && !replyTo.preview) {
    return { name: t('account.deletedName'), text: t('account.deletedMessage') };
  }
  return { name: replyTo.pseudo, text: hiddenNames?.has(replyTo.pseudo) ? t('safety.hiddenMessage') : replyTo.preview };
}
