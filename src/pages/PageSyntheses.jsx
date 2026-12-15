/**
 * PageSyntheses — the student's documents, filed by subject and chapter
 * --------------------------------------------------------------------------
 * The files the student attached to subjects / chapters (R2, see
 * src/lib/docs.js and components/docs/). Nothing about documents is written to
 * users/{uid}/data/main; this page only reads `subjects`, `profile` and the
 * pseudo from it.
 *
 * WHERE THE REST WENT: the chapter progress view (status + confidence per
 * chapter) now lives in Progression → "Progression" (components/
 * ChapterProgress), and the shared library in Social → "Partages". A short
 * note at the top links to both. When documents are unavailable (worker not
 * configured, or the tool closed from the console) the page shows the chapter
 * progress itself, so it is never empty.
 *
 * FILES DROPPED ON A CHAPTER in Progression arrive here through
 * lib/pageIntent (`syntheses: { docsFor: { subjectId, chapterIdx }, files? }`):
 * the page opens on that chapter's documents and uploads the files there, as
 * the chapter rows used to do on this page.
 *
 * Props: { user, onNavigate(tab) }
 */

import { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { ListChecks, Library, ArrowRight } from 'lucide-react';
import { doc, onSnapshot } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { GuidedTour, useGuidedTour, TourButton } from '../components/GuidedTour';
import { useDocs } from '../hooks/useDocs';
import DocLibrary from '../components/docs/DocLibrary';
import ChapterProgress from '../components/ChapterProgress';
import { useFeature } from '../lib/appConfig';
import { peekPageIntent, clearPageIntent, setPageIntent } from '../lib/pageIntent';
import { PAGE_MAX_W } from '../components/ui/scale';

/** A quiet link to a part of the app that used to live on this page. */
function MovedLink({ icon: Icon, text, action, onClick }) {
  return (
    <button type="button" onClick={onClick}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 12px 8px 10px', borderRadius: 12,
        border: '1px dashed var(--border)', background: 'transparent', cursor: 'pointer', textAlign: 'left',
        color: 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 600 }}>
      <Icon size={15} strokeWidth={2.2} aria-hidden="true" style={{ color: 'var(--accent)', flexShrink: 0 }} />
      <span>{text}</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--accent)', fontWeight: 800, whiteSpace: 'nowrap' }}>
        {action} <ArrowRight size={13} strokeWidth={2.4} aria-hidden="true" />
      </span>
    </button>
  );
}

export default function PageSyntheses({ user, onNavigate }) {
  const { t } = useTranslation();
  const tour = useGuidedTour('syntheses');
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [pseudo, setPseudo]     = useState(user?.displayName || user?.email?.split('@')[0] || '');
  const [profile, setProfile]   = useState(null);       // main.profile (school, year) for publishing
  // Tools an administrator can close from the console (lib/features.js).
  const documentsOpen = useFeature('documents');
  const libraryOpen = useFeature('library');
  const docs = useDocs(user);
  const withDocs = docs.available && documentsOpen;

  // Arrived from a chapter in Progression: open on its documents.
  const [intent] = useState(() => peekPageIntent('syntheses'));
  const [docFocus, setDocFocus] = useState(() => (intent?.docsFor
    ? { subjectId: String(intent.docsFor.subjectId), chapterIdx: intent.docsFor.chapterIdx }
    : null));
  const pendingFiles = useRef(intent?.files || null);

  useEffect(() => { if (intent) clearPageIntent('syntheses'); }, [intent]);

  // Files dropped on that chapter: uploaded once the storage use is known, so
  // a full storage refuses them here exactly as a drop on this page would.
  const { loading: docsLoading, usage: docsUsage, upload: uploadDocs } = docs;
  useEffect(() => {
    if (!pendingFiles.current || !withDocs || docsLoading) return;
    const files = pendingFiles.current;
    pendingFiles.current = null;
    if (docsUsage?.storageFull || !intent?.docsFor) return;
    uploadDocs(files, { subjectId: String(intent.docsFor.subjectId), chapterIdx: intent.docsFor.chapterIdx });
  }, [withDocs, docsLoading, docsUsage, uploadDocs, intent]);

  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) {
        setSubjects(snap.data().subjects || []);
        if (snap.data().profile?.pseudo) setPseudo(snap.data().profile.pseudo);
        setProfile(snap.data().profile || null);
      }
      setLoading(false);
    });
  }, [user]);

  function openChapters() {
    setPageIntent('progress', { section: 'chapters' });
    onNavigate?.('progress');
  }
  function openLibrary() {
    setPageIntent('groups', { section: 'shares', shares: 'library' });
    onNavigate?.('groups');
  }

  // Without documents the page shows the chapter progress itself.
  if (!withDocs) {
    return (
      <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <TourButton onClick={tour.start} label={t('common.guidedTour')} />
        <ChapterProgress user={user} onNavigate={onNavigate} />
        <GuidedTour active={tour.active} step={tour.step} steps={tour.steps}
          onNext={tour.next} onPrev={tour.prev} onStop={tour.stop} />
      </div>
    );
  }

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
      <motion.div animate={{ opacity: [.3, 1, .3] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</motion.div>
    </div>
  );

  return (
    <div style={{ maxWidth: PAGE_MAX_W, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {onNavigate && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <MovedLink icon={ListChecks} text={t('syntheses.movedChapters')} action={t('syntheses.openChapters')} onClick={openChapters} />
          {libraryOpen && (
            <MovedLink icon={Library} text={t('syntheses.movedLibrary')} action={t('syntheses.openLibrary')} onClick={openLibrary} />
          )}
        </div>
      )}

      <DocLibrary user={user} subjects={subjects} pseudo={pseudo} profile={profile} lib={docs}
        focus={docFocus} onFocusChange={setDocFocus} />
    </div>
  );
}
