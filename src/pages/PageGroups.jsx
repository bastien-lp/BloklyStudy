/**
 * PageGroups — The Social tab: study groups + private DMs in one list, and
 * the XP leaderboard (moved here from the former Stats page).
 * --------------------------------------------------------------------------
 * Groups live in `groups/{id}` (with a `messages` subcollection); DMs live in
 * `privateMessages/{convId}/messages` where convId = sorted "uidA_uidB".
 * Presence is in RTDB (`presence`, read through lib/onlineNow; `privateTyping`). The main
 * screen has two parts:
 *   - "Messages": groups and DM conversations in ONE activity-sorted list
 *     (no groups / private filter any more; an "Unread" switch and "Mark all
 *     as read"), with search, join-by-code and group creation;
 *   - "Leaderboard": <RankingPanel> (components/Leaderboard).
 * Where the screen is wide enough (WIDE) they sit side by side and use the
 * room; on a narrower screen a two-way switch shows one at a time.
 * Above both, "Right now" (components/social/SocialNow): the groups with a
 * focus session gathering or running, and the friends online — drawn from
 * what the page already listens to, hidden when nothing is happening; then
 * the open sessions (components/social/OpenSessions): focus sessions any
 * student can start or join, no group needed.
 *
 * SECTIONS: a top switch separates "Messagerie" (everything above) from
 * "Partages" (components/SharesHub: the public synthesis library and the
 * community flashcard decks, moved here from the Syntheses and Flashcards
 * pages). Other pages open a section through lib/pageIntent
 * (`groups: { section: 'messages' | 'shares', shares?: 'library' | 'decks' }`).
 *
 * CONVERSATIONS (GroupChat, PrivateChat) share one look, in
 * components/social/Chat.module.css: a header with the group session put
 * forward (start / join / open, the time left), the grove's weekly ring and
 * the library; bubbles for text, and cards for what members share
 * (components/social/ChatCards); a composer whose "+" opens the tools sheet
 * (components/social/ChatToolSheet), the group session first.
 *
 * SAFETY: a message offers "Report", a conversation "Block" (lib/safetyRequests).
 * Someone blocked (lib/blocks) has their group messages folded and their private
 * conversation closed (social/BlockedChat); the messages of a deleted account
 * stay in place, emptied (social/QuietMessage).
 *
 * Props: { user, unreadByGroup, onMarkRead({ groups, convs }, see lib/readMarkers), pendingConv, onConvOpened, onNavigate(tab) }
 */

