/**
 * GroupSessionPanel — the live session UI inside a group.
 * --------------------------------------------------------------------------
 * The pieces:
 *   - <NewSessionModal>  : the host configures work / break / rounds + title
 *   - <GroupSessionBar>  : the sticky live bar above the conversation; once
 *                          joined, it can float the countdown above other
 *                          windows and apps (picture in picture, useTimerPip)
 *   - <SessionSpotlight> : the floating reminder in the middle of the chat
 *   - <SessionFocusView> : full screen, the solo timer's focus view
 *   - <SessionFullscreen>: full screen, the classic view (dial, participants,
 *                          host controls); the two switch into each other
 * Once joined, the bar and the classic view also offer my ambient sound
 * (GroupAmbienceControl), personal and played by GroupSessionEngine, and the
 * subject I work on (SessionSubjectPicker), banked with my minutes. During a
 * break, every view invites to the leaf game (grove/BreakLeafInvite); the bar
 * ("Aider un bambou") and the classic view's names give the others' bamboos
 * one of my drops (grove/HelpBambooButton).
 * The same pieces serve OPEN sessions (no group, see lib/groupSession): the
 * creation modal then says the session is visible to every student.
 * Colours are theme tokens (the work phase is the accent, a break is
 * --success); tints are mixed with color-mix(), which works with variables.
 *
 * The countdown is derived from the session's absolute timestamps against the
 * shared server clock, so the number on screen is the same for everyone — no
 * counter is ever sent over the wire. See `lib/groupSession.js`.
 */

import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Play, Pause, SkipForward, Square, Maximize2, Minimize2, LogOut, Users, X, Focus, PictureInPicture2, Timer, Globe, Crown, Droplet } from 'lucide-react';
import { Ring } from './Ring';
import { Button } from './ui';
import UserAvatar from './UserAvatar';
import SessionSubjectPicker from './SessionSubjectPicker';
import BreakLeafInvite from './grove/BreakLeafInvite';
import HelpBambooButton from './grove/HelpBambooButton';
import { auth } from '../firebase/config';
import FocusFullscreen from './FocusFullscreen';
import { AmbienceToggle, AmbiencePanel } from './GroupAmbienceControl';
import { isFullscreen } from '../lib/fullscreen';
import { useTranslation } from '../i18n';
import { fmtLeft } from '../focus/useGroupSession';
import { useTimerPip } from '../focus/useTimerPip';
import { SESSION_LIMITS, normalizeProgramme, totalMs } from '../lib/groupSession';

/** Ring diameter for the immersive view, sized to always fit the viewport. */
function computeFocusSize() {
  if (typeof window === 'undefined') return 300;
  const byHeight = window.innerHeight - 220;
  const byWidth = window.innerWidth - 40;
  return Math.round(Math.max(140, Math.min(320, byHeight, byWidth)));
}

