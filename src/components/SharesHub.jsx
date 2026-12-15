/**
 * SharesHub — Social → "Partages": everything students share with everyone.
 * --------------------------------------------------------------------------
 * Two places, picked with two large tiles:
 *   - "Bibliothèque": the public synthesis library (components/docs/
 *     LibraryBrowser; moved here from the Syntheses page). Needs the documents
 *     worker and the "library" tool open (lib/features.js).
 *   - "Communauté": the published flashcard decks (components/CommunityDecks;
 *     moved here from the Flashcards page). Needs the "publicDecks" tool open.
 * The chosen place is shown in one raised panel under the tiles. Each place
 * also links to where the student publishes their own (Syntheses page,
 * Flashcards page).
 *
 * Messaging stays in the other Social section: this one has no chat at all.
 *
 * Props: { user, initial?: 'library' | 'decks', onNavigate?(tab) }
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Library, Layers, ArrowUpRight, Share2 } from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { useFeature } from '../lib/appConfig';
import { isDocsAvailable } from '../lib/docs';
import { EmptyState } from './ui';
import CommunityDecks from './CommunityDecks';
import styles from './SharesHub.module.css';

// The library pulls in the document viewer: loaded only when opened.
const LibraryBrowser = lazy(() => import('./docs/LibraryBrowser'));

export default function SharesHub({ user, initial, onNavigate }) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const libraryOpen = useFeature('library') && isDocsAvailable();
  const decksOpen = useFeature('publicDecks');
  const [picked, setPicked] = useState(initial || null);
  const [profile, setProfile] = useState(null); // main.profile (school, year): the library's filters

  useEffect(() => {
    if (!user || !libraryOpen) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) setProfile(snap.data().profile || null);
    });
  }, [user, libraryOpen]);

  const places = [
    libraryOpen && {
      id: 'library', Icon: Library, title: t('groups.sharesLibraryTitle'), text: t('groups.sharesLibraryText'),
      publish: t('groups.sharesLibraryPublish'), publishTo: 'syntheses',
    },
    decksOpen && {
      id: 'decks', Icon: Layers, title: t('groups.sharesDecksTitle'), text: t('groups.sharesDecksText'),
      publish: t('groups.sharesDecksPublish'), publishTo: 'flashcards',
    },
  ].filter(Boolean);

  if (!places.length) {
    return <EmptyState icon={Share2} description={t('groups.sharesClosed')} />;
  }

  // An asked-for place that is closed falls back to the first open one.
  const current = places.find(p => p.id === picked) || places[0];

  function onKeyDown(e) {
    const i = places.findIndex(p => p.id === current.id);
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = places[(i + step + places.length) % places.length];
    setPicked(next.id);
    document.getElementById(`shares-tab-${next.id}`)?.focus();
  }

  return (
    <div className={styles.root}>
      {/* Social's switch above already says "Partages": only the why here. */}
      <p className={styles.lead}>{t('groups.sharesLead')}</p>

      <div className={styles.tiles} role="tablist" aria-label={t('groups.sharesTitle')} onKeyDown={onKeyDown}>
        {places.map(p => {
          const on = p.id === current.id;
          return (
            <button key={p.id} id={`shares-tab-${p.id}`} type="button" role="tab" aria-selected={on}
              aria-controls={`shares-panel-${p.id}`} tabIndex={on ? 0 : -1}
              className={styles.tile} onClick={() => setPicked(p.id)}>
              {on && <motion.span layoutId="shares-tile" className={styles.tileOn} transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 36 }} />}
              <span className={styles.tileIcon} aria-hidden="true"><p.Icon size={20} strokeWidth={2} /></span>
              <span className={styles.tileTitle}>{p.title}</span>
              <span className={styles.tileText}>{p.text}</span>
            </button>
          );
        })}
      </div>

      <section id={`shares-panel-${current.id}`} role="tabpanel" aria-labelledby={`shares-tab-${current.id}`} className={styles.stage}>
        {onNavigate && (
          <div className={styles.stageHead}>
            <span className={styles.stageTitle}><current.Icon size={16} strokeWidth={2.2} aria-hidden="true" /> {current.title}</span>
            <button type="button" className={styles.publish} onClick={() => onNavigate(current.publishTo)}>
              {current.publish} <ArrowUpRight size={14} strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
        )}
        {current.id === 'library' ? (
          <Suspense fallback={<p className={styles.loading}>{t('common.loading')}</p>}>
            <LibraryBrowser user={user} profile={profile} onPublishOwn={onNavigate ? () => onNavigate('syntheses') : undefined} />
          </Suspense>
        ) : (
          <CommunityDecks user={user} />
        )}
      </section>
    </div>
  );
}
