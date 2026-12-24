/**
 * AppPage — Authenticated shell: top bar, tab bar, page router, dock, modals.
 * Owns cross-cutting state: XP/level, presence, unread counts (groups + DMs),
 * subjects CRUD, theme editor, dev panel and the per-page tutorial.
 *
 * Page routing: PAGE_MAP holds a render fn per tab. `groups` and `profile`
 * are special-cased in the render (they need extra props); everything else
 * goes through the generic <ActivePage user prefs onTuto onNavigate
 * onManageSubjects onOpenConv/> (onManageSubjects opens the subject dialog,
 * onOpenConv opens a private conversation in Social).
 *
 * The To-do, Exams and Stats tabs are gone; what they held lives on elsewhere:
 * the to-do list hangs on a cord above the planning (components/TodoCord), the
 * exam timeline sits under the planning, the grade calculator and the stats
 * overview are in Cours → Statistics, the leaderboard in Social (the groups tab), the
 * badges in the profile and "Blokly right now" in About. Links and
 * notifications that still name an old tab are redirected (MOVED_TABS); "todo"
 * also lowers the to-do panel (lib/todoPanel).
 *
 * The Cours tab (pages/PageCours) took over Syntheses, Flashcards, Rév. J,
 * Journal and Progression: its subjects overview opens each subject (chapters,
 * documents, flashcards, spaced reviews), and Statistics, Progression and
 * Journal are its sub-tabs. The public library and the community decks moved
 * to Social → "Partages". Pages that point at one of those parts pass a
 * one-shot intent (lib/pageIntent) and switch tab through onNavigate.
 *
 * Every switch a page, a link or a notification asks for goes through
 * navigate(): an old tab id (MOVED_TABS) opens where its content lives now,
 * with the intent that shows the right part of it.
 *
 * The account's settings (language, appearance editor, the About page, sign
 * out) live in the profile view (components/AccountActions), not in the top
 * bar: About left the tab bar but is still a page (`whoarewe`). The subject
 * dialog opens from the Planning page (and its exam timeline) and from Cours.
 *
 * NAVIGATION, one of two (prefs.navStyle, Personnaliser → Interface → Tabs):
 * a bar under the top bar (default) or the floating dock at the bottom of the
 * screen (DraggableDock). Both hold the same places, in the same order:
 * Planning, Cours, the study timer (bigger), Home (the Réserve) and Social
 * (the groups tab). The notebooks are not in it: they open from Cours. With the
 * bar, `--dock-h` is 0, so nothing keeps room for a dock that is not there.
 * Moving between two of these places slides the page sideways, in the
 * direction of the move along the bar (left to right = the new page comes
 * from the right); any other switch (profile, About…) fades. With reduced
 * motion (MotionConfig in App), only the fade remains.
 *
 * Referral (components/ReferralHub, lib/referral): the hub is mounted under
 * the tab bar; "Invite" sits in the top bar and in the profile's actions, and a
 * level gained while the app is open is announced to the hub (signalLevelUp).
 *
 * Props: { user, prefs, setPrefs, setUserXp, devUnlocked, setDevUnlocked }
 */

import { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { signOut } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from '../firebase/config';
import { doc, getDoc, onSnapshot, collection, query, orderBy, where, limit, getDocs, setDoc, updateDoc } from '../firebase/firestore';
import Aurora from '../components/Aurora';
import { TutoModal } from '../components/TutoModal';
import AccountActions from '../components/AccountActions';
import {
  CalendarDays, GraduationCap, Users,
  Zap, Play, Home, Gift, Coffee,
  LibraryBig, Wrench, NotebookPen, ChevronRight, Settings, Pencil, Trash2, Archive, ArchiveRestore,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { isDue } from '../data/repetition';
import { GroupSessionEngine } from '../components/GroupSessionEngine';
import { ChronoStack } from '../components/ChronoStack';
import { reportSaveError } from '../lib/notify';
import { activeSubjects, archivedSubjects, setSubjectArchived } from '../lib/subjectArchive';
import { groupReadAt, markRead, settleGroupMarkers } from '../lib/readMarkers';
import { resolveOwnPhoto, adoptAccountPhoto } from '../lib/profilePhoto';
import { publishCard } from '../lib/avatars';
import { sharedMinutes, syncMyBamboo } from '../lib/bamboo';
import { readGarden } from '../lib/bambooGarden';
import { adoptPublicName } from '../lib/publicName';
import { visibleTabs, featureOfTab, isEnabled } from '../lib/features';
import { startPresence, clearPresence } from '../lib/presence';
import { useOnlineCount } from '../lib/onlineNow';
import { usesDock } from '../themes/themes';
import OnlineBadge from '../components/OnlineBadge';
import { isAdmin, ADMIN_UIDS } from '../lib/admin';
import BadgeWatcher from '../components/BadgeWatcher';
import InstallPrompt from '../components/InstallPrompt';
import DraggableDock, { DockSeparator } from '../components/DraggableDock';
import { dockLift } from '../lib/dockEdge';
import {
  pushSupport, loadNotificationPrefs, computeSchedule, syncSchedule, ensurePushSubscription,
  timerEndItem, showTimerEndNotice,
} from '../lib/notifications';
import { getDraft, subscribeDraft, runningTimer, sameTimer } from '../focus/focusSession';
import { loadMutes, useMutes } from '../lib/mutes';
import { useBlocks, watchBlocks } from '../lib/blocks';
import SafetyDialogs from '../components/SafetyDialogs';
import { subscribeFriendRequests } from '../lib/friends';
import NotificationPrompt from '../components/NotificationPrompt';
import FriendRequestAlert from '../components/FriendRequestAlert';
import DropAlert from '../components/DropAlert';
import { GuestLocked } from '../components/GuestBanner';
import { BloklyMark } from '../components/BloklyLogo';
import { endGuestSession } from '../firebase/guest';
import { PAGE_MAX_W } from '../components/ui/scale';
import ReferralHub from '../components/ReferralHub';
import PodiumReward from '../components/PodiumReward';
import ReviewAsk from '../components/ReviewAsk';
import SeasonAlert from '../components/SeasonAlert';
import { openAboutContact } from '../lib/aboutIntent';
import { openInviteSheet, signalLevelUp } from '../lib/referral';
import { requestTodoPanel } from '../lib/todoPanel';
import { setPageIntent } from '../lib/pageIntent';
import { useMediaQuery } from '../lib/useMediaQuery';

// Each tab is a separate chunk, loaded the first time it is opened. This keeps
// the initial authenticated bundle small — a user who never opens Stats or the
// Study timer never downloads their code (or their heavy chart/animation deps).
// Aurora (always-visible background) and TutoModal (always mounted) stay static.
const PageStudy      = lazy(() => import('./PageStudy'));
const PagePlanning   = lazy(() => import('./PagePlanning'));
const PageCours      = lazy(() => import('./PageCours'));
const PageGroups     = lazy(() => import('./PageGroups'));
const PageWhoarewe   = lazy(() => import('./PageWhoarewe'));
const PageProfile    = lazy(() => import('./PageProfile'));
const PageReserve    = lazy(() => import('./PageReserve'));
const PageNotebooks  = lazy(() => import('./PageNotebooks'));
const ThemeEditor    = lazy(() => import('../themes/ThemeEditor'));
const DevPanel       = lazy(() => import('../components/DevPanel'));

// Short generated notification sound (no audio file needed).
let _audioCtx = null;
function playPing() {
  try {
    _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const ctx = _audioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1170, now + 0.09);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    osc.start(now);
    osc.stop(now + 0.34);
  } catch { /* audio unavailable */ }
}

// Generic page renderers per tab. `onNavigate` lets a page jump to another tab
// (e.g. the planning's review chips, which lead to the spaced reviews in Cours).
const PAGE_MAP = {
  planning:   ({ user, onTuto, onNavigate, onManageSubjects }) => <PagePlanning user={user} onTuto={onTuto} onNavigate={onNavigate} onManageSubjects={onManageSubjects} />,
  cours:      ({ user, onTuto, onNavigate, onManageSubjects }) => <PageCours user={user} onTuto={onTuto} onNavigate={onNavigate} onManageSubjects={onManageSubjects} />,
  whoarewe:   ({ user, onTuto, onOpenConv }) => <PageWhoarewe user={user} onTuto={onTuto} onOpenConv={onOpenConv} />,
  study:      ({ user, prefs, onTuto }) => <PageStudy user={user} prefs={prefs} onTuto={onTuto} />,
  profile:    ({ user }) => <PageProfile user={user} />,
  reserve:    ({ user, prefs, onNavigate }) => <PageReserve user={user} prefs={prefs} onNavigate={onNavigate} />,
  notebooks:  ({ user, onNavigate }) => <PageNotebooks user={user} onNavigate={onNavigate} />,
};

// Navigation (dock or top bar) definition. `labelKey` resolves to a localized
// label. The study timer sits between Cours and Home (see the render).
const TABS = [
  { id: 'planning',   Icon: CalendarDays,  labelKey: 'app.tabPlanning',   color: '#4A90D9' },
  { id: 'cours',      Icon: GraduationCap, labelKey: 'app.tabCours',      color: '#9B59B6' },
  { id: 'reserve',    Icon: Home,          labelKey: 'app.tabReserve',    color: '#27AE60' },
  { id: 'groups',     Icon: Users,         labelKey: 'app.tabGroups',     color: '#27AE60' },
  // About ('whoarewe') is not in the bar any more: it opens from the profile.
  // Progression, Syntheses, Flashcards, Rév. J and Journal live in Cours.
  // In development: administrators only (see visibleTabs). Drop `adminOnly` to release it.
  // Not in the navigation (`offNav`): the notebooks open from Cours — a
  // chapter's notebook ("Notes") or the subject "Sans matière".
  { id: 'notebooks',  Icon: NotebookPen,   labelKey: 'app.tabNotebooks',  color: '#E67E22', adminOnly: true, offNav: true },
];

/** Screens that need a real account: a guest session shows GuestLocked instead. */
const GUEST_LOCKED_TABS = new Set(['groups', 'profile']);

/** Tabs a link or a notification may open (`?tab=…`), so nothing else can be injected. */
const OPENABLE_TABS = new Set([...TABS.filter(tab => !tab.adminOnly).map(tab => tab.id), 'study', 'profile', 'whoarewe']);

/**
 * Old tab ids that links, notifications and pages may still name, where their
 * content lives now, and the part of it to open there (lib/pageIntent):
 *   - Cours: Statistics (progress, stats), Progression (confidence), Journal,
 *     the subjects (flashcards), all the spaced reviews (repetition) and all
 *     the documents (syntheses);
 *   - the planning: the exam timeline and the to-do cord ("todo" also lowers
 *     the to-do panel: see the notification effect).
 */
const MOVED_TABS = {
  progress:   { tab: 'cours', intent: { section: 'stats' } },
  stats:      { tab: 'cours', intent: { section: 'stats' } },
  confidence: { tab: 'cours', intent: { section: 'progression' } },
  journal:    { tab: 'cours', intent: { section: 'journal' } },
  flashcards: { tab: 'cours', intent: { section: 'subjects' } },
  repetition: { tab: 'cours', intent: { section: 'subjects', all: 'reviews' } },
  syntheses:  { tab: 'cours', intent: { section: 'subjects', all: 'docs' } },
  exams:      { tab: 'planning' },
  todo:       { tab: 'planning' },
};

/** Where an old tab id went, or null for a current one. */
function movedTab(asked) {
  return Object.prototype.hasOwnProperty.call(MOVED_TABS, asked ?? '') ? MOVED_TABS[asked] : null;
}

/** Leave the intent an old tab id asks for, before the page that reads it mounts. */
function primeMovedTab(asked) {
  const moved = movedTab(asked);
  if (moved?.intent) setPageIntent(moved.tab, moved.intent);
}

/** The tab to open for an asked id, once moved tabs are redirected; null if not openable. */
function openableTab(asked) {
  const tab = movedTab(asked)?.tab ?? asked;
  return OPENABLE_TABS.has(tab) ? tab : null;
}

/** The raw `?tab=` value of the URL, or null. */
function askedTab() {
  try {
    return new URLSearchParams(window.location.search).get('tab');
  } catch {
    return null;
  }
}

/** Tab requested by the URL (e.g. a tapped notification), if valid. */
function tabFromUrl() {
  return openableTab(askedTab());
}

// Donations go to the project's Ko-fi page, the same link as the About and landing pages.
const DONATE_URL = 'https://ko-fi.com/bloklystudy';

const COLORS = ['#E74C3C', '#E67E22', '#F1C40F', '#27AE60', '#4A90D9', '#9B59B6', '#1ABC9C', '#E91E63', '#FF5722', '#607D8B'];

// Accounts allowed to use the full custom-theme editor: the administrators
// (see `lib/admin`, which the security rules mirror) plus anyone the dev panel
// has unlocked for the session.
const CUSTOM_THEME_UIDS = ADMIN_UIDS;

function ChaptersEditor({ subject, onEdit }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [chapters, setChapters] = useState(subject.chapters || []);
  const [saving, setSaving] = useState(false);

  async function save(updated) {
    setSaving(true);
    await onEdit(subject.id, { chapters: updated });
    setSaving(false);
  }

  function rename(i, name) {
    setChapters(chapters.map((c, j) => j === i ? { ...c, name } : c));
  }

  function addChapter() {
    const updated = [...chapters, { name: t('app.chapterDefault', { count: chapters.length + 1 }), status: 'todo', note: '' }];
    setChapters(updated);
    save(updated);
  }

  function removeChapter(i) {
    const updated = chapters.filter((_, j) => j !== i);
    setChapters(updated);
    save(updated);
  }

  const inp = { width: '100%', padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border)',
    background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.78rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box', outline: 'none' };

  return (
    <div style={{ borderTop: '1px solid rgba(255,255,255,.05)', background: 'rgba(0,0,0,.15)' }}>
      <button onClick={() => setOpen(o => !o)}
        style={{ width: '100%', padding: '6px 12px', background: 'transparent', border: 'none',
          cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)', fontSize: '.72rem' }}>
        <motion.span animate={{ rotate: open ? 90 : 0 }} style={{ display: 'inline-flex' }}>
          <ChevronRight size={13} strokeWidth={2.4} aria-hidden="true" />
        </motion.span>
        {t('app.chaptersManage', { count: chapters.length })}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}>
            <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
              {chapters.map((ch, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: '.68rem', color: 'var(--text-muted)', minWidth: 20 }}>{i + 1}.</span>
                  <input value={ch.name} onChange={e => rename(i, e.target.value)}
                    onBlur={() => save(chapters)}
                    onKeyDown={e => e.key === 'Enter' && save(chapters)}
                    style={{ ...inp, flex: 1 }} />
                  <button onClick={() => removeChapter(i)}
                    style={{ width: 22, height: 22, borderRadius: 5, border: '1px solid rgba(231,76,60,.2)',
                      background: 'rgba(231,76,60,.06)', color: '#E74C3C', fontSize: '.7rem', cursor: 'pointer', flexShrink: 0 }}>
                    ×
                  </button>
                </div>
              ))}
              <button onClick={addChapter}
                style={{ alignSelf: 'flex-start', padding: '4px 12px', borderRadius: 7,
                  border: '1px dashed var(--border)', background: 'transparent',
                  color: 'var(--text-muted)', fontSize: '.72rem', cursor: 'pointer', marginTop: 2 }}>
                + {t('app.addChapter')}
              </button>
              {saving && <span style={{ fontSize: '.62rem', color: 'var(--text-placeholder)' }}>{t('app.saving')}</span>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The subjects dialog: add one; manage the active ones (edit, chapters,
 * delete — deleting first offers to archive instead, lib/subjectArchive);
 * below them, the archived ones, restored or deleted for good.
 * `subjects` is the full list (archived ones included).
 */
function SubjectModal({ onAdd, onDelete, onEdit, onArchive, subjects: allSubjects, onClose }) {
  const { t, formatDate } = useTranslation();
  const [tab, setTab]       = useState('add');
  const [name, setName]     = useState('');
  const [color, setColor]   = useState('#4A90D9');
  const [date, setDate]     = useState('');
  const [teacher, setTeacher] = useState('');
  const [chaps, setChaps]   = useState(6);
  const [chapNames, setChapNames] = useState(() => Array.from({ length: 6 }, (_, i) => t('app.chapterDefault', { count: i + 1 })));
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState(null);
  const [editName, setEditName]   = useState('');
  const [editColor, setEditColor] = useState('');
  const [editDate, setEditDate]   = useState('');
  const [editTeacher, setEditTeacher] = useState('');
  const [confirmDel, setConfirmDel] = useState(null);
  const subjects = activeSubjects(allSubjects);
  const archived = archivedSubjects(allSubjects);

  const inp = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box' };

  async function handleAdd() {
    if (!name.trim()) return;
    setSaving(true);
    await onAdd(name, color, date, chaps, chapNames, teacher);
    setSaving(false);
    setName(''); setDate(''); setChaps(6); setColor('#4A90D9'); setTeacher('');
    onClose();
  }

  function startEdit(s) {
    setEditId(s.id);
    setEditName(s.name);
    setEditColor(s.color);
    setEditDate(s.date || '');
    setEditTeacher(s.teacher || '');
  }

  async function handleEdit() {
    if (!editName.trim()) return;
    setSaving(true);
    await onEdit(editId, { name: editName.trim(), color: editColor, date: editDate, teacher: editTeacher.trim() });
    setSaving(false);
    setEditId(null);
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', backdropFilter: 'blur(14px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 20 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 20, padding: '1.5rem', width: 420, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '85vh', overflow: 'hidden' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)', fontWeight: 800, fontSize: '1rem', margin: 0 }}>
            <LibraryBig size={17} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" /> {t('app.subjectsTitle')}
          </h3>
          <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>×</button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 4, borderRadius: 10 }}>
          {[{ v: 'add', l: t('app.tabAdd') }, { v: 'manage', l: `${t('app.tabManage')} (${subjects.length})`, Icon: Settings }].map(tt => (
            <button key={tt.v} onClick={() => setTab(tt.v)}
              style={{ flex: 1, padding: '7px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: '.78rem', fontWeight: 500,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                background: tab === tt.v ? 'var(--accent-subtle)' : 'transparent',
                color: tab === tt.v ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {tt.Icon && <tt.Icon size={13} strokeWidth={2.2} aria-hidden="true" />}
              {tt.l}
            </button>
          ))}
        </div>

        {/* ── Add tab ── */}
        {tab === 'add' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('app.name')} *</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder={t('app.namePlaceholder')} style={inp} autoFocus />
            </div>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>{t('app.color')}</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {COLORS.map(c => (
                  <button key={c} onClick={() => setColor(c)}
                    style={{ width: 26, height: 26, borderRadius: '50%', background: c, border: color === c ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer', transition: 'border .15s', flexShrink: 0 }} />
                ))}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 4 }}>
                  <input type="color" value={color} onChange={e => setColor(e.target.value)}
                    style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0 }} />
                  <span style={{ fontSize: '.65rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{color}</span>
                </div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('app.examDate')}</label>
                <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inp} />
              </div>
              <div>
                <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>{t('app.chapters')}</label>
                <input type="number" min="1" max="30" value={chaps} onChange={e => {
                  const n = parseInt(e.target.value, 10) || 1;
                  setChaps(n);
                  setChapNames(prev => {
                    const arr = [...prev];
                    while (arr.length < n) arr.push(t('app.chapterDefault', { count: arr.length + 1 }));
                    return arr.slice(0, n);
                  });
                }} style={inp} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                {t('app.teacher')} <span style={{ color: 'var(--text-placeholder)' }}>{t('app.optional')}</span>
              </label>
              <input value={teacher} onChange={e => setTeacher(e.target.value)}
                placeholder={t('app.teacherPlaceholder')} style={inp} maxLength={60} />
            </div>
            <div>
              <label style={{ fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                {t('app.chapterNames')} <span style={{ color: 'var(--text-placeholder)' }}>{t('app.optional')}</span>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 150, overflowY: 'auto' }}>
                {chapNames.map((n, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '.65rem', color: 'var(--text-muted)', minWidth: 18 }}>{i + 1}.</span>
                    <input value={n} onChange={e => { const a = [...chapNames]; a[i] = e.target.value; setChapNames(a); }}
                      placeholder={t('app.chapterDefault', { count: i + 1 })}
                      style={{ ...inp, flex: 1, padding: '5px 8px', fontSize: '.76rem' }} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={onClose} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '.83rem', cursor: 'pointer' }}>{t('common.cancel')}</button>
              <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .98 }} onClick={handleAdd} disabled={!name.trim() || saving}
                style={{ flex: 2, padding: '10px', borderRadius: 10, border: 'none',
                  background: name.trim() ? 'linear-gradient(135deg,#4A90D9,#6366f1)' : 'rgba(255,255,255,.08)',
                  color: name.trim() ? '#fff' : 'rgba(255,255,255,.3)', fontSize: '.83rem', fontWeight: 700, cursor: name.trim() ? 'pointer' : 'default' }}>
                {saving ? t('app.savingLong') : `+ ${t('app.addBtn')}`}
              </motion.button>
            </div>
          </div>
        )}

        {/* ── Manage tab ── */}
        {tab === 'manage' && (
          <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {subjects.length === 0 && (
              <p style={{ color: 'var(--text-muted)', fontSize: '.83rem', textAlign: 'center', padding: '1rem' }}>{t('app.noSubjects')}</p>
            )}
            {subjects.map(s => (
              <div key={s.id}>
                {/* Confirm delete */}
                {confirmDel === s.id ? (
                  /* Deleting is for good: archiving is offered first */
                  <div style={{ padding: '12px', borderRadius: 12, background: 'var(--bg-card)', border: '1px solid var(--border-strong)', borderLeft: `3px solid ${s.color}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <span style={{ fontSize: '.78rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>{t('subjectArchive.deleteOffer', { name: s.name })}</span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button onClick={async () => { await onArchive(s.id, true); setConfirmDel(null); }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: 'none', background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.74rem', fontWeight: 800, cursor: 'pointer' }}>
                        <Archive size={13} strokeWidth={2.3} aria-hidden="true" /> {t('subjectArchive.archiveInstead')}
                      </button>
                      <button onClick={async () => { await onDelete(s.id); setConfirmDel(null); }}
                        style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid color-mix(in srgb, var(--danger) 35%, transparent)', background: 'transparent', color: 'var(--danger)', fontSize: '.74rem', fontWeight: 700, cursor: 'pointer' }}>{t('subjectArchive.deleteAnyway')}</button>
                      <button onClick={() => setConfirmDel(null)} style={{ marginLeft: 'auto', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.74rem', cursor: 'pointer' }}>{t('common.cancel')}</button>
                    </div>
                  </div>
                ) : editId === s.id ? (
                  /* Inline edit form */
                  <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.1)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input value={editName} onChange={e => setEditName(e.target.value)} style={{ ...inp, padding: '6px 8px' }} />
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                      {COLORS.map(c => (
                        <button key={c} onClick={() => setEditColor(c)}
                          style={{ width: 22, height: 22, borderRadius: '50%', background: c, border: editColor === c ? '2px solid #fff' : '2px solid transparent', cursor: 'pointer' }} />
                      ))}
                      <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)}
                        style={{ width: 22, height: 22, borderRadius: '50%', border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, flexShrink: 0 }} />
                      <span style={{ fontSize: '.6rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{editColor}</span>
                    </div>
                    <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} style={{ ...inp, padding: '6px 8px' }} />
                    <input value={editTeacher} onChange={e => setEditTeacher(e.target.value)} maxLength={60}
                      placeholder={t('app.teacherPlaceholder')} aria-label={t('app.teacher')}
                      style={{ ...inp, padding: '6px 8px' }} />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => setEditId(null)} style={{ flex: 1, padding: '6px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.75rem', cursor: 'pointer' }}>{t('common.cancel')}</button>
                      <button onClick={handleEdit} style={{ flex: 2, padding: '6px', borderRadius: 8, border: 'none', background: '#4A90D9', color: '#fff', fontSize: '.75rem', fontWeight: 700, cursor: 'pointer' }}>
                        {saving ? '…' : `✓ ${t('app.save')}`}
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Normal row */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 0,
                    background: 'var(--bg-card)', border: '1px solid var(--border)',
                    borderLeft: `3px solid ${s.color}`, borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px' }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: '.83rem', color: 'var(--text-primary)', fontWeight: 500,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                        {s.teacher && (
                          <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.teacher}</span>
                        )}
                      </span>
                      {s.date && <span style={{ fontSize: '.65rem', color: 'var(--text-muted)' }}>{formatDate(s.date, { day: 'numeric', month: 'short' })}</span>}
                      <button onClick={() => startEdit(s)} aria-label={t('common.edit')} title={t('common.edit')}
                        style={{ width: 28, height: 28, padding: 0, borderRadius: 7, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                      <button onClick={() => setConfirmDel(s.id)} aria-label={t('common.delete')} title={t('common.delete')}
                        style={{ width: 28, height: 28, padding: 0, borderRadius: 7, border: '1px solid rgba(231,76,60,.2)', background: 'rgba(231,76,60,.08)', color: '#E74C3C', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                      </button>
                    </div>
                    {/* Chapters */}
                    {s.chapters?.length > 0 && (
                      <ChaptersEditor subject={s} onEdit={onEdit} />
                    )}
                  </div>
                )}
              </div>
            ))}

            {/* The archived subjects: restored, or deleted for good */}
            {archived.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '.68rem', fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  <Archive size={12} strokeWidth={2.4} aria-hidden="true" /> {t('subjectArchive.section', { count: archived.length })}
                </span>
                {archived.map(s => (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 10, background: 'var(--bg-card)', borderLeft: `3px solid ${s.color}`, opacity: .9 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: '.8rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                      <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)' }}>
                        {t('subjectArchive.archivedOn', { date: formatDate(new Date(s.archivedAt), { day: 'numeric', month: 'short', year: 'numeric' }) })}
                      </span>
                    </span>
                    {confirmDel === s.id ? (
                      <>
                        <span style={{ fontSize: '.7rem', color: 'var(--danger)' }}>{t('app.deleteConfirm', { name: s.name })}</span>
                        <button onClick={() => setConfirmDel(null)} style={{ padding: '4px 10px', borderRadius: 7, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.72rem', cursor: 'pointer' }}>{t('app.no')}</button>
                        <button onClick={async () => { await onDelete(s.id); setConfirmDel(null); }}
                          style={{ padding: '4px 10px', borderRadius: 7, border: 'none', background: 'var(--danger)', color: 'var(--bg-base)', fontSize: '.72rem', cursor: 'pointer', fontWeight: 700 }}>{t('app.yes')}</button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => onArchive(s.id, false)} title={t('subjectArchive.restoreName', { name: s.name })}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 999, border: '1px solid var(--border-strong)', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.7rem', fontWeight: 700, cursor: 'pointer' }}>
                          <ArchiveRestore size={12} strokeWidth={2.3} aria-hidden="true" /> {t('subjectArchive.restore')}
                        </button>
                        <button onClick={() => setConfirmDel(s.id)} aria-label={t('common.delete')} title={t('common.delete')}
                          style={{ width: 28, height: 28, padding: 0, borderRadius: 7, border: '1px solid rgba(231,76,60,.2)', background: 'rgba(231,76,60,.08)', color: '#E74C3C', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

/**
 * What a student sees where a closed page would have been.
 *
 * It says the feature is closed FOR NOW and that nothing was lost, because
 * that is true: a flag only hides (lib/features.js), and everything comes
 * back exactly as it was when the flag is turned on again.
 */
function ClosedPage({ admin }) {
  const { t } = useTranslation();
  return (
    <div style={{ maxWidth: 420, margin: '3rem auto', textAlign: 'center', display: 'flex',
      flexDirection: 'column', alignItems: 'center', gap: 12 }}>
      <span style={{ width: 46, height: 46, borderRadius: '50%', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: 'var(--bg-card)', color: 'var(--text-muted)' }}>
        <Wrench size={20} aria-hidden="true" />
      </span>
      <div style={{ fontSize: '.9rem', fontWeight: 700, color: 'var(--text-primary)' }}>{t('features.closedTitle')}</div>
      <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
        {t(admin ? 'features.closedAdmin' : 'features.closedText')}
      </div>
    </div>
  );
}

// Lightweight fallback shown while a lazily-loaded tab chunk downloads. Mirrors
// the subtle pulse the individual pages use for their own loading states.
function PageFallback() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '40vh' }}>
      <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.5, repeat: Infinity }}
        style={{ width: 32, height: 32, borderRadius: '50%', border: '3px solid var(--border)', borderTopColor: 'var(--accent)' }} />
    </div>
  );
}

/**
 * The page's entrance and exit between tabs; `dir` is the move along the bar
 * (+1 forward, -1 back, 0 elsewhere). The old page leaves on the side the
 * move points away from, the new one comes from the other side.
 */
const SLIDE_X = 56;
const SLIDE_EASE = [0.22, 1, 0.36, 1];
const PAGE_SLIDE = {
  enter: dir => ({ opacity: 0, x: dir * SLIDE_X, y: dir ? 0 : 12 }),
  shown: { opacity: 1, x: 0, y: 0, transition: { duration: 0.28, ease: SLIDE_EASE } },
  leave: dir => ({ opacity: 0, x: dir * -SLIDE_X, y: dir ? 0 : -12, transition: { duration: 0.14, ease: 'easeIn' } }),
};

export default function AppPage({ user, prefs, setPrefs, setUserXp, devUnlocked, setDevUnlocked, features = {} }) {
  const { t, lang } = useTranslation();
  const [activeTab, setActiveTab] = useState(() => {
    primeMovedTab(askedTab()); // before the page that reads it mounts
    return tabFromUrl() || 'planning';
  });
  // Bumped when a switch carries an intent, so the page mounts again and reads
  // it even when it is already the open tab.
  const [pageSeq, setPageSeq] = useState(0);

  /** Switch tab for a page, a link or a notification: old ids open where their content went. */
  const navigate = useCallback(asked => {
    const moved = movedTab(asked);
    if (moved?.intent) {
      setPageIntent(moved.tab, moved.intent);
      setPageSeq(n => n + 1);
    }
    setActiveTab(moved ? moved.tab : asked);
  }, [setActiveTab]);
  /** To the Réserve's shop, even when the Réserve is already open on the house. */
  const openShop = useCallback(() => {
    setPageIntent('reserve', { section: 'shop' });
    setPageSeq(n => n + 1);
    setActiveTab('reserve');
  }, [setActiveTab]);
  // What the tab bar offers, and what a closed tab does (lib/features.js).
  const admin = isAdmin(user);
  const shownTabs = visibleTabs(TABS, features, admin);
  const activeClosed = !isEnabled(features, featureOfTab(activeTab));
  // Top bar (default) or dock; either way Planning and Cours come before the
  // study timer, the rest after it.
  const navTop = !usesDock(prefs);
  const navTabs = shownTabs.filter(tab => !tab.offNav);
  const navLead = navTabs.filter(tab => tab.id === 'planning' || tab.id === 'cours');
  const navTail = navTabs.filter(tab => !navLead.includes(tab));

  // The side the page slides from: +1 when the new tab is further along the
  // bar, -1 when it is before, 0 (a fade) off the bar. Updated during render
  // when the tab changes (React's pattern for state derived from a change).
  const [tabMove, setTabMove] = useState({ tab: activeTab, dir: 0 });
  if (tabMove.tab !== activeTab) {
    const order = [...navLead.map(tab => tab.id), 'study', ...navTail.map(tab => tab.id)];
    const from = order.indexOf(tabMove.tab);
    const to = order.indexOf(activeTab);
    setTabMove({ tab: activeTab, dir: from < 0 || to < 0 ? 0 : Math.sign(to - from) });
  }
  const phoneNav = useMediaQuery('(max-width: 599px)');

  // No dock, no room kept for it (main column, planner grids, Home scene).
  useEffect(() => {
    if (!navTop) return undefined;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--dock-h', '0px');
    return () => rootStyle.removeProperty('--dock-h');
  }, [navTop]);

  // Notifications: open the requested tab (URL on a cold start, message when already open).
  // The old "todo" tab opens the planning with its to-do panel lowered.
  useEffect(() => {
    if (askedTab() === 'todo') requestTodoPanel();
    if (tabFromUrl()) window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    const onMessage = e => {
      if (e.data?.type !== 'blokly:open-tab') return;
      if (!openableTab(e.data.tab)) return;
      navigate(e.data.tab);
      if (e.data.tab === 'todo') requestTodoPanel();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [navigate]);
  const [pendingConv, setPendingConv] = useState(null); // friend to open as DM from profile
  const [xp, setXp]               = useState(0);
  const [level, setLevel]         = useState(1);
  const onlineCount = useOnlineCount();

  const [srDueCount, setSrDueCount] = useState(0);
  const [groupInbox, setGroupInbox] = useState({});     // { groupId: the others' latest messages, [{ uid, sentAt }] }
  const [privateInbox, setPrivateInbox] = useState({}); // { convId: its last message }
  const [friendRequests, setFriendRequests] = useState([]); // incoming, pending
  const mutes = useMutes();
  const blocks = useBlocks();

  // Social notifications: the shared mute lists, the blocked people, this device's push
  // registration (silent, only if the browser already allows it — otherwise
  // NotificationPrompt asks), and the incoming friend requests.
  useEffect(() => {
    if (!user || user.isGuest) return undefined; // a guest has no friends nor push registration
    loadMutes(user);
    ensurePushSubscription(user, lang).catch(() => {});
    const stops = [watchBlocks(user, lang), subscribeFriendRequests(user, setFriendRequests)];
    return () => stops.forEach(stop => stop());
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps -- once per account, not per language change

  const [pseudo, setPseudo] = useState(user?.displayName || user?.email?.split('@')[0] || 'U');
  // Top-bar avatar. Read from Firestore (see lib/profilePhoto.js), not Auth.
  const [myPhoto, setMyPhoto] = useState(user?.photoURL || null);
  // "Show me online" privacy switch (profile.privacy.online, default on): null
  // until the account says so, then nobody who turned it off shows for a second.
  const [showOnline, setShowOnline] = useState(null);
  // Latest main document + notification prefs, to keep the reminder schedule in step.
  const [mainDoc, setMainDoc] = useState(null);
  // The rewards waiting at the opening were collected or left (PodiumReward).
  const [rewardsSeen, setRewardsSeen] = useState(false);
  const rewardsDone = useCallback(() => setRewardsSeen(true), []);
  // A collection's window opened during this visit: the review waits for the next one.
  const [seasonShown, setSeasonShown] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState(null);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [showThemeEditor, setShowThemeEditor] = useState(false);
  const [subjects, setSubjects] = useState([]);
  const lastLevelRef = useRef(null);   // the level last seen, to notice a new one (referral reminder)
  const [devClicks, setDevClicks]       = useState(0);
  const [devCodeInput, setDevCodeInput] = useState('');
  const [showDevCode, setShowDevCode]   = useState(false);
  const [showDevPanel, setShowDevPanel] = useState(false);
  const [tutoPage, setTutoPage] = useState(null);

  /** A place's badge: the reviews due on Cours, the unread messages on Social. */
  const navBadge = id => (id === 'cours' ? srDueCount : id === 'groups' ? unreadBadge : 0);
  const BADGE_TONE = { cours: '#E74C3C', groups: '#27AE60' };

  /** The colours of the active place, by the tab colour preference. */
  function tabTint(tab) {
    if (prefs?.tabColorMode === 'accent') return { fg: 'var(--accent)', bg: 'var(--accent-subtle)', ring: 'var(--accent-glow)' };
    const own = prefs?.tabColorMode === 'uniform' ? (prefs?.tabUniformColor || '#4A90D9') : tab.color;
    return { fg: own, bg: `${own}18`, ring: `${own}30` };
  }

  /** One place of the top navigation. */
  function renderTopTab(tab) {
    const isActive = activeTab === tab.id;
    const closed = !isEnabled(features, featureOfTab(tab.id));
    const tint = tabTint(tab);
    const badge = navBadge(tab.id);
    return (
      <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
        ref={isActive ? activeTabRef : undefined}
        aria-current={isActive ? 'page' : undefined}
        className="app-tab"
        style={{ display: 'flex', flexDirection: phoneNav ? 'column' : 'row', alignItems: 'center', gap: phoneNav ? 2 : 6,
          padding: phoneNav ? '5px 8px' : '7px 12px', border: 'none', cursor: 'pointer', borderRadius: 10,
          whiteSpace: 'nowrap', flexShrink: 0, transition: 'background .2s, color .2s',
          background: isActive ? tint.bg : 'transparent',
          outline: isActive ? `1px solid ${tint.ring}` : 'none',
          color: isActive ? tint.fg : 'var(--text-muted)',
          opacity: closed ? .55 : 1,
          fontFamily: 'inherit', fontSize: phoneNav ? '.62rem' : '.8rem', fontWeight: isActive ? 700 : 500,
          position: 'relative' }}>
        <tab.Icon size={phoneNav ? 18 : 15} strokeWidth={isActive ? 2.3 : 1.9} aria-hidden="true" />
        {t(tab.labelKey)}
        {badge > 0 && (
          <span style={{ position: 'absolute', top: 2, right: 2, minWidth: 14, height: 14, borderRadius: 7, background: BADGE_TONE[tab.id], color: '#fff', fontSize: '.5rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px', lineHeight: 1 }}>
            {badge}
          </span>
        )}
      </button>
    );
  }

  /** One place of the dock: an icon, its name on hover. */
  function renderDockTab(tab, edge) {
    const isActive = activeTab === tab.id;
    const closed = !isEnabled(features, featureOfTab(tab.id));
    const badge = navBadge(tab.id);
    const label = t(tab.labelKey);
    return (
      <motion.button key={tab.id}
        onClick={() => setActiveTab(tab.id)}
        whileHover={{ scale: 1.2, ...dockLift(edge, 4) }} whileTap={{ scale: .95 }}
        title={label} aria-label={label} aria-current={isActive ? 'page' : undefined}
        style={{ width: 40, height: 40, borderRadius: 12, border: 'none', cursor: 'pointer',
          background: isActive ? 'var(--accent-subtle)' : 'var(--bg-card)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: isActive ? 'var(--accent)' : 'var(--text-muted)',
          boxShadow: isActive ? '0 0 12px var(--accent-glow)' : 'none',
          opacity: closed ? .55 : 1,
          transition: 'background .2s, box-shadow .2s, color .2s', position: 'relative' }}>
        <tab.Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
        {badge > 0 && (
          <span style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, background: BADGE_TONE[tab.id], color: '#fff', fontSize: '.52rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px', lineHeight: 1 }}>
            {badge}
          </span>
        )}
      </motion.button>
    );
  }

  // Thirteen tabs, four of them visible on a phone: the active one is
  // scrolled into view whenever it changes, so the page you are on is never
  // off-screen with nothing to say so.
  const tabsBarRef = useRef(null);
  const activeTabRef = useRef(null);
  useEffect(() => {
    if (!activeTabRef.current || !tabsBarRef.current) return;
    activeTabRef.current.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeTab]);

  // Spaced-review due count (badge on the "Rév. J" tab).
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      const srData = d.srData || {};
      const subjects = activeSubjects(d.subjects); // archived subjects have no review due
      const now = Date.now();
      let count = 0;
      subjects.forEach(s => {
        const chaps = s.chapters || Array.from({ length: s.chaps || 0 });
        chaps.forEach((_, i) => {
          const sr = srData[`${s.id}_${i}`];
          if (!sr) return;
          if (isDue(sr, now)) count++;
        });
      });
      setSrDueCount(count);
    });
    return unsub;
  }, [user]);

  // Reminder schedule (lib/notifications.js): prefs loaded once, updated live by the
  // settings card; the schedule is recomputed when data changes (debounced) and
  // only sent to the worker when it actually differs.
  useEffect(() => {
    if (!user || pushSupport() === 'unavailable') return undefined;
    let alive = true;
    loadNotificationPrefs(user).then(({ prefs }) => { if (alive) setNotifPrefs(prefs); }).catch(() => {});
    const onPrefs = e => setNotifPrefs(e.detail);
    window.addEventListener('blokly:notif-prefs', onPrefs);
    return () => { alive = false; window.removeEventListener('blokly:notif-prefs', onPrefs); };
  }, [user]);

  // The running solo timer ({ endAt, subjId, isBreak } or null): its end is
  // part of the schedule (lib/notifications.js). When it ends on its own while
  // the app is hidden but still running (a background tab), this device
  // announces it itself, and the end leaves the schedule.
  const [focusTimer, setFocusTimer] = useState(() => runningTimer(getDraft()));
  const timerNoticeRef = useRef(null);
  useEffect(() => { timerNoticeRef.current = { user, mainDoc, notifPrefs, t }; });
  useEffect(() => {
    let last = runningTimer(getDraft());
    return subscribeDraft(d => {
      const next = runningTimer(d);
      if (sameTimer(last, next)) return;
      const endedOnItsOwn = last && !next && last.endAt - Date.now() < 2000;
      const ctx = timerNoticeRef.current;
      if (endedOnItsOwn && document.visibilityState === 'hidden' && ctx?.notifPrefs?.timer?.on) {
        showTimerEndNotice(ctx.user, timerEndItem(ctx.mainDoc, last, ctx.t)).catch(() => {});
      }
      last = next;
      setFocusTimer(next);
    });
  }, []);

  // A timer started, paused or stopped is synced at once; data changes are debounced.
  const syncedTimerRef = useRef(focusTimer);
  useEffect(() => {
    if (!user || !notifPrefs || !mainDoc) return undefined;
    const urgent = syncedTimerRef.current !== focusTimer;
    const id = setTimeout(() => {
      syncedTimerRef.current = focusTimer;
      syncSchedule(user, computeSchedule(mainDoc, notifPrefs, t, new Date(), focusTimer)).catch(() => {});
    }, urgent ? 0 : 4000);
    return () => clearTimeout(id);
  }, [user, mainDoc, notifPrefs, t, focusTimer]);

  // Publish my own presence (see lib/presence.js) unless I opted out.
  useEffect(() => {
    if (!user || !showOnline) return undefined;
    return startPresence(user.uid);
  }, [user, showOnline]);

  // The groups' messages sent since each was last read. The read markers are in
  // the main document (lib/readMarkers), so this waits for it: until then,
  // nothing can be said to be unread.
  const mainDocRef = useRef(null);
  useEffect(() => { mainDocRef.current = mainDoc; }, [mainDoc]);
  const mainLoaded = mainDoc !== null;
  useEffect(() => {
    if (!user || !mainLoaded) return undefined;
    let alive = true;
    let groupUnsubs = [];
    getDocs(collection(db, 'groups')).then(snap => {
      if (!alive) return;
      const mine = [];
      snap.forEach(d => { if (d.data().members?.[user.uid]) mine.push(d.id); });
      const main = mainDocRef.current;
      settleGroupMarkers(main, user.uid, mine).catch(() => {}); // asked again at the next visit
      groupUnsubs = mine.map(id => onSnapshot(
        query(collection(db, 'groups', id, 'messages'), where('sentAt', '>', groupReadAt(main, id, user.uid)), orderBy('sentAt', 'asc')),
        msgs => setGroupInbox(prev => ({
          ...prev, [id]: msgs.docs.map(m => m.data()).filter(m => m.uid !== user.uid).map(({ uid, sentAt }) => ({ uid, sentAt })),
        })),
        () => {}
      ));
    }).catch(() => {});
    return () => { alive = false; groupUnsubs.forEach(u => u()); };
  }, [user, mainLoaded]);

  // The last message of each private conversation.
  useEffect(() => {
    if (!user) return;
    const convIdFor = (a, b) => [a, b].sort().join('_');
    let msgUnsubs = [];

    const unsubFriends = onSnapshot(collection(db, 'friends', user.uid, 'list'), snap => {
      msgUnsubs.forEach(u => u()); msgUnsubs = [];
      const friends = snap.docs.map(d => d.data());
      msgUnsubs = friends.map(f => {
        const cid = convIdFor(user.uid, f.uid);
        return onSnapshot(
          query(collection(db, 'privateMessages', cid, 'messages'), orderBy('sentAt', 'desc'), limit(1)),
          s => setPrivateInbox(prev => ({ ...prev, [cid]: s.docs[0]?.data() || null })),
          () => {}
        );
      });
    });

    return () => { unsubFriends(); msgUnsubs.forEach(u => u()); };
  }, [user]);

  // What is unread: sent after its conversation's marker, by someone who is not
  // blocked. Reading a conversation moves the marker, which alone brings these down.
  const unreadByGroup = useMemo(() => Object.fromEntries(Object.entries(groupInbox).map(([id, messages]) => {
    const readAt = groupReadAt(mainDoc, id, user?.uid);
    return [id, messages.filter(m => m.sentAt > readAt && !blocks.uids.has(m.uid)).length];
  })), [groupInbox, mainDoc, user, blocks]);
  // The partners of the private conversations with something unread.
  const unreadPrivateFrom = useMemo(() => (!mainDoc ? [] : Object.entries(privateInbox)
    .filter(([cid, last]) => last && last.uid !== user?.uid && !blocks.uids.has(last.uid)
      && last.sentAt > (mainDoc.lastReadPrivate?.[cid] || ''))
    .map(([, last]) => last.uid)), [privateInbox, mainDoc, user, blocks]);

  // My bamboo's height, as others see it in the groves (lib/bamboo): read once
  // when the app opens; every session and every cut publish it afterwards.
  useEffect(() => {
    if (!user || user.isGuest) return;
    getDoc(doc(db, 'users', user.uid, 'data', 'reserve'))
      .then(snap => syncMyBamboo(user.uid, { pool: readGarden(snap.exists() ? snap.data() : {}).pool }))
      .catch(() => {});
  }, [user]);

  // Every save is an updateDoc on `main`, which fails with 'not-found' when the
  // document is missing (a Google sign-up never creates it, and an e-mail one
  // only tries to): create it, empty, when the SERVER says it is not there.
  // A listener of its own, because the one below never hears that answer when
  // the offline cache already said "missing" (only the metadata changes). It
  // stops at the first server answer, so a `main` erased later on, by an
  // account deletion on another device, is not brought back.
  useEffect(() => {
    if (!user || user.isGuest) return undefined;
    const ref = doc(db, 'users', user.uid, 'data', 'main');
    const stop = onSnapshot(ref, { includeMetadataChanges: true }, snap => {
      if (snap.metadata.fromCache) return;
      stop();
      if (snap.exists()) return;
      setDoc(ref, {}, { merge: true }).catch(e => reportSaveError(e, 'AppPage — create main document'));
    });
    return stop;
  }, [user]);

  // XP / level / subjects / pseudo.
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.xp    !== undefined) { setXp(d.xp); setUserXp(d.xp || 0); }
        if (d.level !== undefined) {
          setLevel(d.level);
          // A level gained while the app is open (not the first value read).
          if (lastLevelRef.current != null && d.level > lastLevelRef.current) signalLevelUp(d.level);
          lastLevelRef.current = d.level;
        }
        setSubjects(d.subjects || []);
        if (d.profile?.pseudo) setPseudo(d.profile.pseudo);
        setMyPhoto(resolveOwnPhoto(d, user));
        // My public card (lib/avatars): the face and name every other screen shows.
        if (!user.isGuest) publishCard(user.uid, resolveOwnPhoto(d, user), d.profile?.pseudo || user.displayName || '');
        // My bamboo as others see it (lib/bamboo): the week's shared minutes earn its drops.
        if (!user.isGuest) syncMyBamboo(user.uid, { shared: sharedMinutes(d.sessions), pseudo: d.profile?.pseudo || '' });
        // First sign-in with a Google account: store its picture once, so the
        // groups, the friends list and the profile card show it as well.
        adoptAccountPhoto(user.uid, d, user).catch(() => {});
        // The name others see: published wherever it is still missing
        // (without it, other students saw this account as "Anonyme").
        adoptPublicName(user, d).catch(() => {});
        setShowOnline(d.profile?.privacy?.online !== false);
        setMainDoc(d);
      } else setShowOnline(true); // a brand-new account has chosen nothing yet
    });
    return unsub;
  }, [user]);

  const xpPct = (xp % 500) / 500 * 100;
  // A tab still in development never renders for a non-administrator.
  const devOnly = TABS.find(tab => tab.id === activeTab)?.adminOnly && !admin;
  const ActivePage = (!devOnly && PAGE_MAP[activeTab]) || PAGE_MAP.planning;
  // Groups badge: unread messages (groups + DMs) and pending friend requests,
  // which are answered from the Groups page.
  const unreadBadge = Object.values(unreadByGroup).reduce((a, b) => a + b, 0) + unreadPrivateFrom.length + friendRequests.length;
  // The profile, or the About page that opens from it: the avatar stays lit.
  const profileOpen = activeTab === 'profile' || activeTab === 'whoarewe';

  // Play a sound when something new arrives: a message in a conversation that
  // is not muted, or a friend request. Muted ones still count as unread.
  const audible = Object.entries(unreadByGroup).reduce((n, [gid, c]) => n + (mutes.groups.has(gid) ? 0 : c), 0)
    + unreadPrivateFrom.filter(uid => !mutes.users.has(uid)).length
    + friendRequests.length;
  const prevUnread = useRef(null);
  const prevSilenced = useRef({ mutes, blocks });
  useEffect(() => {
    // Unmuting a conversation that has unread messages, or unblocking someone, is not a new message.
    const silencedChanged = prevSilenced.current.mutes !== mutes || prevSilenced.current.blocks !== blocks;
    if (prevUnread.current !== null && audible > prevUnread.current && !silencedChanged) playPing();
    prevUnread.current = audible;
    prevSilenced.current = { mutes, blocks };
  }, [audible, mutes, blocks]);

  async function addSubject(name, color, date, chaps, chapNames = [], teacher = '') {
    if (!name.trim()) return;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid, 'data', 'main'));
      const d = snap.exists() ? snap.data() : {};
      const subs = d.subjects || [];
      const nid = subs.length > 0 ? Math.max(...subs.map(s => s.id)) + 1 : 1;
      const newSubj = {
        id: nid, name: name.trim(), color, date: date || '', teacher: teacher.trim(), chaps: chaps || 6,
        chapsDone: 0, totalBlocks: 8, doneBlocks: 0,
        conf: Array(chaps || 6).fill(0),
        chapters: Array.from({ length: chaps || 6 }, (_, i) => ({ name: chapNames[i] || t('app.chapterDefault', { count: i + 1 }), status: 'todo', note: '' })),
        epreuves: [],
      };
      await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: [...subs, newSubj] });
    } catch (e) { reportSaveError(e, 'AppPage — add subject'); }
  }

  async function deleteSubject(id) {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: subjects.filter(s => s.id !== id) });
    } catch (e) { reportSaveError(e, 'AppPage — delete subject'); }
  }

  /** Archives (on) or restores a subject, its sessions ahead with it (lib/subjectArchive). */
  async function archiveSubject(id, on) {
    try { await setSubjectArchived(user.uid, id, on); }
    catch (e) { reportSaveError(e, on ? 'AppPage — archive subject' : 'AppPage — restore subject'); }
  }

  async function editSubject(id, changes) {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: subjects.map(s => s.id === id ? { ...s, ...changes } : s) });
    } catch (e) { reportSaveError(e, 'AppPage — edit subject'); }
  }

  /** Sign out (unchanged since it left the top bar). A guest leaves, which drops the whole visit. */
  async function logout() {
    if (user.isGuest) return endGuestSession();
    await clearPresence(user.uid);
    signOut(auth);
  }

  // The account's settings, drawn in the profile view (components/AccountActions).
  // About hides with its page when the page is closed from the console.
  const accountActions = (
    <AccountActions
      lang={prefs?.lang} onLangChange={lang => setPrefs({ ...prefs, lang })}
      onCustomize={() => setShowThemeEditor(true)}
      onAbout={admin || isEnabled(features, 'whoarewe') ? () => setActiveTab('whoarewe') : null}
      onInvite={user.isGuest ? null : openInviteSheet}
      onLogout={logout} logoutLabel={user.isGuest ? t('guest.leave') : t('app.logout')} />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg-base)', fontFamily: 'var(--font-family)', transition: 'background .4s', overflowX: 'clip', position: 'relative' }}>
      {/* Aurora background */}
      <div style={{ position: 'fixed', top: 0, left: 0, right: 0, height: '40vh', zIndex: 0, pointerEvents: 'none', opacity: prefs?.auroraIntensity != null ? prefs.auroraIntensity / 100 : 0.35 }}>
        <Aurora
          colorStops={(() => {
            const themeId = prefs?.themeId || 'nuit';
            const stops = {
              nuit:       ['#5227FF', '#9B59B6', '#4A90D9'],
              cendre:     ['#555566', '#888899', '#aaaacc'],
              aurora:     ['#00dbb4', '#00aacc', '#006688'],
              sakura_night:['#ff66aa', '#cc3377', '#9b1155'],
              foret_noire:['#1a7a3a', '#2d9e5a', '#0d4d22'],
              cyberpunk:  ['#bf00ff', '#7700cc', '#330066'],
              abyssal:    ['#7755ff', '#4422cc', '#110044'],
              aube:       ['#d46a1a', '#e8952a', '#f4b860'],
              petale:     ['#e0457a', '#cc2255', '#ff88aa'],
              prairie:    ['#2e7d4f', '#4caf6a', '#88cc99'],
              nuage:      ['#3d6ecc', '#5588ee', '#88aaff'],
              citron:     ['#c8a000', '#e8c000', '#f0d040'],
              ocean:      ['#0077cc', '#0099ee', '#44bbff'],
              neon_rouge: ['#ff0033', '#cc0022', '#ff4455'],
              matrix:     ['#00ff41', '#00cc33', '#004400'],
              electric:   ['#00ccff', '#0099cc', '#004466'],
              lavande:    ['#7c4dcc', '#9966dd', '#bbaaee'],
              peche:      ['#cc5522', '#ee7733', '#ffaa77'],
              glacier:    ['#2288bb', '#44aadd', '#88ccee'],
              candy:      ['#cc44dd', '#aa22bb', '#ff88ee'],
              // newer themes
              inferno:       ['#ff5500', '#dd2200', '#ff9900'],
              midnight_gold: ['#d4a800', '#aa7700', '#ffe066'],
              deep_space:    ['#4466ff', '#2233cc', '#88aaff'],
              neon_rose:     ['#ff00bb', '#cc0088', '#ff66dd'],
              arcade:        ['#ff6600', '#cc00ff', '#ffcc00'],
              soleil:        ['#c8a000', '#e8c000', '#f0d040'],
              papier:        ['#3a5fa0', '#5577bb', '#88aadd'],
              menthe:        ['#007a50', '#00aa70', '#44ddaa'],
              ciel:          ['#0060c0', '#0088ee', '#44bbff'],
              bibliotheque:  ['#8b4513', '#aa6633', '#ddaa77'],
            };
            return stops[themeId] || stops.nuit;
          })()}
          amplitude={1.2}
          blend={0.6}
        />
      </div>

      {/* ── Top bar ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 0.8rem', minHeight: 56,
        background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)',
        backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)',
        position: 'sticky', top: 0, zIndex: 100, gap: 8,
      }}>
        {/* Logo — left (triple-click reveals the dev code prompt) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <div onClick={() => {
            // The code prompt only appears for an administrator. The Firestore
            // rules grant write access to admin uids alone, so offering the
            // panel to anyone else would only produce writes that silently fail.
            if (!isAdmin(user)) return;
            const n = devClicks + 1; setDevClicks(n);
            if (n >= 3) { setShowDevCode(true); setDevClicks(0); }
          }} style={{ display: 'flex', cursor: 'pointer' }}>
            <BloklyMark height={17} />
          </div>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.2em', lineHeight: 1 }}>BLOKLY</span>
        </div>

        {/* Right — counters, XP & profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end' }}>

          {/* "Online" badge — compacted on mobile; opens who that is (components/OnlineBadge) */}
          {onlineCount > 0 && (
            <OnlineBadge count={onlineCount} user={user}
              onOpenConv={(friend) => { setPendingConv(friend); setActiveTab('groups'); }} />
          )}

          {/* Focus chrono — appears just left of the XP pill while a session runs off the study tab */}
          <AnimatePresence>
            <ChronoStack user={user} activeTab={activeTab} subjects={subjects}
              onOpenStudy={() => setActiveTab('study')} onOpenGroups={() => setActiveTab('groups')} />
          </AnimatePresence>

          {/* Invite a friend (lib/referral) — a real account only; the label hides on mobile. */}
          {!user.isGuest && (
            <motion.button type="button" onClick={openInviteSheet}
              whileHover={{ scale: 1.04 }} whileTap={{ scale: .95 }}
              aria-label={t('referral.invite')} title={t('referral.invite')}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 9px', borderRadius: 20,
                border: 'none', cursor: 'pointer', background: 'var(--accent-subtle)', color: 'var(--accent)',
                fontSize: '.65rem', fontWeight: 800, fontFamily: 'inherit', flexShrink: 0 }}>
              <Gift size={13} strokeWidth={2.3} />
              <span className="hide-mobile">{t('referral.inviteShort')}</span>
            </motion.button>
          )}

          {/* Donate: a small pill in Ko-fi red (like the About page's button) beside the
              invite, opening the Ko-fi page in a new tab.
              On phones it gives way when the bar is full: below 390 px, or while a timer
              pill shows (About keeps the link). */}
          <motion.a className="topbar-donate" href={DONATE_URL} target="_blank" rel="noopener noreferrer"
            whileHover={{ scale: 1.04 }} whileTap={{ scale: .95 }}
            aria-label={t('app.donate')} title={t('app.donate')}
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 9px', borderRadius: 20,
              background: '#FF5E5B', boxShadow: '0 2px 8px rgba(255,94,91,.35)', color: '#fff',
              fontSize: '.65rem', fontWeight: 800, fontFamily: 'inherit', textDecoration: 'none', flexShrink: 0 }}>
            <Coffee size={13} strokeWidth={2.3} />
            <span className="hide-mobile">{t('app.donateShort')}</span>
          </motion.a>

          {/* XP progress pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 8px', borderRadius: 20,
            background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: '0.65rem', color: 'var(--xp-color)', fontWeight: 800, whiteSpace: 'nowrap' }}>
              <Zap size={11} fill="var(--xp-color)" strokeWidth={0} />
              {xp} <span style={{ fontSize: '0.55rem', fontWeight: 500, color: 'var(--text-muted)' }} className="hide-mobile">XP</span>
            </span>

            {/* XP bar hidden on very small screens to save space */}
            <div className="hide-mobile" style={{ width: 35, height: 3, background: 'var(--border)', borderRadius: 10, overflow: 'hidden' }}>
              <motion.div animate={{ width: `${xpPct}%` }} style={{ height: '100%', background: 'var(--xp-color)', borderRadius: 10 }} />
            </div>

            <span style={{ fontSize: '0.6rem', color: 'var(--text-secondary)', fontWeight: 600, background: 'var(--bg-card)', padding: '2px 5px', borderRadius: 6 }}>{t('app.levelShort', { count: level })}</span>
          </div>

          {/* Avatar → profile (where the language, appearance, About and sign-out now live).
              It stays lit on the About page, which opens from the profile. */}
          <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }}
            onClick={() => setActiveTab('profile')} title={t('app.myProfile')}
            style={{ width: 28, height: 28, borderRadius: '50%',
              background: 'linear-gradient(135deg,var(--accent),#9B59B6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '.75rem', fontWeight: 700, color: '#fff', cursor: 'pointer',
              border: profileOpen ? '2px solid var(--accent)' : '1px solid rgba(255,255,255,.15)',
              boxShadow: profileOpen ? '0 0 10px var(--accent-glow)' : 'none',
              flexShrink: 0, transition: 'border .2s, box-shadow .2s', position: 'relative' }}>
            {myPhoto ? (
              <img src={myPhoto} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
            ) : (
              pseudo[0].toUpperCase()
            )}
            {friendRequests.length > 0 && (
              <span aria-label={t('friendReq.title', { count: friendRequests.length })}
                style={{ position: 'absolute', top: -4, right: -4, minWidth: 15, height: 15, borderRadius: 8, padding: '0 3px',
                  background: '#E74C3C', color: '#fff', fontSize: '.5rem', fontWeight: 800, lineHeight: 1,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid var(--bg-nav)' }}>
                {friendRequests.length}
              </span>
            )}
          </motion.div>
        </div>
      </div>

      {/* ── Top navigation (prefs.navStyle 'top') ── */}
      {/* Closed features (lib/features.js) leave the bar; an administrator
          keeps them, dimmed, so what is being fixed stays reachable. On a
          phone each place stacks its icon over its name, so all fit. */}
      {navTop && (
        <nav ref={tabsBarRef} aria-label={t('app.navLabel')} style={{ overflowX: 'auto', scrollbarWidth: 'none',
          background: 'var(--bg-nav)', borderBottom: '1px solid var(--border)',
          position: 'sticky', top: 56, zIndex: 99 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: phoneNav ? 2 : 6,
            padding: phoneNav ? '4px 6px' : '6px 10px', width: 'max-content', minWidth: '100%',
            justifyContent: phoneNav ? 'space-around' : 'center' }}>
            {navLead.map(tab => renderTopTab(tab))}
            <button type="button" onClick={() => setActiveTab('study')}
              ref={activeTab === 'study' ? activeTabRef : undefined}
              aria-current={activeTab === 'study' ? 'page' : undefined}
              style={{ display: 'flex', flexDirection: phoneNav ? 'column' : 'row', alignItems: 'center',
                gap: phoneNav ? 2 : 7, padding: phoneNav ? '6px 14px' : '8px 20px', margin: phoneNav ? '0 2px' : '0 8px',
                minHeight: 44, border: 'none', cursor: 'pointer', borderRadius: phoneNav ? 16 : 999,
                background: activeTab === 'study' ? 'var(--accent)' : 'var(--accent-subtle)',
                color: activeTab === 'study' ? 'var(--bg-base)' : 'var(--accent)',
                boxShadow: activeTab === 'study' ? '0 0 16px var(--accent-glow)' : 'none',
                fontFamily: 'inherit', fontSize: phoneNav ? '.7rem' : '.9rem', fontWeight: 800,
                whiteSpace: 'nowrap', flexShrink: 0, transition: 'background .2s, color .2s, box-shadow .2s' }}>
              <Play size={phoneNav ? 20 : 17} strokeWidth={0} fill="currentColor" aria-hidden="true" />
              {t('app.tabStudy')}
            </button>
            {navTail.map(tab => renderTopTab(tab))}
          </div>
        </nav>
      )}

      {/* Referral: an invited friend's steps, the reminders, the invite sheet. */}
      {!user.isGuest && <ReferralHub user={user} pseudo={pseudo} />}

      {/* "Block" and "Report", asked for from a profile, a message or a deck. */}
      {!user.isGuest && <SafetyDialogs user={user} />}

      {/* The day and week rankings pay coins: the "still there?" of a long
          focus, and the prize to unwrap the day after. */}
      {!user.isGuest && <PodiumReward user={user} main={mainDoc} onSettled={rewardsDone} />}
      {/* A limited-time collection is in the shop: announced once, and on its last day. */}
      {!user.isGuest && isEnabled(features, featureOfTab('reserve')) && (
        <SeasonAlert user={user} ready={rewardsSeen} onShown={() => setSeasonShown(true)} onShop={openShop} />
      )}
      {/* Every two weeks at most, once the rewards are collected: five stars and a few words. */}
      {!user.isGuest && (
        <ReviewAsk user={user} main={mainDoc} ready={rewardsSeen && !seasonShown}
          onContact={() => { openAboutContact(); setActiveTab('whoarewe'); }} />
      )}
      <BadgeWatcher user={user} main={mainDoc} />

      {/* ── Page content ── */}
      <main style={{ flex: 1, padding: 'clamp(0.75rem, 3vw, 1.5rem)', overflowY: 'auto',
        /* The sideways slide between tabs must not open a horizontal scrollbar. */
        overflowX: 'hidden',
        /* Clear the floating dock: its height plus a breath of margin. */
        paddingBottom: 'calc(var(--dock-h) + 1.5rem)' }}>
        <AnimatePresence mode="wait" custom={tabMove.dir}>
          <motion.div key={`${activeTab}:${pageSeq}`} custom={tabMove.dir} variants={PAGE_SLIDE}
            initial="enter" animate="shown" exit="leave">
            <Suspense fallback={<PageFallback />}>
              {activeClosed && !admin
                ? <ClosedPage admin={false} />
                : user.isGuest && activeTab === 'profile'
                // A guest has no profile, but keeps the settings that used to
                // sit in the top bar (language, appearance, About, leave).
                ? <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto' }}>
                    {accountActions}
                    <GuestLocked tab="profile" />
                  </div>
                : user.isGuest && GUEST_LOCKED_TABS.has(activeTab)
                ? <GuestLocked tab={activeTab} />
                : activeTab === 'groups'
                ? <PageGroups user={user} prefs={prefs} unreadByGroup={unreadByGroup}
                    pendingConv={pendingConv} onConvOpened={() => setPendingConv(null)} onNavigate={navigate}
                    onMarkRead={read => markRead(user.uid, read).catch(e => reportSaveError(e, 'Messages — read'))} />
                : activeTab === 'profile'
                ? <PageProfile user={user} actions={accountActions}
                    onOpenConv={(friend) => { setPendingConv(friend); setActiveTab('groups'); }} />
                : <>
                  {activeClosed && admin && <ClosedPage admin />}
                  <ActivePage user={user} prefs={prefs} onTuto={setTutoPage} onNavigate={navigate} onManageSubjects={() => setShowAddSubject(true)}
                    onOpenConv={(friend) => { setPendingConv(friend); setActiveTab('groups'); }} />
                </>
              }
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      {/* ── Dock (prefs.navStyle 'dock'; movable by mouse or touch, see DraggableDock) ── */}
      {!navTop && (
        <DraggableDock gripLabel={t('app.dockMove')} showLabel={t('app.dockShow')}>
          {edge => (
            <>
              {navLead.map(tab => renderDockTab(tab, edge))}

              <DockSeparator edge={edge} />

              {/* Study button, the biggest */}
              <motion.button onClick={() => setActiveTab('study')}
                whileHover={{ scale: 1.12, ...dockLift(edge, 5) }} whileTap={{ scale: .95 }}
                title={t('app.studyMode')} aria-label={t('app.studyMode')}
                aria-current={activeTab === 'study' ? 'page' : undefined}
                style={{ width: 56, height: 56, borderRadius: '50%', border: 'none', cursor: 'pointer',
                  position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: activeTab === 'study' ? 'var(--accent)' : 'var(--accent-subtle)',
                  boxShadow: activeTab === 'study' ? '0 0 22px var(--accent-glow), 0 4px 16px rgba(0,0,0,.3)' : '0 2px 8px rgba(0,0,0,.2)',
                  transition: 'background .3s, box-shadow .3s' }}>
                {/* Pulsing ring when active */}
                {activeTab === 'study' && (
                  <motion.div
                    animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0, 0.5] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ position: 'absolute', inset: -4, borderRadius: '50%', border: '2px solid var(--accent)', pointerEvents: 'none' }}
                  />
                )}
                <Play size={20} strokeWidth={0} aria-hidden="true"
                  style={{ color: activeTab === 'study' ? 'var(--bg-base)' : 'var(--accent)', fill: activeTab === 'study' ? 'var(--bg-base)' : 'var(--accent)', marginLeft: 2 }} />
              </motion.button>

              <DockSeparator edge={edge} />

              {navTail.map(tab => renderDockTab(tab, edge))}
            </>
          )}
        </DraggableDock>
      )}

      {showAddSubject && <SubjectModal subjects={subjects} onAdd={addSubject} onDelete={deleteSubject} onEdit={editSubject} onArchive={archiveSubject} onClose={() => setShowAddSubject(false)} />}

      <AnimatePresence>
        {showDevCode && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', backdropFilter: 'blur(12px)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={e => e.target === e.currentTarget && setShowDevCode(false)}>
            <motion.div initial={{ scale: .9, y: 20 }} animate={{ scale: 1, y: 0 }}
              style={{ background: '#0a0a18', border: '1px solid rgba(255,100,0,.3)', borderRadius: 16, padding: '2rem', width: 300, maxWidth: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
              <Wrench size={24} strokeWidth={2} color="#ff8a3d" aria-hidden="true" />
              <div style={{ fontSize: '.85rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                {t('app.devCodePrompt')}
              </div>
              <input type="password" value={devCodeInput}
                onChange={e => setDevCodeInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    // Second gate. The code alone proves nothing — it ships in
                    // the bundle — so admin status is re-checked here too.
                    if (devCodeInput === '220608' && isAdmin(user)) {
                      setShowDevPanel(true); setShowDevCode(false); setDevCodeInput('');
                    } else { setDevCodeInput(''); }
                  }
                }}
                placeholder="••••••" autoFocus
                style={{ width: '100%', padding: '10px', borderRadius: 9, textAlign: 'center',
                  border: '1px solid rgba(255,100,0,.3)', background: 'rgba(255,100,0,.05)',
                  color: '#ff6400', fontSize: '1.2rem', letterSpacing: '0.3em',
                  fontFamily: 'monospace', outline: 'none', boxSizing: 'border-box' }} />
              <div style={{ fontSize: '.68rem', color: 'var(--text-placeholder)' }}>
                {t('app.enterToValidate')}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDevPanel && (
          <Suspense fallback={null}>
            <DevPanel
              onClose={() => setShowDevPanel(false)}
              userXp={xp}
              onUnlockAll={typeof setDevUnlocked === 'function' ? () => setDevUnlocked(true) : () => {}}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showThemeEditor && (
          <Suspense fallback={null}>
            <ThemeEditor
              prefs={prefs}
              userXp={devUnlocked ? 999999 : xp}
              customAllowed={devUnlocked || CUSTOM_THEME_UIDS.includes(user?.uid)}
              key={devUnlocked ? 'unlocked' : 'locked'}
              // Persistence (account + per-account cache) lives in
              // lib/accountPrefs, behind setPrefs — no direct writes here.
              onSave={newPrefs => setPrefs(newPrefs)}
              onClose={() => setShowThemeEditor(false)}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <TutoModal page={tutoPage} onClose={() => setTutoPage(null)} />

      {/* Headless: keeps a joined group session counting (and accruing focus
          time) even while the Groups tab is unmounted. */}
      <GroupSessionEngine user={user} />
      {/* A guest visit is erased on close: no install nor notification prompt. */}
      {!user.isGuest && <InstallPrompt />}
      {!user.isGuest && <NotificationPrompt user={user} />}
      {user && <FriendRequestAlert user={user} requests={friendRequests} onOpen={() => setActiveTab('groups')} />}
      {/* "Lina added a drop to your bamboo" (a guest has no bamboo) */}
      {user && !user.isGuest && <DropAlert user={user} onOpen={() => setActiveTab('reserve')} />}

      <style>{`
        ::-webkit-scrollbar { display:none; }

        /* Mobile optimizations */
        @media (max-width: 480px) {
          .hide-mobile { display: none !important; }
          [data-chrono-stack] ~ .topbar-donate { display: none !important; }
        }
        @media (max-width: 389px) {
          .topbar-donate { display: none !important; }
        }
      `}</style>
    </div>
  );
}