/**
 * What is left of a deleted account's messages.
 * --------------------------------------------------------------------------
 * A conversation belongs to everyone in it: deleting an account does not cut
 * holes in other people's threads. Each of its messages stays in its place,
 * emptied of its author and its content. The security rules accept exactly this
 * shape and nothing else (isErasedMessage in firestore.rules), so "being
 * deleted" can never be used to write something under another name.
 *
 * The chat draws these messages in the reader's language (account.deletedName,
 * account.deletedMessage); ERASED_NAME is what is stored.
 */

export const ERASED_UID = 'deleted';
export const ERASED_NAME = 'Compte supprimé';
export const ERASED_TYPE = 'erased';

/** True for a message (or a `lastMessage` preview) emptied by the deletion of its author's account. */
export const isErased = msg => msg?.type === ERASED_TYPE;

/** A message once its author's account is gone: only its date is kept, for the order. */
export const erasedMessage = msg => ({
  uid: ERASED_UID, pseudo: ERASED_NAME, text: '', type: ERASED_TYPE, reactions: {},
  ...(msg?.sentAt !== undefined ? { sentAt: msg.sentAt } : {}),
});

/** The same for a group's `lastMessage` preview. */
export const erasedPreview = last => {
  const preview = erasedMessage(last);
  delete preview.reactions;
  return preview;
};
