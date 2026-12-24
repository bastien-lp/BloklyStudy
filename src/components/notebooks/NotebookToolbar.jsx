/**
 * NotebookToolbar — the notebook editor's main bar.
 * --------------------------------------------------------------------------
 * Tools, insert an image, stamps, the drawing instruments menu, the
 * calculators, the study menu (which also opens side by side), undo / redo;
 * then the save status, "stylus only", the writing gestures settings, reading
 * mode (with side by side as a button of its own), the pages
 * panel, export (and, with the documents' worker, sending the page to a group
 * or publishing the notebook), zoom and adding a page. In reading mode only
 * what reading needs stays. What each tool can change is in the options bar below
 * (NotebookToolOptions). All state lives in the editor; this only shows it
 * and reports changes.
 *
 * The writing tools share one capsule (notebookUi.capsule), the one in use
 * lifted out of it; the pen and the highlighter show their colour under
 * their icon. The zoom has a capsule of its own; the other groups are set
 * apart by space (NotebookControls.Divider), not rules.
 *
 * The bar fits its width (notebookUi.useFitMode): one row with labels; one
 * row with the save status and "stylus only" as icons (a tablet held
 * sideways); or two planned rows, the tools above and the rest below, never
 * a few buttons left over on a line of their own.
 *
 * Props: see NotebookEditor (`tool`, `settings`, `onSettings(updater)`, …);
 * `renderStamps(close)` and `renderStudy(close)` give the content of those
 * two menus, which need the editor's state.
 */

import { useRef } from 'react';
import {
  Undo2, Redo2, ZoomIn, ZoomOut, Plus, PenLine, Check, AlertTriangle, RefreshCw, TriangleRight, ImagePlus, Ruler,
  DraftingCompass, BookOpen, Files, Share2, Settings2, FileText, FileImage, Archive, Calculator, Stamp, GraduationCap,
  Columns2, Users, Globe,
} from 'lucide-react';
import { useTranslation } from '../../i18n';
import { PopoverButton, Divider, Switch } from './NotebookControls';
import { capsule, headerSurface, iconBtn, menuItem, segBtn, toolList, useFitMode } from './notebookUi';

const FIT_MODES = ['full', 'compact', 'rows'];

/** Read by screen readers, not shown. */
const visuallyHidden = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };

/** A protractor, drawn like the lucide icons (24 grid, 2 px rounded strokes). */
function ProtractorIcon({ size = 24, strokeWidth = 2 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 18h20" />
      <path d="M3 18a9 9 0 0 1 18 0" />
      <path d="M12 18v-4M7.5 10.5l1.5 1.8M16.5 10.5L15 12.3" />
    </svg>
  );
}

/** Icon and label of each drawing instrument. */
const INSTRUMENT_UI = [
  { id: 'ruler',      Icon: Ruler,           key: 'notebooks.ruler' },
  { id: 'square',     Icon: TriangleRight,   key: 'notebooks.setSquare' },
  { id: 'protractor', Icon: ProtractorIcon,  key: 'notebooks.protractor' },
  { id: 'compass',    Icon: DraftingCompass, key: 'notebooks.compass' },
];

