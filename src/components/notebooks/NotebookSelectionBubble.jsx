/**
 * NotebookSelectionBubble — the small bubble beside a lasso selection.
 * --------------------------------------------------------------------------
 * Shown next to what the lasso selected, or next to a zone framed around
 * nothing (a printed exercise of a PDF, say). It acts on that zone of the
 * page, as it looks:
 *   - Copy the zone: a picture of it, to paste anywhere in the notebooks or
 *     in another app (the editor's captured zone);
 *   - Ask for help: the same picture, sent to a study group;
 *   - whether the page's paper (lines, grid) is part of the picture.
 * NotebookPage places it; marked `data-page-bubble`, so a press on it is not
 * a gesture on the page.
 *
 * Props: { onCopy, onHelp (null when sending is unavailable), paper, onPaper(on) }
 */

import { Grid3x3, HandHelping, Scan } from 'lucide-react';
import { useTranslation } from '../../i18n';

const action = {
  display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 11px', borderRadius: 10, border: 'none',
  cursor: 'pointer', background: 'transparent', color: 'var(--text-primary)', fontSize: '.76rem', fontWeight: 700,
  fontFamily: 'inherit', whiteSpace: 'nowrap',
};

export default function NotebookSelectionBubble({ onCopy, onHelp, paper, onPaper }) {
  const { t } = useTranslation();
  return (
    <div data-page-bubble="" role="toolbar" aria-label={t('notebooks.bubbleLabel')}
      style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 2, padding: 4, borderRadius: 14,
        pointerEvents: 'auto', background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
        boxShadow: '0 12px 28px -12px rgba(0,0,0,.55)', animation: 'nb-bubble-in .16s ease-out' }}>
      <style>{'@keyframes nb-bubble-in { from { opacity: 0; transform: translateY(-4px); } }'}</style>
      <button type="button" onClick={onCopy} title={t('notebooks.bubbleCopyHint')} style={action}>
        <Scan size={15} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" /> {t('notebooks.bubbleCopy')}
      </button>
      {onHelp && (
        <button type="button" onClick={onHelp} title={t('notebooks.helpHint')} style={action}>
          <HandHelping size={15} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" /> {t('notebooks.bubbleHelp')}
        </button>
      )}
      <span aria-hidden="true" style={{ width: 1, height: 20, background: 'var(--border)', margin: '0 2px' }} />
      <button type="button" onClick={() => onPaper(!paper)} aria-pressed={paper}
        aria-label={t('notebooks.capturePaper')} title={t('notebooks.capturePaperHint')}
        style={{ ...action, width: 34, padding: 0, justifyContent: 'center',
          background: paper ? 'var(--accent-subtle)' : 'transparent', color: paper ? 'var(--accent)' : 'var(--text-muted)' }}>
        <Grid3x3 size={15} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}
