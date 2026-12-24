/**
 * CommunityDecks — the flashcard decks students published for everyone
 * (Social → "Partages" → "Communauté").
 * --------------------------------------------------------------------------
 * This was the Flashcards page's "Community" tab; it moved to Social so that
 * everything students share sits in one place. Behaviour and data are the
 * same as before:
 *   - decks are read from the top-level `public_decks` collection (the 80
 *     newest, orderBy createdAt — a single-field auto-index), then searched,
 *     filtered by subject and sorted (recent / popular) in memory;
 *   - "Import" copies a deck's cards into a chosen subject / chapter of the
 *     student's `flashcards` map in `users/{uid}/data/main`
 *     (`"<subjectId>_<chapterIndex>": [{ q, a, ok: null }]`) and bumps the
 *     deck's `importCount` (best-effort, allowed by the security rules);
 *   - a like is recorded in `likedDecks` on the student's own document
 *     (arrayUnion / arrayRemove, which dedups) and adjusts the deck's `likes`;
 *   - authors can unpublish their own decks (deleteDoc); the others' can be
 *     reported (lib/reports).
 * A share code is the first 8 characters of the deck's id, uppercased (see the
 * caveat in PageFlashcards' header).
 *
 * Props: { user }
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Search, Heart, Eye, Trash2, Download, Flag, X } from 'lucide-react';
import {
  doc, onSnapshot, updateDoc, collection, getDocs, query, orderBy, limit, increment, arrayUnion, arrayRemove, deleteDoc,
} from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { reportSaveError } from '../lib/notify';
import { askToReport } from '../lib/safetyRequests';
import { activeSubjects } from '../lib/subjectArchive';
import styles from './CommunityDecks.module.css';

/** Who published a deck; decks of the old site say `uid`. */
const authorOf = deck => deck.authorId || deck.uid || '';

/** Popularity = imports + likes combined (both signal a useful deck). */
const popularity = d => (d.importCount || 0) + (d.likes || 0);

/** A subject's chapters, tolerant of the legacy `chaps` count. */
function chaptersOf(subject, t) {
  if (subject?.chapters?.length) return subject.chapters;
  return Array.from({ length: subject?.chaps || 0 }, (_, i) => ({ name: t('flashcards.chapterFull', { count: i + 1 }) }));
}