/** "1 h 55" / "45 min" from milliseconds. */
function fmtDuration(ms, t) {
  const mins = Math.round(ms / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h} h${m ? ` ${m}` : ''}` : `${m} ${t('groups.sessionMinutes')}`;
}

const PRESETS = [
  { workMin: 25, breakMin: 5, rounds: 4 },
  { workMin: 50, breakMin: 10, rounds: 2 },
  { workMin: 45, breakMin: 15, rounds: 3 },
];

// ── Creation modal ──────────────────────────────────────────────────────────

export function NewSessionModal({ onClose, onCreate, open = false, duoWith = '' }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [workMin, setWorkMin] = useState(SESSION_LIMITS.workMin.default);
  const [breakMin, setBreakMin] = useState(SESSION_LIMITS.breakMin.default);
  const [rounds, setRounds] = useState(SESSION_LIMITS.rounds.default);
  const [busy, setBusy] = useState(false);

  const programme = normalizeProgramme({ workMin, breakMin, rounds });
  const total = totalMs(programme);

  // Matches the input styling the other group modals use.
  const field = {
    width: '100%', padding: '9px 11px', borderRadius: 10, fontSize: '.82rem', boxSizing: 'border-box',
    background: 'var(--bg-input)', border: '1px solid var(--border-strong)', color: 'var(--text-primary)',
  };
  const label = { fontSize: '.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 5, display: 'block' };

  async function submit() {
    if (busy) return;
    setBusy(true);
    try { await onCreate({ title, subject, ...programme }); }
    finally { setBusy(false); }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div
        initial={{ scale: .94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .96, opacity: 0 }}
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 400, borderRadius: 20, padding: 20, boxSizing: 'border-box',
          background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: 'var(--card-shadow)',
          display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '90vh', overflowY: 'auto' }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, display: 'grid', placeItems: 'center',
            background: 'color-mix(in srgb, var(--accent) 16%, transparent)', color: 'var(--accent)' }}>
            {open ? <Globe size={19} /> : <Timer size={19} />}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '.95rem', fontWeight: 800 }}>{t(open ? 'groups.openNew' : duoWith ? 'groups.duoNew' : 'groups.sessionNew')}</div>
            <div style={{ fontSize: '.7rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
              {open ? t('groups.openNewHint') : duoWith ? t('groups.duoNewHint', { name: duoWith }) : t('groups.sessionNewHint')}
            </div>
          </div>
          <button onClick={onClose} aria-label={t('common.close')}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 2, alignSelf: 'flex-start' }}>
            <X size={17} />
          </button>
        </div>

        <div>
          <label style={label} htmlFor="gs-title">{t('groups.sessionTitleLabel')}</label>
          <input id="gs-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={60}
            placeholder={t('groups.sessionTitlePlaceholder')} style={field} autoFocus />
        </div>

        <div>
          <label style={label} htmlFor="gs-subject">{t('groups.sessionSubjectLabel')}</label>
          <input id="gs-subject" value={subject} onChange={e => setSubject(e.target.value)} maxLength={40}
            placeholder={t('groups.sessionSubjectPlaceholder')} style={field} />
        </div>

        <div>
          <span style={label}>{t('groups.sessionPresets')}</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {PRESETS.map(p => {
              const active = p.workMin === workMin && p.breakMin === breakMin && p.rounds === rounds;
              return (
                <button key={`${p.workMin}-${p.breakMin}-${p.rounds}`}
                  onClick={() => { setWorkMin(p.workMin); setBreakMin(p.breakMin); setRounds(p.rounds); }}
                  style={{ padding: '6px 11px', borderRadius: 9, cursor: 'pointer', fontSize: '.72rem', fontWeight: 700,
                    background: active ? 'var(--accent-subtle)' : 'var(--bg-card)',
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                    color: active ? 'var(--accent)' : 'var(--text-secondary)' }}>
                  {p.workMin}/{p.breakMin} ×{p.rounds}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <NumberField id="gs-work" label={t('groups.sessionWork')} value={workMin} onChange={setWorkMin}
            limits={SESSION_LIMITS.workMin} suffix={t('groups.sessionMinutes')} />
          <NumberField id="gs-break" label={t('groups.sessionBreak')} value={breakMin} onChange={setBreakMin}
            limits={SESSION_LIMITS.breakMin} suffix={t('groups.sessionMinutes')} />
          <NumberField id="gs-rounds" label={t('groups.sessionRounds')} value={rounds} onChange={setRounds}
            limits={SESSION_LIMITS.rounds} />
        </div>

        <div style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>
          {t('groups.sessionTotalLength', { duration: fmtDuration(total, t) })}
        </div>
        <div style={{ fontSize: '.68rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          {t('groups.sessionXpHint')}
        </div>

        <Button variant="primary" full icon={Play} onClick={submit} disabled={busy}>
          {t('groups.sessionCreate')}
        </Button>
      </motion.div>
    </motion.div>
  );
}

function NumberField({ id, label, value, onChange, limits, suffix }) {
  return (
    <div>
      <label htmlFor={id} style={{ fontSize: '.66rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
        {label}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, boxSizing: 'border-box',
        background: 'var(--bg-input)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '6px 8px' }}>
        <input id={id} type="number" inputMode="numeric" min={limits.min} max={limits.max}
          value={value}
          onChange={e => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          onBlur={e => {
            const n = Number(e.target.value);
            onChange(Number.isFinite(n) ? Math.min(limits.max, Math.max(limits.min, Math.round(n))) : limits.default);
          }}
          style={{ width: '100%', minWidth: 0, background: 'none', border: 'none', outline: 'none',
            color: 'var(--text-primary)', fontSize: '.85rem', fontWeight: 800 }} />
        {suffix && <span style={{ fontSize: '.62rem', color: 'var(--text-muted)', flexShrink: 0 }}>{suffix}</span>}
      </div>
    </div>
  );
}

// ── Shared bits ─────────────────────────────────────────────────────────────

/** Colour of the current phase — focus uses the accent, breaks the success green. */
function phaseColor(phase, paused) {
  if (paused || phase === 'lobby') return 'var(--text-muted)';
  return phase === 'break' ? 'var(--success)' : 'var(--accent)';
}

/** `color` (a token or any CSS colour) at `pct` % over transparent. */
const tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;


function phaseLabel(phase, t) {
  if (phase === 'lobby') return t('groups.sessionWaiting');
  if (phase === 'break') return t('groups.sessionPhaseBreak');
  if (phase === 'done') return t('groups.sessionPhaseDone');
  return t('groups.sessionPhaseWork');
}

/** Avatars of everyone currently in the session. */
function ParticipantRow({ participants, max = 6 }) {
  const { t } = useTranslation();
  const list = Object.entries(participants);
  if (!list.length) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <div style={{ display: 'flex' }}>
        {list.slice(0, max).map(([uid, p], i) => (
          <UserAvatar key={uid} uid={uid} pseudo={p.pseudo} size={22} title={p.pseudo} ring="var(--bg-modal)"
            style={{ marginLeft: i === 0 ? 0 : -6 }} />
        ))}
      </div>
      <span style={{ fontSize: '.66rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
        {t('groups.sessionInFocus', { count: list.length })}
      </span>
    </div>
  );
}

/**
 * Everyone in the session, by name, with the focus time each one has banked
 * so far (their heartbeat's `focusMs`) — the host first, marked with a crown.
 */
function ParticipantList({ participants, hostUid }) {
  const { t } = useTranslation();
  const list = Object.entries(participants || {})
    .sort(([a, pa], [b, pb]) => (b === hostUid) - (a === hostUid) || (pb.focusMs || 0) - (pa.focusMs || 0));
  if (!list.length) return null;
  return (
    <ul aria-label={t('groups.sessionInFocus', { count: list.length })}
      style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', justifyContent: 'center',
        gap: 8, maxWidth: 560 }}>
      {list.map(([uid, p]) => (
        <li key={uid} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 12px 5px 5px',
          borderRadius: 99, background: 'var(--bg-card)', boxShadow: 'inset 0 0 0 1px var(--border)' }}>
          <UserAvatar uid={uid} pseudo={p.pseudo} size={24} />
          <span style={{ fontSize: '.76rem', fontWeight: 700, color: 'var(--text-primary)' }}>{p.pseudo}</span>
          {uid === hostUid && <Crown size={12} color="var(--warning)" aria-label={t('groups.sessionHost')} />}
          <span style={{ fontSize: '.66rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
            {t('groups.sessionFocusMin', { count: Math.floor((p.focusMs || 0) / 60000) })}
          </span>
          {/* One of my drops for their bamboo (hidden on my own chip) */}
          <HelpBambooButton targetUid={uid} name={p.pseudo} variant="icon" style={{ width: 26, height: 26, marginRight: -6 }} />
        </li>
      ))}
    </ul>
  );
}

/**
 * "Aider un bambou": the other participants, each with one of my drops to give
 * their bamboo (grove/HelpBambooButton). Unfolded under the bar on demand.
 */
function HelpParticipants({ participants }) {
  const { t } = useTranslation();
  const me = auth.currentUser?.uid;
  const others = Object.entries(participants || {}).filter(([uid]) => uid !== me);
  if (!others.length) return null;
  return (
    <ul aria-label={t('bamboo.helpOne')}
      style={{ flexBasis: '100%', listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {others.map(([uid, p]) => (
        <li key={uid} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '4px 4px 4px 5px',
          borderRadius: 99, background: 'var(--bg-card)', boxShadow: 'inset 0 0 0 1px var(--border)' }}>
          <UserAvatar uid={uid} pseudo={p.pseudo} size={24} />
          <span style={{ fontSize: '.74rem', fontWeight: 700, color: 'var(--text-primary)' }}>{p.pseudo}</span>
          <HelpBambooButton targetUid={uid} name={p.pseudo} variant="chip" />
        </li>
      ))}
    </ul>
  );
}

/**
 * Pause / skip / end — only rendered for the host. Without `onEnd` (an open
 * session, which ends when its last participant leaves) there is no "end".
 */
function HostControls({ paused, onPause, onResume, onSkip, onEnd, size = 'sm' }) {
  const { t } = useTranslation();
  return (
    <>
      <Button size={size} icon={paused ? Play : Pause} onClick={paused ? onResume : onPause}>
        {paused ? t('groups.sessionResume') : t('groups.sessionPause')}
      </Button>
      <Button size={size} icon={SkipForward} onClick={onSkip}>{t('groups.sessionSkip')}</Button>
      {onEnd && <Button size={size} icon={Square} danger onClick={onEnd}>{t('groups.sessionEnd')}</Button>}
    </>
  );
}

// ── Live bar ────────────────────────────────────────────────────────────────

/**
 * The sticky bar above the conversation. Shown to everyone in the group while
 * a session is live — joined or not — so a late arrival can hop in.
 */
export function GroupSessionBar({
  session, participants, phase, round, leftMs, remainingPct, paused, joined, isHost,
  ringStyle, onJoin, onLeave, onStart, onPause, onResume, onSkip, onEnd, onClose, onFullscreen,
  openRoom = false,
}) {
  const { t } = useTranslation();
  const color = phaseColor(phase, paused);
  const over = phase === 'done';
  const waiting = phase === 'lobby';
  // My ambient sound's picker, unfolded under the bar (joined, session not over).
  const [ambienceOpen, setAmbienceOpen] = useState(false);
  const ambienceShown = joined && !over;
  // The other participants, to help their bamboo with my drops (unfolded under the bar).
  const [helpOpen, setHelpOpen] = useState(false);
  const helpShown = joined && !over && Object.keys(participants || {}).some(uid => uid !== auth.currentUser?.uid);
  const helpToggle = helpShown && (
    <Button size="sm" icon={Droplet} onClick={() => setHelpOpen(o => !o)} aria-pressed={helpOpen}
      style={helpOpen ? { background: 'var(--accent-subtle)', color: 'var(--accent)' } : undefined}>
      {t('bamboo.helpOne')}
    </Button>
  );
  const soundState = waiting ? 'waiting' : paused ? 'paused' : 'playing';

  // The countdown, floating above other windows and apps (picture in picture).
  // Only the host can pause it, as in the full-screen views. Offered (and, on
  // Safari, prepared ahead of the click) only while the button is shown.
  const pip = useTimerPip({
    timeLeft: over ? 0 : Math.ceil((leftMs || 0) / 1000),
    totalTime: remainingPct > 0 ? Math.round(leftMs / remainingPct / 1000) : 0,
    running: !!session && !paused && !over && !waiting,
    color: phaseColor(phase, false),
    title: session?.title || t('groups.sessionLive'),
    detail: `${paused ? t('groups.sessionPausedBy') : phaseLabel(phase, t)} · ${t('groups.sessionRoundOf', { round, total: session?.rounds || 0 })}`,
    onToggle: isHost && !over && !waiting ? (paused ? onResume : onPause) : null,
    toggleLabel: paused ? t('groups.sessionResume') : t('groups.sessionPause'),
  }, { enabled: !!session && joined && !over && !waiting });

  if (!session) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
      style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        margin: '10px 12px 0', padding: '12px 14px', borderRadius: 18,
        boxShadow: `inset 0 0 0 1px ${tint(color, 30)}`,
        background: `linear-gradient(100deg, ${tint(color, 14)}, ${tint(color, 4)} 70%), var(--bg-card)` }}>

      {/* Dial + remaining time */}
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <Ring pct={over ? 0 : waiting ? 1 : remainingPct} size={56} stroke={5} color={color}
          running={!paused && !over && !waiting} ringStyle={ringStyle}>
          <span style={{ fontSize: '.62rem', fontWeight: 800, fontFamily: 'monospace', color }}>
            {over ? '00:00' : waiting ? `${session.workMin}′` : fmtLeft(leftMs)}
          </span>
        </Ring>
      </div>

      {/* Identity of the session */}
      <div style={{ flex: 1, minWidth: 130 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {!over && (
            <motion.span aria-hidden="true"
              animate={paused ? {} : { opacity: [1, .35, 1], scale: [1, .82, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
              style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0,
                boxShadow: `0 0 8px ${color}` }} />
          )}
          {/* Grows from zero, so on a narrow screen the title wraps beside the
              live dot instead of leaving the dot alone on its line. */}
          <span style={{ flex: '1 1 0', minWidth: 110, fontSize: '.86rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {session.title || t('groups.sessionLive')}
          </span>
          <span style={{ fontSize: '.6rem', fontWeight: 800, padding: '2px 7px', borderRadius: 20,
            background: tint(color, 16), color }}>
            {paused ? t('groups.sessionPausedBy') : phaseLabel(phase, t)}
          </span>
        </div>
        <div style={{ fontSize: '.66rem', color: 'var(--text-muted)', marginTop: 2 }}>
          {over || waiting
            ? `${t('groups.sessionProgramme', { work: session.workMin, break: session.breakMin, rounds: session.rounds })} · ${t('groups.sessionHostedBy', { pseudo: session.hostPseudo })}`
            : `${t('groups.sessionRoundOf', { round, total: session.rounds })} · ${t('groups.sessionHostedBy', { pseudo: session.hostPseudo })}`}
        </div>
        <div style={{ marginTop: 5 }}>
          <ParticipantRow participants={participants} />
        </div>
        {/* My own subject, for my per-subject statistics (only I see it). */}
        {joined && !over && <SessionSubjectPicker compact style={{ marginTop: 8 }} />}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {over ? (
          isHost && <Button size="sm" onClick={onClose}>{t('groups.sessionClose')}</Button>
        ) : waiting ? (
          // Gathering: the countdown only begins when the host presses start.
          <>
            {!joined && <Button size="sm" variant="primary" icon={Users} onClick={onJoin}>{t('groups.sessionJoin')}</Button>}
            {isHost && <Button size="sm" variant="primary" icon={Play} onClick={onStart}>{t('groups.sessionLaunch')}</Button>}
            {/* An open session is not cancelled for everyone: its host just leaves it (the role passes on). */}
            {isHost && !openRoom && <Button size="sm" icon={Square} danger onClick={onClose}>{t('groups.sessionCancel')}</Button>}
            {/* The sound can be picked while waiting; it starts with the session. */}
            {ambienceShown && <AmbienceToggle live={soundState} open={ambienceOpen} onToggle={() => setAmbienceOpen(o => !o)} />}
            {helpToggle}
            {joined && (!isHost || openRoom) && (
              <Button size="sm" icon={LogOut} variant="ghost" onClick={onLeave}>{t('groups.sessionLeave')}</Button>
            )}
          </>
        ) : joined ? (
          <>
            <Button size="sm" icon={Maximize2} onClick={onFullscreen}>{t('groups.sessionFullscreen')}</Button>
            <AmbienceToggle live={soundState} open={ambienceOpen} onToggle={() => setAmbienceOpen(o => !o)} />
            {pip.kind && (
              <Button size="sm" icon={PictureInPicture2} onClick={pip.toggle} aria-pressed={pip.open}
                aria-label={pip.open ? t('groups.sessionPipClose') : t('groups.sessionPip')}
                title={pip.open ? t('groups.sessionPipClose') : t('groups.sessionPip')}
                style={pip.open ? { background: 'var(--accent-subtle)', color: 'var(--accent)' } : undefined} />
            )}
            {/* The break: a round of the leaf game, for my own bamboo. */}
            {phase === 'break' && !paused && <BreakLeafInvite compact />}
            {helpToggle}
            {isHost && <HostControls paused={paused} onPause={onPause} onResume={onResume} onSkip={onSkip} onEnd={openRoom ? null : onEnd} />}
            <Button size="sm" icon={LogOut} variant="ghost" onClick={onLeave}>{t('groups.sessionLeave')}</Button>
          </>
        ) : (
          <Button size="sm" variant="primary" icon={Users} onClick={onJoin}>{t('groups.sessionJoin')}</Button>
        )}
      </div>

      {/* My ambient sound: a line of its own under the bar, when unfolded. */}
      {ambienceShown && ambienceOpen && (
        <AmbiencePanel live={soundState} onClose={() => setAmbienceOpen(false)} style={{ flexBasis: '100%', maxWidth: 'none' }} />
      )}
      {helpShown && helpOpen && <HelpParticipants participants={participants} />}
    </motion.div>
  );
}

/**
 * The floating reminder, sitting in the middle of the conversation.
 *
 * The bar at the top of the room was easy to scroll past — especially on a
 * phone, where the chat fills the screen. This one stays centred over the
 * messages while a session runs, says how long is left, and carries the one
 * action that matters: join it, or open it full screen.
 */
export function SessionSpotlight({ session, phase, round, leftMs, paused, joined, onJoin, onOpen }) {
  const { t } = useTranslation();
  if (!session || phase === 'done') return null;

  const color = phaseColor(phase, paused);
  const waiting = phase === 'lobby';

  return (
    <motion.div
      initial={{ opacity: 0, y: -10, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }}
      transition={{ duration: .25, ease: 'easeOut' }}
      style={{ position: 'sticky', top: 2, zIndex: 4, alignSelf: 'center', maxWidth: '100%',
        display: 'flex', alignItems: 'center', gap: 12, padding: '9px 10px 9px 14px', marginBottom: 8,
        borderRadius: 999, border: `1px solid ${color}`, background: 'var(--bg-modal)',
        backdropFilter: 'blur(10px)', boxShadow: `0 10px 26px -14px ${color}, 0 2px 10px rgba(0,0,0,.25)` }}>

      <motion.span aria-hidden="true"
        animate={paused ? {} : { opacity: [1, .3, 1], scale: [1, .8, 1] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        style={{ width: 9, height: 9, borderRadius: '50%', background: color, flexShrink: 0, boxShadow: `0 0 10px ${color}` }} />

      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '.76rem', fontWeight: 800, color: 'var(--text-primary)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
          {session.title || t('groups.sessionLive')}
        </div>
        <div style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>
          {waiting
            ? t('groups.sessionWaitingStart')
            : `${paused ? t('groups.sessionPausedBy') : phaseLabel(phase, t)} · ${t('groups.sessionRoundOf', { round, total: session.rounds })}`}
        </div>
      </div>

      {!waiting && (
        <span style={{ fontSize: '.92rem', fontWeight: 800, fontFamily: 'monospace', color, flexShrink: 0,
          fontVariantNumeric: 'tabular-nums' }}>
          {fmtLeft(leftMs)}
        </span>
      )}

      <Button size="sm" variant="primary" icon={joined ? Maximize2 : Users}
        onClick={joined ? onOpen : onJoin}>
        {joined ? t('groups.sessionFullscreen') : t('groups.sessionJoin')}
      </Button>
    </motion.div>
  );
}

// ── Immersive views ─────────────────────────────────────────────────────────
// Two ways to show a session full screen, switchable at any time (the choice
// is remembered on this device, see PageGroups): the focus view — the solo
// timer's FocusFullscreen, nothing but the countdown — and the classic view,
// with the dial, everyone in the session and the host's controls.

/**
 * The focus view of a session: the countdown fills the screen, its border
 * the colour of the phase. Only the host can pause, resume or launch it;
 * skip and end stay in the classic view (onSwitchView).
 */
export function SessionFocusView({
  session, participants, phase, round, leftMs, phaseMs, paused, isHost,
  onStart, onPause, onResume, onExit, onSwitchView,
}) {
  const { t } = useTranslation();
  if (!session) return null;
  const over = phase === 'done';
  const waiting = phase === 'lobby';
  const workSec = session.workMin * 60;
  const status = waiting ? t('groups.sessionWaitingStart')
    : over ? phaseLabel(phase, t)
    : `${paused ? t('groups.sessionPausedBy') : phaseLabel(phase, t)} · ${t('groups.sessionRoundOf', { round, total: session.rounds })}`;
  const toggle = !isHost || over ? null : waiting ? onStart : paused ? onResume : onPause;
  return (
    <FocusFullscreen
      timeLeft={over ? 0 : waiting ? workSec : Math.ceil(leftMs / 1000)}
      totalTime={waiting ? workSec : Math.round(phaseMs / 1000)}
      running={!paused && !over && !waiting}
      color={phaseColor(phase, false)}
      subject={{ name: session.title || t('groups.sessionLive'), color: phaseColor(phase, paused) }}
      detail={`${status} · ${t('groups.sessionInFocus', { count: Object.keys(participants || {}).length })}`}
      onToggle={toggle} toggleLabel={waiting ? t('groups.sessionLaunch') : undefined}
      onExit={onExit} onSwitchView={onSwitchView} switchLabel={t('groups.sessionViewClassic')}
      label={t('groups.sessionFullscreen')} zIndex={4000}
      extra={phase === 'break' && !paused ? <BreakLeafInvite variant="floating" /> : null} />
  );
}

/**
 * The classic view: full-screen countdown on the study timer's dial, with the
 * participant list underneath so the room still feels shared. Leaving the
 * browser's full screen (Esc, back gesture) closes it, like the focus view.
 */
export function SessionFullscreen({
  session, participants, phase, round, leftMs, remainingPct, paused, isHost, ringStyle,
  myFocusMs, onExit, onStart, onPause, onResume, onSkip, onEnd, onSwitchView,
}) {
  const { t } = useTranslation();
  const [size] = useState(computeFocusSize);
  const [ambienceOpen, setAmbienceOpen] = useState(false);
  const exitRef = useRef(onExit);
  useEffect(() => { exitRef.current = onExit; });
  useEffect(() => {
    let wasFull = isFullscreen();
    function onChange() {
      const full = isFullscreen();
      if (wasFull && !full) exitRef.current();
      wasFull = full;
    }
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);
  if (!session) return null;

  const color = phaseColor(phase, paused);
  const over = phase === 'done';
  const waiting = phase === 'lobby';
  const soundState = waiting ? 'waiting' : paused ? 'paused' : 'playing';

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, zIndex: 4000, background: 'var(--bg-base)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        gap: 18, padding: 20 }}>

      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '.95rem', fontWeight: 800 }}>{session.title || t('groups.sessionLive')}</div>
        <div style={{ fontSize: '.72rem', color: 'var(--text-muted)', marginTop: 3 }}>
          {over || waiting
            ? phaseLabel(phase, t)
            : `${phaseLabel(phase, t)} · ${t('groups.sessionRoundOf', { round, total: session.rounds })}`}
        </div>
      </div>

      <Ring pct={over ? 0 : waiting ? 1 : remainingPct} size={size} stroke={Math.max(7, Math.round(size * 0.043))}
        color={color} running={!paused && !over && !waiting} ringStyle={ringStyle}>
        <span style={{ fontSize: size * 0.2, fontWeight: 800, fontFamily: 'monospace', color: 'var(--text-primary)' }}>
          {over ? '00:00' : waiting ? fmtLeft(session.workMin * 60000) : fmtLeft(leftMs)}
        </span>
        {paused && !over && (
          <span style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--text-muted)', marginTop: 4 }}>
            {t('groups.sessionPausedBy')}
          </span>
        )}
      </Ring>

      <ParticipantList participants={participants} hostUid={session.hostUid} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center',
        fontSize: '.7rem', color: 'var(--text-muted)' }}>
        <span>{t('groups.sessionMyTime', { duration: fmtLeft(myFocusMs) })}</span>
        {!over && <SessionSubjectPicker />}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        {isHost && waiting && (
          <Button size="md" variant="primary" icon={Play} onClick={onStart}>{t('groups.sessionLaunch')}</Button>
        )}
        {isHost && !over && !waiting && (
          <HostControls paused={paused} onPause={onPause} onResume={onResume} onSkip={onSkip} onEnd={onEnd} size="md" />
        )}
        {!over && <AmbienceToggle size="md" live={soundState} open={ambienceOpen} onToggle={() => setAmbienceOpen(o => !o)} />}
        {onSwitchView && <Button size="md" icon={Focus} onClick={onSwitchView}>{t('groups.sessionViewFocus')}</Button>}
        <Button size="md" icon={Minimize2} onClick={onExit}>{t('groups.sessionExitFullscreen')}</Button>
      </div>

      {/* The break: the leaf game, laid over the top like the sound panel. */}
      {phase === 'break' && !paused && !ambienceOpen && (
        <div style={{ position: 'absolute', top: 16, left: 16, right: 16, display: 'flex', justifyContent: 'center', zIndex: 1 }}>
          <BreakLeafInvite variant="floating" />
        </div>
      )}

      {/* Laid over the top of the view, so the centred dial never moves. */}
      {!over && ambienceOpen && (
        <AmbiencePanel live={soundState} onClose={() => setAmbienceOpen(false)}
          style={{ position: 'absolute', top: 16, left: 16, right: 16, marginInline: 'auto', width: 'auto', maxWidth: 420,
            boxShadow: 'inset 0 0 0 1px var(--border), 0 24px 60px -18px rgba(0,0,0,.6)' }} />
      )}
    </motion.div>
  );
}