import { Fragment, useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { db, rtdb } from '../firebase/config';
import { ref as dbRef, onValue, set, onDisconnect } from '../firebase/database';
import { useOnline } from '../lib/onlineNow';
import {
  Square, FolderOpen, Trophy, Trees, BellOff, ThumbsUp, Heart, Laugh, Flame, BicepsFlexed, CircleCheck,
  ChartColumn, Timer, Layers, Link, Pin, Pencil, Trash2, Reply, Copy,
  MessagesSquare, Search, Users, Check, SendHorizontal, Medal, Plus, Share2, X, CheckCheck, KeyRound, ArrowLeft,
  Ban, Flag,
} from 'lucide-react';
import UserProfileModal from '../components/UserProfileModal';
import GroupEmblem from '../components/GroupEmblem';
import RankingPanel from '../components/Leaderboard';
import SharesHub from '../components/SharesHub';
import SocialNow from '../components/social/SocialNow';
import CreateGroupModal from '../components/social/CreateGroupModal';
import ChatToolSheet from '../components/social/ChatToolSheet';
import OpenSessions from '../components/social/OpenSessions';
import { PollCard, FocusCard, FlashcardCard, DeckCard, DocCard, QuizCard, LinkCard } from '../components/social/ChatCards';
import { ErasedMessage, HiddenMessage } from '../components/social/QuietMessage';
import BlockedChat from '../components/social/BlockedChat';
import chat from '../components/social/Chat.module.css';
import { subscribeGrove, groveState } from '../lib/groupGrove';
import { peekPageIntent, clearPageIntent } from '../lib/pageIntent';
// The conversation id rule lives in lib/privateMessages, so the chat and the
// admin tool cannot end up addressing two different conversations.
import { convIdFor } from '../lib/privateMessages';
import { ADMIN_UIDS } from '../lib/admin';
import {
  collection, doc, getDoc, getDocs, deleteDoc, addDoc,
  onSnapshot, query, orderBy, limit, limitToLast, where, updateDoc, arrayUnion, arrayRemove, deleteField,
} from '../firebase/firestore';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { PAGE_MAX_W } from '../components/ui/scale';
import { useMediaQuery } from '../lib/useMediaQuery';

/** Wide enough for the messages and the leaderboard side by side. */
const WIDE = '(min-width: 1100px)';
/** A column's heading in the wide layout. */
const COLUMN_TITLE = { display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' };
import { reportSaveError, reportError, notify } from '../lib/notify';
import { resolveOwnPhoto } from '../lib/profilePhoto';
import {
  createSession, joinSession, pauseSession, resumeSession, skipPhase,
  endSession, clearSession, subscribeSession, subscribeParticipants, phaseAt, sessionEndMs, startSession,
} from '../lib/groupSession';
import { startServerClock, serverNow } from '../lib/serverClock';
import { setMembership } from '../focus/groupFocus';
import { useGroupSession, useLiveGroupSessions, fmtLeft } from '../focus/useGroupSession';
import { bankMyGroupSession } from '../lib/groupSessionBank';
import { GroupSessionBar, SessionSpotlight, SessionFocusView, SessionFullscreen, NewSessionModal } from '../components/GroupSessionPanel';
import { enterFullscreen, exitFullscreen } from '../lib/fullscreen';
import { ShareDeckModal, ImportDeckModal } from '../components/FlashcardShare';
import { MAX_DECK_CARDS } from '../lib/flashcardDeck';
import { importDeck } from '../lib/deckImport';
import { duoRoomId } from '../lib/duoRoom';
import { useReadWhileOpen } from '../lib/readMarkers';
import { useRoomSession } from '../components/social/useRoomSession';
import { RoomSessionBar, RoomSessionViews } from '../components/social/RoomSession';
import { isDocsAvailable, shareDocToGroup } from '../lib/docs';
import { docMessageSummary } from '../lib/groupDocMessage';
import { GroupDocsPanel, GroupDocPicker } from '../components/docs/GroupDocs';
import DocViewer from '../components/docs/DocViewer';
import QuizSetupModal from '../components/quiz/QuizSetupModal';
import LiveQuiz from '../components/quiz/LiveQuiz';
import { subscribeQuiz, isQuizStale } from '../lib/groupQuiz';
import { notifyGroup, notifyUser } from '../lib/notifications';
import { useMutes } from '../lib/mutes';
import { useBlocks } from '../lib/blocks';
import { isErased } from '../lib/erased';
import { quoteFor } from '../lib/messageQuote';
import { askToBlock, askToReport } from '../lib/safetyRequests';
import MuteButton from '../components/MuteButton';
import FriendRequestsCard from '../components/FriendRequestsCard';
import GroupGrove from '../components/GroupGrove';
import { useFeature } from '../lib/appConfig';

// The full-screen view of a live session last chosen on this device.
import { readSessionView, saveSessionView } from '../lib/sessionView';

/**
 * Who this account can have a private conversation with: its friends, plus any
 * administrator it is not already friends with.
 *
 * An administrator can open a conversation with anyone, so the thread has to
 * appear on the other side even with no friendship between the two. No extra
 * field and no extra query are needed for that: ADMIN_UIDS is already on the
 * client, so the conversation id is computable, and the conversation is read
 * exactly like any other.
 */
function conversationPartners(friends, adminContacts) {
  const known = new Set(friends.map(f => f.uid));
  return [...friends, ...adminContacts.filter(a => !known.has(a.uid))];
}

function Avatar({ name, size = 32, color, online = false, photoURL = null }) {
  const bg = color || '#4A90D9';
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      {photoURL ? (
        <img src={photoURL} alt={name}
          style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${bg}40` }} />
      ) : (
        <div style={{ width: size, height: size, borderRadius: '50%', background: bg,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * .38 + 'px', fontWeight: 700, color: '#fff' }}>
          {(name || '?')[0].toUpperCase()}
        </div>
      )}
      {online && (
        <div style={{ position: 'absolute', bottom: 0, right: 0, width: size * .28, height: size * .28,
          borderRadius: '50%', background: 'var(--success)', border: `${size * .06}px solid var(--bg-base)` }} />
      )}
    </div>
  );
}

// Relative time for conversation previews. `t`/`formatDate` come from the caller.
function formatTime(iso, t, formatDate) {
  if (!iso) return '';
  const d = new Date(iso);
  const diff = (new Date() - d) / 1000;
  if (diff < 60)    return t('groups.justNow');
  if (diff < 3600)  return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return formatDate(d, { hour: '2-digit', minute: '2-digit' });
  return formatDate(d, { day: 'numeric', month: 'short' });
}

function formatFullTime(iso, formatDate) {
  if (!iso) return '';
  return formatDate(iso, { hour: '2-digit', minute: '2-digit' });
}

// The reaction keys stored on a message (`reactions` map). They are a data
// contract, so they stay emoji glyphs; ReactionGlyph only draws them as icons.
const REACTIONS = ['👍', '❤️', '😂', '🔥', '💪', '✅'];

/** Stored reaction glyph → [icon, colour]. */
const REACTION_ART = {
  '👍': [ThumbsUp, '#3F7FA6'],
  '❤': [Heart, '#C2577A'],
  '😂': [Laugh, '#C9A227'],
  '🔥': [Flame, '#D9822B'],
  '💪': [BicepsFlexed, '#C0622B'],
  '✅': [CircleCheck, '#2E8B57'],
};

/** Draws one reaction. A glyph with no drawing (older data) is shown as-is. */
function ReactionGlyph({ glyph, size = 16 }) {
  const art = REACTION_ART[(glyph || '').replace(/️/g, '')];
  if (!art) return <span aria-hidden="true" style={{ fontSize: size, lineHeight: 1 }}>{glyph}</span>;
  const [Icon, color] = art;
  return <Icon size={size} color={color} fill={Icon === Heart ? color : 'none'} strokeWidth={2.2} aria-hidden="true" />;
}

/** A small label line with a leading icon (modal titles, stat titles). */
const ICON_LABEL = { display: 'flex', alignItems: 'center', gap: 5 };

/** "Online" / "Offline" with a small status dot, for member lists and headers. */
function PresenceLabel({ online }) {
  const { t } = useTranslation();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
        background: online ? 'var(--success)' : 'var(--text-muted)' }} />
      {online ? t('groups.online') : t('groups.offline')}
    </span>
  );
}

// One-line label for a message, used in reply/pin previews where the full rich
// card would be too big. Non-text messages are prefixed with their type label.
function messagePreview(msg, t) {
  if (!msg) return '';
  const typed = (label, detail) => (detail ? `${label} · ${detail}` : label);
  if (msg.type === 'poll')      return typed(t('groups.poll'), msg.question);
  if (msg.type === 'focus')     return t('groups.focusShared');
  if (msg.type === 'sessionEnd') return t('groups.sessionEndedPreview');
  if (msg.type === 'deck')      return t('groups.deckPreview');
  if (msg.type === 'doc')       return t('docs.bubblePreview', { name: msg.doc?.name || '' });
  if (msg.type === 'quiz')      return t('quiz.bubblePreview', { title: msg.text || '' });
  if (msg.type === 'flashcard') return typed(t('groups.flashcard'), msg.question);
  if (msg.type === 'link')      return typed(t('groups.link'), msg.title || msg.url);
  return msg.text || '';
}

/**
 * One line for a conversation row, from the `lastMessage` stub a group or a
 * private conversation stores: { uid, pseudo, text, type, sentAt }.
 *
 * It ALWAYS returns something. A stub whose text is empty — an attachment, a
 * message removed since, a shape written by an older build — used to render as
 * "You : " followed by nothing at all, which looked like a broken row.
 *
 * Note this takes the stub, not a full message: on a stub the human-readable
 * label is in `text` (the document name, the quiz title), where
 * `messagePreview` above would look for `doc.name` or `title`.
 */
function lastMessageLabel(last, t) {
  const body = (last?.text || '').trim();
  switch (last?.type) {
    case 'erased':     return t('account.deletedMessage');
    case 'poll':       return t('groups.pollPreview');
    case 'focus':      return t('groups.focusPreview');
    case 'sessionEnd': return t('groups.sessionEndedPreview');
    case 'deck':       return t('groups.deckPreview');
    case 'flashcard':  return t('groups.flashcardPreview');
    case 'doc':        return body ? t('docs.bubblePreview', { name: body }) : t('groups.attachmentPreview');
    case 'quiz':       return body ? t('quiz.bubblePreview', { title: body }) : t('groups.attachmentPreview');
    case 'link':       return body ? `${t('groups.link')} · ${body}` : t('groups.attachmentPreview');
    default:           return body || t('groups.attachmentPreview');
  }
}

// Split text on @mentions of known member pseudos and render them highlighted.
// `memberNames` is the set of pseudos present in the group (case-insensitive).
function renderMessageText(text, memberNames) {
  if (!text) return null;
  if (!memberNames || memberNames.size === 0) return text;
  // Match "@" followed by a run of word chars (mentions are single-token pseudos).
  const parts = text.split(/(@[\wÀ-ÿ'-]+)/g);
  return parts.map((part, i) => {
    if (part[0] === '@' && memberNames.has(part.slice(1).toLowerCase())) {
      return <span key={i} className={chat.mention}>{part}</span>;
    }
    return part;
  });
}

/** Message types drawn as a card (components/social/ChatCards), not as a speech bubble. */
const CARD_TYPES = new Set(['poll', 'focus', 'flashcard', 'deck', 'link', 'doc', 'quiz']);

/**
 * One message of a conversation (group or private).
 * Text sits in a bubble — mine in the accent colour, the others' on the card
 * surface; a shared item (poll, flashcards, document, quiz, link, shared
 * focus) is a card of its own (ChatCards), with no bubble around it. Hovering
 * (or a long press on a phone) opens the reactions and the message actions.
 */
function MessageBubble({ msg, isMe, showAvatar, showTime, onReact, onDelete, onViewUser, onVote, onSaveCard, onJoinFocus, myUid,
                        onReply, onEdit, onPin, onReport, onJumpTo, memberNames, hiddenNames, mentionsMe, user, onOpenDoc, onOpenQuiz }) {
  const { t, formatDate } = useTranslation();
  const [showReactions, setShowReactions] = useState(false);
  const longPressRef = useRef(null);
  const closeRef = useRef(null);
  const memberColor = `hsl(${((msg.uid || '').charCodeAt(0) * 47 || 0) % 360},60%,50%)`;
  const viewUser = onViewUser ? () => onViewUser({ uid: msg.uid, pseudo: msg.pseudo }) : undefined;
  const isCard = CARD_TYPES.has(msg.type);

  // Long press (mobile) to open the reaction menu.
  function startLongPress() {
    clearTimeout(longPressRef.current);
    longPressRef.current = setTimeout(() => setShowReactions(true), 450);
  }
  function cancelLongPress() {
    clearTimeout(longPressRef.current);
  }

  // Open immediately, but close on a short delay so the mouse can travel across
  // the small gap into the reaction popover without it disappearing first.
  function openReactions() { clearTimeout(closeRef.current); setShowReactions(true); }
  function closeReactionsSoon() { clearTimeout(closeRef.current); closeRef.current = setTimeout(() => setShowReactions(false), 180); }

  // Handles both reaction formats:
  // - new: { uid: emoji }
  // - old: { emoji: [uid, uid, ...] }
  const reactionCounts = {};
  if (msg.reactions) {
    for (const [key, val] of Object.entries(msg.reactions)) {
      if (Array.isArray(val)) {
        reactionCounts[key] = (reactionCounts[key] || 0) + val.length;
      } else if (typeof val === 'string') {
        reactionCounts[val] = (reactionCounts[val] || 0) + 1;
      }
    }
  }

  // The message this one answers; a tap scrolls back to it.
  const quoted = msg.replyTo && quoteFor(msg.replyTo, hiddenNames, t);
  const quote = quoted && (
    <button type="button" className={chat.quote} onClick={() => onJumpTo && onJumpTo(msg.replyTo.id)}>
      <span className={chat.quoteName}>{quoted.name}</span>
      <span className={chat.quoteText}>{quoted.text}</span>
    </button>
  );

  function renderCard() {
    switch (msg.type) {
      case 'poll':      return <PollCard poll={msg} myUid={myUid} onVote={onVote} mine={isMe} />;
      case 'focus':     return <FocusCard msg={msg} myUid={myUid} onJoin={onJoinFocus} mine={isMe} />;
      case 'deck':      return <DeckCard msg={msg} onImport={onSaveCard} mine={isMe} />;
      case 'flashcard': return <FlashcardCard msg={msg} onSave={onSaveCard} mine={isMe} />;
      case 'link':      return <LinkCard msg={msg} mine={isMe} />;
      case 'doc':       return <DocCard user={user} msg={msg} onOpen={onOpenDoc} mine={isMe} />;
      case 'quiz':      return <QuizCard msg={msg} onOpen={onOpenQuiz} mine={isMe} />;
      default:          return null;
    }
  }

  return (
    <div id={`msg-${msg.id}`} className={chat.row} data-me={isMe ? '' : undefined} data-first={showAvatar ? '' : undefined}>
      {showAvatar && !isMe && (
        <button type="button" className={chat.author} onClick={viewUser} disabled={!viewUser}>{msg.pseudo}</button>
      )}
      <div className={chat.line}>
        {!isMe && (showAvatar ? (
          <button type="button" className={chat.avatarBtn} onClick={viewUser} disabled={!viewUser} aria-label={msg.pseudo}>
            <Avatar name={msg.pseudo} size={30} color={memberColor} />
          </button>
        ) : <span className={chat.spacer} aria-hidden="true" />)}

        <div className={chat.body}
          onMouseEnter={openReactions}
          onMouseLeave={closeReactionsSoon}
          onTouchStart={startLongPress}
          onTouchEnd={cancelLongPress}
          onTouchMove={cancelLongPress}>

          <AnimatePresence>
            {showReactions && (
              <>
                {/* Touch-close zone (mobile) */}
                <div onClick={() => setShowReactions(false)} onTouchStart={() => setShowReactions(false)}
                  style={{ position: 'fixed', inset: 0, zIndex: 9 }} />
                <motion.div className={chat.popover}
                  initial={{ opacity: 0, scale: .85, y: 4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .85 }}
                  onMouseEnter={openReactions} onMouseLeave={closeReactionsSoon}>
                  {REACTIONS.map(r => (
                    <button key={r} type="button" className={chat.popBtn} onClick={() => { onReact(msg.id, r); setShowReactions(false); }}>
                      <ReactionGlyph glyph={r} size={18} />
                    </button>
                  ))}
                  {(onReply || onPin || (isMe ? onEdit || onDelete : onReport)) && <span className={chat.popSep} aria-hidden="true" />}
                  {onReply && (
                    <button type="button" className={chat.popBtn} onClick={() => { onReply(msg); setShowReactions(false); }}
                      title={t('groups.reply')} aria-label={t('groups.reply')}>
                      <Reply size={16} aria-hidden="true" />
                    </button>
                  )}
                  {onPin && (
                    <button type="button" className={chat.popBtn} onClick={() => { onPin(msg); setShowReactions(false); }}
                      title={t('groups.pin')} aria-label={t('groups.pin')}>
                      <Pin size={16} aria-hidden="true" />
                    </button>
                  )}
                  {isMe && onEdit && (msg.type === undefined || msg.type === 'text') && (
                    <button type="button" className={chat.popBtn} onClick={() => { onEdit(msg); setShowReactions(false); }}
                      title={t('common.edit')} aria-label={t('common.edit')}>
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                  )}
                  {isMe && onDelete && (
                    <button type="button" className={chat.popBtn} data-danger="" onClick={() => { onDelete(msg.id); setShowReactions(false); }}
                      title={t('groups.delete')} aria-label={t('groups.delete')}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                  {!isMe && onReport && (
                    <button type="button" className={chat.popBtn} onClick={() => { onReport(msg); setShowReactions(false); }}
                      title={t('safety.report')} aria-label={t('safety.report')}>
                      <Flag size={16} aria-hidden="true" />
                    </button>
                  )}
                </motion.div>
              </>
            )}
          </AnimatePresence>

          {isCard ? (
            <div className={chat.cardWrap}>{quote}{renderCard()}</div>
          ) : (
            <div className={chat.bubble} data-mention={mentionsMe ? '' : undefined}>
              {quote}
              <span>
                {renderMessageText(msg.text, memberNames)}
                {msg.editedAt && <span className={chat.edited}>({t('groups.edited')})</span>}
              </span>
            </div>
          )}

          {Object.keys(reactionCounts).length > 0 && (
            <div className={chat.reactions}>
              {Object.entries(reactionCounts).map(([emoji, count]) => (
                <button key={emoji} type="button" className={chat.reaction} onClick={() => onReact(msg.id, emoji)}>
                  <ReactionGlyph glyph={emoji} size={13} />
                  {count > 1 && <span>{count}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {showTime && <div className={chat.time}>{formatFullTime(msg.sentAt, formatDate)}</div>}
    </div>
  );
}

function TypingIndicator({ typingUsers = [] }) {
  const { t } = useTranslation();
  if (!typingUsers.length) return null;
  return (
    <div className={chat.typing}>
      <div style={{ display: 'flex', gap: 3 }} aria-hidden="true">
        {[0, 1, 2].map(i => (
          <motion.div key={i} animate={{ y: [0, -4, 0] }} transition={{ duration: .6, repeat: Infinity, delay: i * .15 }}
            style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--text-muted)' }} />
        ))}
      </div>
      <span>{typingUsers.join(', ')} {t('groups.typing', { count: typingUsers.length })}</span>
    </div>
  );
}

function PollModal({ onSend, onClose }) {
  const { t } = useTranslation();
  const [question, setQuestion] = useState('');
  const [options, setOptions]   = useState(['', '']);
  const inp = { width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.82rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box' };
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 16 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18, padding: '1.5rem', width: 360, maxWidth: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ ...ICON_LABEL, gap: 8, color: 'var(--text-primary)', fontWeight: 800, margin: 0 }}>
          <ChartColumn size={18} color="var(--accent)" aria-hidden="true" /> {t('groups.createPoll')}
        </h3>
        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('groups.question')} *</label>
          <input value={question} onChange={e => setQuestion(e.target.value)} placeholder={t('groups.pollPlaceholder')} style={inp} autoFocus />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>{t('groups.options')}</label>
          {options.map((o, i) => (
            <div key={i} style={{ display: 'flex', gap: 6 }}>
              <input value={o} onChange={e => { const n = [...options]; n[i] = e.target.value; setOptions(n); }}
                placeholder={t('groups.optionN', { n: i + 1 })} style={{ ...inp, flex: 1 }} />
              {options.length > 2 && <button type="button" onClick={() => setOptions(options.filter((_, j) => j !== i))}
                aria-label={t('common.delete')} title={t('common.delete')}
                style={{ display: 'grid', placeItems: 'center', padding: '4px 8px', borderRadius: 7, border: 'none', cursor: 'pointer',
                  background: 'color-mix(in srgb, var(--danger) 14%, transparent)', color: 'var(--danger)' }}><X size={14} aria-hidden="true" /></button>}
            </div>
          ))}
          {options.length < 5 && <button onClick={() => setOptions([...options, ''])}
            style={{ alignSelf: 'flex-start', padding: '4px 12px', borderRadius: 8, border: '1px dashed var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '.75rem', cursor: 'pointer' }}>
            {t('groups.addOption')}
          </button>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '9px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '.82rem' }}>{t('common.cancel')}</button>
          <button onClick={() => { if (question.trim() && options.filter(o => o.trim()).length >= 2) { onSend(question, options.filter(o => o.trim())); onClose(); } }}
            style={{ ...ICON_LABEL, justifyContent: 'center', gap: 6, flex: 2, padding: '9px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontWeight: 700, cursor: 'pointer', fontSize: '.82rem' }}>
            <SendHorizontal size={14} aria-hidden="true" /> {t('groups.send')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}


// Compose a resource link to share into the group chat.
function LinkShareModal({ onSend, onClose }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [url, setUrl]     = useState('');
  const inp = { width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.82rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box' };
  const valid = url.trim().length > 3;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 16 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18, padding: '1.5rem', width: 360, maxWidth: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ ...ICON_LABEL, gap: 8, color: 'var(--text-primary)', fontWeight: 800, margin: 0 }}>
          <Link size={18} color="var(--accent)" aria-hidden="true" /> {t('groups.shareLink')}
        </h3>
        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('groups.linkUrl')} *</label>
          <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" style={inp} autoFocus />
        </div>
        <div>
          <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('groups.linkTitle')}</label>
          <input value={title} onChange={e => setTitle(e.target.value)} style={inp} />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '9px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '.82rem' }}>{t('common.cancel')}</button>
          <button onClick={() => { if (valid) { onSend(title.trim(), url.trim()); onClose(); } }}
            style={{ ...ICON_LABEL, justifyContent: 'center', gap: 6, flex: 2, padding: '9px', borderRadius: 10, border: 'none', background: valid ? 'var(--accent)' : 'var(--bg-card)', color: valid ? 'var(--bg-base)' : 'var(--text-muted)', fontWeight: 700, cursor: valid ? 'pointer' : 'default', fontSize: '.82rem' }}>
            <SendHorizontal size={14} aria-hidden="true" /> {t('groups.send')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ConfirmModal({ title, message, confirmLabel, danger = false, onConfirm, onClose }) {
  const { t } = useTranslation();
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(12px)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 16 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 18, padding: '1.5rem', width: 340, maxWidth: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h3 style={{ color: 'var(--text-primary)', fontWeight: 800, fontSize: '1rem', margin: 0 }}>{title}</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '.84rem', margin: 0, lineHeight: 1.5 }}>{message}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '.82rem' }}>
            {t('common.cancel')}
          </button>
          <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .98 }} onClick={() => { onConfirm(); onClose(); }}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none',
              background: danger ? 'var(--danger)' : 'var(--accent)',
              color: 'var(--bg-base)', fontWeight: 700, cursor: 'pointer', fontSize: '.82rem' }}>
            {confirmLabel || t('groups.confirm')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// Local YYYY-MM-DD key for streak day-bucketing.
function dayKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
}

// Group activity derived entirely from the messages already in memory — no
// extra reads or schema. Focus minutes are credited to every participant of a
// shared focus session; the streak counts consecutive days with ≥1 session.
function GroupStats({ messages, members }) {
  const { t } = useTranslation();
  // Capture "now" once per mount so the render stays pure (no live clock reads).
  const [now] = useState(() => Date.now());
  const focusMsgs = messages.filter(m => m.type === 'focus');
  const weekAgo = now - 7 * 86400e3;

  const minutesByUid = {};
  let weeklyMinutes = 0;
  for (const m of focusMsgs) {
    const parts = m.participants && Object.keys(m.participants).length
      ? Object.keys(m.participants)
      : (m.uid ? [m.uid] : []);
    const dur = Number(m.duration) || 0;
    const recent = new Date(m.sentAt).getTime() >= weekAgo;
    for (const uid of parts) {
      minutesByUid[uid] = (minutesByUid[uid] || 0) + dur;
      if (recent) weeklyMinutes += dur;
    }
  }

  // Consecutive days (ending today or yesterday) that had a focus session.
  const days = new Set(focusMsgs.map(m => dayKey(m.sentAt)));
  let streak = 0;
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1); // allow "yesterday" to keep it alive
  while (days.has(dayKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }

  const pseudoByUid = Object.fromEntries(members.map(([uid, m]) => [uid, m.pseudo]));
  const leaderboard = Object.entries(minutesByUid)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([uid, min]) => ({ uid, min, pseudo: pseudoByUid[uid] || '?' }));

  const cardsShared = messages.filter(m => m.type === 'flashcard').length;
  const pollsCount  = messages.filter(m => m.type === 'poll').length;

  const fmtMin = min => min >= 60
    ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
    : `${min} ${t('groups.minutesUnit')}`;

  // Gold, silver and bronze for the podium; plain rank numbers after that.
  const medalColors = ['#C9A227', '#9AA5B1', '#B87333'];
  const hasData = focusMsgs.length > 0 || cardsShared > 0 || pollsCount > 0;

  return (
    <div>
      <div style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>
        {t('groups.statsTitle')}
      </div>

      {!hasData ? (
        <div style={{ fontSize: '.72rem', color: 'var(--text-muted)', padding: '8px 10px', background: 'var(--bg-card)', borderRadius: 10 }}>
          {t('groups.noStatsYet')}
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: leaderboard.length ? 10 : 0 }}>
            <StatTile icon={Timer} color="#2E8B57" value={fmtMin(weeklyMinutes)} label={t('groups.statFocusWeek')} />
            <StatTile icon={Flame} color="#D9822B" value={t('groups.statStreakDays', { count: streak })} label={t('groups.statStreak')} />
            <StatTile icon={Layers} color="#3F7FA6" value={cardsShared} label={t('groups.statCards')} />
            <StatTile icon={ChartColumn} color="#7A5BA6" value={pollsCount} label={t('groups.statPolls')} />
          </div>

          {leaderboard.length > 0 && (
            <div>
              <div style={{ ...ICON_LABEL, fontSize: '.66rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
                <Trophy size={12} aria-hidden="true" /> {t('groups.leaderboard')}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {leaderboard.map((e, i) => (
                  <div key={e.uid} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 9, background: 'var(--bg-card)' }}>
                    <span style={{ width: 18, display: 'flex', justifyContent: 'center', fontSize: '.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                      {medalColors[i] ? <Medal size={15} color={medalColors[i]} aria-hidden="true" /> : i + 1}
                    </span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: '.76rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.pseudo}</span>
                    <span style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--accent)' }}>{fmtMin(e.min)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatTile({ icon: Icon, color, value, label }) {
  return (
    <div style={{ padding: '10px', borderRadius: 12, background: 'var(--bg-card)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Icon size={17} color={color} aria-hidden="true" style={{ marginBottom: 2 }} />
      <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{value}</div>
      <div style={{ fontSize: '.6rem', color: 'var(--text-muted)' }}>{label}</div>
    </div>
  );
}

function MembersPanel({ group, user, members, onlineMembers, onClose, onLeave, onDelete, closeChat, onViewUser, messages = [] }) {
  const { t } = useTranslation();
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0, fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>{t('groups.groupInfo')}</h3>
        <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.2rem', cursor: 'pointer' }}>×</button>
      </div>

      {/* Group header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0,
          background: 'linear-gradient(135deg,var(--accent),#9B59B6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <GroupEmblem emoji={group.emoji} size={24} color="var(--on-accent, #fff)" />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>{group.name}</div>
          {group.desc && <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{group.desc}</div>}
        </div>
      </div>

      {/* Invite code */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: 'var(--accent-subtle)', border: '1px solid var(--accent)', borderRadius: 10 }}>
        <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>{t('groups.inviteCode')}</span>
        <span style={{ fontSize: '.82rem', fontWeight: 800, color: 'var(--accent)', letterSpacing: '.04em', marginLeft: 'auto' }}>{group.code}</span>
        <button onClick={() => navigator.clipboard?.writeText(group.code)}
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--accent)', display: 'flex', padding: 2 }}
          title={t('groups.copy')} aria-label={t('groups.copy')}>
          <Copy size={15} aria-hidden="true" />
        </button>
      </div>

      {/* Group activity / goals */}
      <GroupStats messages={messages} members={members} />

      {/* Members list */}
      <div>
        <div style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>
          {t('groups.membersCount', { count: members.length })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {members.map(([uid, m]) => {
            const isMe = uid === user.uid;
            return (
              <div key={uid}
                onClick={() => !isMe && onViewUser && onViewUser({ uid, pseudo: m.pseudo })}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px', borderRadius: 10, background: 'var(--bg-card)', cursor: isMe ? 'default' : 'pointer' }}>
                <Avatar name={m.pseudo} size={32} color={`hsl(${(uid.charCodeAt(0) * 47) % 360},60%,50%)`}
                  online={!!onlineMembers[uid]} photoURL={m.photoURL || null} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {m.pseudo}{isMe ? t('groups.youParen') : ''}
                  </div>
                  <div style={{ fontSize: '.6rem', color: onlineMembers[uid] ? '#27AE60' : 'var(--text-muted)' }}>
                    <PresenceLabel online={!!onlineMembers[uid]} />
                  </div>
                </div>
                {uid === group.createdBy && <span style={{ fontSize: '.62rem', color: '#F1C40F' }}>{t('groups.creator')}</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button onClick={() => { onClose(); closeChat(); onLeave(group.id, group.name); }}
          style={{ padding: '10px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.82rem', cursor: 'pointer' }}>
          {t('groups.leaveGroup')}
        </button>
        {group.createdBy === user.uid && (
          <button onClick={() => { onClose(); closeChat(); onDelete(group.id); }}
            style={{ ...ICON_LABEL, justifyContent: 'center', gap: 6, padding: '10px', borderRadius: 10, border: '1px solid rgba(231,76,60,.3)', background: 'rgba(231,76,60,.08)', color: '#E74C3C', fontSize: '.82rem', fontWeight: 600, cursor: 'pointer' }}>
            <Trash2 size={14} aria-hidden="true" /> {t('groups.deleteGroup')}
          </button>
        )}
      </div>
    </>
  );
}

function GroupChat({ group, user, prefs, onClose, onLeave, onDelete, onOpenConv, onRead }) {
  const { t, formatDate } = useTranslation();
  const [messages, setMessages]   = useState([]);
  useReadWhileOpen(messages, user.uid, onRead);
  const [input, setInput]         = useState('');
  const [sending, setSending]     = useState(false);
  const [typing, setTyping]       = useState({});
  // Everyone online in the app, like everywhere else: a member reading another
  // page is not "offline".
  const onlineMembers = useOnline();
  const blocks = useBlocks();
  const [shownIds, setShownIds] = useState(() => new Set()); // messages of blocked people I chose to see
  const [showPoll, setShowPoll]   = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [viewUser, setViewUser]   = useState(null); // { uid, pseudo }
  const [isDesktop, setIsDesktop] = useState(typeof window !== 'undefined' && window.innerWidth > 768);
  const [unread, setUnread]       = useState(0);
  const [saveCard, setSaveCard]   = useState(null); // shared card awaiting a save destination
  const [subjects, setSubjects]   = useState([]);   // user's subjects, for the import picker
  const [myFlashcards, setMyFlashcards] = useState({}); // my cards, for duplicate detection
  const [showCardShare, setShowCardShare] = useState(false); // share-a-flashcard composer
  const [showLinkShare, setShowLinkShare] = useState(false); // share-a-link composer
  const [showDocPicker, setShowDocPicker] = useState(false); // share-a-document composer
  const [showGroupDocs, setShowGroupDocs] = useState(false); // the group's shared library
  const [openDocMsg, setOpenDocMsg]       = useState(null);  // a doc message opened in the viewer
  const [showQuizSetup, setShowQuizSetup] = useState(false); // live quiz: choose a deck
  const [showQuiz, setShowQuiz]           = useState(false); // live quiz: full-screen game
  const [quizLive, setQuizLive]           = useState(null);  // the group's running quiz (null if none / over)
  const [showGrove, setShowGrove]         = useState(false); // the group's weekly grove
  const [groveEntries, setGroveEntries]   = useState(undefined); // the grove this week (header ring)
  // Tools an administrator can close from the console (lib/features.js).
  const quizOpen = useFeature('quiz');
  const sessionsOpen = useFeature('groupSessions');
  const groveOpen = useFeature('groupGrove');
  const documentsOpen = useFeature('documents');
  const docsEnabled = isDocsAvailable() && documentsOpen;
  const [msgLimit, setMsgLimit]   = useState(40);   // pagination window (latest N)
  const [hasMore, setHasMore]     = useState(false);// whether older messages exist
  const [replyTo, setReplyTo]     = useState(null); // { id, pseudo, preview }
  const [editing, setEditing]     = useState(null); // message being edited
  const [pinned, setPinned]       = useState(group.pinned || null); // pinned message
  const [mention, setMention]     = useState(null); // { query } for @-autocomplete
  // Live focus session of THIS group (everyone sees it, joined or not).
  const [liveSession, setLiveSession] = useState(null);
  const [sessionParts, setSessionParts] = useState({});
  const [showNewSession, setShowNewSession] = useState(false);
  const [sessionFullscreen, setSessionFullscreen] = useState(false);
  // Which full-screen view of the session: 'focus' (the solo timer's) or 'classic'.
  const [sessionView, setSessionView] = useState(readSessionView);
  const sessionFsEntered = useRef(false); // the browser's full screen was asked for the session
  // My own membership + accrued focus time (kept app-wide by GroupSessionEngine).
  // The hook also re-renders twice a second, which is what drives the countdown.
  const { membership, myFocusMs } = useGroupSession(user.uid);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth > 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const bottomRef  = useRef(null);
  const typingRef  = useRef(null);
  const inputRef   = useRef(null);
  const scrollRef  = useRef(null);
  const prevHeight = useRef(0);       // scrollHeight snapshot for "load older"
  const loadingOlder = useRef(false); // suppress auto-scroll while paginating up
  const pseudo     = user.displayName || user.email?.split('@')[0] || 'Anonyme';
  const isAtBottom = useRef(true);

  // Latest `msgLimit` messages (paginated). Bumping the limit loads older ones
  // while preserving the scroll position so the view doesn't jump.
  useEffect(() => {
    const q = query(collection(db, 'groups', group.id, 'messages'), orderBy('sentAt', 'asc'), limitToLast(msgLimit));
    const unsub = onSnapshot(q, snap => {
      const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setHasMore(snap.size >= msgLimit);
      setMessages(msgs);
      if (loadingOlder.current) {
        // Keep the same message under the viewport after prepending older ones.
        loadingOlder.current = false;
        requestAnimationFrame(() => {
          const el = scrollRef.current;
          if (el) el.scrollTop = el.scrollHeight - prevHeight.current;
        });
      } else if (isAtBottom.current) {
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      } else {
        setUnread(u => u + 1);
      }
    });
    return unsub;
  }, [group.id, msgLimit]);

  function loadOlder() {
    const el = scrollRef.current;
    prevHeight.current = el ? el.scrollHeight : 0;
    loadingOlder.current = true;
    setMsgLimit(l => l + 40);
  }

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'groups', group.id), snap => {
      if (snap.exists()) {
        setTyping(snap.data().typing || {});
        setPinned(snap.data().pinned || null);
      }
    });
    return unsub;
  }, [group.id]);

  // The group's live quiz (banner + "join"). Re-checked every few seconds so the
  // banner disappears on its own once the quiz is over.
  useEffect(() => {
    let current = null;
    const unsub = subscribeQuiz(group.id, q => { current = q; setQuizLive(q && !isQuizStale(q) ? q : null); });
    const id = setInterval(() => setQuizLive(current && !isQuizStale(current) ? current : null), 5000);
    return () => { unsub(); clearInterval(id); };
  }, [group.id]);

  // The grove's progress this week, for the ring on its header button.
  useEffect(() => (groveOpen ? subscribeGrove(group.id, setGroveEntries) : undefined), [groveOpen, group.id]);

  function openQuizTool() {
    if (quizLive) setShowQuiz(true); else setShowQuizSetup(true);
  }

  // Watch this group's live session. Everyone in the room subscribes, joined or
  // not, so a session someone else started shows up immediately.
  useEffect(() => {
    startServerClock();
    const offSession = subscribeSession(group.id, setLiveSession);
    const offParts = subscribeParticipants(group.id, setSessionParts);
    return () => { offSession(); offParts(); };
  }, [group.id]);

  // Lazily load my subjects AND my cards the first time an import opens: the
  // cards are what lets the importer tell you how many are already there.
  useEffect(() => {
    if (!saveCard || subjects.length) return;
    getDoc(doc(db, 'users', user.uid, 'data', 'main'))
      .then(snap => {
        if (!snap.exists()) return;
        setSubjects(snap.data().subjects || []);
        setMyFlashcards(snap.data().flashcards || {});
      })
      .catch(e => reportSaveError(e, 'Groups — load my cards'));
  }, [saveCard, subjects.length, user.uid]);

  function handleTyping() {
    updateDoc(doc(db, 'groups', group.id), { [`typing.${user.uid}`]: pseudo }).catch(() => {});
    clearTimeout(typingRef.current);
    typingRef.current = setTimeout(() => {
      updateDoc(doc(db, 'groups', group.id), { [`typing.${user.uid}`]: null }).catch(() => {});
    }, 2000);
  }

  // Detect which members are @mentioned in a piece of text (returns their uids).
  function detectMentions(text) {
    if (!text) return [];
    const lower = text.toLowerCase();
    return Object.entries(group.members || {})
      .filter(([, m]) => m.pseudo && lower.includes(`@${m.pseudo.toLowerCase()}`))
      .map(([uid]) => uid);
  }

  async function send(extra = {}) {
    if ((!input.trim() && !extra.type) || sending) return;
    setSending(true);
    const sentAt = new Date().toISOString();
    const text = input.trim();
    const mentions = detectMentions(text);
    const replyMeta = replyTo && !extra.type
      ? { id: replyTo.id, pseudo: replyTo.pseudo, preview: replyTo.preview }
      : null;
    try {
      const msgRef = await addDoc(collection(db, 'groups', group.id, 'messages'), {
        uid: user.uid, pseudo, text, sentAt, reactions: {},
        ...(mentions.length ? { mentions } : {}),
        ...(replyMeta ? { replyTo: replyMeta } : {}),
        ...extra
      });
      // Push to the other members (the worker skips those who muted the group,
      // and turns it into an @mention alert for the members I mentioned).
      notifyGroup(user, { groupId: group.id, kind: 'message', messageId: msgRef.id });
      // Update the group's last-message preview (for the list).
      updateDoc(doc(db, 'groups', group.id), {
        lastMessage: { uid: user.uid, pseudo, text, type: extra.type || 'text', sentAt },
        [`typing.${user.uid}`]: null
      }).catch(() => {});
      setInput('');
      setReplyTo(null);
      setMention(null);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (e) { reportSaveError(e, 'Groups — send'); }
    setSending(false);
  }

  // Persist an edit to one of my own text messages.
  async function saveEdit() {
    const text = input.trim();
    if (!editing || !text) { setEditing(null); setInput(''); return; }
    try {
      await updateDoc(doc(db, 'groups', group.id, 'messages', editing.id), {
        text, editedAt: new Date().toISOString(), mentions: detectMentions(text),
      });
    } catch (e) { reportSaveError(e, 'Groups — edit'); }
    setEditing(null);
    setInput('');
  }

  // Begin editing a message: prefill the composer, drop any reply draft.
  function startEdit(msg) {
    setReplyTo(null);
    setEditing(msg);
    setInput(msg.text || '');
    setTimeout(() => inputRef.current?.focus(), 30);
  }

  function startReply(msg) {
    setEditing(null);
    setReplyTo({ id: msg.id, pseudo: msg.pseudo, preview: messagePreview(msg, t) });
    setTimeout(() => inputRef.current?.focus(), 30);
  }

  // Pin (replaces any existing pin) or unpin a message on the group doc.
  async function pinMessage(msg) {
    try {
      await updateDoc(doc(db, 'groups', group.id), {
        pinned: { id: msg.id, pseudo: msg.pseudo, preview: messagePreview(msg, t), byPseudo: pseudo }
      });
    } catch (e) { reportSaveError(e, 'Groups — pin'); }
  }
  async function unpinMessage() {
    try { await updateDoc(doc(db, 'groups', group.id), { pinned: deleteField() }); }
    catch (e) { reportSaveError(e, 'Groups — unpin'); }
  }

  // Scroll to a referenced message and flash it (reply/pin jump).
  function jumpTo(id) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return; // may be outside the loaded window
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.animate([{ background: 'var(--accent-subtle)' }, { background: 'transparent' }], { duration: 1400 });
  }

  // Insert a member mention at the current @-token in the composer.
  function pickMention(m) {
    setInput(prev => prev.replace(/@[\wÀ-ÿ'-]*$/, `@${m.pseudo} `));
    setMention(null);
    setTimeout(() => inputRef.current?.focus(), 20);
  }

  async function sendPoll(question, options) {
    await send({ type: 'poll', text: '', question, options, votes: {} });
  }

  /**
   * Start a live session for the group and announce it in the conversation.
   * The chat card is only an invitation: the session itself lives in the
   * Realtime Database, which is what makes the countdown shared.
   */
  async function handleCreateSession(cfg) {
    try {
      const res = await createSession(group.id, { uid: user.uid, pseudo, ...cfg });
      if (!res.ok) {
        notify('groups.sessionAlreadyLive', 'info');
        setShowNewSession(false);
        return;
      }
      await enterSession(res.session);
      setShowNewSession(false);
      // `duration` (total work minutes) and `participants` keep the card
      // readable by the existing group-stats computation.
      await send({
        type: 'focus',
        text: cfg.title
          ? t('groups.sessionInvite', { pseudo, title: cfg.title })
          : t('groups.sessionInviteNoTitle', { pseudo }),
        sessionId: res.session.id,
        title: cfg.title || '',
        workMin: cfg.workMin, breakMin: cfg.breakMin, rounds: cfg.rounds,
        duration: cfg.workMin * cfg.rounds,
        participants: { [user.uid]: pseudo },
      });
    } catch (e) { reportSaveError(e, 'Groups — create session'); }
  }

  /** Register as a live participant and start accruing focus time. */
  async function enterSession(session) {
    if (!session) return;
    await joinSession(group.id, user.uid, pseudo);
    // Re-joining the session I am already in must not reset my focus time.
    if (membership?.sessionId !== session.id) {
      setMembership({ groupId: group.id, groupName: group.name, sessionId: session.id });
    }
  }

  /** Opens the session full screen — the browser's own too, which only this click can ask for. */
  function openSessionFullscreen() {
    enterFullscreen();
    sessionFsEntered.current = true;
    setSessionFullscreen(true);
  }

  /** Switches between the focus and the classic full-screen views (remembered on this device). */
  function switchSessionView(view) {
    setSessionView(view);
    saveSessionView(view);
  }

  /** Leave early — the focus time already earned is still banked. */
  async function handleLeaveSession() {
    setSessionFullscreen(false);
    try { await bankMyGroupSession(user.uid, membership); }
    catch (e) { reportSaveError(e, 'Groups — leave session'); }
  }

  // Host controls. Each is a single write; the countdown itself never moves
  // over the wire — every client recomputes it from the new programme.
  async function runHostAction(fn) {
    try { await fn(); } catch (e) { reportSaveError(e, 'Groups — session control'); }
  }
  async function handleStartSession()  { await runHostAction(() => startSession(group.id)); }
  async function handlePauseSession()  { await runHostAction(() => pauseSession(group.id)); }
  async function handleResumeSession() { await runHostAction(() => resumeSession(group.id, liveSession)); }
  async function handleSkipPhase()     { await runHostAction(() => skipPhase(group.id, liveSession)); }
  async function handleCloseSession()  { await runHostAction(() => clearSession(group.id)); }

  async function handleEndSession() {
    await runHostAction(async () => {
      if (!window.confirm(t('groups.sessionEndConfirm'))) return;
      await endSession(group.id);
      // Leave a trace in the conversation, so members who were not looking at
      // the bar still see that the session was closed.
      await send({
        type: 'sessionEnd',
        text: t('groups.sessionEndedNotice', { pseudo }),
        title: liveSession?.title || '',
      });
    });
  }

  /**
   * Share one or more cards as a single deck message. A hand-written card goes
   * through the same path with a deck of one, so there is only one shape to
   * render and import.
   */
  async function sendDeck(cards, title) {
    const clean = (cards || [])
      .map(c => ({ q: String(c.q || '').trim(), a: String(c.a || '').trim() }))
      .filter(c => c.q && c.a)
      .slice(0, MAX_DECK_CARDS);
    if (!clean.length) return;
    await send({
      type: 'deck',
      text: t('groups.deckShared', { count: clean.length }),
      title: title || '',
      cards: clean,
      count: clean.length,
    });
  }

  // Register the share with the worker (it checks membership), then announce it.
  async function sendDocHere(d) {
    await shareDocToGroup(user, d.id, group.id, pseudo);
    await send({ type: 'doc', text: d.name, doc: docMessageSummary(d) });
    notifyGroup(user, { groupId: group.id, kind: 'doc', name: pseudo, detail: d.name });
  }

  async function sendLink(title, url) {
    await send({ type: 'link', text: '', title, url });
  }

  async function handleReact(msgId, emoji) {
    const msgRef = doc(db, 'groups', group.id, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const reactions = { ...(snap.data().reactions || {}) };
    if (reactions[user.uid] === emoji) delete reactions[user.uid];
    else reactions[user.uid] = emoji;
    await updateDoc(msgRef, { reactions });
  }

  async function handleDeleteMsg(msgId) {
    try { await deleteDoc(doc(db, 'groups', group.id, 'messages', msgId)); }
    catch (e) { reportSaveError(e); }
  }

  // Cast (or change) my vote on a poll message.
  async function handleVote(poll, optionIndex) {
    try {
      await updateDoc(doc(db, 'groups', group.id, 'messages', poll.id), {
        [`votes.${user.uid}`]: optionIndex
      });
    } catch (e) { reportSaveError(e, 'Groups — vote'); }
  }

  // Join a shared focus session; my pseudo is added to its live participants.
  async function handleJoinFocus(msg) {
    try {
      // Cards posted before live sessions existed have no `sessionId`: they
      // stay what they always were, a list of names.
      if (msg.sessionId && liveSession?.id === msg.sessionId) await enterSession(liveSession);
      await updateDoc(doc(db, 'groups', group.id, 'messages', msg.id), {
        [`participants.${user.uid}`]: pseudo
      });
    } catch (e) { reportSaveError(e, 'Groups — join focus'); }
  }

  // Open the destination picker for a shared flashcard.
  /**
   * Open the importer for a shared deck, or for a single legacy 'flashcard'
   * message — both end up as a list of { q, a }.
   */
  function handleSaveCard(msg) {
    const cards = msg.type === 'deck'
      ? (Array.isArray(msg.cards) ? msg.cards : [])
      : [{ q: msg.question, a: msg.answer }];
    setSaveCard({ cards: cards.filter(c => c?.q && c?.a), title: msg.title || '' });
  }

  // Copy a shared flashcard into the chosen subject/chapter bucket, matching
  // the storage shape `${subjectId}_${chapterIndex}` → [{ q, a, ok }].
  /**
   * Append a shared deck to one of my chapters, skipping cards already there.
   * (lib/deckImport).
   *
   * @returns {{ added: number, skipped: number }}
   */
  async function confirmImportDeck(cards, subjId, chapIdx) {
    try {
      const { added, skipped, flashcards } = await importDeck(user.uid, cards, subjId, chapIdx);
      if (flashcards) setMyFlashcards(flashcards);
      return { added, skipped };
    } catch (e) {
      reportSaveError(e, 'Groups — import deck');
      return { added: 0, skipped: 0 };
    }
  }

  const members     = Object.entries(group.members || {});
  const memberNames = new Set(members.map(([, m]) => (m.pseudo || '').toLowerCase()));
  const typingUsers = Object.entries(typing).filter(([uid, v]) => uid !== user.uid && !blocks.uids.has(uid) && v).map(([, v]) => v);
  // A quote and the pinned message only keep a name: these are the blocked people's, here.
  const hiddenNames = new Set([
    ...members.filter(([uid]) => blocks.uids.has(uid)).map(([, m]) => m.pseudo),
    ...messages.filter(m => blocks.uids.has(m.uid)).map(m => m.pseudo),
  ]);
  const showHidden = id => setShownIds(prev => new Set(prev).add(id));
  const reportMessage = m => askToReport({
    targetType: 'group', targetUid: m.uid, targetPseudo: m.pseudo, contentId: m.id, roomId: group.id,
  });
  const onlineCount = members.filter(([uid]) => onlineMembers[uid]).length;

  // Session state, recomputed on every render (the hook above ticks twice a
  // second): the remaining time is always derived from the shared clock, never
  // decremented, so it is identical on every participant's screen.
  const sessionPhase = phaseAt(liveSession, serverNow());
  const sessionRemainingPct = sessionPhase.phaseMs > 0 ? sessionPhase.leftMs / sessionPhase.phaseMs : 0;
  const joinedLiveSession = !!liveSession && membership?.sessionId === liveSession.id;
  // A finished session stays on screen for a few minutes (so the room sees it
  // ended), then gets out of the way even if the host never closed it.
  const sessionVisible = !!liveSession &&
    (sessionPhase.phase !== 'done' || serverNow() - sessionEndMs(liveSession) < 5 * 60000);

  // The session's full-screen view is closed — by its button, by leaving the
  // session, or because the session went away: give the browser's full screen back.
  const sessionOverlay = sessionFullscreen && joinedLiveSession;
  useEffect(() => {
    if (sessionOverlay || !sessionFsEntered.current) return;
    sessionFsEntered.current = false;
    exitFullscreen();
  }, [sessionOverlay]);

  /**
   * Invitations that have run their course.
   *
   * A "join the quiz" or "join the session" bubble is only useful while there
   * is something to join. Once the quiz is over or the session has ended, it
   * is a button that leads nowhere — so it leaves the conversation. Nothing is
   * deleted: the message stays in Firestore, it is simply not shown, which
   * keeps the history intact and needs no permission to write.
   *
   * A session is matched by the id it carries; a quiz carries none, so only
   * the most recent quiz bubble can be the live one.
   */
  const lastQuizMsgId = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].type === 'quiz') return messages[i].id;
    return null;
  })();
  const sessionRunning = sessionVisible && sessionPhase.phase !== 'done';
  const isSpentInvite = m => {
    if (m.type === 'quiz') return !quizLive || m.id !== lastQuizMsgId;
    if (m.type === 'focus') return !(sessionRunning && liveSession?.id === m.sessionId);
    return false;
  };
  const shownMessages = messages.filter(m => !isSpentInvite(m));

  // Members matching the current @-token (for the mention autocomplete).
  const mentionMatches = mention == null ? [] : members
    .filter(([, m]) => (m.pseudo || '').toLowerCase().startsWith(mention.query.toLowerCase()))
    .slice(0, 5);

  // Update composer text and detect an in-progress "@token" at the caret end.
  function onInputChange(value) {
    setInput(value);
    if (!editing) handleTyping();
    const m = value.match(/@([\wÀ-ÿ'-]*)$/);
    setMention(m ? { query: m[1] } : null);
  }

  // ── The group session, put forward ──
  // The header button and the first card of the tools sheet start a session,
  // or join / open the one there. 'none' also covers a finished session still
  // on screen: a new one can be started over it.
  const sessionState = !sessionVisible || sessionPhase.phase === 'done' ? 'none'
    : liveSession.pausedAt && sessionPhase.phase !== 'lobby' ? 'paused'
    : sessionPhase.phase; // 'lobby' | 'work' | 'break'
  function onSessionAction() {
    if (sessionState === 'none') setShowNewSession(true);
    else if (joinedLiveSession) openSessionFullscreen();
    else enterSession(liveSession);
  }
  const sessionPhaseName = sessionState === 'paused' ? t('groups.sessionPausedBy')
    : sessionState === 'break' ? t('groups.sessionPhaseBreak') : t('groups.sessionPhaseWork');
  const sessionDetail = sessionState === 'none' ? ''
    : sessionState === 'lobby'
      ? `${t('groups.sessionWaitingStart')} · ${t('groups.sessionInFocus', { count: Object.keys(sessionParts).length })}`
      : `${sessionPhaseName} · ${fmtLeft(sessionPhase.leftMs)} · ${t('groups.sessionInFocus', { count: Object.keys(sessionParts).length })}`;
  const sessionButtonLabel = sessionState === 'none' ? t('groups.sessionStart')
    : joinedLiveSession ? t('groups.sessionFullscreen') : t('groups.sessionJoin');

  // The grove's progress this week (0–100), for its ring and its tile.
  const memberIds = Array.isArray(group.memberIds) ? group.memberIds : Object.keys(group.members || {});
  const grovePct = groveEntries ? groveState(groveEntries, memberIds, user.uid).pct : 0;

  // What the "+" sheet offers, after the session. Closed tools (lib/features) are left out.
  const tools = [
    ...(quizOpen ? [{ id: 'quiz', Icon: Trophy, label: t('quiz.tool'), tone: 'var(--xp-color, var(--accent))',
      desc: quizLive ? t('groups.toolQuizLive') : t('groups.toolQuizDesc'), onClick: openQuizTool }] : []),
    { id: 'poll', Icon: ChartColumn, label: t('groups.poll'), tone: 'var(--accent)',
      desc: t('groups.toolPollDesc'), onClick: () => setShowPoll(true) },
    { id: 'cards', Icon: Layers, label: t('groups.toolCards'), tone: 'var(--warning)',
      desc: t('groups.toolCardsDesc'), onClick: () => setShowCardShare(true) },
    ...(docsEnabled ? [{ id: 'doc', Icon: FolderOpen, label: t('groups.document'), tone: 'var(--accent)',
      desc: t('groups.toolDocDesc'), onClick: () => setShowDocPicker(true) }] : []),
    { id: 'link', Icon: Link, label: t('groups.link'), tone: 'var(--text-secondary)',
      desc: t('groups.toolLinkDesc'), onClick: () => setShowLinkShare(true) },
    ...(groveOpen ? [{ id: 'grove', Icon: Trees, label: t('grove.tool'), tone: 'var(--success)',
      desc: t('groups.toolGroveDesc', { pct: grovePct }), onClick: () => setShowGrove(true) }] : []),
  ];

  return (
    <div style={{ display: 'flex', gap: 12, height: '76vh' }} className="group-chat-row">
    <motion.div className={`group-chat-inner ${chat.shell}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>

      {/* Header: who, how many are here, and the group session first among the actions */}
      <div className={chat.head}>
        <button type="button" className={chat.back} onClick={onClose} aria-label={t('common.back')} title={t('common.back')}>
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <button type="button" className={chat.identity} onClick={() => setShowMembers(true)}>
          <span className={chat.emblem} aria-hidden="true"><GroupEmblem emoji={group.emoji} size={20} /></span>
          <span className={chat.headText}>
            <span className={chat.headName}>{group.name}</span>
            <span className={chat.headSub}>
              <span className={chat.onlineDot} data-off={onlineCount ? undefined : ''} aria-hidden="true" />
              {t('groups.nOnline', { count: onlineCount })} · {t('groups.membersCount', { count: members.length })}
            </span>
          </span>
        </button>

        <div className={chat.actions}>
          {sessionsOpen && (
            <button type="button" className={chat.sessionBtn} data-state={sessionState} onClick={onSessionAction}
              aria-label={sessionButtonLabel} title={sessionState === 'none' ? sessionButtonLabel : sessionDetail}>
              {sessionState === 'none'
                ? <Timer size={16} strokeWidth={2.4} aria-hidden="true" />
                : <span className={chat.sessionDot} aria-hidden="true" />}
              {sessionState === 'none' && <span className={chat.sessionLabel}>{t('groups.headSession')}</span>}
              {sessionState === 'lobby' && <span className={chat.sessionLabel}>{t('groups.headLobby')}</span>}
              {sessionState !== 'none' && sessionState !== 'lobby' && (
                <span className={chat.sessionTime}>{fmtLeft(sessionPhase.leftMs)}</span>
              )}
              {sessionState !== 'none' && !joinedLiveSession && (
                <span className={chat.sessionLabel}>· {t('groups.sessionJoin')}</span>
              )}
            </button>
          )}
          {groveOpen && (
            <button type="button" className={`${chat.iconBtn} ${chat.grove} ${chat.hideNarrow}`} onClick={() => setShowGrove(true)}
              aria-label={`${t('grove.title')} · ${grovePct} %`} title={`${t('grove.title')} · ${grovePct} %`}>
              <svg className={chat.groveRing} viewBox="0 0 30 30" aria-hidden="true">
                <circle cx="15" cy="15" r="13.5" fill="none" stroke="var(--border)" strokeWidth="2" />
                <circle cx="15" cy="15" r="13.5" fill="none" stroke="var(--success)" strokeWidth="2" strokeLinecap="round"
                  strokeDasharray={`${(grovePct / 100) * 84.8} 84.8`} transform="rotate(-90 15 15)" />
              </svg>
              <Trees size={15} aria-hidden="true" />
            </button>
          )}
          {docsEnabled && (
            <button type="button" className={chat.iconBtn} onClick={() => setShowGroupDocs(true)}
              aria-label={t('docs.groupDocsTitle')} title={t('docs.groupDocsTitle')}>
              <FolderOpen size={17} aria-hidden="true" />
            </button>
          )}
          <MuteButton user={user} type="groups" id={group.id} />
          <button type="button" className={chat.faces} onClick={() => setShowMembers(true)}
            aria-label={t('groups.membersCount', { count: members.length })}>
            {members.slice(0, 4).map(([uid, m]) => (
              <Avatar key={uid} name={m.pseudo} size={26} color={`hsl(${(uid.charCodeAt(0) * 47) % 360},60%,50%)`}
                online={!!onlineMembers[uid]} photoURL={m.photoURL || null} />
            ))}
            {members.length > 4 && <span className={chat.more}>+{members.length - 4}</span>}
          </button>
        </div>
      </div>

      {/* Pinned message */}
      {pinned && (
        <div className={chat.band} role="button" tabIndex={0} onClick={() => jumpTo(pinned.id)}
          onKeyDown={e => e.target === e.currentTarget && openOnKey(e, () => jumpTo(pinned.id))}>
          <Pin size={15} className={chat.bandIcon} aria-hidden="true" />
          <span className={chat.bandText}>
            <span className={chat.bandLabel}>{t('groups.pinned')}</span>
            <span className={chat.bandLine}>{hiddenNames.has(pinned.pseudo) ? t('safety.hiddenMessage') : pinned.preview}</span>
          </span>
          <button type="button" className={chat.dismiss} onClick={e => { e.stopPropagation(); unpinMessage(); }}
            title={t('groups.unpin')} aria-label={t('groups.unpin')}>
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Live quiz and live session — above the conversation while they run */}
      <AnimatePresence>
        {quizLive && (
          <button type="button" className={chat.band} onClick={() => setShowQuiz(true)}>
            <Trophy size={16} className={chat.bandIcon} aria-hidden="true" />
            <span className={chat.bandText}>
              <span className={chat.bandLabel}>{t('quiz.banner')}</span>
              <span className={chat.bandLine}>{quizLive.title}</span>
            </span>
            <span className={chat.bandAction}>{t('quiz.open')}</span>
          </button>
        )}
        {sessionVisible && (
          <GroupSessionBar
            session={liveSession}
            participants={sessionParts}
            phase={sessionPhase.phase}
            round={sessionPhase.round}
            leftMs={sessionPhase.leftMs}
            remainingPct={sessionRemainingPct}
            paused={!!liveSession.pausedAt}
            joined={joinedLiveSession}
            isHost={liveSession.hostUid === user.uid}
            ringStyle={prefs?.ringStyle || 'default'}
            onJoin={() => enterSession(liveSession)}
            onLeave={handleLeaveSession}
            onPause={handlePauseSession}
            onResume={handleResumeSession}
            onSkip={handleSkipPhase}
            onEnd={handleEndSession}
            onClose={handleCloseSession}
            onStart={handleStartSession}
            onFullscreen={openSessionFullscreen}
          />
        )}
      </AnimatePresence>

      {/* Messages */}
      <div ref={scrollRef} className={chat.stream} onScroll={e => {
        const el = e.currentTarget;
        isAtBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        if (isAtBottom.current) setUnread(0);
      }}>
        {/* The running session, impossible to scroll past — only when the
            header has no session button (sessions closed from the console):
            otherwise that button already shows the time left and the action. */}
        <AnimatePresence>
          {!sessionsOpen && sessionVisible && sessionPhase.phase !== 'done' && (
            <SessionSpotlight
              session={liveSession}
              phase={sessionPhase.phase}
              round={sessionPhase.round}
              leftMs={sessionPhase.leftMs}
              paused={!!liveSession.pausedAt}
              joined={joinedLiveSession}
              onJoin={() => enterSession(liveSession)}
              onOpen={openSessionFullscreen} />
          )}
        </AnimatePresence>

        {hasMore && messages.length > 0 && (
          <button type="button" className={chat.loadOlder} onClick={loadOlder}>{t('groups.loadOlder')}</button>
        )}
        {shownMessages.length === 0 ? (
          <div className={chat.empty}>
            <span className={chat.emptyIcon}><MessagesSquare size={30} strokeWidth={1.8} aria-hidden="true" /></span>
            {t('groups.beFirst')}
          </div>
        ) : shownMessages.map((m, i) => {
          const isMe = m.uid === user.uid;
          const prev = shownMessages[i - 1];
          const next = shownMessages[i + 1];
          const showDate = !prev || new Date(m.sentAt).toDateString() !== new Date(prev.sentAt).toDateString();
          const showAv = prev?.uid !== m.uid || showDate;
          const showTm = next?.uid !== m.uid || !next;
          return (
            <Fragment key={m.id}>
              {showDate && (
                <div className={chat.datePill}>{formatDate(m.sentAt, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
              )}
              {isErased(m) ? (
                <ErasedMessage msg={m} first={showAv} time={showTm ? formatFullTime(m.sentAt, formatDate) : ''} />
              ) : blocks.uids.has(m.uid) && !shownIds.has(m.id) ? (
                <HiddenMessage msg={m} onShow={showHidden} />
              ) : m.type === 'sessionEnd' ? (
                // A session closing is an event, not someone talking: a centred notice.
                <div className={chat.notice}>
                  <Square size={11} strokeWidth={2.4} aria-hidden="true" />
                  {m.title ? `${m.text} · ${m.title}` : m.text}
                </div>
              ) : (
                <MessageBubble msg={m} isMe={isMe} showAvatar={showAv} showTime={showTm}
                  onReact={handleReact} onDelete={handleDeleteMsg} onViewUser={setViewUser}
                  myUid={user.uid} onVote={handleVote} onJoinFocus={handleJoinFocus} onSaveCard={handleSaveCard}
                  onReply={startReply} onEdit={startEdit} onPin={pinMessage} onReport={reportMessage} onJumpTo={jumpTo}
                  memberNames={memberNames} hiddenNames={hiddenNames}
                  mentionsMe={Array.isArray(m.mentions) && m.mentions.includes(user.uid)}
                  user={user} onOpenDoc={docsEnabled ? setOpenDocMsg : undefined} onOpenQuiz={() => setShowQuiz(true)} />
              )}
            </Fragment>
          );
        })}
        <TypingIndicator typingUsers={typingUsers} />
        <div ref={bottomRef} />
      </div>

      <AnimatePresence>
        {unread > 0 && !isAtBottom.current && (
          <motion.button type="button" className={chat.newMessages} style={{ x: '-50%' }}
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
            onClick={() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); setUnread(0); }}>
            {t('groups.newMessages', { count: unread })}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Reply / edit banner */}
      {(replyTo || editing) && (
        <div className={chat.replyBar}>
          {editing
            ? <Pencil size={15} color="var(--accent)" aria-hidden="true" style={{ flexShrink: 0 }} />
            : <Reply size={15} color="var(--accent)" aria-hidden="true" style={{ flexShrink: 0 }} />}
          <div className={chat.replyText}>
            <div className={chat.replyLabel}>
              {editing ? t('groups.editingMessage') : t('groups.replyingTo', { pseudo: replyTo.pseudo })}
            </div>
            <div className={chat.replyLine}>{editing ? editing.text : replyTo.preview}</div>
          </div>
          <button type="button" className={chat.dismiss} onClick={() => { setReplyTo(null); setEditing(null); setInput(''); }}
            aria-label={t('common.cancel')} title={t('common.cancel')}>
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Composer: the tools sheet ("+"), the message, send */}
      <div className={chat.composer}>
        {/* @mention autocomplete */}
        <AnimatePresence>
          {mentionMatches.length > 0 && (
            <motion.div className={chat.mentions} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>
              {mentionMatches.map(([uid, m]) => (
                <button key={uid} type="button" className={chat.mentionRow} onClick={() => pickMention(m)}>
                  <Avatar name={m.pseudo} size={24} color={`hsl(${(uid.charCodeAt(0) * 47) % 360},60%,50%)`} photoURL={m.photoURL || null} />
                  {m.pseudo}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <ChatToolSheet open={showTools} onClose={() => setShowTools(false)} tools={tools}
          session={sessionsOpen ? {
            state: sessionState, joined: joinedLiveSession, title: liveSession?.title || '', detail: sessionDetail,
          } : null}
          onSession={onSessionAction} />

        <button type="button" className={chat.toolsBtn} onClick={() => setShowTools(v => !v)}
          aria-expanded={showTools} aria-label={t('groups.toolsTitle')} title={t('groups.toolsTitle')}>
          <Plus size={20} aria-hidden="true" />
        </button>
        <div className={chat.field}>
          <textarea ref={inputRef} value={input} rows={1}
            onChange={e => onInputChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') { setReplyTo(null); setEditing(null); setInput(''); setMention(null); return; }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); editing ? saveEdit() : send(); }
            }}
            placeholder={t('groups.messagePlaceholder')} aria-label={t('groups.messagePlaceholder')} />
        </div>
        <button type="button" className={chat.send} data-ready={input.trim() ? '' : undefined}
          onClick={() => editing ? saveEdit() : send()} disabled={!input.trim() || sending}
          aria-label={editing ? t('common.save') : t('groups.send')} title={editing ? t('common.save') : t('groups.send')}>
          {editing ? <Check size={18} aria-hidden="true" /> : <SendHorizontal size={18} aria-hidden="true" />}
        </button>
      </div>

      <AnimatePresence>
        {showPoll && <PollModal onSend={sendPoll} onClose={() => setShowPoll(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {saveCard && <ImportDeckModal cards={saveCard.cards} title={saveCard.title}
          subjects={subjects} flashcards={myFlashcards}
          onConfirm={confirmImportDeck} onClose={() => setSaveCard(null)} />}
      </AnimatePresence>

      <AnimatePresence>
        {showCardShare && <ShareDeckModal user={user} onSend={sendDeck} onClose={() => setShowCardShare(false)} />}
      </AnimatePresence>

      <AnimatePresence>
        {showLinkShare && <LinkShareModal onSend={sendLink} onClose={() => setShowLinkShare(false)} />}
        {showQuizSetup && (
          <QuizSetupModal user={user} groupId={group.id} pseudo={pseudo}
            deckMessages={messages.filter(m => m.type === 'deck')}
            onClose={() => setShowQuizSetup(false)}
            onCreated={({ title }) => {
              setShowQuizSetup(false);
              setShowQuiz(true);
              send({ type: 'quiz', text: title });
              notifyGroup(user, { groupId: group.id, kind: 'quiz', name: pseudo, detail: title });
            }} />
        )}
        {showQuiz && <LiveQuiz user={user} groupId={group.id} pseudo={pseudo} onClose={() => setShowQuiz(false)} />}
        {showGrove && (
          <GroupGrove user={user} group={group} onClose={() => setShowGrove(false)}
            onStartSession={sessionsOpen && sessionState === 'none'
              ? () => { setShowGrove(false); setShowNewSession(true); } : undefined} />
        )}
        {showDocPicker && <GroupDocPicker user={user} groupId={group.id} onPick={sendDocHere} onClose={() => setShowDocPicker(false)} />}
        {showGroupDocs && (
          <GroupDocsPanel user={user} group={group} onClose={() => setShowGroupDocs(false)}
            onShareNew={() => { setShowGroupDocs(false); setShowDocPicker(true); }} />
        )}
        {openDocMsg && (
          <DocViewer user={user} index={0} onIndexChange={() => {}} onClose={() => setOpenDocMsg(null)}
            docs={[{ ...openDocMsg.doc, sharedBy: openDocMsg.pseudo, mine: openDocMsg.uid === user.uid, createdAt: openDocMsg.sentAt }]} />
        )}
      </AnimatePresence>

      {/* Members panel — MOBILE: sliding overlay */}
      <AnimatePresence>
        {showMembers && !isDesktop && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => e.target === e.currentTarget && setShowMembers(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.5)', backdropFilter: 'blur(4px)', zIndex: 950, display: 'flex', justifyContent: 'flex-end' }}>
            <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              style={{ width: 300, maxWidth: '85%', height: '100%', background: 'var(--bg-modal)', borderLeft: '1px solid var(--border-strong)', display: 'flex', flexDirection: 'column', padding: '1.2rem', gap: 14, overflowY: 'auto' }}>
              <MembersPanel group={group} user={user} members={members} onlineMembers={onlineMembers}
                onClose={() => setShowMembers(false)} onLeave={onLeave} onDelete={onDelete} closeChat={onClose}
                onViewUser={setViewUser} messages={messages} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>

    {/* Members panel — DESKTOP: right column */}
    <AnimatePresence>
      {showMembers && isDesktop && (
        <motion.div initial={{ width: 0, opacity: 0 }} animate={{ width: 300, opacity: 1 }} exit={{ width: 0, opacity: 0 }}
          style={{ flexShrink: 0, height: '100%', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: 300, background: 'var(--bg-modal)', border: '1px solid var(--border)', borderRadius: 18, display: 'flex', flexDirection: 'column', padding: '1.2rem', gap: 14, overflowY: 'auto', boxSizing: 'border-box' }}>
            <MembersPanel group={group} user={user} members={members} onlineMembers={onlineMembers}
              onClose={() => setShowMembers(false)} onLeave={onLeave} onDelete={onDelete} closeChat={onClose}
              onViewUser={setViewUser} messages={messages} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>

    <AnimatePresence>
      {viewUser && (
        <UserProfileModal targetUid={viewUser.uid} targetPseudo={viewUser.pseudo}
          user={user} online={!!onlineMembers[viewUser.uid]}
          onOpenConv={onOpenConv}
          onClose={() => setViewUser(null)} />
      )}
    </AnimatePresence>

    {/* Session creation + immersive countdown */}
    <AnimatePresence>
      {showNewSession && (
        <NewSessionModal onClose={() => setShowNewSession(false)} onCreate={handleCreateSession} />
      )}
    </AnimatePresence>
    {sessionOverlay && sessionView === 'focus' && (
      <SessionFocusView
        session={liveSession}
        participants={sessionParts}
        phase={sessionPhase.phase}
        round={sessionPhase.round}
        leftMs={sessionPhase.leftMs}
        phaseMs={sessionPhase.phaseMs}
        paused={!!liveSession.pausedAt}
        isHost={liveSession.hostUid === user.uid}
        onStart={handleStartSession}
        onPause={handlePauseSession}
        onResume={handleResumeSession}
        onExit={() => setSessionFullscreen(false)}
        onSwitchView={() => switchSessionView('classic')}
      />
    )}
    <AnimatePresence>
      {sessionOverlay && sessionView === 'classic' && (
        <SessionFullscreen
          session={liveSession}
          participants={sessionParts}
          phase={sessionPhase.phase}
          round={sessionPhase.round}
          leftMs={sessionPhase.leftMs}
          remainingPct={sessionRemainingPct}
          paused={!!liveSession.pausedAt}
          isHost={liveSession.hostUid === user.uid}
          ringStyle={prefs?.ringStyle || 'default'}
          myFocusMs={myFocusMs}
          onExit={() => setSessionFullscreen(false)}
          onStart={handleStartSession}
          onPause={handlePauseSession}
          onResume={handleResumeSession}
          onSkip={handleSkipPhase}
          onEnd={handleEndSession}
          onSwitchView={() => switchSessionView('focus')}
        />
      )}
    </AnimatePresence>
    </div>
  );
}

/** A conversation row is a button for the keyboard too: Enter or Space opens it. */
function openOnKey(e, open) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  open();
}

function FriendRow({ friend, user, online, preview, unread = 0, onOpen }) {
  const { t, formatDate } = useTranslation();
  const mutes = useMutes();
  const fColor = `hsl(${(friend.uid?.charCodeAt(0) * 47 || 0) % 360},60%,50%)`;
  let text = t('groups.startConv');
  if (preview) {
    const who = preview.uid === user.uid ? t('groups.you') : friend.pseudo;
    text = `${who} : ${lastMessageLabel(preview, t)}`;
  }
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      whileHover={{ background: 'var(--bg-card-hover)' }}
      onClick={onOpen} role="button" tabIndex={0} onKeyDown={e => openOnKey(e, onOpen)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 12px', borderRadius: 12, cursor: 'pointer', background: 'transparent', transition: 'background .12s' }}>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <Avatar name={friend.pseudo} size={48} color={fColor} online={online} photoURL={friend.photoURL || null} />
        {unread > 0 && (
          <span style={{ position: 'absolute', top: -3, right: -3, width: 14, height: 14, borderRadius: '50%', background: 'var(--accent)', border: '2px solid var(--bg-base)' }} />
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
            <span style={{ fontSize: '.9rem', fontWeight: unread > 0 ? 800 : 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {friend.pseudo}
            </span>
            {mutes.users.has(friend.uid) && <BellOff size={12} color="var(--text-muted)" aria-label={t('mute.muted')} style={{ flexShrink: 0 }} />}
          </span>
          {preview?.sentAt && (
            <span style={{ fontSize: '.62rem', color: unread > 0 ? 'var(--accent)' : 'var(--text-muted)', flexShrink: 0, fontWeight: unread > 0 ? 700 : 400 }}>
              {formatTime(preview.sentAt, t, formatDate)}
            </span>
          )}
        </div>
        <div style={{ fontSize: '.74rem', color: unread > 0 ? 'var(--text-secondary)' : 'var(--text-muted)', fontWeight: unread > 0 ? 600 : 400, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {text}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * A conversation between two friends. It has the group's tools (the "+"
 * sheet): a shared focus session, a live quiz, polls, decks, documents, links
 * and a bamboo grove for two. What is live sits in the conversation's own room
 * (lib/duoRoom); what is shared is a message with the same fields as in a group.
 */
function PrivateChat({ friend, user, prefs, onClose, onRead }) {
  const { t, formatDate } = useTranslation();
  const [messages, setMessages] = useState([]);
  useReadWhileOpen(messages, user.uid, onRead);
  const [input, setInput]       = useState('');
  const [sending, setSending]   = useState(false);
  const friendOnline = !!useOnline()[friend.uid];
  const [friendTyping, setFriendTyping] = useState(false);
  const [viewProfile, setViewProfile]   = useState(false);
  const bottomRef = useRef(null);
  const inputRef  = useRef(null);
  const typingRef = useRef(null);
  const isAtBottom = useRef(true);
  const pseudo = user.displayName || user.email?.split('@')[0] || 'Anonyme';
  const convId = convIdFor(user.uid, friend.uid);
  const roomId = duoRoomId(user.uid, friend.uid);
  // The grove and the documents speak of a "group": this one has two members.
  const duo = useMemo(() => ({
    id: roomId, name: friend.pseudo, memberIds: [user.uid, friend.uid],
    members: { [user.uid]: { pseudo }, [friend.uid]: { pseudo: friend.pseudo, photoURL: friend.photoURL || null } },
  }), [roomId, user.uid, pseudo, friend.uid, friend.pseudo, friend.photoURL]);

  // Tools an administrator can close from the console (lib/features.js).
  const quizOpen = useFeature('quiz');
  const sessionsOpen = useFeature('groupSessions');
  const groveOpen = useFeature('groupGrove');
  const documentsOpen = useFeature('documents');
  const docsEnabled = isDocsAvailable() && documentsOpen;
  const [showTools, setShowTools] = useState(false);
  // The window open over the conversation: 'poll' | 'cards' | 'link' | 'doc' | 'quizSetup' | 'quiz' | 'grove' | null.
  const [panel, setPanel] = useState(null);
  const [openDocMsg, setOpenDocMsg] = useState(null);
  const [quizLive, setQuizLive] = useState(null);
  const [grovePct, setGrovePct] = useState(0);
  // A shared deck awaiting a destination, with my subjects and cards for the picker.
  const [importing, setImporting] = useState(null); // { cards, title, subjects, flashcards }

  const room = useRoomSession({
    roomId, roomName: friend.pseudo, user, pseudo,
    onCreated: (session, cfg) => send({
      type: 'focus',
      text: cfg.title ? t('groups.duoInviteTitled', { pseudo, title: cfg.title }) : t('groups.duoInvite', { pseudo }),
      sessionId: session.id, title: cfg.title || '',
      workMin: cfg.workMin, breakMin: cfg.breakMin, rounds: cfg.rounds, duration: cfg.workMin * cfg.rounds,
      participants: { [user.uid]: pseudo },
    }),
    onEnded: session => send({
      type: 'sessionEnd', text: t('groups.sessionEndedNotice', { pseudo }), title: session?.title || '',
    }),
  });

  useEffect(() => subscribeQuiz(roomId, q => setQuizLive(q && !isQuizStale(q) ? q : null)), [roomId]);
  useEffect(() => subscribeGrove(roomId, entries =>
    setGrovePct(entries ? groveState(entries, [user.uid, friend.uid], user.uid).pct : 0)), [roomId, user.uid, friend.uid]);

  const fColor = `hsl(${(friend.uid?.charCodeAt(0) * 47 || 0) % 360},60%,50%)`;

  // Listen to conversation messages.
  useEffect(() => {
    const q = query(collection(db, 'privateMessages', convId, 'messages'), orderBy('sentAt', 'asc'));
    const unsub = onSnapshot(q, snap => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      if (isAtBottom.current) setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    });
    return unsub;
  }, [convId]);

  // Whether the friend is typing.
  useEffect(() => {
    const unsub = onValue(dbRef(rtdb, `privateTyping/${convId}/${friend.uid}`), snap => {
      setFriendTyping(!!snap.val());
    });
    return unsub;
  }, [convId, friend.uid]);

  // Signal that we're typing (cleared after 2s of inactivity).
  function handleTyping() {
    const myRef = dbRef(rtdb, `privateTyping/${convId}/${user.uid}`);
    set(myRef, true);
    onDisconnect(myRef).remove();
    clearTimeout(typingRef.current);
    typingRef.current = setTimeout(() => set(myRef, false), 2000);
  }

  /** Sends what is typed, or something shared (`extra`: its type and fields, as in a group). */
  async function send(extra = null) {
    if ((!input.trim() && !extra) || sending) return;
    setSending(true);
    const sentAt = new Date().toISOString();
    try {
      const msgRef = await addDoc(collection(db, 'privateMessages', convId, 'messages'), {
        uid: user.uid, pseudo, text: input.trim(), sentAt, reactions: {}, ...extra,
      });
      notifyUser(user, { kind: 'dm', toUid: friend.uid, messageId: msgRef.id });
      set(dbRef(rtdb, `privateTyping/${convId}/${user.uid}`), false);
      if (!extra) setInput('');
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (e) {
      // Refused by the rules: they blocked me. Said without saying why.
      reportError(e, 'Private chat — send', e.code === 'permission-denied' ? 'safety.messageRefused' : undefined);
    }
    setSending(false);
  }

  async function handleReact(msgId, emoji) {
    const msgRef = doc(db, 'privateMessages', convId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const reactions = { ...(snap.data().reactions || {}) };
    if (reactions[user.uid] === emoji) delete reactions[user.uid];
    else reactions[user.uid] = emoji;
    await updateDoc(msgRef, { reactions });
  }

  async function handleDeleteMsg(msgId) {
    try { await deleteDoc(doc(db, 'privateMessages', convId, 'messages', msgId)); }
    catch (e) { reportSaveError(e); }
  }

  const reportMessage = m => askToReport({
    targetType: 'dm', targetUid: m.uid, targetPseudo: m.pseudo || friend.pseudo, contentId: m.id, roomId: convId,
  });

  /** One field of a message both of us may write (a vote, a place in a session). */
  const mark = (msgId, field, value) =>
    updateDoc(doc(db, 'privateMessages', convId, 'messages', msgId), { [`${field}.${user.uid}`]: value })
      .catch(e => reportSaveError(e, `Private chat — ${field}`));

  async function handleJoinFocus(msg) {
    if (msg.sessionId && room.session?.id === msg.sessionId) await room.join();
    await mark(msg.id, 'participants', pseudo);
  }

  function sendDeck(cards, title) {
    const clean = (cards || [])
      .map(c => ({ q: String(c.q || '').trim(), a: String(c.a || '').trim() }))
      .filter(c => c.q && c.a)
      .slice(0, MAX_DECK_CARDS);
    return clean.length
      ? send({ type: 'deck', text: t('groups.deckShared', { count: clean.length }), title: title || '', cards: clean, count: clean.length })
      : undefined;
  }

  // The worker lets the two of us read the document, then it is announced.
  async function sendDocHere(d) {
    await shareDocToGroup(user, d.id, roomId, pseudo);
    await send({ type: 'doc', text: d.name, doc: docMessageSummary(d) });
  }

  /** Opens the importer, with my subjects and the cards I already have. */
  async function openImport(msg) {
    const cards = (msg.type === 'deck' ? msg.cards || [] : [{ q: msg.question, a: msg.answer }]).filter(c => c?.q && c?.a);
    try {
      const mine = (await getDoc(doc(db, 'users', user.uid, 'data', 'main'))).data() || {};
      setImporting({ cards, title: msg.title || '', subjects: mine.subjects || [], flashcards: mine.flashcards || {} });
    } catch (e) { reportSaveError(e, 'Private chat — load my cards'); }
  }
  async function confirmImport(cards, subjId, chapIdx) {
    try {
      const { added, skipped, flashcards } = await importDeck(user.uid, cards, subjId, chapIdx);
      if (flashcards) setImporting(i => i && { ...i, flashcards });
      return { added, skipped };
    } catch (e) {
      reportSaveError(e, 'Private chat — import deck');
      return { added: 0, skipped: 0 };
    }
  }

  // An invitation to something that is over leads nowhere: it is not shown
  // (nothing is deleted), as in a group.
  const lastQuizId = messages.findLast(m => m.type === 'quiz')?.id;
  const shownMessages = messages.filter(m => (
    m.type === 'quiz' ? quizLive && m.id === lastQuizId
      : m.type === 'focus' ? room.running && room.session?.id === m.sessionId
      : true));

  const tools = [
    ...(quizOpen ? [{ id: 'quiz', Icon: Trophy, label: t('quiz.tool'), tone: 'var(--xp-color, var(--accent))',
      desc: t(quizLive ? 'groups.toolQuizLive' : 'groups.toolQuizDesc'), onClick: () => setPanel(quizLive ? 'quiz' : 'quizSetup') }] : []),
    { id: 'poll', Icon: ChartColumn, label: t('groups.poll'), tone: 'var(--accent)',
      desc: t('groups.duoPollDesc'), onClick: () => setPanel('poll') },
    { id: 'cards', Icon: Layers, label: t('groups.toolCards'), tone: 'var(--warning)',
      desc: t('groups.toolCardsDesc'), onClick: () => setPanel('cards') },
    ...(docsEnabled ? [{ id: 'doc', Icon: FolderOpen, label: t('groups.document'), tone: 'var(--accent)',
      desc: t('groups.toolDocDesc'), onClick: () => setPanel('doc') }] : []),
    { id: 'link', Icon: Link, label: t('groups.link'), tone: 'var(--text-secondary)',
      desc: t('groups.toolLinkDesc'), onClick: () => setPanel('link') },
    ...(groveOpen ? [{ id: 'grove', Icon: Trees, label: t('grove.tool'), tone: 'var(--success)',
      desc: t('groups.toolGroveDesc', { pct: grovePct }), onClick: () => setPanel('grove') }] : []),
  ];
  const closePanel = () => setPanel(null);
  const sessionLabel = t(room.state === 'none' ? 'groups.sessionStart' : room.joined ? 'groups.sessionFullscreen' : 'groups.sessionJoin');

  return (
    <div style={{ display: 'flex', gap: 12, height: '76vh' }} className="group-chat-row">
    <motion.div className={`group-chat-inner ${chat.shell}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>

      {/* Header */}
      <div className={chat.head}>
        <button type="button" className={chat.back} onClick={onClose} aria-label={t('common.back')} title={t('common.back')}>
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <button type="button" className={chat.identity} onClick={() => setViewProfile(true)}>
          <Avatar name={friend.pseudo} size={40} color={fColor} online={friendOnline} photoURL={friend.photoURL || null} />
          <span className={chat.headText}>
            <span className={chat.headName}>{friend.pseudo}</span>
            <span className={chat.headSub}>
              {friendTyping ? t('groups.typing', { count: 1 }) : <PresenceLabel online={friendOnline} />}
            </span>
          </span>
        </button>
        <div className={chat.actions}>
          {sessionsOpen && (
            <button type="button" className={chat.sessionBtn} data-state={room.state} onClick={room.act}
              aria-label={sessionLabel} title={room.detail || sessionLabel}>
              {room.state === 'none'
                ? <Timer size={16} strokeWidth={2.4} aria-hidden="true" />
                : <span className={chat.sessionDot} aria-hidden="true" />}
              {room.state === 'none' || room.state === 'lobby'
                ? <span className={chat.sessionLabel}>{t(room.state === 'none' ? 'groups.headSession' : 'groups.headLobby')}</span>
                : <span className={chat.sessionTime}>{fmtLeft(room.phase.leftMs)}</span>}
            </button>
          )}
          <MuteButton user={user} type="users" id={friend.uid} />
          <button type="button" className={chat.iconBtn} onClick={() => askToBlock({ uid: friend.uid, pseudo: friend.pseudo })}
            aria-label={t('safety.block')} title={t('safety.block')}>
            <Ban size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {quizLive && (
        <button type="button" className={chat.band} onClick={() => setPanel('quiz')}>
          <Trophy size={16} className={chat.bandIcon} aria-hidden="true" />
          <span className={chat.bandText}>
            <span className={chat.bandLabel}>{t('quiz.banner')}</span>
            <span className={chat.bandLine}>{quizLive.title}</span>
          </span>
          <span className={chat.bandAction}>{t('quiz.open')}</span>
        </button>
      )}
      <RoomSessionBar room={room} ringStyle={prefs?.ringStyle} />

      {/* Messages */}
      <div className={chat.stream} onScroll={e => {
        const el = e.currentTarget;
        isAtBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}>
        {shownMessages.length === 0 ? (
          <div className={chat.empty}>
            <span className={chat.emptyIcon}><MessagesSquare size={30} strokeWidth={1.8} aria-hidden="true" /></span>
            {t('groups.startConvWith', { pseudo: friend.pseudo })}
          </div>
        ) : shownMessages.map((m, i) => {
          const isMe = m.uid === user.uid;
          const prev = shownMessages[i - 1];
          const next = shownMessages[i + 1];
          const showDate = !prev || new Date(m.sentAt).toDateString() !== new Date(prev.sentAt).toDateString();
          const showAv = prev?.uid !== m.uid || showDate;
          const showTm = next?.uid !== m.uid || !next;
          return (
            <Fragment key={m.id}>
              {showDate && (
                <div className={chat.datePill}>{formatDate(m.sentAt, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
              )}
              {isErased(m) ? (
                <ErasedMessage msg={m} first={showAv} time={showTm ? formatFullTime(m.sentAt, formatDate) : ''} />
              ) : (
                <MessageBubble msg={m} isMe={isMe} showAvatar={showAv} showTime={showTm} onReact={handleReact} onDelete={handleDeleteMsg}
                  user={user} myUid={user.uid} onVote={(poll, index) => mark(poll.id, 'votes', index)}
                  onJoinFocus={handleJoinFocus} onSaveCard={openImport} onReport={reportMessage}
                  onOpenDoc={docsEnabled ? setOpenDocMsg : undefined} onOpenQuiz={() => setPanel('quiz')} />
              )}
            </Fragment>
          );
        })}
        <TypingIndicator typingUsers={friendTyping ? [friend.pseudo] : []} />
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className={chat.composer}>
        <ChatToolSheet open={showTools} onClose={() => setShowTools(false)} tools={tools}
          session={sessionsOpen ? {
            state: room.state, joined: room.joined, title: room.session?.title || '', detail: room.detail,
          } : null}
          onSession={room.act} duoWith={friend.pseudo} />
        <button type="button" className={chat.toolsBtn} onClick={() => setShowTools(v => !v)}
          aria-expanded={showTools} aria-label={t('groups.toolsTitle')} title={t('groups.toolsTitle')}>
          <Plus size={20} aria-hidden="true" />
        </button>
        <div className={chat.field}>
          <textarea ref={inputRef} value={input} rows={1}
            onChange={e => { setInput(e.target.value); handleTyping(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={t('groups.messagePlaceholder')} aria-label={t('groups.messagePlaceholder')} />
        </div>
        <button type="button" className={chat.send} data-ready={input.trim() ? '' : undefined}
          onClick={() => send()} disabled={!input.trim() || sending} aria-label={t('groups.send')} title={t('groups.send')}>
          <SendHorizontal size={18} aria-hidden="true" />
        </button>
      </div>

      <AnimatePresence>
        {panel === 'poll' && (
          <PollModal onClose={closePanel}
            onSend={(question, options) => send({ type: 'poll', text: '', question, options, votes: {} })} />
        )}
        {panel === 'cards' && <ShareDeckModal user={user} onSend={sendDeck} onClose={closePanel} />}
        {panel === 'link' && <LinkShareModal onSend={(title, url) => send({ type: 'link', text: '', title, url })} onClose={closePanel} />}
        {panel === 'doc' && <GroupDocPicker user={user} groupId={roomId} onPick={sendDocHere} onClose={closePanel} />}
        {panel === 'quizSetup' && (
          <QuizSetupModal user={user} groupId={roomId} pseudo={pseudo}
            deckMessages={messages.filter(m => m.type === 'deck')} onClose={closePanel}
            onCreated={({ title }) => { setPanel('quiz'); send({ type: 'quiz', text: title }); }} />
        )}
        {panel === 'quiz' && <LiveQuiz user={user} groupId={roomId} pseudo={pseudo} onClose={closePanel} />}
        {panel === 'grove' && (
          <GroupGrove user={user} group={duo} onClose={closePanel}
            onStartSession={sessionsOpen && room.state === 'none' ? () => { closePanel(); room.ask(); } : undefined} />
        )}
        {importing && (
          <ImportDeckModal cards={importing.cards} title={importing.title} subjects={importing.subjects}
            flashcards={importing.flashcards} onConfirm={confirmImport} onClose={() => setImporting(null)} />
        )}
        {openDocMsg && (
          <DocViewer user={user} index={0} onIndexChange={() => {}} onClose={() => setOpenDocMsg(null)}
            docs={[{ ...openDocMsg.doc, sharedBy: openDocMsg.pseudo, mine: openDocMsg.uid === user.uid, createdAt: openDocMsg.sentAt }]} />
        )}
      </AnimatePresence>
    </motion.div>

    <RoomSessionViews room={room} ringStyle={prefs?.ringStyle} duoWith={friend.pseudo} />

    <AnimatePresence>
      {viewProfile && (
        <UserProfileModal targetUid={friend.uid} targetPseudo={friend.pseudo}
          user={user} online={friendOnline}
          onClose={() => setViewProfile(false)} />
      )}
    </AnimatePresence>
    </div>
  );
}

function GroupRow({ group, user, onOpen, unread = 0, session = null }) {
  const { t, formatDate } = useTranslation();
  const mutes = useMutes();
  const blocks = useBlocks();
  const memberCount = (group.memberIds || Object.keys(group.members || {})).length;
  const last = group.lastMessage;
  // A session that is gathering or running earns a badge; a finished one does not.
  const sessionPhase = session ? phaseAt(session).phase : 'done';
  const hasLiveSession = sessionPhase !== 'done';

  // Preview text, through the shared labeller so every message type is covered
  // and the line can never end on a bare "You : ".
  let preview = t('groups.noMessage');
  if (last && blocks.uids.has(last.uid)) {
    preview = t('safety.hiddenMessage');
  } else if (last) {
    const who = last.uid === user.uid ? t('groups.you') : isErased(last) ? t('account.deletedName') : (last.pseudo || '');
    const body = lastMessageLabel(last, t);
    preview = who ? `${who} : ${body}` : body;
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      whileHover={{ background: 'var(--bg-card-hover)' }}
      onClick={() => onOpen(group)} role="button" tabIndex={0} onKeyDown={e => openOnKey(e, () => onOpen(group))}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 12px', borderRadius: 12, cursor: 'pointer', background: 'transparent', transition: 'background .12s' }}>

      {/* Group emblem */}
      <div style={{ width: 48, height: 48, borderRadius: 15, flexShrink: 0, position: 'relative',
        background: 'linear-gradient(145deg, color-mix(in srgb, var(--accent) 24%, var(--bg-modal)), color-mix(in srgb, var(--accent) 10%, var(--bg-modal)))',
        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent)',
        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <GroupEmblem emoji={group.emoji} size={22} color="var(--accent)" />
        {unread > 0 && (
          <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box', borderRadius: 9, background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.62rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--bg-base)' }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </div>

      {/* Name + preview */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span style={{ fontSize: '.9rem', fontWeight: unread > 0 ? 800 : 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {group.name}
            </span>
            {mutes.groups.has(group.id) && <BellOff size={12} color="var(--text-muted)" aria-label={t('mute.muted')} style={{ flexShrink: 0 }} />}
            {hasLiveSession && (
              <span title={t('groups.sessionRunningBadge')}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0,
                  padding: '1px 7px 1px 5px', borderRadius: 20, background: 'var(--accent-subtle)' }}>
                <motion.span
                  animate={sessionPhase === 'lobby' ? { opacity: .5 } : { opacity: [1, .25, 1] }}
                  transition={sessionPhase === 'lobby' ? {} : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  style={{ width: 5, height: 5, borderRadius: '50%', flexShrink: 0,
                    background: sessionPhase === 'break' ? 'var(--success)' : 'var(--accent)' }} />
                <span style={{ fontSize: '.58rem', fontWeight: 800, color: 'var(--accent)', whiteSpace: 'nowrap' }}>
                  {sessionPhase === 'lobby' ? t('groups.sessionLobbyBadge') : t('groups.sessionRunningBadge')}
                </span>
              </span>
            )}
          </span>
          {last?.sentAt && (
            <span style={{ fontSize: '.62rem', color: unread > 0 ? 'var(--accent)' : 'var(--text-muted)', fontWeight: unread > 0 ? 700 : 400, flexShrink: 0 }}>
              {formatTime(last.sentAt, t, formatDate)}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
          <span style={{ fontSize: '.74rem', color: unread > 0 ? 'var(--text-secondary)' : 'var(--text-muted)', fontWeight: unread > 0 ? 600 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {preview}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '.6rem', color: 'var(--text-muted)', flexShrink: 0 }}>
            {memberCount} <Users size={11} aria-hidden="true" />
          </span>
        </div>
      </div>
    </motion.div>
  );
}

export default function PageGroups({ user, prefs, unreadByGroup = {}, onMarkRead, pendingConv = null, onConvOpened, onNavigate }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('groups');
  const [groups, setGroups]       = useState([]);
  // Which of my groups currently have a focus session running (for the badges).
  const liveGroupSessions = useLiveGroupSessions(groups.map(g => g.id));
  const [loading, setLoading]     = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [joinCode, setJoinCode]   = useState('');
  const [openGroup, setOpenGroup] = useState(null);
  const [joinError, setJoinError] = useState('');
  const [confirmModal, setConfirmModal] = useState(null); // { title, message, confirmLabel, danger, onConfirm }
  const [tab, setTab] = useState('messages'); // 'messages' | 'ranking' — narrow screens only
  // Messaging or the public shares; another page may ask for one (lib/pageIntent).
  const [intent] = useState(() => peekPageIntent('groups'));
  const [section, setSection] = useState(intent?.section === 'shares' ? 'shares' : 'messages');
  useEffect(() => { if (intent) clearPageIntent('groups'); }, [intent]);
  const wide = useMediaQuery(WIDE);
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState('all'); // 'all' | 'unread'
  const [friends, setFriends] = useState([]);
  const friendsOnline = useOnline();
  const blocks = useBlocks();
  const [openPrivate, setOpenPrivate] = useState(null); // friend we're chatting with
  const [privatePreviews, setPrivatePreviews] = useState({}); // { convId: lastMessage }
  const [lastReadPrivate, setLastReadPrivate] = useState(null); // { convId: ISO last-read date }, null until known
  const [myPhoto, setMyPhoto] = useState(user?.photoURL || null); // copied into member entries on join/create
  const pseudo = user.displayName || user.email?.split('@')[0] || 'Anonyme';

  // Real-time: only the groups the user is a member of.
  useEffect(() => {
    const q = query(collection(db, 'groups'), where('memberIds', 'array-contains', user.uid));
    const unsub = onSnapshot(q, snap => {
      setGroups(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    }, err => {
      console.error(err);
      setLoading(false);
    });
    return unsub;
  }, [user.uid]);

  // The administrators this account may already have a thread with. Their
  // pseudo comes from the public leaderboard document; a missing one falls back
  // to a generic label at render time, so `t` stays out of this effect (it is
  // not a stable reference and would re-run it on every render).
  const [adminContacts, setAdminContacts] = useState([]);
  useEffect(() => {
    let alive = true;
    // Promise.all of an empty list resolves to an empty list, so the case of
    // an account that IS the only administrator needs no special branch.
    Promise.all(ADMIN_UIDS.filter(uid => uid !== user.uid).map(async uid => {
      let pseudo = '';
      try {
        const snap = await getDoc(doc(db, 'leaderboard', uid));
        pseudo = snap.data()?.pseudo || '';
      } catch { /* unreadable: the fallback label covers it */ }
      return { uid, pseudo, isAdmin: true };
    })).then(list => { if (alive) setAdminContacts(list); });
    return () => { alive = false; };
  }, [user.uid]);

  // Listen to the friend list.
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(collection(db, 'friends', user.uid, 'list'), snap => {
      setFriends(snap.docs.map(d => d.data()));
    });
    return unsub;
  }, [user.uid]);

  // Last message preview of each private conversation.
  useEffect(() => {
    const partners = conversationPartners(friends, adminContacts);
    if (!partners.length) { setPrivatePreviews({}); return; }
    const unsubs = partners.map(f => {
      const cid = convIdFor(user.uid, f.uid);
      const qq = query(collection(db, 'privateMessages', cid, 'messages'), orderBy('sentAt', 'desc'), limit(1));
      return onSnapshot(qq, snap => {
        const last = snap.docs[0]?.data() || null;
        setPrivatePreviews(prev => ({ ...prev, [cid]: last }));
      }, () => {});
    });
    return () => unsubs.forEach(u => u());
  }, [friends, adminContacts, user.uid]);

  // Listen to private-conversation last-reads (stored on your user doc).
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (!snap.exists()) return;
      setLastReadPrivate(snap.data().lastReadPrivate || {});
      setMyPhoto(resolveOwnPhoto(snap.data(), user));
    });
    return unsub;
  }, [user.uid]);

  // Mark a conversation as read, up to its last message.
  const markGroupRead = (groupId, lastSentAt) => onMarkRead?.({ groups: { [groupId]: lastSentAt } });
  const markPrivateRead = (friendUid, lastSentAt) => onMarkRead?.({ convs: { [convIdFor(user.uid, friendUid)]: lastSentAt } });

  // "Mark all as read": every conversation in one write.
  function markAllRead(list) {
    onMarkRead?.({
      groups: Object.fromEntries(list.filter(it => it.kind === 'group').map(it => [it.data.id, it.ts])),
      convs: Object.fromEntries(list.filter(it => it.kind === 'private').map(it => [convIdFor(user.uid, it.data.uid), it.ts])),
    });
  }

  // Auto-open a private conversation requested from a profile.
  useEffect(() => {
    if (pendingConv) {
      setOpenPrivate(pendingConv);
      setSection('messages');
      setTab('messages');
      if (onConvOpened) onConvOpened();
    }
  }, [pendingConv]);

  // Open a private conversation from a member's profile (inside a group).
  function openConvFromGroup(friend) {
    setOpenGroup(null);
    setOpenPrivate(friend);
  }

  async function handleJoin() {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    setJoinError('');
    try {
      const snap = await getDocs(collection(db, 'groups'));
      let found = null;
      snap.forEach(d => { if (d.data().code === code) found = { id: d.id, ...d.data() }; });
      if (!found) { setJoinError(t('groups.invalidCode')); return; }
      if (found.members?.[user.uid]) { setJoinError(t('groups.alreadyMember')); return; }
      await updateDoc(doc(db, 'groups', found.id), {
        [`members.${user.uid}`]: { pseudo, joinedAt: new Date().toISOString(), photoURL: myPhoto },
        memberIds: arrayUnion(user.uid)
      });
      setJoinCode('');
    } catch { setJoinError(t('groups.joinError')); }
  }

  function handleLeave(groupId, groupName) {
    setConfirmModal({
      title: t('groups.leaveGroup'),
      message: t('groups.leaveConfirm', { name: groupName }),
      confirmLabel: t('groups.leave'),
      danger: false,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'groups', groupId), {
            [`members.${user.uid}`]: deleteField(),
            memberIds: arrayRemove(user.uid)
          });
          if (openGroup?.id === groupId) setOpenGroup(null);
        } catch (e) { reportSaveError(e); }
      }
    });
  }

  function handleDelete(groupId) {
    setConfirmModal({
      title: t('groups.deleteGroup'),
      message: t('groups.deleteConfirm'),
      confirmLabel: t('groups.delete'),
      danger: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'groups', groupId));
          if (openGroup?.id === groupId) setOpenGroup(null);
        } catch (e) { reportSaveError(e); }
      }
    });
  }

  if (openPrivate) return (
    <>
      <style>{`
        @media (max-width: 768px) {
          .group-chat-wrapper {
            position: fixed !important;
            inset: 0 !important;
            max-width: none !important;
            margin: 0 !important;
            z-index: 900;
          }
          .group-chat-row { height: 100% !important; }
          .group-chat-inner {
            height: 100% !important;
            border-radius: 0 !important;
            border: none !important;
          }
        }
      `}</style>
      <div className="group-chat-wrapper" style={{ maxWidth: 720, margin: '0 auto', position: 'relative' }}>
        {blocks.uids.has(openPrivate.uid) ? (
          <BlockedChat friend={openPrivate} user={user} onClose={() => setOpenPrivate(null)} />
        ) : (
          <PrivateChat friend={openPrivate} user={user} prefs={prefs} onClose={() => setOpenPrivate(null)}
            onRead={at => markPrivateRead(openPrivate.uid, at)} />
        )}
      </div>
    </>
  );

  if (openGroup) return (
    <>
      <style>{`
        @media (max-width: 768px) {
          .group-chat-wrapper {
            position: fixed !important;
            inset: 0 !important;
            max-width: none !important;
            margin: 0 !important;
            z-index: 900;
          }
          .group-chat-row {
            height: 100% !important;
          }
          .group-chat-inner {
            height: 100% !important;
            border-radius: 0 !important;
            border: none !important;
          }
        }
      `}</style>
      <div className="group-chat-wrapper" style={{ maxWidth: openGroup ? 1040 : 720, margin: '0 auto', position: 'relative', transition: 'max-width .2s' }}>
        <GroupChat group={openGroup} user={user} prefs={prefs} onClose={() => setOpenGroup(null)}
          onLeave={handleLeave} onDelete={handleDelete} onOpenConv={openConvFromGroup}
          onRead={at => markGroupRead(openGroup.id, at)} />
      </div>
    </>
  );

  // ── The conversation list ──
  // 1. Groups and private conversations, normalized into comparable items.
  const groupItems = groups.map(g => ({
    kind: 'group',
    key: 'g_' + g.id,
    ts: g.lastMessage?.sentAt || g.createdAt || '',
    unread: unreadByGroup[g.id] || 0,
    data: g,
  }));
  // An administrator only appears once there is something to read: no
  // empty thread with the staff in everyone's list.
  const partners = conversationPartners(
    friends,
    adminContacts.map(a => ({ ...a, pseudo: a.pseudo || t('groups.adminContact') })),
  );
  const privateItems = partners.map(f => {
    const cid = convIdFor(user.uid, f.uid);
    const prev = privatePreviews[cid];
    // Unread if: there's a last message, not from me, sent after my last read (or never read).
    const isUnread = !!lastReadPrivate && !!prev && prev.uid !== user.uid && prev.sentAt > (lastReadPrivate[cid] || '');
    return {
      kind: 'private',
      key: 'p_' + f.uid,
      ts: prev?.sentAt || '',
      unread: isUnread ? 1 : 0,
      data: f,
      preview: prev,
    };
  }).filter(it => (!it.data.isAdmin || it.ts) && !blocks.uids.has(it.data.uid));
  // 2. One list, unread first, then by last-message date descending.
  const allItems = [...groupItems, ...privateItems].sort((a, b) => {
    if ((b.unread > 0) !== (a.unread > 0)) return (b.unread > 0) - (a.unread > 0);
    return (b.ts || '').localeCompare(a.ts || '');
  });
  const unreadItems = allItems.filter(it => it.unread > 0);
  // 3. What is shown: the unread switch, then the search (by name).
  const q = search.trim().toLowerCase();
  const shownItems = (listFilter === 'unread' ? unreadItems : allItems).filter(it => {
    if (!q) return true;
    const name = it.kind === 'group' ? (it.data.name || '') : (it.data.pseudo || '');
    return name.toLowerCase().includes(q);
  });
  const openGroupFromList = g => { markGroupRead(g.id, g.lastMessage?.sentAt); setOpenGroup(g); };
  const openFriendFromList = f => { markPrivateRead(f.uid, privatePreviews[convIdFor(user.uid, f.uid)]?.sentAt); setOpenPrivate(f); };

  return (
    <div style={{ maxWidth: wide ? 1360 : PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
          <MessagesSquare size={21} color="var(--accent)" aria-hidden="true" /> {t('groups.title')}
        </h1>
        {section === 'messages' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <TourButton onClick={tour.start} label={t('common.guidedTour')} />
        </div>
        )}
      </div>

      {/* Messaging | public shares: two separate worlds */}
      <div role="tablist" aria-label={t('groups.sectionsLabel')}
        style={{ display: 'flex', alignSelf: 'flex-start', maxWidth: '100%', gap: 4, padding: 5, borderRadius: 16, background: 'var(--bg-card)' }}>
        {[
          { v: 'messages', l: t('groups.sectionMessages'), Icon: MessagesSquare },
          { v: 'shares',   l: t('groups.sectionShares'),   Icon: Share2 },
        ].map(s => {
          const on = section === s.v;
          return (
            <button key={s.v} type="button" role="tab" aria-selected={on} onClick={() => setSection(s.v)}
              style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 18px', borderRadius: 12,
                border: 'none', cursor: 'pointer', fontSize: '.84rem', fontWeight: 800, background: 'transparent',
                color: on ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {on && (
                <motion.span layoutId="social-section-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  style={{ position: 'absolute', inset: 0, borderRadius: 12, background: 'var(--bg-modal)', boxShadow: 'var(--card-shadow)' }} />
              )}
              <s.Icon size={15} aria-hidden="true" style={{ position: 'relative', color: on ? 'var(--accent)' : 'currentColor' }} />
              <span style={{ position: 'relative' }}>{s.l}</span>
            </button>
          );
        })}
      </div>

      {section === 'shares' ? (
        <SharesHub user={user} initial={intent?.shares} onNavigate={onNavigate} />
      ) : (<>

      {/* Pending friend requests — only shown when there are some */}
      <FriendRequestsCard user={user} />

      {/* Right now: live group sessions and friends online (hidden when none) */}
      <SocialNow groups={groups} sessions={liveGroupSessions} friends={friends} online={friendsOnline}
        onOpenGroup={openGroupFromList} onOpenFriend={openFriendFromList} />

      {/* Focus sessions open to every student, no group needed */}
      <OpenSessions user={user} prefs={prefs} />

      {/* Narrow screens: messages or the leaderboard, one at a time */}
      {!wide && (
      <div style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 4, borderRadius: 12 }}>
        {[
          { v: 'messages', l: t('groups.colMessages'), Icon: MessagesSquare },
          { v: 'ranking',  l: t('groups.tabRanking'),  Icon: Trophy },
        ].map(tb => (
          <button key={tb.v} onClick={() => setTab(tb.v)} aria-pressed={tab === tb.v}
            style={{ flex: 1, padding: '8px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: '.78rem', fontWeight: 500,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              background: tab === tb.v ? 'var(--accent-subtle)' : 'transparent',
              color: tab === tb.v ? 'var(--text-primary)' : 'var(--text-muted)' }}>
            <tb.Icon size={14} color={tab === tb.v ? 'var(--accent)' : 'currentColor'} aria-hidden="true" />
            {tb.l}
          </button>
        ))}
      </div>
      )}

      <div style={{ display: 'grid', alignItems: 'start', gap: wide ? 56 : 20,
        gridTemplateColumns: wide ? 'minmax(0, 1.3fr) minmax(0, 1fr)' : 'minmax(0, 1fr)' }}>

      {(wide || tab === 'messages') && (
      <section aria-label={t('groups.colMessages')} style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: wide ? 'space-between' : 'flex-end', gap: 10, flexWrap: 'wrap' }}>
        {wide && <h2 style={COLUMN_TITLE}><MessagesSquare size={17} color="var(--accent)" aria-hidden="true" /> {t('groups.colMessages')}</h2>}
        <motion.button type="button" data-tour="tour-groups-create" whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={() => setShowCreate(true)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 15px', borderRadius: 999, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.8rem', fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--font-family)', boxShadow: '0 6px 18px -8px var(--accent-glow)', ...(wide ? null : { flex: 1, justifyContent: 'center', minHeight: 40 }) }}>
          <Plus size={15} strokeWidth={2.6} aria-hidden="true" /> {t('groups.createGroup')}
        </motion.button>
      </div>

      {/* Search, and joining a group by its code */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ position: 'relative', flex: '2 1 220px', minWidth: 0 }}>
          <Search size={15} color="var(--text-muted)" aria-hidden="true"
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder={t('groups.searchPlaceholder')} aria-label={t('groups.searchPlaceholder')}
            style={{ width: '100%', minHeight: 40, padding: '9px 36px 9px 34px', borderRadius: 12, boxSizing: 'border-box', border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', fontFamily: 'var(--font-family)' }} />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label={t('groups.clearSearch')} title={t('groups.clearSearch')}
              style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'grid', placeItems: 'center', width: 28, height: 28, borderRadius: 8, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
              <X size={15} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>

        <div data-tour="tour-groups-join" style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 220px', minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <KeyRound size={14} color="var(--text-muted)" aria-hidden="true"
                style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input value={joinCode} onChange={e => { setJoinCode(e.target.value.toUpperCase()); setJoinError(''); }}
                onKeyDown={e => e.key === 'Enter' && handleJoin()}
                placeholder={t('groups.joinPlaceholder')} aria-label={t('groups.joinPlaceholder')} aria-invalid={joinError ? true : undefined}
                style={{ width: '100%', minHeight: 40, boxSizing: 'border-box', padding: '9px 12px 9px 32px', borderRadius: 12, border: `1px solid ${joinError ? 'color-mix(in srgb, var(--danger) 55%, transparent)' : 'var(--border-strong)'}`, background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', letterSpacing: '.05em', fontFamily: 'var(--font-family)' }} />
            </div>
            <motion.button type="button" whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={handleJoin} disabled={!joinCode.trim()}
              style={{ padding: '9px 16px', borderRadius: 12, border: 'none', background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.82rem', fontWeight: 800, cursor: joinCode.trim() ? 'pointer' : 'default', opacity: joinCode.trim() ? 1 : .6 }}>
              {t('groups.join')}
            </motion.button>
          </div>
          {joinError && <span role="alert" style={{ fontSize: '.72rem', color: 'var(--danger)' }}>{joinError}</span>}
        </div>
      </div>

      {/* All or unread only, and "mark all as read" */}
      {!loading && allItems.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div role="group" aria-label={t('groups.colMessages')} style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 99, background: 'var(--bg-card)' }}>
            {[
              { v: 'all', l: t('groups.listAll'), n: null },
              { v: 'unread', l: t('groups.listUnread'), n: unreadItems.length },
            ].map(f => {
              const on = listFilter === f.v;
              return (
                <button key={f.v} type="button" aria-pressed={on} onClick={() => setListFilter(f.v)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '5px 14px', borderRadius: 99, border: 'none', cursor: 'pointer',
                    background: on ? 'var(--bg-modal)' : 'transparent', boxShadow: on ? 'var(--card-shadow)' : 'none',
                    color: on ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: '.76rem', fontWeight: 800, fontFamily: 'var(--font-family)' }}>
                  {f.l}
                  {f.n > 0 && (
                    <span style={{ minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box', borderRadius: 9, display: 'grid', placeItems: 'center',
                      background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.62rem', fontWeight: 900 }}>{f.n > 99 ? '99+' : f.n}</span>
                  )}
                </button>
              );
            })}
          </div>
          {unreadItems.length > 0 && (
            <button type="button" onClick={() => markAllRead(unreadItems)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '5px 12px', borderRadius: 99, border: 'none', cursor: 'pointer',
                background: 'transparent', color: 'var(--text-secondary)', fontSize: '.74rem', fontWeight: 700, fontFamily: 'var(--font-family)' }}>
              <CheckCheck size={15} strokeWidth={2.2} aria-hidden="true" /> {t('groups.markAllRead')}
            </button>
          )}
        </div>
      )}

      {/* Unified list sorted by activity */}
      <div data-tour="tour-groups-list">
      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{t('common.loading')}</div>
      ) : shownItems.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
          {q ? <Search size={38} strokeWidth={1.6} aria-hidden="true" style={{ marginBottom: 10 }} />
            : listFilter === 'unread' ? <CheckCheck size={38} strokeWidth={1.6} aria-hidden="true" style={{ marginBottom: 10 }} />
            : <MessagesSquare size={38} strokeWidth={1.6} aria-hidden="true" style={{ marginBottom: 10 }} />}
          <div style={{ fontSize: '.88rem' }}>
            {q ? t('groups.noMatch', { search: search.trim() })
              : listFilter === 'unread' ? t('groups.noUnread')
              : t('groups.emptyAll')}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, margin: '0 -12px' }}>
          {shownItems.map(item => item.kind === 'group' ? (
            <GroupRow key={item.key} group={item.data} user={user} session={liveGroupSessions[item.data.id]}
              unread={item.unread} onOpen={openGroupFromList} />
          ) : (
            <FriendRow key={item.key} friend={item.data} user={user}
              online={!!friendsOnline[item.data.uid]}
              preview={item.preview}
              unread={item.unread}
              onOpen={() => openFriendFromList(item.data)} />
          ))}
        </div>
      )}

      </div>
      </section>
      )}

      {/* The leaderboard: beside the messages, or on its own switch */}
      {(wide || tab === 'ranking') && (
        <section aria-label={t('groups.tabRanking')} style={{ minWidth: 0 }}>
          {wide && <h2 style={{ ...COLUMN_TITLE, marginBottom: 16 }}><Trophy size={17} color="var(--accent)" aria-hidden="true" /> {t('groups.tabRanking')}</h2>}
          <RankingPanel user={user} onOpenConv={setOpenPrivate} />
        </section>
      )}
      </div>
      </>)}

      <AnimatePresence>
        {showCreate && (
          <CreateGroupModal user={user} photoURL={myPhoto} friends={friends}
            onOpen={g => { setShowCreate(false); setOpenGroup(g); }} onClose={() => setShowCreate(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmModal && (
          <ConfirmModal {...confirmModal} onClose={() => setConfirmModal(null)} />
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}