// ── Where to import a deck ───────────────────────────────────────────────────
// Portalled: Social's page wrapper animates a transform, which would trap a
// fixed layer inside it.
function ImportDestModal({ deck, subjects, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [subjId, setSubjId] = useState(subjects[0] ? String(subjects[0].id) : '');
  const [chapIdx, setChapIdx] = useState(0);
  const chaps = chaptersOf(subjects.find(s => String(s.id) === subjId), t);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <motion.div className={styles.scrim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="import-deck-title"
        initial={{ scale: .94, y: 16 }} animate={{ scale: 1, y: 0 }} exit={{ scale: .96, y: 8 }}>
        <div className={styles.dialogHead}>
          <h3 id="import-deck-title" className={styles.dialogTitle}>
            <Download size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>{t('flashcards.importBtn')} · {deck.title || t('flashcards.untitledDeck')}</span>
          </h3>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label={t('common.close')}>
            <X size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
        <p className={styles.hint}>{t('flashcards.importDestHint')}</p>
        {subjects.length === 0 ? (
          <p className={styles.hint}>{t('flashcards.noSubjectsDeck')}</p>
        ) : (
          <>
            <label className={styles.field}>
              <span>{t('common.subject')}</span>
              <select value={subjId} onChange={e => { setSubjId(e.target.value); setChapIdx(0); }}>
                {subjects.map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span>{t('common.chapter')}</span>
              <select value={chapIdx} onChange={e => setChapIdx(parseInt(e.target.value, 10))}>
                {chaps.map((c, i) => <option key={i} value={i}>{c.name || t('flashcards.chapterFull', { count: i + 1 })}</option>)}
              </select>
            </label>
            <button type="button" className={styles.confirm} onClick={() => onConfirm(deck, parseInt(subjId, 10), chapIdx)}>
              <Download size={15} strokeWidth={2.4} aria-hidden="true" />
              {t('flashcards.importBtn')} ({deck.cards?.length || 0})
            </button>
          </>
        )}
      </motion.div>
    </motion.div>,
    document.body,
  );
}

// ── One deck ─────────────────────────────────────────────────────────────────
function DeckCard({ deck, liked, mine, onLike, onImport, onUnpublish, onReport }) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const cards = deck.cards || [];

  return (
    <article className={styles.deck} style={{ '--c': deck.subjectColor || '#4A90D9' }}>
      <div className={styles.deckTop}>
        {deck.subject && <span className={styles.subject}>{deck.subject}</span>}
        {deck.importCount > 0 && (
          <span className={styles.imports}>
            <Download size={11} strokeWidth={2.4} aria-hidden="true" /> {t('flashcards.importedTimes', { count: deck.importCount })}
          </span>
        )}
      </div>
      <h3 className={styles.deckTitle}>{deck.title || t('flashcards.untitledDeck')}</h3>
      {deck.description && <p className={styles.desc}>{deck.description}</p>}
      <p className={styles.meta}>{t('flashcards.by')} {deck.author} · {t('flashcards.deckCount', { count: deck.cardCount ?? cards.length })}</p>

      <AnimatePresence initial={false}>
        {preview && cards.length > 0 && (
          <motion.ol className={styles.preview} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }} transition={{ duration: .2 }}>
            {cards.map((c, i) => (
              <li key={i}>
                <strong>{i + 1}. {c.q}</strong>
                <span>{c.a}</span>
              </li>
            ))}
          </motion.ol>
        )}
      </AnimatePresence>

      {confirmDel ? (
        <div className={styles.actions}>
          <span className={styles.confirmText}>{t('flashcards.unpublishConfirm')}</span>
          <button type="button" className={styles.btn} onClick={() => setConfirmDel(false)}>{t('common.cancel')}</button>
          <button type="button" className={styles.btn} data-danger="" onClick={onUnpublish}>{t('common.delete')}</button>
        </div>
      ) : (
        <div className={styles.actions}>
          <button type="button" className={styles.btn} data-on={liked ? '' : undefined} onClick={onLike} aria-pressed={liked}>
            <Heart size={13} strokeWidth={2.2} fill={liked ? 'currentColor' : 'none'} aria-hidden="true" /> {deck.likes || 0}
          </button>
          {cards.length > 0 && (
            <button type="button" className={styles.btn} onClick={() => setPreview(p => !p)} aria-expanded={preview}>
              <Eye size={13} strokeWidth={2.2} aria-hidden="true" /> {t('flashcards.preview')}
            </button>
          )}
          {mine && (
            <button type="button" className={styles.btn} data-danger="" onClick={() => setConfirmDel(true)}
              title={t('flashcards.unpublish')} aria-label={t('flashcards.unpublish')}>
              <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
          {onReport && (
            <button type="button" className={styles.btn} onClick={onReport} title={t('safety.report')} aria-label={t('safety.report')}>
              <Flag size={13} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
          <button type="button" className={styles.importBtn} onClick={onImport}>
            <Download size={13} strokeWidth={2.4} aria-hidden="true" /> {t('flashcards.importBtn')}
          </button>
        </div>
      )}
    </article>
  );
}

// ── The hub ──────────────────────────────────────────────────────────────────
export default function CommunityDecks({ user }) {
  const { t } = useTranslation();
  const [decks, setDecks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [subjFilter, setSubjFilter] = useState('');
  const [sort, setSort] = useState('recent'); // 'recent' | 'popular'
  const [importDeck, setImportDeck] = useState(null); // deck awaiting a destination pick
  // From the student's own document: where cards go, and what they liked.
  const [subjects, setSubjects] = useState([]);
  const [flashcards, setFlashcards] = useState({});
  const [likedDecks, setLikedDecks] = useState([]);
  const likedSet = new Set(likedDecks);

  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (!snap.exists()) return;
      const d = snap.data();
      setSubjects(d.subjects || []);
      setFlashcards(d.flashcards || {});
      setLikedDecks(Array.isArray(d.likedDecks) ? d.likedDecks : []);
    });
  }, [user]);

  useEffect(() => {
    getDocs(query(collection(db, 'public_decks'), orderBy('createdAt', 'desc'), limit(80)))
      .then(snap => { setDecks(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); })
      .catch(e => { reportSaveError(e, 'Flashcards — community load'); setLoading(false); });
  }, []);

  function importByCode() {
    if (!code.trim()) return;
    const found = decks.find(d => d.id.slice(0, 8).toUpperCase() === code.trim().toUpperCase());
    if (found) setImportDeck(found);
  }

  // Copy a deck's cards into a chosen subject / chapter, and bump the deck's
  // public import counter (best-effort — allowed by the security rules).
  function handleImportTo(deck, subjId, chapIdx) {
    if (!deck.cards?.length) return;
    const k = `${subjId}_${chapIdx}`;
    const updated = { ...flashcards, [k]: [...(flashcards[k] || []), ...deck.cards.map(c => ({ q: c.q, a: c.a, ok: null }))] };
    setFlashcards(updated);
    updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { flashcards: updated })
      .catch(e => reportSaveError(e, 'Flashcards — save'));
    if (deck.id) updateDoc(doc(db, 'public_decks', deck.id), { importCount: increment(1) }).catch(() => {});
    setDecks(prev => prev.map(d => d.id === deck.id ? { ...d, importCount: (d.importCount || 0) + 1 } : d));
    setImportDeck(null);
  }

  // Toggle a like: recorded on the student's own document (dedup) and on the
  // deck's public counter; both shown optimistically.
  function toggleLike(deck) {
    if (!deck.id) return;
    const willLike = !likedSet.has(deck.id);
    setLikedDecks(prev => willLike ? [...prev, deck.id] : prev.filter(id => id !== deck.id));
    setDecks(prev => prev.map(d => d.id === deck.id ? { ...d, likes: Math.max(0, (d.likes || 0) + (willLike ? 1 : -1)) } : d));
    updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { likedDecks: willLike ? arrayUnion(deck.id) : arrayRemove(deck.id) }).catch(() => {});
    updateDoc(doc(db, 'public_decks', deck.id), { likes: increment(willLike ? 1 : -1) }).catch(() => {});
  }

  // Unpublish one of your own decks (allowed for the author by the rules).
  function unpublish(deck) {
    setDecks(prev => prev.filter(d => d.id !== deck.id));
    deleteDoc(doc(db, 'public_decks', deck.id)).catch(e => reportSaveError(e, 'Flashcards — unpublish'));
  }

  const report = deck => askToReport({
    targetType: 'deck', targetUid: authorOf(deck), targetPseudo: deck.author || '', contentId: deck.id,
  });

  const visible = decks.filter(d => d.public !== false);
  const subjectTags = [...new Set(visible.filter(d => d.subject).map(d => d.subject))];
  const q = search.trim().toLowerCase();
  let list = visible;
  if (subjFilter) list = list.filter(d => d.subject === subjFilter);
  if (q) list = list.filter(d => `${d.title} ${d.author} ${d.subject} ${d.description || ''}`.toLowerCase().includes(q));
  list = [...list].sort((a, b) => sort === 'popular' ? popularity(b) - popularity(a) : (b.createdAt || 0) - (a.createdAt || 0));

  return (
    <div className={styles.root}>
      {/* Search, and import by share code */}
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search size={14} strokeWidth={2.2} aria-hidden="true" />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('common.search')} aria-label={t('common.search')} />
        </label>
        <div className={styles.codeBox}>
          <input value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && importByCode()}
            placeholder={t('flashcards.codePlaceholder')} aria-label={t('flashcards.codePlaceholder')} />
          <button type="button" onClick={importByCode}>{t('flashcards.importBtn')}</button>
        </div>
      </div>

      {/* Sort, then subjects */}
      <div className={styles.chips}>
        {[{ v: 'recent', l: t('flashcards.sortRecent') }, { v: 'popular', l: t('flashcards.sortPopular') }].map(o => (
          <button key={o.v} type="button" className={styles.chip} aria-pressed={sort === o.v} onClick={() => setSort(o.v)}>{o.l}</button>
        ))}
        {subjectTags.length > 0 && <span className={styles.chipRule} aria-hidden="true" />}
        {subjectTags.slice(0, 8).map(tag => (
          <button key={tag} type="button" className={styles.chip} aria-pressed={subjFilter === tag}
            onClick={() => setSubjFilter(subjFilter === tag ? '' : tag)}>{tag}</button>
        ))}
      </div>

      {loading ? (
        <p className={styles.status}>{t('common.loading')}</p>
      ) : list.length === 0 ? (
        <p className={styles.empty}>{t('flashcards.noDecks')}</p>
      ) : (
        <div className={styles.grid}>
          {list.map(deck => (
            <DeckCard key={deck.id} deck={deck} liked={likedSet.has(deck.id)} mine={deck.authorId === user.uid}
              onLike={() => toggleLike(deck)} onImport={() => setImportDeck(deck)} onUnpublish={() => unpublish(deck)}
              onReport={!user.isGuest && authorOf(deck) && authorOf(deck) !== user.uid ? () => report(deck) : undefined} />
          ))}
        </div>
      )}

      <AnimatePresence>
        {importDeck && (
          <ImportDestModal deck={importDeck} subjects={activeSubjects(subjects)}
            onConfirm={handleImportTo} onClose={() => setImportDeck(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
