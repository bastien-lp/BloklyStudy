/**
 * PageFlashcards — Flashcard decks per subject/chapter, quiz, sharing
 * --------------------------------------------------------------------------
 * Cards live in `users/{uid}/data/main` under `flashcards`:
 *   flashcards = { "<subjectId>_<chapterIndex>": [{ q, a, ok }] }
 *   - ok: true (mastered) | false (to review) | null (new)
 *
 * Public decks live in the top-level `public_decks` collection. Decks are
 * published from here (PublishModal); browsing and importing the community's
 * decks moved to Social → "Partages" (components/CommunityDecks), reached
 * from the link under the title.
 *
 * Each chapter has two review types: the flashcards (swipe quiz) and the
 * multiple-choice questions ("QCM", lib/mcq.js), whose wrong answers are
 * chosen to look like the right one. QCM sets live in their own document,
 * `users/{uid}/data/mcq`, under the same "<subjectId>_<chapterIndex>" keys.
 *
 * The add-card modal can also generate cards from pasted course notes through
 * the Cloudflare worker (see src/lib/aiFlashcards.js). Generated cards are
 * saved exactly like imported ones (`{ q, a, ok: null }`).
 *
 * SHARE CODE CAVEAT: a deck's share code is the first 8 chars of its Firestore
 * document id (uppercased). Two ids can in theory share that prefix (collision),
 * and importing by code scans the public decks client-side because Firestore
 * can't query by id prefix. Fine at the current scale; a dedicated indexed
 * `shareCode` field would be the proper long-term fix. Behavior is unchanged
 * here (we just reuse the already-loaded list instead of refetching).
 *
 * ONE SUBJECT (`subjectId`, the subject page of the Cours tab): the decks of
 * that subject only — no page title, no subject row. Everything else (quiz,
 * QCM, adding / generating cards, publishing) works as on the full page.
 * Mount it with a `key` per subject: the subject is read once.
 * `initialChapter` opens straight on that chapter's deck (the chapter book of
 * the Cours tab); `initialMode` ('cards' | 'mcq') chooses the review type.
 *
 * Props: { user, onNavigate(tab), subjectId?, initialChapter?, initialMode? }
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc, setDoc, deleteField, collection, addDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import FlashcardStack from '../components/FlashcardStack';
import FlashcardMasonry from '../components/FlashcardMasonry';
import McqDeck from '../components/quiz/McqDeck';
import AiQuotaNote from '../components/AiQuotaNote';
import { subscribeMcqSets, saveMcqSet } from '../lib/mcq';
import { useTranslation } from '../i18n';
import { useFeature } from '../lib/appConfig';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { reportSaveError, notify } from '../lib/notify';
import {
  Sparkles, X, Pencil, Layers, Download, Send, Copy, Check, Repeat,
  Globe, Link2, Lock, Plus, ArrowRight,
} from 'lucide-react';
import { EmptyState } from '../components/ui';

/** Icon + text on one line, for buttons and titles that used to lead with an emoji. */
const WITH_ICON = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 };
import {
  generateAiFlashcards, isAiFlashcardsAvailable,
  AI_MIN_TEXT_CHARS, AI_MAX_TEXT_CHARS, AI_CARD_COUNTS,
} from '../lib/aiFlashcards';
import { PAGE_MAX_W } from '../components/ui/scale';
import { setPageIntent } from '../lib/pageIntent';
import { isArchived } from '../lib/subjectArchive';

/** Worker error code → i18n key shown under the AI generator. */
const AI_ERROR_KEYS = {
  daily_limit: 'flashcards.aiErrorLimit',
  text_too_short: 'flashcards.aiErrorShort',
  text_too_long: 'flashcards.aiErrorLong',
  ai_busy: 'flashcards.aiErrorBusy',
  network: 'flashcards.aiErrorNetwork',
};