export default function NotebookToolbar({
  tool, onTool, settings, onSettings, history, onUndo, onRedo, saveState,
  penOnly, onTogglePenOnly, zoom, onZoomIn, onZoomOut, onZoomReset, onAddPage, canAddPage, onPickImage,
  instrumentType, onInstrument, reading, onToggleReading, pagesOpen, onTogglePages, onExport, exportBusy,
  calcOpen, onToggleCalc, renderStamps, renderStudy, compareOpen, onToggleCompare, canShare = false,
}) {
  const { t } = useTranslation();
  const boxRef = useRef(null);
  const rowRef = useRef(null);
  const mode = useFitMode(boxRef, rowRef, FIT_MODES);
  const labels = mode !== 'compact';
  const GeometryIcon = INSTRUMENT_UI.find(i => i.id === instrumentType)?.Icon || Ruler;
  const set = key => v => onSettings(s => ({ ...s, [key]: v }));

  const bar = { display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', padding: '6px 12px' };
  const wide = { width: 'auto', padding: '0 10px', gap: 6, fontSize: '.74rem', fontWeight: 600 };

  const saveText = saveState === 'saving' ? t('notebooks.saving') : saveState === 'saved' ? t('notebooks.saved') : t('notebooks.saveFailed');
  const SaveIcon = saveState === 'error' ? AlertTriangle : saveState === 'saved' ? Check : RefreshCw;
  // Compact: the icon alone (the words stay for screen readers and as a tooltip).
  const saveStatus = (
    <span aria-live="polite" title={saveText}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '.7rem', marginRight: 4, flexShrink: 0, whiteSpace: 'nowrap',
        color: saveState === 'error' ? 'var(--danger)' : 'var(--text-muted)' }}>
      {(labels ? saveState !== 'saving' : true) && <SaveIcon size={13} aria-hidden="true" />}
      {labels ? saveText : <span style={visuallyHidden}>{saveText}</span>}
    </span>
  );

  const penOnlyButton = (
    <button onClick={onTogglePenOnly} aria-pressed={penOnly} aria-label={t('notebooks.penOnly')} title={t('notebooks.penOnlyHint')}
      style={labels ? { ...iconBtn(penOnly), ...wide, whiteSpace: 'nowrap' } : iconBtn(penOnly)}>
      <PenLine size={labels ? 16 : 18} strokeWidth={2} /> {labels && t('notebooks.penOnly')}
    </button>
  );

  const zoomControls = (
    <div style={capsule}>
      <button onClick={onZoomOut} aria-label={t('notebooks.zoomOut')} title={t('notebooks.zoomOut')} style={{ ...segBtn(false), width: 30 }}>
        <ZoomOut size={17} strokeWidth={2} />
      </button>
      <button onClick={onZoomReset} title={t('notebooks.zoomReset')}
        style={{ ...segBtn(false), width: 'auto', minWidth: 42, padding: '0 4px', fontSize: '.72rem', fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
        {Math.round(zoom * 100)}%
      </button>
      <button onClick={onZoomIn} aria-label={t('notebooks.zoomIn')} title={t('notebooks.zoomIn')} style={{ ...segBtn(false), width: 30 }}>
        <ZoomIn size={17} strokeWidth={2} />
      </button>
    </div>
  );

  const calcButton = (
    <button onClick={onToggleCalc} aria-pressed={calcOpen} aria-label={t('notebooks.calculator')} title={t('notebooks.calculator')}
      style={iconBtn(calcOpen)}>
      <Calculator size={18} strokeWidth={2} />
    </button>
  );

  const studyButton = (
    <PopoverButton icon={GraduationCap} label={t('notebooks.study')}>
      {close => renderStudy(close)}
    </PopoverButton>
  );

  const compareButton = (
    <button onClick={onToggleCompare} aria-pressed={compareOpen} aria-label={t('notebooks.compare')} title={t('notebooks.compare')}
      style={iconBtn(compareOpen)}>
      <Columns2 size={18} strokeWidth={2} />
    </button>
  );

  const exportItems = [
    ['pdf', FileText, 'notebooks.exportPdf', 'notebooks.exportPdfHint'],
    ['png', FileImage, 'notebooks.exportPng', 'notebooks.exportPngHint'],
    ['backup', Archive, 'notebooks.exportBackup', 'notebooks.exportBackupHint'],
    ...(canShare ? [
      ['share', Users, 'notebooks.sharePage', 'notebooks.sharePageHint'],
      ['publish', Globe, 'notebooks.publish', 'notebooks.publishHint'],
    ] : []),
  ];

  const pagesAndExport = (
    <>
      <button onClick={onTogglePages} aria-pressed={pagesOpen} aria-label={t('notebooks.pagesPanel')} title={t('notebooks.pagesPanel')}
        style={iconBtn(pagesOpen)}>
        <Files size={18} strokeWidth={2} />
      </button>
      <PopoverButton icon={Share2} label={t('notebooks.export')} align="right" active={exportBusy}>
        {close => (
          <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 230 }}>
            {exportItems.map(([kind, Icon, key, hint]) => (
              <button key={kind} role="menuitem" disabled={exportBusy} onClick={() => { close(); onExport(kind); }}
                style={{ ...menuItem(false), alignItems: 'flex-start', opacity: exportBusy ? 0.5 : 1 }}>
                <Icon size={17} strokeWidth={2} style={{ marginTop: 1, flexShrink: 0 }} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {t(key)}
                  <span style={{ fontSize: '.68rem', fontWeight: 500, color: 'var(--text-muted)' }}>{t(hint)}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </PopoverButton>
    </>
  );

  if (reading) {
    return (
      <div style={{ ...headerSurface, zIndex: 5, boxShadow: '0 1px 0 var(--border), 0 10px 18px -16px rgba(0,0,0,.45)' }}>
        <div style={bar}>
          <button onClick={onToggleReading} aria-pressed="true" title={t('notebooks.readingExit')} style={{ ...iconBtn(true), ...wide }}>
            <BookOpen size={16} strokeWidth={2} /> {t('notebooks.readingExit')}
          </button>
          <div style={{ flex: 1 }} />
          {studyButton}
          {calcButton}
          {compareButton}
          {pagesAndExport}
          <Divider />
          {zoomControls}
        </div>
      </div>
    );
  }

  // The writing tools, then undo / redo.
  const toolsPart = (
    <>
      <div style={capsule}>
        {toolList(settings, t).map(({ id, Icon, label }) => {
          const ink = id === 'pen' || id === 'highlighter' ? settings.color[id] : null;
          return (
            <button key={id} onClick={() => onTool(id)} aria-pressed={tool === id} aria-label={label} title={label}
              style={{ ...segBtn(tool === id), width: 36, height: 34 }}>
              <Icon size={18} strokeWidth={2} style={ink ? { marginTop: -3 } : undefined} />
              {/* the colour the pen or the highlighter writes in */}
              {ink && (
                <span aria-hidden="true" style={{ position: 'absolute', left: '50%', bottom: 4, width: 14, height: 3, marginLeft: -7,
                  borderRadius: 2, background: ink, boxShadow: 'inset 0 0 0 .5px rgba(0,0,0,.25)' }} />
              )}
            </button>
          );
        })}
      </div>
      <Divider />
        <button onClick={onPickImage} aria-label={t('notebooks.insertImage')} title={t('notebooks.insertImage')} style={iconBtn(false)}>
          <ImagePlus size={18} strokeWidth={2} />
        </button>
        <PopoverButton icon={Stamp} label={t('notebooks.stamps')}>
          {close => renderStamps(close)}
        </PopoverButton>
        <PopoverButton icon={GeometryIcon} label={t('notebooks.geometry')} active={Boolean(instrumentType)}>
          {close => (
            <div role="menu" style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 200 }}>
              {INSTRUMENT_UI.map(({ id, Icon, key }) => {
                const on = instrumentType === id;
                return (
                  <button key={id} role="menuitemcheckbox" aria-checked={on} onClick={() => { onInstrument(id); close(); }} style={menuItem(on)}>
                    <Icon size={17} strokeWidth={2} />
                    <span style={{ flex: 1 }}>{t(key)}</span>
                    {on && <span style={{ fontSize: '.68rem', fontWeight: 500, color: 'var(--text-muted)' }}>{t('notebooks.putAway')}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </PopoverButton>
        {calcButton}
        {studyButton}
        <Divider />
        <button onClick={onUndo} disabled={!history.undo} aria-label={t('a11y.undo')} title={t('a11y.undo')}
          style={{ ...iconBtn(false), opacity: history.undo ? 1 : 0.35 }}>
          <Undo2 size={18} strokeWidth={2} />
        </button>
        <button onClick={onRedo} disabled={!history.redo} aria-label={t('a11y.redo')} title={t('a11y.redo')}
          style={{ ...iconBtn(false), opacity: history.redo ? 1 : 0.35 }}>
          <Redo2 size={18} strokeWidth={2} />
        </button>
    </>
  );

  // Everything about the notebook rather than the ink (the save status comes before).
  const actionsPart = (
    <>
        {penOnlyButton}
        <PopoverButton icon={Settings2} label={t('notebooks.gestures')} align="right">
          {() => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, width: 290 }}>
              <Switch checked={settings.scribbleErase} onChange={set('scribbleErase')}
                label={t('notebooks.scribbleErase')} hint={t('notebooks.scribbleEraseHint')} />
              <Switch checked={settings.holdToShape} onChange={set('holdToShape')}
                label={t('notebooks.holdToShape')} hint={t('notebooks.holdToShapeHint')} />
              <p style={{ margin: '6px 6px 2px', fontSize: '.7rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {t('notebooks.fingerTapsHint')}
              </p>
            </div>
          )}
        </PopoverButton>
        <button onClick={onToggleReading} aria-pressed="false" aria-label={t('notebooks.reading')} title={t('notebooks.reading')} style={iconBtn(false)}>
          <BookOpen size={18} strokeWidth={2} />
        </button>
        {pagesAndExport}
        <Divider />
        {zoomControls}
        <button onClick={onAddPage} disabled={!canAddPage} aria-label={t('notebooks.addPage')} title={t('notebooks.addPage')} style={iconBtn(false)}>
          <Plus size={18} strokeWidth={2.2} />
        </button>
    </>
  );

  return (
    <div ref={boxRef} style={{ ...headerSurface, zIndex: 5 }}>
      {mode === 'rows' ? (
        <>
          <div style={bar}>{toolsPart}</div>
          <div style={{ ...bar, paddingTop: 0 }}>
            {saveStatus}
            <div style={{ flex: 1 }} />
            {actionsPart}
          </div>
        </>
      ) : (
        <div ref={rowRef} style={{ ...bar, flexWrap: 'nowrap' }}>
          {toolsPart}
          <div style={{ flex: 1, minWidth: 12 }} />
          {saveStatus}
          {actionsPart}
        </div>
      )}
    </div>
  );
}
