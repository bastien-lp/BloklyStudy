/**
 * ChatCards — what members share in a conversation, drawn as cards.
 * --------------------------------------------------------------------------
 * A shared item is not someone talking: it sits on its own card instead of a
 * speech bubble. Every card has the same shell (<ChatCard>): a coloured icon
 * tile and the kind of item on top, its content below, its one action at the
 * bottom. The tone tells the kinds apart at a glance:
 *   poll → accent · shared focus → success · flashcards → warning ·
 *   live quiz → the XP colour · document → accent · link → neutral.
 *
 * Presentation only: each card reads the message's own fields, exactly as the
 * former bubbles did (poll: question / options / votes; focus: duration /
 * text / participants; flashcard: question / answer; quiz: text; link: url /
 * title), and calls back the same handlers.
 *
 * Exports: ChatCard (shell), PollCard, FocusCard, FlashcardCard, DeckCard,
 * DocCard, QuizCard, LinkCard. DeckCard and DocCard put the existing
 * DeckBubble (components/FlashcardShare) and DocBubble (components/docs/
 * GroupDocs) in the shell, without their own heading line.
 */

import { useState } from 'react';
import {
  ChartColumn, Timer, Layers, Trophy, Link as LinkIcon, FolderOpen, Check, Play, Lightbulb, CircleHelp,
  BookmarkPlus, ArrowUpRight, RotateCcw,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { DeckBubble } from '../FlashcardShare';
import { DocBubble } from '../docs/GroupDocs';
import styles from './ChatCards.module.css';

const KINDS = {
  poll:      { Icon: ChartColumn, tone: 'var(--accent)' },
  focus:     { Icon: Timer,       tone: 'var(--success)' },
  flashcard: { Icon: Layers,      tone: 'var(--warning)' },
  deck:      { Icon: Layers,      tone: 'var(--warning)' },
  quiz:      { Icon: Trophy,      tone: 'var(--xp-color, var(--accent))' },
  doc:       { Icon: FolderOpen,  tone: 'var(--accent)' },
  link:      { Icon: LinkIcon,    tone: 'var(--text-secondary)' },
};

/** The shell every shared item sits in. `label` names the kind of item. */
export function ChatCard({ kind, label, meta, children, mine = false }) {
  const { Icon, tone } = KINDS[kind] || KINDS.link;
  return (
    <div className={styles.card} data-kind={kind} data-mine={mine ? '' : undefined} style={{ '--tone': tone }}>
      <div className={styles.head}>
        <span className={styles.icon} aria-hidden="true"><Icon size={14} strokeWidth={2.4} /></span>
        <span className={styles.kind}>{label}</span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
}

/** A poll: one bar per option, my vote ticked, the turnout underneath. */
export function PollCard({ poll, myUid, onVote, mine }) {
  const { t } = useTranslation();
  const votes = poll.votes || {};
  const myVote = votes[myUid];
  const voters = Object.keys(votes).length;
  const counts = (poll.options || []).map((_, i) => Object.values(votes).filter(v => v === i).length);
  const top = Math.max(0, ...counts);
  return (
    <ChatCard kind="poll" label={t('groups.poll')} mine={mine} meta={t('groups.pollVoters', { count: voters })}>
      <p className={styles.title}>{poll.question}</p>
      <div className={styles.options} role="group" aria-label={poll.question}>
        {(poll.options || []).map((opt, i) => {
          const pct = voters ? Math.round(counts[i] / voters * 100) : 0;
          const chosen = myVote === i;
          return (
            <button key={i} type="button" className={styles.option} aria-pressed={chosen}
              data-lead={voters && counts[i] === top && top > 0 ? '' : undefined}
              onClick={() => onVote && onVote(poll, i)}>
              <span className={styles.fill} style={{ width: `${pct}%` }} aria-hidden="true" />
              <span className={styles.optionText}>
                <span className={styles.check} aria-hidden="true">{chosen && <Check size={11} strokeWidth={3} />}</span>
                {opt}
              </span>
              <span className={styles.pct}>{pct}%</span>
            </button>
          );
        })}
      </div>
    </ChatCard>
  );
}

/** A solo focus shared with the group: who is in, and "join". */
export function FocusCard({ msg, myUid, onJoin, mine }) {
  const { t } = useTranslation();
  const names = Object.values(msg.participants || {});
  const joined = !!(msg.participants || {})[myUid];
  return (
    <ChatCard kind="focus" label={t('groups.focusShared')} mine={mine} meta={`${msg.duration} min`}>
      {msg.text && <p className={styles.title}>{msg.text}</p>}
      {names.length > 0 && (
        <p className={styles.note}>
          <span className={styles.liveDot} aria-hidden="true" />
          {t('groups.focusJoined', { count: names.length })} · {names.slice(0, 4).join(', ')}{names.length > 4 ? '…' : ''}
        </p>
      )}
      <button type="button" className={styles.action} onClick={() => onJoin && onJoin(msg)} disabled={joined}>
        {joined ? <Check size={14} aria-hidden="true" /> : <Play size={13} fill="currentColor" aria-hidden="true" />}
        {joined ? t('groups.focusJoinedYou') : t('groups.focusJoin')}
      </button>
    </ChatCard>
  );
}

/** One flashcard that turns over on a tap; "save" files it in my cards. */
export function FlashcardCard({ msg, onSave, mine }) {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);
  return (
    <ChatCard kind="flashcard" label={t('groups.flashcardShared')} mine={mine}>
      <button type="button" className={styles.flash} data-flipped={flipped ? '' : undefined}
        onClick={() => setFlipped(f => !f)} aria-label={flipped ? t('groups.tapForQuestion') : t('groups.tapForAnswer')}>
        <span className={styles.flashSide}>
          {flipped ? <Lightbulb size={12} aria-hidden="true" /> : <CircleHelp size={12} aria-hidden="true" />}
          {flipped ? t('groups.answer') : t('groups.question')}
        </span>
        <span className={styles.flashText}>{flipped ? msg.answer : msg.question}</span>
        <span className={styles.flashHint}><RotateCcw size={11} aria-hidden="true" /> {flipped ? t('groups.tapForQuestion') : t('groups.tapForAnswer')}</span>
      </button>
      <button type="button" className={styles.action} data-quiet="" onClick={() => onSave && onSave(msg)}>
        <BookmarkPlus size={14} aria-hidden="true" /> {t('groups.saveCard')}
      </button>
    </ChatCard>
  );
}

/** A shared deck of flashcards: flip through it, import it. */
export function DeckCard({ msg, onImport, mine }) {
  const { t } = useTranslation();
  const count = Array.isArray(msg.cards) ? msg.cards.length : 0;
  if (!count) return null;
  return (
    <ChatCard kind="deck" label={t('groups.deckShared', { count })} mine={mine}>
      {msg.title && <p className={styles.title}>{msg.title}</p>}
      <DeckBubble msg={msg} onImport={onImport} bare />
    </ChatCard>
  );
}

/** A document shared from the student's library. */
export function DocCard({ user, msg, onOpen, mine }) {
  const { t } = useTranslation();
  return (
    <ChatCard kind="doc" label={t('docs.bubbleShared')} mine={mine}>
      <DocBubble user={user} msg={msg} onOpen={onOpen} bare />
    </ChatCard>
  );
}

/** A live quiz announcement: opens (and lets one join) the group's quiz. */
export function QuizCard({ msg, onOpen, mine }) {
  const { t } = useTranslation();
  return (
    <ChatCard kind="quiz" label={t('quiz.bubbleTitle')} mine={mine}>
      <p className={styles.title}>{msg.text}</p>
      {onOpen && (
        <button type="button" className={styles.action} onClick={() => onOpen(msg)}>
          <Trophy size={14} aria-hidden="true" /> {t('quiz.open')}
        </button>
      )}
    </ChatCard>
  );
}

/** A shared resource link. */
export function LinkCard({ msg, mine }) {
  const { t } = useTranslation();
  let host;
  try { host = new URL(msg.url).hostname.replace(/^www\./, ''); } catch { host = msg.url; }
  const href = /^https?:\/\//i.test(msg.url) ? msg.url : `https://${msg.url}`;
  return (
    <ChatCard kind="link" label={t('groups.link')} mine={mine}>
      <a className={styles.link} href={href} target="_blank" rel="noopener noreferrer">
        <span className={styles.linkTitle}>{msg.title || host}</span>
        <span className={styles.linkHost}>{host} <ArrowUpRight size={12} aria-hidden="true" /></span>
      </a>
    </ChatCard>
  );
}