// ── Add / edit card modal ────────────────────────────────────────────────────
// Modes: 'manual' (one card), 'import' (pasted Q/R text), 'ai' (generated from
// course notes by the worker, shown only when the worker is configured).
function CardModal({ user, card, subjects, currentSubjId, currentChapIdx, onSave, onClose }) {
  const { t, lang } = useTranslation();
  const [sid, setSid] = useState(card?.subjId ?? currentSubjId ?? '');
  const [ci, setCi]   = useState(card?.chapIdx ?? currentChapIdx ?? 0);
  const [q, setQ]     = useState(card?.q ?? '');
  const [a, setA]     = useState(card?.a ?? '');
  const [mode, setMode] = useState('manual');
  const importMode = mode === 'import';
  const [importText, setImportText] = useState('');
  const [aiText, setAiText]           = useState('');
  const [aiCount, setAiCount]         = useState(AI_CARD_COUNTS[1]);
  const [aiCards, setAiCards]         = useState([]);
  const [aiLoading, setAiLoading]     = useState(false);
  const [aiError, setAiError]         = useState('');
  const [aiRemaining, setAiRemaining] = useState(null);

  async function handleGenerate() {
    setAiLoading(true);
    setAiError('');
    try {
      const { cards, remaining } = await generateAiFlashcards(user, { text: aiText, count: aiCount, lang });
      setAiCards(cards);
      setAiRemaining(remaining);
    } catch (e) {
      setAiError(AI_ERROR_KEYS[e.code] || 'flashcards.aiErrorGeneric');
    } finally {
      setAiLoading(false);
    }
  }

  const subj = subjects.find(s => String(s.id) === String(sid));
  const chaps = subj?.chapters || Array.from({ length: subj?.chaps || 0 }, (_, i) => ({ name: t('flashcards.chapterFull', { count: i + 1 }) }));

  // Parse pasted text into cards. Primary format: "Q: … / R: …" or "Q: … / A: …"
  // (one pair per blank-line-separated block). Fallback: alternating lines.
  function parseImport(raw) {
    const cards = [];
    const blocks = raw.split(/\n\s*\n/).filter(b => b.trim());
    for (const block of blocks) {
      const m = block.match(/^Q\s*:\s*(.+?)[\n\r]+[RA]\s*:\s*(.+)$/si);
      if (m) { cards.push({ q: m[1].trim(), a: m[2].trim(), ok: null }); continue; }
    }
    if (!cards.length) {
      const lines = raw.split('\n').map(l => l.trim()).filter(l => l);
      for (let i = 0; i < lines.length - 1; i += 2) cards.push({ q: lines[i], a: lines[i + 1], ok: null });
    }
    return cards;
  }

  function handleSave() {
    if (mode === 'ai') {
      if (!aiCards.length) return;
      onSave(parseInt(sid, 10), ci, aiCards);
    } else if (importMode) {
      const cards = parseImport(importText);
      if (cards.length) onSave(parseInt(sid, 10), ci, cards);
    } else {
      if (!q.trim() || !a.trim()) return;
      onSave(parseInt(sid, 10), ci, [{ q: q.trim(), a: a.trim(), ok: card?.ok ?? null }], card?.cardIdx);
    }
    onClose();
  }

  const inp = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box' };
  const lbl = { fontSize: '.7rem', color: 'var(--text-muted)', display: 'block', marginBottom: 4 };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', backdropFilter: 'blur(14px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 20 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 20, padding: '1.5rem', width: 440, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ ...WITH_ICON, gap: 8, color: 'var(--text-primary)', fontWeight: 800, fontSize: '1rem', margin: 0 }}>
            {card ? <Pencil size={16} strokeWidth={2.2} color="var(--accent)" /> : <Layers size={16} strokeWidth={2.2} color="var(--accent)" />}
            {card ? t('common.edit') : t('flashcards.addCards')}
          </h3>
          <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>×</button>
        </div>
        {!card && (
          <div style={{ display: 'flex', gap: 6, background: 'var(--bg-card)', padding: 4, borderRadius: 10 }}>
            {[
              { v: 'manual', l: t('flashcards.manual'), icon: Pencil },
              { v: 'import', l: t('flashcards.import'), icon: Download },
              ...(isAiFlashcardsAvailable() ? [{ v: 'ai', l: t('flashcards.aiTab'), icon: Sparkles }] : []),
            ].map(m => (
              <button key={m.v} onClick={() => setMode(m.v)}
                style={{ flex: 1, padding: '6px', borderRadius: 7, border: 'none', cursor: 'pointer', fontSize: '.75rem',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                  background: mode === m.v ? 'var(--accent-subtle)' : 'transparent',
                  color: mode === m.v ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                {m.icon && <m.icon size={13} strokeWidth={2} aria-hidden="true" />}
                {m.l}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={lbl}>{t('common.subject')}</label>
            <select value={sid} onChange={e => { setSid(e.target.value); setCi(0); }} style={inp}>
              {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label style={lbl}>{t('common.chapter')}</label>
            <select value={ci} onChange={e => setCi(parseInt(e.target.value, 10))} style={inp}>
              {chaps.map((c, i) => <option key={i} value={i}>{c.name || t('flashcards.chapterFull', { count: i + 1 })}</option>)}
            </select>
          </div>
        </div>
        {mode === 'ai' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <label style={lbl} htmlFor="ai-notes">{t('flashcards.aiLabel')}</label>
              <textarea id="ai-notes" value={aiText} onChange={e => setAiText(e.target.value)} rows={6}
                maxLength={AI_MAX_TEXT_CHARS} placeholder={t('flashcards.aiPlaceholder')}
                style={{ ...inp, resize: 'vertical' }} />
              <div style={{ fontSize: '.65rem', color: 'var(--text-muted)', marginTop: 3 }}>
                {aiText.trim().length < AI_MIN_TEXT_CHARS
                  ? t('flashcards.aiMinChars', { count: AI_MIN_TEXT_CHARS })
                  : t('flashcards.aiCharCount', { count: aiText.length, max: AI_MAX_TEXT_CHARS })}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              <div style={{ flex: 1 }}>
                <label style={lbl} htmlFor="ai-count">{t('flashcards.aiCount')}</label>
                <select id="ai-count" value={aiCount} onChange={e => setAiCount(parseInt(e.target.value, 10))} style={inp}>
                  {AI_CARD_COUNTS.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <button onClick={handleGenerate} disabled={aiLoading || aiText.trim().length < AI_MIN_TEXT_CHARS}
                style={{ flex: 2, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--accent-subtle)',
                  color: 'var(--text-primary)', fontSize: '.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  cursor: aiLoading || aiText.trim().length < AI_MIN_TEXT_CHARS ? 'not-allowed' : 'pointer',
                  opacity: aiLoading || aiText.trim().length < AI_MIN_TEXT_CHARS ? .55 : 1 }}>
                <Sparkles size={14} strokeWidth={2} aria-hidden="true" />
                {aiLoading ? t('flashcards.aiGenerating') : aiCards.length ? t('flashcards.aiRegenerate') : t('flashcards.aiGenerate')}
              </button>
            </div>
            {aiError && <div role="alert" style={{ fontSize: '.72rem', color: 'var(--danger)' }}>{t(aiError)}</div>}
            {aiCards.length > 0 && (
              <ul aria-label={t('flashcards.aiPreview')} style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {aiCards.map((c, i) => (
                  <li key={`${i}-${c.q}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-card)' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{c.q}</div>
                      <div style={{ fontSize: '.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>{c.a}</div>
                    </div>
                    <button onClick={() => setAiCards(cards => cards.filter((_, j) => j !== i))} aria-label={t('flashcards.aiRemoveCard')}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 2, display: 'flex' }}>
                      <X size={14} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div style={{ fontSize: '.65rem', color: 'var(--text-muted)' }}>{t('flashcards.aiHint')}</div>
            <AiQuotaNote user={user} remaining={aiRemaining} />
          </div>
        ) : importMode ? (
          <div>
            <label style={lbl}>{t('flashcards.importLabel')}</label>
            <textarea value={importText} onChange={e => setImportText(e.target.value)} rows={6}
              placeholder={t('flashcards.importPlaceholder')}
              style={{ ...inp, resize: 'vertical' }} />
            {importText && <div style={{ fontSize: '.65rem', color: 'var(--text-muted)', marginTop: 3 }}>{t('flashcards.cardsDetected', { count: parseImport(importText).length })}</div>}
            <AiQuotaNote free style={{ marginTop: 8 }} />
          </div>
        ) : (
          <>
            <div><label style={lbl}>{t('flashcards.question')} *</label><input value={q} onChange={e => setQ(e.target.value)} style={inp} /></div>
            <div><label style={lbl}>{t('flashcards.answer')} *</label><textarea value={a} onChange={e => setA(e.target.value)} rows={3} style={{ ...inp, resize: 'vertical' }} /></div>
            {!card && isAiFlashcardsAvailable() && <AiQuotaNote free />}
          </>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '.83rem', cursor: 'pointer' }}>{t('common.cancel')}</button>
          <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .98 }} onClick={handleSave}
            style={{ ...WITH_ICON, flex: 2, padding: '10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#4A90D9,#6366f1)', color: '#fff', fontSize: '.83rem', fontWeight: 700, cursor: 'pointer' }}>
            {mode !== 'ai' && (importMode ? <Download size={14} strokeWidth={2.4} /> : card ? <Check size={14} strokeWidth={2.6} /> : <Plus size={14} strokeWidth={2.6} />)}
            {mode === 'ai' ? t('flashcards.aiAddBtn', { count: aiCards.length }) : importMode ? t('flashcards.importBtn') : card ? t('common.save') : t('flashcards.addBtn')}
          </motion.button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Publish modal (share a deck to the community hub) ────────────────────────
function PublishModal({ deck, author, user, onClose }) {
  const { t } = useTranslation();
  const [title, setTitle]   = useState(deck.title);
  const [desc, setDesc]     = useState('');
  const [isPublic, setPublic] = useState(true);
  const [code, setCode]     = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function publish() {
    if (user?.isGuest) return notify('guest.needAccount', 'info'); // would never leave the tab
    setLoading(true);
    try {
      const ref = await addDoc(collection(db, 'public_decks'), {
        title: (title.trim() || deck.title).slice(0, 80),
        description: desc.trim().slice(0, 200),
        cards: deck.cards.map(c => ({ q: c.q, a: c.a })), // strip personal mastery flags
        cardCount: deck.cards.length,
        subject: deck.subject || '', subjectColor: deck.subjectColor || '#4A90D9',
        author, authorId: user.uid,
        public: isPublic, importCount: 0, likes: 0,
        createdAt: Date.now(),
      });
      setCode(ref.id.slice(0, 8).toUpperCase());
    } catch (e) { reportSaveError(e, 'Flashcards — publish'); }
    setLoading(false);
  }

  function copy() { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000); }

  const inp = { width: '100%', padding: '9px 11px', borderRadius: 9, border: '1px solid var(--border-strong)', background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '.83rem', fontFamily: 'var(--font-family)', boxSizing: 'border-box' };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.8)', backdropFilter: 'blur(14px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale: .92, y: 20 }} animate={{ scale: 1, y: 0 }}
        style={{ background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', borderRadius: 20, padding: '1.6rem', width: 400, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ ...WITH_ICON, gap: 8, color: 'var(--text-primary)', fontWeight: 800, margin: 0 }}>
            <Send size={16} strokeWidth={2.2} color="var(--accent)" /> {t('flashcards.publishTitle')}
          </h3>
          <button aria-label="Fermer" onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.3rem', cursor: 'pointer' }}>×</button>
        </div>

        {!code ? (
          <>
            <div>
              <label style={{ fontSize: '.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{t('flashcards.deckTitle')}</label>
              <input value={title} onChange={e => setTitle(e.target.value)} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: '.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{t('flashcards.deckDescription')}</label>
              <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={2} placeholder={t('flashcards.deckDescPlaceholder')} style={{ ...inp, resize: 'vertical' }} />
            </div>
            <div>
              <label style={{ fontSize: '.68rem', color: 'var(--text-muted)', display: 'block', marginBottom: 5 }}>{t('flashcards.visibility')}</label>
              <div style={{ display: 'flex', gap: 6 }}>
                {[{ v: true, l: t('flashcards.visPublic'), Icon: Globe }, { v: false, l: t('flashcards.visCode'), Icon: Lock }].map(o => (
                  <button key={String(o.v)} onClick={() => setPublic(o.v)}
                    style={{ ...WITH_ICON, flex: 1, padding: '8px', borderRadius: 9, cursor: 'pointer', fontSize: '.76rem', fontWeight: 600,
                      border: `1px solid ${isPublic === o.v ? 'var(--accent)' : 'var(--border)'}`,
                      background: isPublic === o.v ? 'var(--accent-subtle)' : 'var(--bg-card)',
                      color: isPublic === o.v ? 'var(--accent)' : 'var(--text-muted)' }}>
                    <o.Icon size={13} strokeWidth={2.2} /> {o.l}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{t('flashcards.deckCount', { count: deck.cards.length })}{deck.subject ? ` · ${deck.subject}` : ''}</div>
            <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .98 }} onClick={publish} disabled={loading}
              style={{ padding: '11px', borderRadius: 11, border: 'none', background: 'linear-gradient(135deg,#4A90D9,#6366f1)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              {loading ? t('flashcards.generating') : t('flashcards.publishBtn')}
            </motion.button>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
            <div style={{ ...WITH_ICON, fontSize: '.82rem', color: '#27AE60', fontWeight: 700 }}>
              <Check size={15} strokeWidth={2.6} /> {t('flashcards.published')}
            </div>
            <div style={{ width: '100%', padding: '16px', borderRadius: 14, background: 'rgba(74,144,217,.1)', border: '1px solid rgba(74,144,217,.3)' }}>
              <div style={{ fontSize: '2rem', fontWeight: 900, color: '#4A90D9', letterSpacing: '.2em', fontFamily: 'monospace' }}>{code}</div>
              <div style={{ fontSize: '.65rem', color: 'var(--text-muted)', marginTop: 4 }}>{t('flashcards.shareCode')}</div>
            </div>
            <button onClick={copy} style={{ ...WITH_ICON, width: '100%', padding: '10px', borderRadius: 10, border: `1px solid ${copied ? 'rgba(39,174,96,.3)' : 'var(--border)'}`, background: copied ? 'rgba(39,174,96,.15)' : 'var(--bg-card)', color: copied ? '#27AE60' : 'var(--text-secondary)', cursor: 'pointer', fontWeight: 600 }}>
              {copied ? <Check size={14} strokeWidth={2.6} /> : <Copy size={14} strokeWidth={2.2} />}
              {copied ? t('flashcards.copied') : t('flashcards.copyCode')}
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function PageFlashcards({ user, onNavigate, subjectId = null, initialChapter = null, initialMode = 'cards' }) {
  const scoped = subjectId != null;
  const tour = useGuidedTour('flashcards');
  const { t } = useTranslation();
  const [subjects, setSubjects]     = useState([]);
  const [flashcards, setFlashcards] = useState({});
  const [srData, setSrData]         = useState({}); // spaced-repetition schedule (shared with PageRepetition)
  const [pseudo, setPseudo]         = useState('');  // author name for published decks
  const [scheduledToast, setScheduledToast] = useState(false); // brief "chapter scheduled for review" notice
  const [loading, setLoading]       = useState(true);
  const [selSubj, setSelSubj]       = useState(scoped ? String(subjectId) : '');
  const [selChap, setSelChap]       = useState(initialChapter ?? 0);
  const selSubjRef = useRef(scoped ? String(subjectId) : '');

  function setSelSubjSafe(v) { selSubjRef.current = v; setSelSubj(v); }
  // The shared decks can be closed from the console (lib/features.js).
  const hubOpen = useFeature('publicDecks');
  const mcqOpen = useFeature('mcq');
  const [view, setView]                   = useState(initialChapter != null ? 'deck' : 'grid');  // 'grid' | 'deck' | 'quiz'
  const [deckMode, setDeckMode]           = useState(initialMode === 'mcq' ? 'mcq' : 'cards'); // 'cards' | 'mcq' — review type inside a chapter
  const [mcqSets, setMcqSets]             = useState({});      // { "<subjectId>_<chapterIndex>": McqItem[] }
  const [quizSubset, setQuizSubset]       = useState('all');   // 'all' | 'missed'
  const [showCardModal, setShowCardModal] = useState(false);
  const [editCard, setEditCard]           = useState(null);
  const [showShare, setShowShare]         = useState(false);
  // Unfinished quizzes, keyed by subject_chapter_subset (see quizKeyFor).
  const [quizSessions, setQuizSessions]   = useState({});
  const [resumePrompt, setResumePrompt]   = useState(null); // { subset, saved } awaiting resume/restart
  const [quizRun, setQuizRun]             = useState(null); // { key, cards, results } of the running quiz

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        const d = snap.data();
        setSubjects(d.subjects || []);
        setFlashcards(d.flashcards || {});
        setSrData(d.srData || {});
        setPseudo(d.profile?.pseudo || user.displayName || user.email?.split('@')[0] || 'Anonyme');
        const firstActive = (d.subjects || []).find(s => !isArchived(s));
        if (!selSubjRef.current && firstActive) setSelSubjSafe(String(firstActive.id));
      }
      setLoading(false);
    });
    return unsub;
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid, 'data', 'quizSessions'), snap => {
      setQuizSessions(snap.exists() ? (snap.data().sessions || {}) : {});
    }, () => setQuizSessions({}));
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return subscribeMcqSets(user.uid, setMcqSets);
  }, [user]);

  async function save(updated) {
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { flashcards: updated }); }
    catch (e) { reportSaveError(e, 'Flashcards — save'); }
  }

  function handleSaveCard(sid, ci, newCards, editIdx) {
    const k = `${sid}_${ci}`;
    let updated;
    if (editIdx !== undefined) {
      const arr = [...(flashcards[k] || [])];
      arr[editIdx] = { ...arr[editIdx], ...newCards[0] };
      updated = { ...flashcards, [k]: arr };
    } else {
      updated = { ...flashcards, [k]: [...(flashcards[k] || []), ...newCards] };
    }
    setFlashcards(updated); save(updated);
    if (!selSubj) { setSelSubj(String(sid)); setSelChap(ci); }
  }

  function handleDelete(cardIdx) {
    const k = `${selSubj}_${selChap}`;
    const currentSubj = selSubj, currentChap = selChap;
    const updated = { ...flashcards, [k]: (flashcards[k] || []).filter((_, i) => i !== cardIdx) };
    setFlashcards(updated);
    save(updated).then(() => { setSelSubj(currentSubj); setSelChap(currentChap); });
  }

  function handleQuizDone(results) {
    if (quizRun) clearQuizSession(quizRun.key);
    setQuizRun(null);
    const k = `${selSubj}_${selChap}`;
    const cards = [...(flashcards[k] || [])];
    results.forEach(r => { const orig = cards.find(c => c.q === r.q); if (orig) orig.ok = r.ok; });
    const updated = { ...flashcards, [k]: cards };
    setFlashcards(updated); save(updated); setView('deck'); setQuizSubset('all');
    scheduleReviewIfMissed(k, results);
  }

  /** Saves a chapter's QCM set (added, edited or deleted questions). */
  function handleMcqChange(items) {
    const k = `${selSubj}_${selChap}`;
    setMcqSets(prev => ({ ...prev, [k]: items }));
    saveMcqSet(user.uid, k, items).catch(e => reportSaveError(e, 'Flashcards — save QCM'));
  }

  /** A QCM practice ended: remember what was right / missed, like a flashcard quiz. */
  function handleMcqFinished(results) {
    const k = `${selSubj}_${selChap}`;
    const items = (mcqSets[k] || []).map(it => {
      const r = results.find(x => x.q === it.q);
      return r ? { ...it, ok: r.ok } : it;
    });
    handleMcqChange(items);
    scheduleReviewIfMissed(k, results);
  }

  /**
   * Bridge to spaced repetition: if the user missed questions on this chapter
   * and it isn't already in the SR cycle, schedule it (same shape as
   * PageRepetition writes — firstStudy now, empty reviews). Nudges them to
   * revisit what they struggled with instead of the two memory systems
   * ignoring each other.
   */
  function scheduleReviewIfMissed(k, results) {
    const missedNow = results.some(r => r.ok === false);
    if (missedNow && !srData[k]?.firstStudy) {
      const newSr = { ...srData, [k]: { firstStudy: Date.now(), reviews: [] } };
      setSrData(newSr);
      updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { srData: newSr })
        .catch(e => reportSaveError(e, 'Flashcards — schedule review'));
      setScheduledToast(true);
      setTimeout(() => setScheduledToast(false), 3500);
    }
  }

  const subj  = subjects.find(s => String(s.id) === selSubj);
  // The decks offered: the active subjects (plus the one shown), or the one
  // subject this page was opened for, archived or not (lib/subjectArchive).
  const deckSubjects = scoped ? subjects : subjects.filter(s => !isArchived(s) || String(s.id) === selSubj);
  const chapters = subj?.chapters?.length ? subj.chapters : Array.from({ length: subj?.chaps || 0 }, (_, i) => ({ name: t('flashcards.chapterFull', { count: i + 1 }) }));
  const cardsOf = (ci) => flashcards[`${selSubj}_${ci}`] || [];
  const openCards = cardsOf(selChap);
  const missedCards = openCards.filter(c => c.ok === false);

  function openDeck(ci) { setSelChap(ci); setView('deck'); }

  /** The community's decks: Social → Partages → Communauté. */
  function openCommunity() {
    setPageIntent('groups', { section: 'shares', shares: 'decks' });
    onNavigate('groups');
  }

  /** A quiz is identified by its chapter AND its subset: the decks differ. */
  function quizKeyFor(subset) { return `${selSubj}_${selChap}_${subset}`; }

  function deckFor(subset) {
    return subset === 'missed' && missedCards.length ? missedCards : openCards;
  }

  /** Offer to resume when an unfinished run exists for this exact set. */
  function startQuiz(subset) {
    const saved = quizSessions[quizKeyFor(subset)];
    if (saved?.remaining?.length) setResumePrompt({ subset, saved });
    else beginQuiz(subset, null);
  }

  /** Start the quiz, either from scratch or from a saved position. */
  function beginQuiz(subset, saved) {
    setResumePrompt(null);
    setQuizSubset(subset);
    setQuizRun({
      key: quizKeyFor(subset),
      // Shuffled once, here, so a re-render cannot reorder a running quiz.
      cards: saved ? saved.remaining : [...deckFor(subset)].sort(() => Math.random() - .5),
      results: saved?.results || [],
    });
    setView('quiz');
  }

  /**
   * Save the position after every card, so closing the app mid-quiz loses
   * nothing. An empty remainder means the last card was just answered: drop
   * the save rather than leave a finished session lying around.
   */
  function saveQuizProgress(results, remaining) {
    if (!quizRun) return;
    if (!remaining.length) { clearQuizSession(quizRun.key); return; }
    setDoc(doc(db, 'users', user.uid, 'data', 'quizSessions'), {
      sessions: {
        [quizRun.key]: {
          subset: quizSubset,
          results,
          remaining,
          total: results.length + remaining.length,
          updatedAt: new Date().toISOString(),
        },
      },
    }, { merge: true })
      .catch(e => reportSaveError(e, 'Flashcards — save quiz progress'));
  }

  /** Forget a saved run (finished, or restarted from scratch). */
  function clearQuizSession(key) {
    return updateDoc(doc(db, 'users', user.uid, 'data', 'quizSessions'),
      { [`sessions.${key}`]: deleteField() }).catch(() => {});
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 14, fontFamily: 'var(--font-family)' }}>
      <style>{`
        @media (max-width:600px) {
          .neon-card { width: calc(100vw - 48px) !important; height: 240px !important; }
        }
      `}</style>

      {/* Toast: a struggled-with chapter was added to spaced repetition */}
      <AnimatePresence>
        {scheduledToast && (
          <motion.div initial={{ opacity: 0, y: -20, scale: .9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12 }}
            style={{ position: 'fixed', top: 80, left: '50%', transform: 'translateX(-50%)', zIndex: 1000,
              padding: '10px 20px', borderRadius: 16, background: 'var(--bg-modal)', border: '1px solid var(--accent-glow)',
              color: 'var(--text-primary)', fontSize: '.82rem', fontWeight: 600, boxShadow: '0 8px 32px rgba(0,0,0,.3)',
              display: 'flex', alignItems: 'center', gap: 8 }}>
            <Repeat size={15} strokeWidth={2.2} color="var(--accent)" /> {t('flashcards.scheduledReview')}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header (the Cours tab's subject page names the subject itself) */}
      {!scoped && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h1 style={{ ...WITH_ICON, gap: 8, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
          <Layers size={19} strokeWidth={2.2} color="var(--accent)" /> {t('flashcards.title')}
        </h1>
      </div>
      )}
      <TourButton onClick={tour.start} label={t('common.guidedTour')} />

      {/* The community's decks live in Social → Partages now */}
      {hubOpen && onNavigate && (
        <button type="button" data-tour="tour-flash-tabs" onClick={openCommunity}
          style={{ ...WITH_ICON, alignSelf: 'flex-start', gap: 8, padding: '8px 12px 8px 10px', borderRadius: 12, border: '1px dashed var(--border)',
            background: 'transparent', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
          <Globe size={15} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />
          <span>{t('flashcards.communityMoved')}</span>
          <span style={{ ...WITH_ICON, gap: 4, color: 'var(--accent)', fontWeight: 800 }}>
            {t('flashcards.communityOpen')} <ArrowRight size={13} strokeWidth={2.4} aria-hidden="true" />
          </span>
        </button>
      )}

      {/* ── MY CARDS ── */}
      {(
        <AnimatePresence mode="wait">

          {/* Deck grid — subjects + visual chapter decks */}
          {view === 'grid' && (
            <motion.div key="grid" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {deckSubjects.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', background: 'var(--bg-card)', border: '1px dashed var(--border)', borderRadius: 16 }}>
                  {t('flashcards.noSubjectsDeck')}
                </div>
              ) : (
                <>
                  {/* Subject pills */}
                  {!scoped && (
                  <div data-tour="tour-flash-subjects" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none' }}>
                    {deckSubjects.map(s => {
                      const active = String(s.id) === selSubj;
                      return (
                        <motion.button key={s.id} onClick={() => { setSelSubjSafe(String(s.id)); setSelChap(0); }}
                          whileHover={{ scale: 1.04, y: -1 }} whileTap={{ scale: .97 }}
                          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '7px 14px', borderRadius: 20,
                            border: `1px solid ${active ? s.color : 'rgba(255,255,255,.08)'}`,
                            background: active ? `${s.color}18` : 'var(--bg-card)', color: active ? s.color : 'var(--text-muted)',
                            fontSize: '.8rem', fontWeight: active ? 700 : 400, cursor: 'pointer', flexShrink: 0, whiteSpace: 'nowrap' }}>
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
                          {s.name}
                        </motion.button>
                      );
                    })}
                  </div>
                  )}

                  {/* Chapter decks grid */}
                  <div data-tour="tour-flash-decks" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }}>
                    {chapters.map((c, i) => {
                      const cc = cardsOf(i);
                      const mastered = cc.filter(x => x.ok === true).length;
                      const toReview = cc.filter(x => x.ok === false).length;
                      const col = subj?.color || '#4A90D9';
                      const pct = cc.length ? Math.round(mastered / cc.length * 100) : 0;
                      return (
                        <motion.button key={i} onClick={() => openDeck(i)}
                          whileHover={{ scale: 1.03, y: -2 }} whileTap={{ scale: .97 }}
                          style={{ textAlign: 'left', padding: '14px', borderRadius: 14, cursor: 'pointer',
                            border: `1px solid ${cc.length ? `${col}40` : 'var(--border)'}`,
                            background: cc.length ? `${col}0e` : 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: 8,
                            opacity: cc.length ? 1 : .7 }}>
                          <div style={{ fontSize: '.85rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.name || t('flashcards.chapterFull', { count: i + 1 })}
                          </div>
                          <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>
                            {cc.length ? t('flashcards.deckCount', { count: cc.length }) : `+ ${t('flashcards.addCards')}`}
                          </div>
                          {cc.length > 0 && (
                            <>
                              <div style={{ height: 5, borderRadius: 8, background: 'var(--border)', overflow: 'hidden', display: 'flex' }}>
                                <div style={{ width: `${(mastered / cc.length) * 100}%`, background: '#27AE60' }} />
                                <div style={{ width: `${(toReview / cc.length) * 100}%`, background: '#E74C3C' }} />
                              </div>
                              <div style={{ fontSize: '.6rem', color: 'var(--text-muted)' }}>{pct}% {t('flashcards.mastered').toLowerCase()}</div>
                            </>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* Deck view — one chapter's cards + unified review */}
          {view === 'deck' && (
            <motion.div key="deck" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Deck header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: .95 }} onClick={() => setView('grid')}
                  style={{ width: 34, height: 34, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-secondary)', cursor: 'pointer' }}>←</motion.button>
                <div style={{ flex: 1, minWidth: 120 }}>
                  <div style={{ fontSize: '.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>{chapters[selChap]?.name || t('flashcards.chapterFull', { count: selChap + 1 })}</div>
                  <div style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{subj?.name} · {t('flashcards.deckCount', { count: openCards.length })}</div>
                </div>
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={() => setShowCardModal(true)}
                  style={{ padding: '8px 14px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.8rem', fontWeight: 700, cursor: 'pointer' }}>+ {t('flashcards.card')}</motion.button>
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: .97 }} onClick={() => setShowShare(true)}
                  style={{ ...WITH_ICON, padding: '8px 12px', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-secondary)', fontSize: '.8rem', cursor: 'pointer' }}>
                  <Link2 size={14} strokeWidth={2.2} /> {t('flashcards.share')}
                </motion.button>
              </div>

              {/* Review type: flashcards or multiple-choice questions */}
              {mcqOpen && (
                <div role="tablist" aria-label={t('mcq.modeLabel')}
                  style={{ display: 'flex', gap: 4, background: 'var(--bg-card)', padding: 4, borderRadius: 12, alignSelf: 'flex-start' }}>
                  {[
                    { v: 'cards', l: t('mcq.modeFlashcards'), n: openCards.length },
                    { v: 'mcq', l: t('mcq.modeMcq'), n: (mcqSets[`${selSubj}_${selChap}`] || []).length },
                  ].map(m => (
                    <button key={m.v} type="button" role="tab" aria-selected={deckMode === m.v} onClick={() => setDeckMode(m.v)}
                      style={{ padding: '7px 14px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: '.8rem', fontWeight: 700,
                        background: deckMode === m.v ? 'var(--accent-subtle)' : 'transparent',
                        color: deckMode === m.v ? 'var(--accent)' : 'var(--text-muted)', transition: 'all .15s' }}>
                      {m.l} <span style={{ opacity: .7, fontWeight: 600 }}>{m.n}</span>
                    </button>
                  ))}
                </div>
              )}

              {mcqOpen && deckMode === 'mcq' ? (
                <McqDeck user={user} cards={openCards} items={mcqSets[`${selSubj}_${selChap}`] || []}
                  onChange={handleMcqChange} onFinished={handleMcqFinished} />
              ) : (<>
              {/* Unified review bar */}
              {openCards.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'rgba(39,174,96,.08)', border: '1px solid rgba(39,174,96,.2)', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '.82rem', fontWeight: 700, color: '#27AE60', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Layers size={15} strokeWidth={2.2} /> {t('flashcards.review')}
                  </span>
                  <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
                    <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: .96 }} onClick={() => startQuiz('all')}
                      style={{ padding: '7px 14px', borderRadius: 9, border: 'none', background: '#27AE60', color: '#fff', fontSize: '.78rem', fontWeight: 700, cursor: 'pointer' }}>
                      {t('flashcards.allCards')} ({openCards.length})
                    </motion.button>
                    {missedCards.length > 0 && (
                      <motion.button whileHover={{ scale: 1.04 }} whileTap={{ scale: .96 }} onClick={() => startQuiz('missed')}
                        style={{ padding: '7px 14px', borderRadius: 9, border: '1px solid #E67E22', background: 'rgba(230,126,34,.12)', color: '#E67E22', fontSize: '.78rem', fontWeight: 700, cursor: 'pointer' }}>
                        {t('flashcards.toReview')} ({missedCards.length})
                      </motion.button>
                    )}
                  </div>
                </div>
              )}

              {/* Cards */}
              {openCards.length === 0 ? (
                <div style={{ background: 'var(--bg-card)', borderRadius: 16 }}>
                  <EmptyState icon={Layers} description={t('flashcards.emptyChapter')}
                    action={(
                      <button onClick={() => setShowCardModal(true)}
                        style={{ ...WITH_ICON, padding: '10px 24px', borderRadius: 10, border: 'none', background: '#4A90D9', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                        <Plus size={15} strokeWidth={2.4} /> {t('flashcards.addCards')}
                      </button>
                    )} />
                </div>
              ) : (
                <FlashcardMasonry
                  cards={openCards.map((c, i) => ({ ...c, i }))}
                  onEdit={card => { setEditCard({ ...card, subjId: selSubj, chapIdx: selChap, cardIdx: card.i }); setShowCardModal(true); }}
                  onDelete={handleDelete}
                />
              )}
              </>)}
            </motion.div>
          )}

          {/* Quiz */}
          {view === 'quiz' && (
            <motion.div key="quiz" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              style={{ height: 'calc(100vh - 200px)', minHeight: 400, position: 'relative' }}>
              {quizRun && (
                <FlashcardStack
                  cards={quizRun.cards}
                  initialResults={quizRun.results}
                  onProgress={saveQuizProgress}
                  onDone={handleQuizDone} />
              )}
            </motion.div>
          )}

        </AnimatePresence>
      )}

      {/* Modals */}
      <AnimatePresence>
        {resumePrompt && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={e => e.target === e.currentTarget && setResumePrompt(null)}
            style={{ position: 'fixed', inset: 0, zIndex: 1100, padding: '1rem',
              background: 'rgba(0,0,0,.7)', backdropFilter: 'blur(12px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <motion.div initial={{ scale: .93, y: 16 }} animate={{ scale: 1, y: 0 }}
              style={{ width: 340, maxWidth: '100%', borderRadius: 18, padding: '1.5rem',
                background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
                display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {t('flashcards.resumeTitle')}
              </h3>
              <p style={{ margin: 0, fontSize: '.84rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                {t('flashcards.resumeBody', {
                  done: (resumePrompt.saved.results || []).length,
                  total: resumePrompt.saved.total
                    || ((resumePrompt.saved.results || []).length + resumePrompt.saved.remaining.length),
                })}
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => beginQuiz(resumePrompt.subset, null)}
                  style={{ flex: 1, padding: '10px', borderRadius: 11, cursor: 'pointer',
                    border: '1px solid var(--border-strong)', background: 'var(--bg-card)',
                    color: 'var(--text-secondary)', fontSize: '.82rem', fontWeight: 700 }}>
                  {t('flashcards.restartBtn')}
                </button>
                <button onClick={() => beginQuiz(resumePrompt.subset, resumePrompt.saved)}
                  style={{ flex: 1, padding: '10px', borderRadius: 11, cursor: 'pointer',
                    border: 'none', background: 'var(--accent)', color: 'var(--bg-base)',
                    fontSize: '.82rem', fontWeight: 700 }}>
                  {t('flashcards.resumeBtn')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {showCardModal && (
          <CardModal user={user} card={editCard} subjects={deckSubjects} currentSubjId={parseInt(selSubj, 10)} currentChapIdx={selChap}
            onSave={handleSaveCard} onClose={() => { setShowCardModal(false); setEditCard(null); }} />
        )}
        {showShare && subj && (
          <PublishModal
            deck={{ title: `${subj.name} — ${chapters[selChap]?.name || t('flashcards.chapterFull', { count: selChap + 1 })}`, cards: openCards,
              subject: subj.name, subjectColor: subj.color }}
            author={pseudo} user={user} onClose={() => setShowShare(false)} />
        )}
      </AnimatePresence>

      <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
        onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
    </div>
  );
}