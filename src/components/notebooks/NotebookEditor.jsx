/**
 * NotebookEditor — writing in a notebook, full screen.
 * --------------------------------------------------------------------------
 * Pages are stacked vertically, like a scrolled notebook. Tools: pen (five
 * styles, each with its own stabilisation), highlighter, eraser (precise: cuts lines; or
 * whole strokes), lasso (a free loop, a rectangle, or a tap on one thing;
 * then move / scale / rotate / recolour / resize / reshape / lock /
 * duplicate / delete, and format text; a lone shape shows its points, which
 * drag to reshape it, and a circle its centre; locked content — see
 * inkSelection — stays put until unlocked), shapes (type, fill, dashes), text boxes (tap to
 * type, tap one to edit it; font, bold, italic, underline, alignment,
 * highlight) and images (placed in the middle of the visible page, selected).
 * The bars are NotebookToolbar and NotebookToolOptions; the pages are
 * NotebookPage.
 *
 * Zone capture lives in the lasso: next to a selection — or a zone framed
 * around nothing — a bubble (NotebookSelectionBubble) copies that zone as a
 * picture of it as it looks (lib/notebookExport.captureArea; the paper left
 * out if the user chose so), or sends that picture to a group to ask for
 * help. The picture is kept for the visit (lib/notebookClipboard, so it also
 * pastes into another open notebook) and copied to the system clipboard for
 * other apps. The chip's Paste button or Ctrl/⌘ V pastes it as an image item,
 * at its original size, selected with the lasso. (The former capture tool's
 * gestures are still handled below, but no button opens it any more.)
 *
 * Writing gestures:
 *   - scribbling over strokes erases them (settings.scribbleErase);
 *   - holding the pen still at the end of a stroke turns it into the perfect
 *     shape it resembles (settings.holdToShape, lib/inkGestures); a line then
 *     follows the pen until it lifts, snapping level, upright and to 45°, and
 *     a circle or an ellipse grows and shrinks with the pen's distance from
 *     its centre;
 *   - a two-finger tap undoes, a three-finger tap redoes; a one-finger tap
 *     selects the shape or image under it (fingerTap: the lasso takes over
 *     until a tap on nothing gives the tool back; with the capture tool, it
 *     pastes the captured zone there), and in "stylus only" a finger on the
 *     selection moves it;
 *   - a stylus's eraser end erases.
 * Fast writing loses nothing: every point the device reports is drawn
 * (coalesced events), and for a finger or the mouse where it lifted; long
 * gaps are curved in (inkGestures.curveFill); a stroke whose end was never
 * reported (a lost pointerup) is kept when the next one starts. On iPad the
 * system's own touch gestures (Scribble handwriting, long-press menus) are
 * kept off the pages: they would cut a stroke the moment the pen pauses.
 *
 * Drawing instruments (ruler, set square, protractor, compass —
 * lib/geometryTools): one lies on a page at a time. Fingers move it and two
 * fingers turn it; a pen or the mouse moves it by its body and turns it by its
 * knob. A pen stroke starting against one of its edges follows that edge
 * (straight lines, rays at whole degrees, arcs), with the measure shown.
 *
 * Input (pointer events, so Apple Pencil, mouse and fingers share one path):
 *   - the stylus and the mouse write with the current tool;
 *   - "stylus only" (switched on by itself the first time a stylus touches a
 *     page, and toggleable): one finger scrolls, two fingers pinch to zoom.
 *     Off: one finger writes, two fingers scroll / zoom;
 *   - beside the pages, any pointer scrolls; a flicked scroll glides on and
 *     slows down (kinetic scrolling);
 *   - palm rejection: touches are ignored while the stylus is down and for a
 *     moment after it lifts;
 *   - the wheel scrolls; Ctrl/⌘ + wheel (a trackpad pinch) zooms;
 *   - keys: P H E L C S T M N pick a tool, Ctrl/⌘ Z / Y undo / redo, Ctrl/⌘ D
 *     duplicates the selection, Delete deletes it, Escape lets it go,
 *     Ctrl/⌘ V pastes the captured zone.
 * The stroke in progress goes straight into an SVG path, once per frame,
 * plus where the device predicts the pen is going (predicted events), so the
 * line keeps up with the tip. React only hears about a stroke once it is done.
 *
 * Page objects (lib/notebookObjects): the mask tool frames a zone to hide
 * under a coloured mask (mode cache) — a tap reveals it, another covers it
 * again, and the Study menu reveals or covers them all; the note tool pins a
 * comment or a question on a spot (NotebookNotePopover); a link to a page
 * ("see page 12") is put from the pages panel. With any tool but the lasso,
 * and in reading mode, a tap uses them (a note opens, a link or a line of a
 * contents page goes to its page, a mask is revealed); the lasso selects them
 * like any item.
 *
 * Stamps (NotebookStampMenu): built-in units, electrical symbols and marks,
 * and the user's own, saved from a lasso selection; one is put on the page in
 * view, selected. Templates (Cornell, mind map, table, circuit, timeline) and
 * contents pages are inserted from the pages panel.
 *
 * Studying (NotebookStudyMenu): a page joins the spaced repetition (J1 / J7 /
 * J30, lib/notebookReview), the linked chapter's confidence is rated, the AI
 * makes flashcards or QCM from the typed text (NotebookAiModal), and a lasso
 * selection becomes a flashcard (NotebookCardModal). Side by side
 * (NotebookComparePane): another notebook or a PDF of the documents, read on
 * the right. A page, the whole notebook (as a PDF) or a captured zone ("ask
 * for help") can be sent to a group or published (NotebookShareFlow), when
 * the documents' worker is there.
 *
 * Page history: a version of each page is kept when it is first changed
 * during a visit and every so often while it is written on (notebookStore
 * page history); the pages panel brings one back, undoably.
 *
 * Calculators (NotebookCalculator: simple, scientific, graphing) float over
 * the pages; a result goes on the page in view as a text box, a graph as an
 * image.
 *
 * Pages: the edge strip and the page counter (NotebookScroller), the pages
 * panel (NotebookPagesPanel: insert any paper or a cover page, duplicate,
 * delete, reorder, titles, contents, notes, versions), a "+" waiting past the
 * last page to add one; a notebook opens at the page it was left on (or at
 * `startPageId`). Reading mode
 * turns every pointer into scrolling. Export: PDF, a page as PNG, a .blokly
 * backup (lib/notebookExport). Tabs above switch between the open notebooks
 * (NotebookTabs).
 *
 * Each page holds { strokes, items }; undo / redo swap whole page contents.
 * Content is saved to this device (notebookStore) a moment after each change,
 * and at once when the page is hidden, the editor closes or another tab opens
 * (a notebook opened again waits for those writes). Tool settings are
 * remembered too (notebookSettings).
 *
 * Props: { user, notebookId, onClose, tabs, onSwitchTab(id), onCloseTab(id),
 *          subjects (the account's, for links, confidence and flashcards), profile (pseudo, school: sharing),
 *          startPageId }
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Check, AlertTriangle, Share2, X, Plus, ClipboardPaste, HandHelping } from 'lucide-react';
import { useTranslation } from '../../i18n';
import NotebookPage from './NotebookPage';
import NotebookToolbar from './NotebookToolbar';
import NotebookToolOptions from './NotebookToolOptions';
import NotebookScroller from './NotebookScroller';
import NotebookPagesPanel from './NotebookPagesPanel';
import NotebookTabs from './NotebookTabs';
import NotebookCalculator from './NotebookCalculator';
import NotebookStampMenu from './NotebookStampMenu';
import NotebookStudyMenu from './NotebookStudyMenu';
import NotebookNotePopover from './NotebookNotePopover';
import NotebookComparePane from './NotebookComparePane';
import NotebookAiModal from './NotebookAiModal';
import NotebookCardModal from './NotebookCardModal';
import NotebookShareFlow from './NotebookShareFlow';
import NotebookModal from './NotebookModal';
import NotebookSelectionBubble from './NotebookSelectionBubble';
import { Button } from '../ui';
import { fieldStyle, NOTE_POPOVER_W } from './notebookUi';
import {
  getNotebook, saveNotebook, loadPageContent, savePageContent, deletePageContent, loadPdfBytes, saveAsset, loadAsset,
  newId, PAGE_W, A4_H, addPageVersion, listPageVersions, saveStamp,
} from '../../lib/notebookStore';
import { newMask, newNote, newLink, objectAt, pageLabel } from '../../lib/notebookObjects';
import { buildTemplate, placeStamp, stampFromSelection } from '../../lib/notebookTemplates';
import { startReview, reviewedNow } from '../../lib/notebookReview';
import { subjectOf, chapterConfidence, chapterName, setChapterConfidence } from '../../lib/notebookLinks';
import { isDocsAvailable } from '../../lib/docs';
import { isAiFlashcardsAvailable } from '../../lib/aiFlashcards';
import { openPdf, closePdf } from '../../lib/pdf';
import { strokeGeometry, eraseAlong, scribbledOver, isLineStroke, dashOf, PENCIL_GRAIN } from '../../lib/ink';
import { isScribble, recognizeShape } from '../../lib/inkGestures';
import { loadSettings, saveSettings, pickColor } from '../../lib/notebookSettings';
import { shapePoints, reshape, shapeHandles, shapeCenter, moveShapeHandle } from '../../lib/shapes';
import {
  lassoSelect, rectLoop, hitTest, mapSelected, selectionBounds, handlePositions, bake, duplicate, remove, SCALE_OUTSET_PX,
} from '../../lib/inkSelection';
import { translate, scaleAbout, rotateAbout, svgMatrix, cssMatrix } from '../../lib/affine';
import {
  newTextItem, newImageItem, itemBounds, prepareImage, measureTextHeight, textFormatOf, TEXT_FORMAT_KEYS,
} from '../../lib/notebookItems';
import { COVER_COLORS, PAPER_COLOR } from '../../lib/notebookPaper';
import {
  paperOf, exportPdf, exportPng, captureArea, copyImage, makeBackup, fileName, downloadFile, prefersShare, shareFile,
} from '../../lib/notebookExport';
import { getClip, setClip as storeClip, clipAsset } from '../../lib/notebookClipboard';
import {
  newInstrument, hitInstrument, pickEdge, snapTo, arcPoints, circleAngle, angleAround, turnTo, turnByKnob, openCompass,
  toWorld, formatCm,
} from '../../lib/geometryTools';

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5;
const MAX_BASE_W = 860;     // page width at zoom 1, at most
const PAGE_PAD = 28;        // space around the pages
const PAGE_GAP = 12;        // space between two pages
const SAVE_DELAY = 600;     // ms after the last change
const PALM_GRACE_MS = 450;  // touches ignored this long after the stylus lifts
const UNDO_MAX = 100;
const MERGE_MS = 1500;      // repeated changes of one setting (a slider) within this time are one undo step
const PREDICTED_MAX = 2;    // predicted points drawn ahead of the pen (never saved)
const GRAB_PX = 22;         // how close (screen px) a finger must be to a selection handle
const EDGE_PX = 18;         // how close (screen px) a pen must start to an instrument's edge to follow it
const HIT_PX = 10;          // how close (screen px) a tap must be to a line to select it
const TAP_PX = 6;           // a press that moves less than this (screen px) is a tap
const CAPTURE_MIN_PX = 12;  // a capture (or mask) frame narrower than this (screen px) is no zone
const OBJECT_REACH_PX = 4;  // a tap this close (screen px) to a note, a link or a mask uses it
const NOTICE_MS = 3000;     // how long a short notice stays
const STAMP_NAME_MAX = 40;
const HOLD_MS = 600;        // the pen held still this long turns the stroke into a shape
const HOLD_STILL_PX = 5;    // "still": within this many screen px
// A stylus is precise enough to record the tremor and the slow drift of a
// hand held still, which a finger's contact or a mouse never shows: its
// position is first averaged over a moment (PEN_CALM_MS), then it is still
// within a slightly wider circle. Drawing slowly still moves farther than that.
const HOLD_STILL_PEN_PX = 8;
const PEN_CALM_MS = 60;
const FINGER_TAP_MS = 300;  // fingers lifted this soon, without moving, are a tap (2: undo, 3: redo)
const FINGER_SELECT_MS = 450; // one finger lifted this soon, without moving, selects what it tapped
const FINGER_SLOP_PX = 14;
const FLING_MIN = 0.3;      // px/ms: a pan released faster than this glides on
const FLING_DECAY = 0.0028; // per ms: how fast the glide slows down
const FLING_STOP = 0.02;    // px/ms: the glide ends below this speed
const SNAP_DEG = 4;         // a recognised line this close to level, upright or 45° snaps to it
const DUPLICATE_OFFSET = 24;
const EMPTY = { strokes: [], items: [] };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const centroid = pts => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const spread = pts => (pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
const pressureOf = (e, fallback = 0.5) => (e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : fallback);

/** The format the settings give a new text box (and one being typed in). */
const newTextFormat = s => ({ size: s.size.text, color: s.color.pen, ...s.text });
const TEXT_KEYS = ['size', 'color', ...TEXT_FORMAT_KEYS];
const sameText = (a, b) => {
  const fa = textFormatOf(a), fb = textFormatOf(b);
  return a.text === b.text && a.size === b.size && a.color === b.color && TEXT_FORMAT_KEYS.every(k => fa[k] === fb[k]);
};

/** Copies of a page's content with new ids (a duplicated page). */
const copyContent = c => ({ strokes: c.strokes.map(s => ({ ...s, id: newId() })), items: c.items.map(it => ({ ...it, id: newId() })) });

/** The end of a line from `a` towards `b`, snapped to the nearest 45° when it is close. */
function snapLine(a, b) {
  const deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const near = Math.round(deg / 45) * 45;
  if (Math.abs(deg - near) > SNAP_DEG) return [b[0], b[1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const r = (near * Math.PI) / 180;
  return [a[0] + len * Math.cos(r), a[1] + len * Math.sin(r)];
}

// Writes still going on, per notebook: a notebook opened again (another tab,
// back from the library) waits for them before reading its pages.
const pendingSaves = new Map();
function track(notebookId, promise) {
  const all = Promise.allSettled([pendingSaves.get(notebookId), promise]);
  pendingSaves.set(notebookId, all);
  all.then(() => { if (pendingSaves.get(notebookId) === all) pendingSaves.delete(notebookId); });
  return promise;
}

// The page each notebook was left on, in this browser.
const LAST_PAGE_KEY = 'blokly-notebook-last-page';
function readLastPage(notebookId) {
  try { return Number(JSON.parse(localStorage.getItem(LAST_PAGE_KEY) || '{}')[notebookId]) || 0; } catch { return 0; }
}
function writeLastPage(notebookId, index) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_PAGE_KEY) || '{}') || {};
    all[notebookId] = index;
    localStorage.setItem(LAST_PAGE_KEY, JSON.stringify(all));
  } catch { /* private mode: not remembered */ }
}

/** Writes a stroke's current shape into a live SVG path. */
function paintLive(el, stroke) {
  if (!el) return;
  const geo = strokeGeometry(stroke, true);
  el.setAttribute('d', geo.d);
  const dash = dashOf(stroke);
  if (dash) el.setAttribute('stroke-dasharray', dash); else el.removeAttribute('stroke-dasharray');
  if (geo.grain) el.setAttribute('mask', `url(#${PENCIL_GRAIN.id})`); else el.removeAttribute('mask');
  if (geo.line) {
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', stroke.color);
    el.setAttribute('stroke-width', stroke.size);
    el.setAttribute('stroke-opacity', geo.opacity);
    el.setAttribute('stroke-linecap', 'round');
    el.setAttribute('stroke-linejoin', 'round');
  } else {
    el.setAttribute('fill', stroke.color);
    el.setAttribute('fill-opacity', geo.opacity);
    if (geo.edge) {
      // A flat nib keeps a hairline: its outline is stroked too (see strokeGeometry).
      el.setAttribute('stroke', stroke.color);
      el.setAttribute('stroke-width', geo.edge);
      el.setAttribute('stroke-opacity', geo.opacity);
      el.setAttribute('stroke-linejoin', 'round');
    } else {
      el.setAttribute('stroke', 'none');
    }
  }
}

export default function NotebookEditor({
  user, notebookId, onClose, tabs = [], onSwitchTab, onCloseTab, subjects = [], profile = null, startPageId = null,
}) {
  const { t, lang } = useTranslation();
  const uid = user.uid;
  const [notebook, setNotebook] = useState(null);
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState(null);
  const [content, setContent] = useState({});      // pageId → { strokes, items }
  const [tool, setTool] = useState('pen');
  const [settings, setSettings] = useState(loadSettings);
  const [penOnly, setPenOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [resZoom, setResZoom] = useState(1);       // zoom the PDF bitmaps are drawn for (lags during a pinch)
  const [baseW, setBaseW] = useState(MAX_BASE_W);
  const [activePage, setActivePage] = useState(null);
  const [selection, setSelection] = useState(null); // { pageId, ids } — lasso tool
  const [zone, setZone] = useState(null);           // { pageId, frame } — a lasso frame around nothing (see the selection bubble)
  const [editing, setEditing] = useState(null);     // text box being typed in: { pageId, item, isNew }
  const [assetUrls, setAssetUrls] = useState({});   // assetId → object URL of the image
  const [instrument, setInstrument] = useState(null); // drawing instrument on a page (geometryTools)
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'saving' | 'error'
  const [reading, setReading] = useState(false);
  const [pagesOpen, setPagesOpen] = useState(false);
  const [current, setCurrent] = useState(0);       // index of the page in the middle of the screen
  const [calcOpen, setCalcOpen] = useState(false);
  const [exporting, setExporting] = useState(null); // { busy, done, total } | { ready: { blob, name } } | { done } | { failed }
  const [clip, setClip] = useState(getClip);        // captured zone (notebookClipboard) | { busy } | { failed } | null
  const [revealed, setRevealed] = useState(() => new Set()); // ids of the masks shown uncovered (this visit)
  const [notePop, setNotePop] = useState(null);     // the note open: { pageId, id, isNew, before }
  const [notePos, setNotePos] = useState(null);     // where its popover sits: { x, y, above }
  const [compareOpen, setCompareOpen] = useState(false);
  const [aiMode, setAiMode] = useState(null);       // 'cards' | 'quiz' while the AI dialog is open
  const [cardDraft, setCardDraft] = useState(null); // { question, hasDrawing }: a flashcard from the selection
  const [stampName, setStampName] = useState(null); // the name typed for a stamp being saved (dialog open)
  const [shareFlow, setShareFlow] = useState(null); // { kind, makeFile }
  const [confDraft, setConfDraft] = useState(null); // the confidence just chosen, until the account says it back
  const [notice, setNotice] = useState(null);       // a short message: { text, error? }

  const scrollRef = useRef(null);
  const contentRef = useRef({});
  const notebookRef = useRef(null);
  const zoomRef = useRef(1);
  const pendingScroll = useRef(null);
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const liveRefs = useRef(new Map());              // pageId → live elements (see NotebookPage)
  const editRef = useRef(null);                    // same as `editing`, plus the text as typed so far
  const urlsRef = useRef({});                      // object URLs to revoke when the editor closes
  const imageInputRef = useRef(null);
  const raf = useRef(0);
  const dirty = useRef(new Set());
  const saveTimer = useRef(null);
  const holdTimer = useRef(null);
  const penOnlyChosen = useRef(false);             // the user toggled it: stop switching it automatically
  const tapReturnTool = useRef(null);              // the tool a finger's tap left for the lasso (see fingerTap)
  const fling = useRef(0);                         // animation frame of a kinetic scroll
  const restorePage = useRef(null);                // page to scroll to once the pages are laid out
  const captureSeq = useRef(0);                    // the latest capture: an older one finishing late is dropped
  const versioned = useRef(new Set());             // pages whose state on opening is kept as a version (this visit)
  const notePopRef = useRef(null);                 // same as `notePop`, at once
  const bodyRef = useRef(null);                    // the page area (the note popover is placed in it)
  const noteCloser = useRef(null);                 // closes the note popover with what was typed (NotebookNotePopover)
  const g = useRef({ draw: null, touches: new Map(), pan: null, penDown: false, penUpAt: 0, tap: null, readTap: null });

  useEffect(() => { saveSettings(settings); }, [settings]);

  // ── Loading ──
  useEffect(() => {
    let cancelled = false;
    let doc = null;
    (async () => {
      try {
        await pendingSaves.get(notebookId); // what the last visit was still writing
        const nb = await getNotebook(uid, notebookId);
        if (!nb) throw new Error('missing');
        const pages = await Promise.all(nb.pages.map(p => loadPageContent(uid, nb.id, p.id)));
        if (nb.kind === 'pdf') {
          const bytes = await loadPdfBytes(uid, nb.id);
          if (bytes) doc = await openPdf(bytes.slice(0));
        }
        if (cancelled) { closePdf(doc); return; }
        notebookRef.current = nb;
        contentRef.current = Object.fromEntries(nb.pages.map((p, i) => [p.id, pages[i]]));
        const start = startPageId ? nb.pages.findIndex(p => p.id === startPageId) : -1;
        restorePage.current = start >= 0 ? start : Math.min(readLastPage(nb.id), nb.pages.length - 1);
        setNotebook(nb);
        setContent(contentRef.current);
        setPdf(doc);
      } catch {
        if (!cancelled) setError(t('notebooks.openFailed'));
      }
    })();
    return () => { cancelled = true; closePdf(doc); };
  }, [uid, notebookId, startPageId, t]);

  // ── Saving ──
  const flush = useCallback(async () => {
    clearTimeout(saveTimer.current);
    const ids = [...dirty.current];
    const nb = notebookRef.current;
    if (!ids.length || !nb) return;
    dirty.current.clear();
    setSaveState('saving');
    const job = (async () => {
      await Promise.all(ids.map(pid => savePageContent(uid, nb.id, pid, contentRef.current[pid] || EMPTY)));
      await saveNotebook(uid, notebookRef.current); // bumps updatedAt
      // A version now and then while a page is written on (the store keeps one per VERSION_GAP_MS at most).
      await Promise.all(ids.map(pid => addPageVersion(uid, nb.id, pid, contentRef.current[pid] || EMPTY).catch(() => {})));
    })();
    track(nb.id, job);
    try {
      await job;
      setSaveState('saved');
    } catch {
      ids.forEach(id => dirty.current.add(id)); // try again with the next change
      setSaveState('error');
    }
  }, [uid]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  /** Replaces a page's content: state, mirror, and a save shortly after. */
  function commit(pageId, next) {
    contentRef.current = { ...contentRef.current, [pageId]: next };
    setContent(contentRef.current);
    dirty.current.add(pageId);
    setSaveState('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, SAVE_DELAY);
  }

  /**
   * Remembers a change for undo; changes of the same `key` in quick
   * succession merge into one step. The first change of a page during a visit
   * keeps the page as it was as a version (page history).
   */
  function record(pageId, before, after, key) {
    if (!versioned.current.has(pageId) && notebookRef.current) {
      versioned.current.add(pageId);
      addPageVersion(uid, notebookRef.current.id, pageId, before, true).catch(() => {});
    }
    const now = performance.now();
    const last = undoStack.current[undoStack.current.length - 1];
    if (key && last?.key === key && last.pageId === pageId && now - last.at < MERGE_MS) {
      last.after = after;
      last.at = now;
    } else {
      undoStack.current.push({ pageId, before, after, key, at: now });
      if (undoStack.current.length > UNDO_MAX) undoStack.current.shift();
    }
    redoStack.current = [];
    setHistory({ undo: undoStack.current.length, redo: 0 });
  }

  function undo() {
    const a = undoStack.current.pop();
    if (!a) return;
    redoStack.current.push(a);
    commit(a.pageId, a.before);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  function redo() {
    const a = redoStack.current.pop();
    if (!a) return;
    undoStack.current.push(a);
    commit(a.pageId, a.after);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
  }

  useEffect(() => {
    function onKey(e) {
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"], [data-calculator]')) return; // typing
      if (selection && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); deleteSelection(); return; }
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
        else if (k === 'd' && selection) { e.preventDefault(); duplicateSelection(); }
        else if (k === 'v' && clip?.blob && !reading) { e.preventDefault(); pasteClipInView(); }
        return;
      }
      if (e.altKey) return;
      if (e.key === 'Escape') { if (pagesOpen) setPagesOpen(false); else { setSelection(null); setZone(null); } return; }
      const shortcut = {
        p: 'pen', h: 'highlighter', e: 'eraser', l: 'lasso', s: 'shape', t: 'text', m: 'mask', n: 'note',
      }[e.key.toLowerCase()];
      if (shortcut && !reading) chooseTool(shortcut);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Tools ──
  function chooseTool(id) {
    if (editRef.current) finishText();
    tapReturnTool.current = null;
    setTool(id);
    setZone(null);
    if (id !== 'lasso') setSelection(null);
  }

  /**
   * A finger's tap on the page (not a scroll): selects the shape or image
   * under it (anything, with the lasso), switching to the lasso for the time
   * of the selection; a tap on nothing lets the selection go and gives the
   * tool back. Returns whether the tap was used.
   */
  function fingerTap(clientX, clientY) {
    const el = [...scrollRef.current.querySelectorAll('[data-page-id]')].find(p => {
      const r = p.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    });
    const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
    if (!page) return fingerTapAt(null);
    return fingerTapAt(page, toPage({ clientX, clientY }, el, page), el.getBoundingClientRect().width / page.w);
  }

  /** fingerTap, at the point `p` of `page` (page units; null: beside the pages). With the capture tool, it pastes there. */
  function fingerTapAt(page, p, pxPerUnit) {
    if (tool === 'capture' && clip?.blob && page) { pasteClip(page, p); return true; }
    const hit = page && tool !== 'lasso' && objectUnder(page, p, pxPerUnit);
    if (hit) { activateObject(page, hit); return true; }
    const id = page && hitTest(contentRef.current[page.id] || EMPTY, p, GRAB_PX / pxPerUnit,
      tool === 'lasso' ? undefined : x => x.tool === 'shape' || x.type === 'image');
    if (id) {
      if (tool !== 'lasso') { tapReturnTool.current = tool; setTool('lasso'); }
      setActivePage(page.id);
      setSelection({ pageId: page.id, ids: [id] });
      return true;
    }
    if (tool !== 'lasso' || !selection) return false;
    setSelection(null);
    if (tapReturnTool.current) { setTool(tapReturnTool.current); tapReturnTool.current = null; }
    return true;
  }

  // ── Page objects: masks, notes, links, contents (lib/notebookObjects) ──
  /** The page object under a tap at `p` (page units) of `page`, if any. */
  function objectUnder(page, p, pxPerUnit) {
    return objectAt(page, contentRef.current[page.id] || EMPTY, notebookRef.current?.pages || [], p, OBJECT_REACH_PX / pxPerUnit);
  }

  /** A tap on a page object: a note opens, a link or a contents line goes to its page, a mask is revealed or covered again. */
  function activateObject(page, hit) {
    if (hit.kind === 'note') { openNote(page.id, hit.item.id, false); return; }
    if (hit.kind === 'mask') {
      setRevealed(prev => {
        const next = new Set(prev);
        if (next.has(hit.item.id)) next.delete(hit.item.id); else next.add(hit.item.id);
        return next;
      });
      return;
    }
    const index = notebookRef.current.pages.findIndex(p => p.id === (hit.kind === 'link' ? hit.item.target : hit.pageId));
    if (index >= 0) goToPage(index);
  }

  /** A tap in reading mode (client coordinates): uses the page object under it. */
  function readingTap(clientX, clientY) {
    const el = [...scrollRef.current.querySelectorAll('[data-page-id]')].find(p => {
      const r = p.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    });
    const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
    if (!page) return;
    const hit = objectUnder(page, toPage({ clientX, clientY }, el, page), el.getBoundingClientRect().width / page.w);
    if (hit) activateObject(page, hit);
  }

  /** Reveals (`show`) or covers every mask of the notebook. */
  function showMasks(show) {
    if (!show) { setRevealed(new Set()); return; }
    const ids = new Set();
    for (const c of Object.values(contentRef.current)) for (const it of c.items || []) if (it.type === 'mask') ids.add(it.id);
    setRevealed(ids);
  }

  const maskCount = useMemo(() => Object.values(content).reduce((n, c) => n + (c.items || []).filter(it => it.type === 'mask').length, 0), [content]);

  /** Opens a note's popover (`before`: the page before a new note was pinned, to drop it if nothing is written). */
  function openNote(pageId, id, isNew, before = null) {
    if (editRef.current) finishText();
    setSelection(null);
    notePopRef.current = { pageId, id, isNew, before };
    setNotePop(notePopRef.current);
    setActivePage(pageId);
  }

  /** Pins a new note at `at` on `page` (the note tool's kind), and opens it. */
  function pinNote(page, at) {
    const before = contentRef.current[page.id] || EMPTY;
    const note = newNote(at, settings.noteKind);
    note.x = clamp(note.x, 0, page.w - note.w);
    note.y = clamp(note.y, 0, page.h - note.h);
    commit(page.id, { ...before, items: [...before.items, note] });
    openNote(page.id, note.id, true, before);
  }

  /**
   * The note's popover closed with `values`: saved (undoably); a new note
   * left empty is dropped. Without values, the note stays as it was.
   */
  function closeNote(values) {
    const pop = notePopRef.current;
    notePopRef.current = null;
    setNotePop(null);
    setNotePos(null);
    if (!pop) return;
    const current = contentRef.current[pop.pageId] || EMPTY;
    const before = pop.before || current;
    const note = current.items.find(it => it.id === pop.id);
    if (!note) return;
    if (!values) { if (pop.isNew) commit(pop.pageId, before); return; }
    const text = values.text.trim();
    if (pop.isNew && !text) { commit(pop.pageId, before); return; }
    const next = { ...note, text, kind: values.kind };
    if (values.kind === 'question' && values.done) next.done = true; else delete next.done;
    if (!pop.isNew && next.text === note.text && next.kind === note.kind && Boolean(next.done) === Boolean(note.done)) return;
    const after = { ...current, items: current.items.map(it => (it.id === pop.id ? next : it)) };
    commit(pop.pageId, after);
    record(pop.pageId, before, after);
  }

  /** Deletes the open note (undoably; a new one simply goes). */
  function deleteNote() {
    const pop = notePopRef.current;
    notePopRef.current = null;
    setNotePop(null);
    setNotePos(null);
    if (!pop) return;
    const current = contentRef.current[pop.pageId] || EMPTY;
    if (pop.isNew) { commit(pop.pageId, pop.before || current); return; }
    const after = { ...current, items: current.items.filter(it => it.id !== pop.id) };
    commit(pop.pageId, after);
    record(pop.pageId, current, after);
  }

  /** Opens a note from the pages panel: its page comes into view first. */
  function showNote(pageId, noteId) {
    const index = notebookRef.current.pages.findIndex(p => p.id === pageId);
    if (index < 0) return;
    goToPage(index, false);
    if (window.innerWidth < 700) setPagesOpen(false);
    requestAnimationFrame(() => openNote(pageId, noteId, false));
  }

  // The note's popover sits beside its pin, and follows it while the pages scroll.
  useLayoutEffect(() => {
    if (!notePop) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const pageEl = scrollRef.current?.querySelector(`[data-page-id="${notePop.pageId}"]`);
      const box = bodyRef.current;
      const page = notebookRef.current?.pages.find(p => p.id === notePop.pageId);
      const note = (contentRef.current[notePop.pageId] || EMPTY).items.find(it => it.id === notePop.id);
      if (!pageEl || !box || !page || !note) return;
      const r = pageEl.getBoundingClientRect(), b = box.getBoundingClientRect();
      const k = r.width / page.w;
      let x = r.left - b.left + (note.x + note.w) * k + 10;
      if (x + NOTE_POPOVER_W > b.width - 8) x = r.left - b.left + note.x * k - NOTE_POPOVER_W - 10;
      x = clamp(x, 8, Math.max(8, b.width - NOTE_POPOVER_W - 8));
      const top = r.top - b.top + note.y * k;
      const above = top > b.height - 300;
      const y = above ? clamp(r.top - b.top + (note.y + note.h) * k, 8, b.height - 8) : clamp(top, 8, b.height - 60);
      setNotePos({ x, y, above });
    };
    const later = () => { if (!frame) frame = requestAnimationFrame(place); };
    later();
    const root = scrollRef.current;
    root?.addEventListener('scroll', later, { passive: true });
    window.addEventListener('resize', later);
    return () => { cancelAnimationFrame(frame); root?.removeEventListener('scroll', later); window.removeEventListener('resize', later); };
  }, [notePop, zoom, baseW]);

  /** Selects what was just put on a page, with the lasso (a tap on nothing gives the tool back). */
  function selectPlaced(pageId, ids) {
    if (tool !== 'lasso') tapReturnTool.current = tool;
    setTool('lasso');
    setActivePage(pageId);
    setSelection({ pageId, ids });
  }

  /** Puts a link to the page at `index` in the middle of the page in view (from the pages panel). */
  function linkToPage(index) {
    const nb = notebookRef.current;
    const target = nb?.pages[index];
    if (!target) return;
    if (editRef.current) finishText();
    const { page, center } = visiblePage();
    const item = newLink(center, target.id, pageLabel(nb.pages, target.id, t));
    item.x = clamp(item.x, 0, page.w - item.w);
    item.y = clamp(item.y, 0, page.h - item.h);
    const before = contentRef.current[page.id] || EMPTY;
    const after = { ...before, items: [...before.items, item] };
    commit(page.id, after);
    record(page.id, before, after);
    selectPlaced(page.id, [item.id]);
    if (window.innerWidth < 700) setPagesOpen(false);
  }

  // ── Stamps ──
  /** Puts a stamp in the middle of the page in view, selected (its pictures are copied into this notebook). */
  async function insertStamp(st) {
    const nb = notebookRef.current;
    if (!nb) return;
    if (editRef.current) finishText();
    try {
      const { page, center } = visiblePage();
      const assetIds = {};
      for (const [id, blob] of st.images || []) {
        const assetId = await saveAsset(uid, nb.id, blob);
        assetIds[id] = assetId;
        urlsRef.current[assetId] = URL.createObjectURL(blob);
      }
      if (st.images?.length) setAssetUrls({ ...urlsRef.current });
      const placed = placeStamp(st, center, page.w, page.h, assetIds);
      const before = contentRef.current[page.id] || EMPTY;
      const after = { ...before, strokes: [...before.strokes, ...placed.strokes], items: [...before.items, ...placed.items] };
      commit(page.id, after);
      record(page.id, before, after);
      selectPlaced(page.id, [...placed.strokes, ...placed.items].map(x => x.id));
    } catch {
      setSaveState('error');
    }
  }

  /** The selected content, notes and links apart (they belong to this notebook's pages): { strokes, items }. */
  function selectedContent() {
    const c = contentRef.current[selection.pageId] || EMPTY;
    const set = new Set(selection.ids);
    return {
      strokes: c.strokes.filter(s => set.has(s.id)),
      items: c.items.filter(it => set.has(it.id) && it.type !== 'note' && it.type !== 'link'),
    };
  }

  /** Saves the selection as a stamp called `name` (its pictures go with it). */
  async function saveSelectionStamp(name) {
    const nb = notebookRef.current;
    if (!selection || !nb) return;
    const part = selectedContent();
    const bounds = selectionBounds(part, [...part.strokes, ...part.items].map(x => x.id));
    if (!bounds) return;
    try {
      const images = [];
      for (const it of part.items) {
        if (it.type !== 'image') continue;
        const blob = await loadAsset(uid, nb.id, it.assetId);
        if (blob) images.push([it.assetId, blob]);
      }
      await saveStamp(uid, { ...stampFromSelection(name, part, bounds), images });
      flash(t('notebooks.stampSaved', { name }));
    } catch {
      flash(t('notebooks.stampFailed'), true);
    }
  }

  /** A flashcard from the selection: its typed text as the question. */
  function selectionFlashcard() {
    if (!selection) return;
    const part = selectedContent();
    const question = part.items.filter(it => it.type === 'text').map(it => it.text.trim()).filter(Boolean).join('\n');
    const hasDrawing = part.strokes.length > 0 || part.items.some(it => it.type === 'image' || it.type === 'mask');
    setCardDraft({ question, hasDrawing });
  }

  /** A short message at the bottom of the page area. */
  function flash(text, error = false) {
    setNotice({ text, error });
  }
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(id);
  }, [notice]);

  function toggleReading() {
    if (editRef.current) finishText();
    setSelection(null);
    setReading(v => !v);
  }

  // ── Selection (lasso) ──
  /** Applies `change(content, ids)` → { content, ids } to the selection, undoably (`key`: see record). */
  function editSelection(change, key) {
    if (!selection) return;
    const before = contentRef.current[selection.pageId] || EMPTY;
    const res = change(before, selection.ids);
    commit(selection.pageId, res.content);
    record(selection.pageId, before, res.content, key);
    setSelection(res.ids?.length ? { pageId: selection.pageId, ids: res.ids } : null);
  }

  // Locked content (see inkSelection) is neither deleted nor copied.
  function deleteSelection() {
    if (selectionInfo?.locked) return;
    editSelection((c, ids) => ({ content: remove(c, ids), ids: [] }));
  }
  function duplicateSelection() {
    if (selectionInfo?.locked) return;
    editSelection((c, ids) => duplicate(c, ids, DUPLICATE_OFFSET));
  }

  /** Changes the selected strokes / items (`fns`: see mapSelected); texts are measured again when `measure`. */
  function restyle(fns, key, measure = false) {
    editSelection((c, ids) => {
      let next = mapSelected(c, ids, fns);
      if (measure) {
        const set = new Set(ids);
        next = { ...next, items: next.items.map(it => (it.type === 'text' && set.has(it.id) ? { ...it, h: measureTextHeight(it) } : it)) };
      }
      return { content: next, ids };
    }, key);
  }

  const withField = (obj, field, value) => {
    const next = { ...obj };
    if (value) next[field] = value; else delete next[field];
    return next;
  };

  // What is selected, for the options bar.
  const selectionInfo = useMemo(() => {
    if (!selection) return null;
    const c = content[selection.pageId] || EMPTY;
    const set = new Set(selection.ids);
    const strokes = c.strokes.filter(s => set.has(s.id));
    const items = c.items.filter(it => set.has(it.id));
    if (!strokes.length && !items.length) return null;
    const texts = items.filter(it => it.type === 'text');
    const shapes = strokes.filter(s => s.tool === 'shape');
    const dashable = strokes.filter(s => s.tool !== 'highlighter');
    const dashed = dashable.find(s => Array.isArray(s.dash));
    const lines = strokes.filter(s => s.tool !== 'highlighter');
    const sized = lines[0] || strokes[0];
    return {
      count: strokes.length + items.length,
      locked: strokes.some(s => s.locked) || items.some(it => it.locked),
      strokes: strokes.length,
      color: (strokes[0] || texts[0])?.color || null,
      sizeTool: lines.length ? 'pen' : strokes.length ? 'highlighter' : null,
      size: sized?.size,
      shapes: shapes.length ? {
        shape: shapes.every(s => s.shape === shapes[0].shape) ? shapes[0].shape : null,
        fill: shapes[0].fill || null,
      } : null,
      dash: dashable.length ? { on: dashable.every(s => s.dash), pattern: dashed?.dash || settings.dashPattern } : null,
      text: texts.length ? { ...textFormatOf(texts[0]), size: texts[0].size } : null,
    };
  }, [content, selection, settings.dashPattern]);

  // A lone selected shape shows the points it can be reshaped by (and a
  // circle or an ellipse its centre) — unless it is locked.
  const selectedShape = useMemo(() => {
    if (!selection || selection.ids.length !== 1) return null;
    const s = (content[selection.pageId] || EMPTY).strokes.find(x => x.id === selection.ids[0]);
    const handles = !s?.locked && shapeHandles(s);
    return handles ? { pageId: selection.pageId, id: s.id, handles, center: shapeCenter(s) } : null;
  }, [content, selection]);

  const onSelection = {
    recolor: color => restyle({
      stroke: s => ({ ...s, color, ...(s.fill ? { fill: color } : null) }),
      item: it => (it.type === 'text' ? { ...it, color } : it),
    }, 'color'),
    size: size => restyle({
      stroke: s => ((s.tool === 'highlighter') === (selectionInfo?.sizeTool === 'highlighter') ? { ...s, size } : s),
    }, 'size'),
    shape: type => restyle({ stroke: s => (s.tool === 'shape' ? reshape(s, type) : s) }),
    fill: color => restyle({ stroke: s => (s.tool === 'shape' ? withField(s, 'fill', color) : s) }),
    dash: ({ on, pattern }) => restyle({
      stroke: s => (s.tool === 'highlighter' ? s : withField(s, 'dash', on ? [...pattern] : null)),
    }, 'dash'),
    text: patch => restyle({ item: it => (it.type === 'text' ? { ...it, ...patch } : it) }, null, true),
    textSize: size => restyle({ item: it => (it.type === 'text' ? { ...it, size } : it) }, 'textSize', true),
    lock: on => restyle({ stroke: s => withField(s, 'locked', on), item: it => withField(it, 'locked', on) }),
    saveStamp: () => setStampName(''),
    flashcard: selectionFlashcard,
    duplicate: duplicateSelection,
    remove: deleteSelection,
    clear: () => setSelection(null),
  };

  // ── Text boxes ──
  /** Opens a text box for typing: an existing one (its format becomes the text tool's), or a new one (`isNew`). */
  function beginText(pageId, item, isNew) {
    editRef.current = { pageId, item, isNew };
    setEditing(editRef.current);
    setActivePage(pageId);
    if (!isNew) {
      setSettings(s => ({ ...pickColor(s, 'pen', item.color), size: { ...s.size, text: item.size }, text: textFormatOf(item) }));
    }
  }

  // Pages are memoised: they get callbacks that keep one identity.
  const finishTextRef = useRef(null);
  useEffect(() => { finishTextRef.current = finishText; });
  const onTextDone = useCallback(() => finishTextRef.current?.(), []);

  const onTextInput = useCallback((text, h) => {
    if (editRef.current) editRef.current = { ...editRef.current, item: { ...editRef.current.item, text, h } };
  }, []);

  /** Closes the text box: saves it (undoably), or drops it when it is left empty. */
  function finishText() {
    const e = editRef.current;
    editRef.current = null;
    setEditing(null);
    if (!e) return;
    const before = contentRef.current[e.pageId] || EMPTY;
    const empty = !e.item.text.trim();
    const original = before.items.find(it => it.id === e.item.id);
    if (e.isNew && empty) return;
    const item = empty ? e.item : { ...e.item, h: measureTextHeight(e.item) };
    if (original && sameText(original, item)) return;
    const others = before.items.filter(it => it.id !== item.id);
    const items = empty ? others : e.isNew ? [...others, item] : before.items.map(it => (it.id === item.id ? item : it));
    const after = { ...before, items };
    commit(e.pageId, after);
    record(e.pageId, before, after);
  }

  /** Settings change; a text box being typed in follows the new format. */
  function changeSettings(update) {
    const next = typeof update === 'function' ? update(settings) : update;
    setSettings(next);
    const e = editRef.current;
    if (!e) return;
    const item = { ...e.item, ...newTextFormat(next) };
    if (TEXT_KEYS.some(k => item[k] !== e.item[k])) {
      editRef.current = { ...e, item };
      setEditing(editRef.current);
    }
  }

  // ── Images ──
  // Object URLs for the images on the pages, created as they are needed.
  useEffect(() => {
    const nbId = notebook?.id;
    if (!nbId) return;
    const wanted = new Set();
    for (const c of Object.values(content)) for (const it of c.items || []) if (it.type === 'image') wanted.add(it.assetId);
    for (const id of wanted) {
      if (urlsRef.current[id] !== undefined) continue;
      urlsRef.current[id] = null; // loading
      loadAsset(uid, nbId, id).then(blob => {
        if (!blob) return;
        urlsRef.current[id] = URL.createObjectURL(blob);
        setAssetUrls({ ...urlsRef.current });
      }).catch(() => { delete urlsRef.current[id]; });
    }
  }, [content, notebook, uid]);

  useEffect(() => {
    const urls = urlsRef.current; // filled in place, never replaced
    return () => { for (const url of Object.values(urls)) if (url) URL.revokeObjectURL(url); };
  }, []);

  const assetUrl = useCallback(id => assetUrls[id] || undefined, [assetUrls]);

  /** The page in the middle of the screen, and the centre of its visible part (page units). */
  function visiblePage() {
    const root = scrollRef.current;
    const v = root.getBoundingClientRect();
    const el = document.elementFromPoint(v.left + v.width / 2, v.top + v.height / 2)?.closest?.('[data-page-id]')
      || root.querySelector('[data-page-id]');
    const page = notebookRef.current.pages.find(p => p.id === el.dataset.pageId);
    const r = el.getBoundingClientRect();
    const cx = (Math.max(r.left, v.left) + Math.min(r.right, v.right)) / 2;
    const cy = (Math.max(r.top, v.top) + Math.min(r.bottom, v.bottom)) / 2;
    return { page, center: toPage({ clientX: cx, clientY: cy }, el, page) };
  }

  /** Places an image in the middle of the visible page, selected, ready to be moved or resized. */
  async function insertImage(file) {
    if (!file || !notebookRef.current) return;
    try {
      const { page, center } = visiblePage();
      const { blob, width, height } = await prepareImage(file);
      const assetId = await saveAsset(uid, notebookRef.current.id, blob);
      urlsRef.current[assetId] = URL.createObjectURL(blob);
      setAssetUrls({ ...urlsRef.current });
      const fit = Math.min(1, (page.w * 0.7) / width, (page.h * 0.6) / height);
      const w = width * fit, h = height * fit;
      const item = newImageItem(assetId, { x: center[0] - w / 2, y: center[1] - h / 2, w, h });
      const before = contentRef.current[page.id] || EMPTY;
      const after = { ...before, items: [...before.items, item] };
      commit(page.id, after);
      record(page.id, before, after);
      setTool('lasso');
      setActivePage(page.id);
      setSelection({ pageId: page.id, ids: [item.id] });
    } catch {
      setSaveState('error');
    }
  }

  // ── Zone capture ──
  /** Shows a capture (and keeps it for the other notebooks: notebookClipboard; only a finished one). */
  function showClip(next) {
    storeClip(next?.blob ? next : null);
    setClip(next);
  }

  /**
   * Turns a zone of a page (`area`, page units) into a picture, kept to be
   * pasted anywhere (pasteClip) and copied to the system clipboard for other
   * apps. Runs from the gesture that framed it.
   */
  function captureZone(page, area) {
    const nb = notebookRef.current;
    if (!nb) return;
    const seq = ++captureSeq.current;
    const picture = pictureOf(page, area);
    copyImage(picture);
    showClip({ busy: true });
    picture.then(blob => {
      if (seq !== captureSeq.current) return; // a newer capture took over
      showClip({ blob, url: URL.createObjectURL(blob), w: area[2] - area[0], h: area[3] - area[1] });
    }).catch(() => { if (seq === captureSeq.current) showClip({ failed: true }); });
  }

  /** A picture (PNG blob, promised) of a zone of a page as it looks; with its paper if the user chose so. */
  function pictureOf(page, area) {
    const nb = notebookRef.current;
    return captureArea({
      notebook: nb, page, content: contentRef.current[page.id] || EMPTY, pdf,
      loadAsset: id => loadAsset(uid, nb.id, id), area, background: settings.capturePaper, t,
    });
  }

  // ── The selection bubble (NotebookSelectionBubble) ──
  const BUBBLE_MARGIN = 8; // page units around a selection, in its picture

  /** The page and the zone the bubble acts on: the selection's box (with a margin) or the framed zone. */
  function bubbleTarget() {
    const nb = notebookRef.current;
    const pageId = zone?.pageId || selection?.pageId;
    const page = nb?.pages.find(p => p.id === pageId);
    if (!page) return null;
    if (zone) return { page, area: zone.frame };
    const b = selectionBounds(contentRef.current[page.id] || EMPTY, selection.ids);
    const area = b && captureFrame(page, [b[0] - BUBBLE_MARGIN, b[1] - BUBBLE_MARGIN], [b[2] + BUBBLE_MARGIN, b[3] + BUBBLE_MARGIN]);
    return area ? { page, area } : null;
  }

  /** The bubble's "Copy the zone": a picture to paste anywhere (the captured zone). */
  function copyFromBubble() {
    const target = bubbleTarget();
    if (target) captureZone(target.page, target.area);
  }

  /** The bubble's "Ask for help": a picture of the zone, sent to a group. */
  function helpFromBubble() {
    const target = bubbleTarget();
    const nb = notebookRef.current;
    if (!target || !nb) return;
    const picture = pictureOf(target.page, target.area);
    setShareFlow({
      kind: 'help',
      makeFile: async () => new File([await picture], fileName(`${t('notebooks.helpFile')} - ${nb.title}`, 'png'), { type: 'image/png' }),
    });
  }

  /** The frame of a capture gesture, kept inside its page: [x0, y0, x1, y1], or null when nothing is left. */
  function captureFrame(page, [ax, ay], [bx, by]) {
    const x0 = clamp(Math.min(ax, bx), 0, page.w), x1 = clamp(Math.max(ax, bx), 0, page.w);
    const y0 = clamp(Math.min(ay, by), 0, page.h), y1 = clamp(Math.max(ay, by), 0, page.h);
    return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
  }

  /**
   * Pastes the captured zone on `page` as an image, at its original size
   * (smaller if the page is), centred on `at` and kept inside the page; it is
   * then selected with the lasso, to be moved or resized, and a tap on nothing
   * gives the tool back.
   */
  async function pasteClip(page, at) {
    const nb = notebookRef.current;
    const c = clip;
    if (!c?.blob || !nb) return;
    if (editRef.current) finishText();
    const from = tool;
    try {
      const assetId = await clipAsset(nb.id, blob => saveAsset(uid, nb.id, blob));
      if (urlsRef.current[assetId] === undefined) {
        urlsRef.current[assetId] = URL.createObjectURL(c.blob);
        setAssetUrls({ ...urlsRef.current });
      }
      const fit = Math.min(1, page.w / c.w, page.h / c.h);
      const w = c.w * fit, h = c.h * fit;
      const item = newImageItem(assetId, {
        x: clamp(at[0] - w / 2, 0, page.w - w), y: clamp(at[1] - h / 2, 0, page.h - h), w, h,
      });
      const before = contentRef.current[page.id] || EMPTY;
      const after = { ...before, items: [...before.items, item] };
      commit(page.id, after);
      record(page.id, before, after);
      if (from !== 'lasso') tapReturnTool.current = from;
      setTool('lasso');
      setActivePage(page.id);
      setSelection({ pageId: page.id, ids: [item.id] });
    } catch {
      setSaveState('error');
    }
  }

  /** Pastes the captured zone in the middle of the visible page (the Paste button, Ctrl/⌘ V). */
  function pasteClipInView() {
    if (!notebookRef.current) return;
    const { page, center } = visiblePage();
    pasteClip(page, center);
  }

  // A failed capture says so for a moment.
  useEffect(() => {
    if (!clip?.failed) return;
    const id = setTimeout(() => setClip(null), 3500);
    return () => clearTimeout(id);
  }, [clip]);

  /** Puts a text (a calculator's result) in the middle of the visible page, selected, ready to be moved. */
  function insertText(text) {
    if (!notebookRef.current || !text) return;
    if (editRef.current) finishText();
    const { page, center } = visiblePage();
    const blank = newTextItem(0, 0, newTextFormat(settings));
    const h = measureTextHeight({ ...blank, text });
    const item = { ...blank, text, x: center[0] - blank.w / 2, y: center[1] - h / 2, h };
    const before = contentRef.current[page.id] || EMPTY;
    const after = { ...before, items: [...before.items, item] };
    commit(page.id, after);
    record(page.id, before, after);
    setTool('lasso');
    setActivePage(page.id);
    setSelection({ pageId: page.id, ids: [item.id] });
  }

  /**
   * Types a symbol (the text tool's mathematical symbols) where the caret of
   * the text box being typed in is; with no box open, opens a new one in the
   * middle of the visible page, starting with the symbol.
   */
  function insertSymbol(symbol) {
    const area = editRef.current && scrollRef.current?.querySelector('textarea');
    if (area) {
      area.focus({ preventScroll: true });
      // insertText keeps the box's own undo; where it is missing, splice the text in.
      if (!document.execCommand?.('insertText', false, symbol)) {
        area.setRangeText(symbol, area.selectionStart, area.selectionEnd, 'end');
        area.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    if (!notebookRef.current) return;
    const { page, center } = visiblePage();
    const blank = newTextItem(0, 0, newTextFormat(settings));
    beginText(page.id, { ...blank, text: symbol, x: center[0] - blank.w / 2, y: center[1] }, true);
  }

  // ── Drawing instruments ──
  /** Puts an instrument in the middle of the visible page; choosing the one in use puts it away. */
  function placeInstrument(type) {
    if (!notebookRef.current) return;
    if (instrument?.type === type) { setInstrument(null); return; }
    const { page, center } = visiblePage();
    setInstrument(newInstrument(type, page.id, center));
    setActivePage(page.id);
  }

  /** The instrument after a gesture that started on it (move, turn, open the compass, twist). */
  function instrumentAt(d, p) {
    const i0 = d.inst0;
    if (d.mode === 'move') return { ...i0, x: i0.x + p[0] - d.start[0], y: i0.y + p[1] - d.start[1] };
    if (d.mode === 'pencil') return openCompass(i0, p);
    return turnByKnob(i0, p); // the knob follows the pointer
  }

  /** Two fingers on an instrument: it follows their middle and turns with them. */
  function twistInstrument(d) {
    const [a, b] = [...d.fingers.values()];
    const [a0, b0] = [d.fingers0.get(d.ids[0]), d.fingers0.get(d.ids[1])];
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(b0[1] - a0[1], b0[0] - a0[0]);
    const dx = (a[0] + b[0] - a0[0] - b0[0]) / 2, dy = (a[1] + b[1] - a0[1] - b0[1]) / 2;
    const i0 = d.inst0;
    return turnTo({ ...i0, x: i0.x + dx, y: i0.y + dy }, i0.angle + (turn * 180) / Math.PI);
  }

  /** Shows the measure of a stroke following an instrument next to the pen (or hides it). */
  function showReadout(pageId, text, at) {
    const el = liveRefs.current.get(pageId)?.readout;
    if (!el) return;
    if (!text) { el.setAttribute('visibility', 'hidden'); return; }
    el.textContent = text;
    el.setAttribute('x', at[0] + 14);
    el.setAttribute('y', at[1] - 14);
    el.setAttribute('visibility', 'visible');
  }

  /** The stroke of a pen following an instrument's edge, once the pen is at `p`. */
  function followEdge(d, p, pressure) {
    const snap = d.snap;
    const { edge } = snap;
    let pts;
    let readout;
    if (edge.kind === 'line') {
      const q = snapTo(edge, p);
      pts = [snap.start, q];
      readout = formatCm(Math.hypot(q[0] - snap.start[0], q[1] - snap.start[1]), lang);
    } else if (edge.kind === 'ray') {
      const q = snapTo(edge, p);
      pts = [toWorld(edge.inst, [0, 0]), q];
      readout = `${Math.round(angleAround(edge.inst, q))}°`;
    } else {
      // Arcs: follow the angle continuously, so circling round adds up (and backing off takes back).
      const a = circleAngle(edge.inst, p);
      let delta = a - snap.lastAngle;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      snap.lastAngle = a;
      snap.swept += delta;
      pts = arcPoints(edge, snap.angle0, snap.angle0 + snap.swept);
      readout = `${Math.round(Math.abs((snap.swept * 180) / Math.PI))}°`;
    }
    d.stroke.points = pts.map(([x, y]) => [x, y, pressure]);
    showReadout(d.page.id, readout, pts[pts.length - 1]);
  }

  // ── Pages ──
  /** Scrolls to a page (by index). */
  const goToPage = useCallback((index, smooth = true) => {
    const root = scrollRef.current;
    const page = notebookRef.current?.pages[index];
    const el = page && root?.querySelector(`[data-page-id="${page.id}"]`);
    if (el) root.scrollTo({ top: el.offsetTop - PAGE_PAD / 2, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  // Once React has laid out pages just added.
  const goToPageSoon = index => requestAnimationFrame(() => requestAnimationFrame(() => goToPage(index)));

  /** Replaces the notebook's list of pages, and saves it. */
  function setPages(pages) {
    const next = { ...notebookRef.current, pages };
    notebookRef.current = next;
    setNotebook(next);
    track(next.id, saveNotebook(uid, next).catch(() => setSaveState('error')));
  }

  /**
   * A new page: a paper ('blank', 'lined', 'grid', 'dots'), a 'cover' page, a
   * contents page ('toc') or a template ('tpl:<id>', lib/notebookTemplates).
   * Returns { page, content } (content: what a template starts with).
   */
  function makePage(kind) {
    const page = { id: newId(), w: PAGE_W, h: A4_H };
    if (kind === 'cover') {
      const nb = notebookRef.current;
      page.cover = { color: nb.color || COVER_COLORS[0], ...(nb.coverMotif ? { motif: nb.coverMotif } : null) };
      return { page, content: null };
    }
    if (kind === 'toc') return { page: { ...page, paper: 'blank', toc: true }, content: null };
    if (kind.startsWith('tpl:')) {
      const tpl = buildTemplate(kind.slice(4), t);
      return { page: { ...page, paper: tpl.paper }, content: tpl.content };
    }
    return { page: { ...page, paper: kind }, content: null };
  }

  /** Inserts a page after the one at `after` (-1: before the first). */
  function insertPage(after, kind) {
    const nb = notebookRef.current;
    if (!nb) return;
    const { page, content: initial } = makePage(kind);
    contentRef.current = { ...contentRef.current, [page.id]: EMPTY };
    setContent(contentRef.current);
    const pages = [...nb.pages];
    pages.splice(after + 1, 0, page);
    setPages(pages);
    if (initial) commit(page.id, initial);
    goToPageSoon(after + 1);
  }

  /** Changes the page at `index` (`change` gets a copy, returns the new page) and saves the list. */
  function updatePage(index, change) {
    const nb = notebookRef.current;
    const page = nb?.pages[index];
    if (!page) return;
    const next = change({ ...page });
    setPages(nb.pages.map((p, i) => (i === index ? next : p)));
  }
  const renamePage = (index, title) => updatePage(index, p => { if (title) p.title = title; else delete p.title; return p; });
  const toggleReview = index => updatePage(index, p => { if (p.review) delete p.review; else p.review = startReview(); return p; });
  const reviewDone = index => updatePage(index, p => ({ ...p, review: reviewedNow(p.review) }));

  // ── Page history ──
  const loadVersions = useCallback(pageId => listPageVersions(uid, notebookRef.current.id, pageId), [uid]);

  /** Brings back a version of a page (undoable; the page as it is now is kept as a version first). */
  function restoreVersion(pageId, version) {
    const nb = notebookRef.current;
    if (!nb) return;
    if (editRef.current) finishText();
    const before = contentRef.current[pageId] || EMPTY;
    addPageVersion(uid, nb.id, pageId, before, true).catch(() => {});
    const after = { ...before, strokes: version.strokes, items: version.items };
    if (selection?.pageId === pageId) setSelection(null);
    commit(pageId, after);
    record(pageId, before, after);
    flash(t('notebooks.versionRestored'));
  }

  // ── The linked chapter ──
  const linkedSubject = notebook ? subjectOf(subjects, notebook) : null;
  const linkedChapter = linkedSubject && notebook.chapterIdx != null ? notebook.chapterIdx : null;
  const confidence = confDraft ?? (linkedChapter != null ? chapterConfidence(linkedSubject, linkedChapter) : 0);

  function rateChapter(value) {
    if (!linkedSubject || linkedChapter == null) return;
    setConfDraft(value);
    setChapterConfidence(uid, linkedSubject.id, linkedChapter, value)
      .then(() => flash(t('notebooks.confidenceSaved')))
      .catch(() => { setConfDraft(null); flash(t('notebooks.confidenceFailed'), true); });
  }

  // ── Sending to a group, publishing (NotebookShareFlow) ──
  const canShare = isDocsAvailable();
  const fromStore = id => loadAsset(uid, notebookRef.current.id, id);

  function sharePage() {
    const nb = notebookRef.current;
    const index = Math.min(current, nb.pages.length - 1);
    const page = nb.pages[index];
    setShareFlow({
      kind: 'page',
      makeFile: async () => {
        if (editRef.current) finishText();
        await flush();
        const blob = await exportPng({ notebook: nb, page, content: contentRef.current[page.id] || EMPTY, pdf, loadAsset: fromStore, t });
        return new File([blob], fileName(`${nb.title} - ${index + 1}`, 'png'), { type: 'image/png' });
      },
    });
  }

  function publishNotebook() {
    const nb = notebookRef.current;
    setShareFlow({
      kind: 'publish',
      makeFile: async () => {
        if (editRef.current) finishText();
        await flush();
        const blob = await exportPdf({ notebook: notebookRef.current, contents: contentRef.current, pdf, loadAsset: fromStore, t });
        return new File([blob], fileName(nb.title, 'pdf'), { type: 'application/pdf' });
      },
    });
  }

  /** "Ask for help": the captured zone, sent to a group. */
  function askHelp() {
    const c = clip;
    const nb = notebookRef.current;
    if (!c?.blob || !nb) return;
    setShareFlow({
      kind: 'help',
      makeFile: async () => new File([c.blob], fileName(`${t('notebooks.helpFile')} - ${nb.title}`, 'png'), { type: 'image/png' }),
    });
  }

  function addPage() {
    const nb = notebookRef.current;
    if (nb) insertPage(nb.pages.length - 1, nb.kind === 'pdf' ? 'blank' : nb.paper);
  }

  function duplicatePage(index) {
    const nb = notebookRef.current;
    const source = nb.pages[index];
    const page = { ...source, id: newId() };
    const pages = [...nb.pages];
    pages.splice(index + 1, 0, page);
    setPages(pages);
    commit(page.id, copyContent(contentRef.current[source.id] || EMPTY));
    goToPageSoon(index + 1);
  }

  function deletePage(index) {
    const nb = notebookRef.current;
    if (nb.pages.length <= 1) return;
    const page = nb.pages[index];
    if (!window.confirm(t('notebooks.deletePageConfirm', { page: index + 1 }))) return;
    if (selection?.pageId === page.id) setSelection(null);
    if (instrument?.pageId === page.id) setInstrument(null);
    if (editRef.current?.pageId === page.id) { editRef.current = null; setEditing(null); }
    // Its history goes with it.
    undoStack.current = undoStack.current.filter(a => a.pageId !== page.id);
    redoStack.current = redoStack.current.filter(a => a.pageId !== page.id);
    setHistory({ undo: undoStack.current.length, redo: redoStack.current.length });
    dirty.current.delete(page.id);
    const rest = { ...contentRef.current };
    delete rest[page.id];
    contentRef.current = rest;
    setContent(rest);
    setPages(nb.pages.filter(p => p.id !== page.id));
    track(nb.id, deletePageContent(uid, nb.id, page.id).catch(() => {}));
  }

  function movePage(index, delta) {
    const nb = notebookRef.current;
    const j = index + delta;
    if (j < 0 || j >= nb.pages.length) return;
    const pages = [...nb.pages];
    [pages[index], pages[j]] = [pages[j], pages[index]];
    setPages(pages);
    goToPageSoon(j);
  }

  // The page in the middle of the screen (counter, pages panel, PNG export, reopening).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !notebook) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const mid = root.getBoundingClientRect().top + root.clientHeight / 2;
      const els = root.querySelectorAll('[data-page-id]');
      let i = 0;
      while (i < els.length - 1 && els[i].getBoundingClientRect().bottom < mid) i++;
      setCurrent(i);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    root.addEventListener('scroll', onScroll, { passive: true });
    frame = requestAnimationFrame(measure);
    return () => { root.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [notebook]);

  useEffect(() => {
    if (notebook && restorePage.current === null) writeLastPage(notebook.id, current);
  }, [notebook, current]);

  // ── Layout: page width and zoom ──
  // The observer reports the size once when it starts, then on every change;
  // the first time, the notebook scrolls to the page it was left on. When the
  // bars above change height (another tool's options), the pages stay still
  // on screen instead of jumping.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let lastTop = el.getBoundingClientRect().top;
    const ro = new ResizeObserver(() => {
      const top = el.getBoundingClientRect().top;
      if (top !== lastTop) el.scrollTop += top - lastTop;
      lastTop = top;
      setBaseW(Math.min(MAX_BASE_W, Math.max(240, el.clientWidth - 2 * PAGE_PAD)));
      const index = restorePage.current;
      if (index === null) return;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (index > 0) goToPage(index, false);
        restorePage.current = null;
      }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [notebook, goToPage]);

  // Keep the point under the fingers (or the cursor) still while zooming.
  useLayoutEffect(() => {
    const p = pendingScroll.current;
    if (!p || !scrollRef.current) return;
    pendingScroll.current = null;
    scrollRef.current.scrollLeft = p.left;
    scrollRef.current.scrollTop = p.top;
  }, [zoom]);

  // PDF bitmaps are redrawn for the new zoom once it rests.
  useEffect(() => {
    const id = setTimeout(() => setResZoom(zoom), 220);
    return () => clearTimeout(id);
  }, [zoom]);

  /** Zooms to `next`, keeping the point `anchor` (client coordinates) still. */
  const zoomTo = useCallback((next, anchor) => {
    const el = scrollRef.current;
    const z = clamp(next, MIN_ZOOM, MAX_ZOOM);
    if (!el || z === zoomRef.current) return;
    const r = el.getBoundingClientRect();
    const at = anchor || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const ratio = z / zoomRef.current;
    pendingScroll.current = {
      left: (el.scrollLeft + at.x - r.left) * ratio - (at.x - r.left),
      top: (el.scrollTop + at.y - r.top) * ratio - (at.y - r.top),
    };
    zoomRef.current = z;
    setZoom(z);
  }, []);

  // Ctrl/⌘ + wheel (and trackpad pinches, which arrive as such) zooms.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onWheel(e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomTo(zoomRef.current * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [notebook, zoomTo]);

  // ── Export ──
  async function runExport(kind) {
    const nb = notebookRef.current;
    if (!nb || exporting?.busy) return;
    if (kind === 'share') { sharePage(); return; }
    if (kind === 'publish') { publishNotebook(); return; }
    if (editRef.current) finishText();
    await flush();
    setExporting({ busy: true, done: 0, total: kind === 'pdf' ? nb.pages.length : 1 });
    try {
      let blob;
      let name;
      if (kind === 'pdf') {
        blob = await exportPdf({
          notebook: nb, contents: contentRef.current, pdf, loadAsset: fromStore, t,
          onProgress: (done, total) => setExporting({ busy: true, done, total }),
        });
        name = fileName(nb.title, 'pdf');
      } else if (kind === 'png') {
        const index = Math.min(current, nb.pages.length - 1);
        const page = nb.pages[index];
        blob = await exportPng({ notebook: nb, page, content: contentRef.current[page.id] || EMPTY, pdf, loadAsset: fromStore, t });
        name = fileName(`${nb.title} - ${index + 1}`, 'png');
      } else {
        blob = await makeBackup(uid, nb.id);
        name = fileName(nb.title, 'blokly');
      }
      // The share sheet needs a fresh tap: offer a button for it.
      if (prefersShare(blob, name)) setExporting({ ready: { blob, name } });
      else { downloadFile(blob, name); setExporting({ done: true }); }
    } catch {
      setExporting({ failed: true });
    }
  }

  useEffect(() => {
    if (!exporting?.done && !exporting?.failed) return;
    const id = setTimeout(() => setExporting(null), 3500);
    return () => clearTimeout(id);
  }, [exporting]);

  // ── The stroke in progress ──
  const onLive = useCallback((pageId, els) => {
    if (els) liveRefs.current.set(pageId, els);
    else liveRefs.current.delete(pageId);
  }, []);

  function renderLive() {
    raf.current = 0;
    const d = g.current.draw;
    if (!d) return;
    const live = liveRefs.current.get(d.page.id);
    if (!live) { requestLive(); return; } // the live paths are mounting: next frame
    if (d.kind === 'ink' || d.kind === 'recognized') {
      const pts = d.kind === 'ink' && d.predicted?.length ? d.stroke.points.concat(d.predicted) : d.stroke.points;
      paintLive(d.stroke.tool === 'highlighter' ? live.hl : live.ink, { ...d.stroke, points: pts });
    } else if (d.kind === 'shape') {
      paintLive(live.ink, { ...d.stroke, points: shapePoints(d.stroke.shape, d.start, d.end, d.stroke.size) });
    } else if (d.kind === 'lasso' || d.kind === 'capture' || d.kind === 'mask') {
      const loop = d.rect || d.kind !== 'lasso' ? rectLoop(d.start, d.end) : d.pts;
      live.lasso?.setAttribute('d', `M${loop.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L')} Z`);
    } else if (d.kind === 'transform') {
      for (const el of live.selection.svg) el.setAttribute('transform', svgMatrix(d.m));
      for (const el of live.selection.html) el.style.transform = cssMatrix(d.m, d.pxPerUnit);
    } else if (d.kind === 'erase' && live.eraser) {
      live.eraser.setAttribute('cx', d.last[0]);
      live.eraser.setAttribute('cy', d.last[1]);
      live.eraser.setAttribute('r', d.radius);
      live.eraser.setAttribute('visibility', 'visible');
    }
  }
  function requestLive() { if (!raf.current) raf.current = requestAnimationFrame(renderLive); }
  function clearLive(pageId) {
    const live = liveRefs.current.get(pageId);
    live?.hl?.setAttribute('d', '');
    live?.ink?.setAttribute('d', '');
    live?.lasso?.setAttribute('d', '');
    live?.eraser?.setAttribute('visibility', 'hidden');
    live?.selection?.svg.forEach(el => el.removeAttribute('transform'));
    live?.selection?.html.forEach(el => { el.style.transform = ''; });
  }

  /** Page coordinates of a pointer event over a page element. */
  function toPage(e, el, page) {
    const r = el.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * page.w, ((e.clientY - r.top) / r.height) * page.h];
  }

  /** Erases along the eraser's path since its last position. */
  function eraseTo(x, y) {
    const d = g.current.draw;
    const page = contentRef.current[d.page.id] || EMPTY;
    const next = eraseAlong(page.strokes, d.last, [x, y], d.radius, d.precise);
    d.last = [x, y];
    if (next !== page.strokes) commit(d.page.id, { ...page, strokes: next });
  }

  /** Restarts the hold timer whenever the pen moves: held still long enough, the stroke becomes a shape. */
  function watchHold(d, x, y) {
    if (!settings.holdToShape || d.snap) return;
    let still = HOLD_STILL_PX;
    if (d.pointerType === 'pen') {
      // Where the stylus rests on average, its tremor smoothed out.
      const now = performance.now();
      const c = d.calm;
      const k = c ? 1 - Math.exp(-(now - c.t) / PEN_CALM_MS) : 1;
      d.calm = c ? { t: now, x: c.x + (x - c.x) * k, y: c.y + (y - c.y) * k } : { t: now, x, y };
      x = d.calm.x;
      y = d.calm.y;
      still = HOLD_STILL_PEN_PX;
    }
    if (d.holdAt && Math.hypot(x - d.holdAt[0], y - d.holdAt[1]) * d.pxPerUnit <= still) return;
    d.holdAt = [x, y];
    clearTimeout(holdTimer.current);
    holdTimer.current = setTimeout(() => holdShape(d), HOLD_MS);
  }

  /**
   * The points of a stroke as drawn, without what a stylus recorded while it
   * rested at the end: the tremor and drift of the hand around `rest`, which
   * would make a straight line look crooked. A finger or a mouse records
   * nothing while still.
   */
  function drawnPart(d, rest) {
    const pts = d.stroke.points;
    if (d.pointerType !== 'pen') return pts;
    const reach = (HOLD_STILL_PEN_PX * 2) / d.pxPerUnit;
    let end = pts.length - 1;
    while (end > 0 && Math.hypot(pts[end][0] - rest[0], pts[end][1] - rest[1]) <= reach) end--;
    return end >= 3 ? pts.slice(0, end + 1) : pts;
  }

  /** The pen was held still: the stroke becomes the perfect shape it resembles (a highlighter only straightens). */
  function holdShape(d) {
    if (g.current.draw !== d || d.kind !== 'ink') return;
    const last = d.stroke.points[d.stroke.points.length - 1];
    // Where the pen rests: its averaged position, settled on its last point
    // for as long as nothing moved since (see watchHold).
    const c = d.calm;
    const k = c ? 1 - Math.exp(-(performance.now() - c.t) / PEN_CALM_MS) : 1;
    const rest = c ? [c.x + (last[0] - c.x) * k, c.y + (last[1] - c.y) * k] : [last[0], last[1]];
    const found = recognizeShape(drawnPart(d, rest));
    const highlighter = d.stroke.tool === 'highlighter';
    if (!found || (highlighter && found.shape !== 'line')) return;
    const pressure = last[2] ?? 0.5;
    // A line ends where the pen rests (it then follows the pen until it lifts).
    const pts = found.shape === 'line'
      ? [found.points[0], snapLine(found.points[0], d.pointerType === 'pen' ? rest : found.points[1])]
      : found.points;
    d.stroke = highlighter
      ? { ...d.stroke, points: pts.map(([x, y]) => [x, y, pressure]) }
      : { id: d.stroke.id, tool: 'shape', shape: found.shape, color: d.stroke.color, size: d.stroke.size, pen: false,
          points: pts.map(([x, y]) => [x, y]), ...(d.stroke.dash ? { dash: d.stroke.dash } : null) };
    d.kind = 'recognized';
    d.shape = found.shape;
    d.predicted = null;
    // A circle or an ellipse keeps following the pen: its size follows the
    // pen's distance from the centre until the pen lifts.
    const center = !highlighter && shapeCenter(d.stroke);
    const pen = d.holdAt; // where the pen was held still
    const r0 = center && pen ? Math.hypot(pen[0] - center[0], pen[1] - center[1]) : 0;
    d.resize = r0 > 1 ? { center, r0, base: d.stroke.points } : null;
    requestLive();
  }

  /**
   * With the lasso: grab a handle or the selection box of this page, or start
   * a new loop (free or rectangle). Returns the gesture to begin.
   */
  function lassoGesture(base, page, x, y) {
    const grab = grabSelection(base, page, x, y);
    if (grab) return grab;
    setSelection(null);
    return { ...base, kind: 'lasso', pts: [[x, y]], start: [x, y], end: [x, y], rect: settings.selectRect, far: 0 };
  }

  /**
   * The gesture of a press on the selection of this page: a point of a lone
   * shape (reshape), the rotation or the scale handle, or the box (move).
   * Null when the press misses it, or when the selection is locked.
   */
  function grabSelection(base, page, x, y) {
    if (selectionInfo?.locked) return null;
    const pageContent = contentRef.current[page.id] || EMPTY;
    const bounds = selection?.pageId === page.id ? selectionBounds(pageContent, selection.ids) : null;
    if (bounds) {
      const unitsPerPx = 1 / base.pxPerUnit;
      const reach = GRAB_PX * unitsPerPx;
      const vertices = selectedShape?.pageId === page.id ? selectedShape.handles : null;
      const h = handlePositions(bounds, unitsPerPx, vertices ? SCALE_OUTSET_PX : 0);
      if (vertices) {
        // A point of the shape: drag it to reshape the shape (the nearest one wins).
        let index = -1, best = reach;
        vertices.forEach(([vx, vy], i) => {
          const dist = Math.hypot(x - vx, y - vy);
          if (dist <= best) { index = i; best = dist; }
        });
        if (index >= 0) return { ...base, kind: 'vertex', index, strokeId: selectedShape.id, before: pageContent, after: null };
      }
      const near = ([hx, hy]) => Math.hypot(x - hx, y - hy) <= reach;
      const center = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
      const t = {
        ...base, kind: 'transform', start: [x, y], center, anchor: [bounds[0], bounds[1]], m: [1, 0, 0, 1, 0, 0], far: 0,
      };
      if (near(h.rotate)) return { ...t, mode: 'rotate' };
      if (near(h.scale)) return { ...t, mode: 'scale' };
      if (x >= bounds[0] - reach && x <= bounds[2] + reach && y >= bounds[1] - reach && y <= bounds[3] + reach) return { ...t, mode: 'move' };
    }
    return null;
  }

  /** The matrix of a selection gesture once the pointer is at (x, y). */
  function transformAt(d, x, y) {
    const [sx, sy] = d.start;
    if (d.mode === 'move') return translate(x - sx, y - sy);
    if (d.mode === 'rotate') {
      const [cx, cy] = d.center;
      return rotateAbout(Math.atan2(y - cy, x - cx) - Math.atan2(sy - cy, sx - cx), d.center);
    }
    // Uniform scale from the opposite corner, along the drag.
    const [ax, ay] = d.anchor;
    const vx = sx - ax, vy = sy - ay;
    const s = ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1);
    return scaleAbout(Math.max(0.05, s), d.anchor);
  }

  /** Starts a gesture on a page with the current tool, or with `override` (the eraser end of a stylus). */
  function startDraw(e, el, page, override) {
    const [x, y] = toPage(e, el, page);
    const pxPerUnit = el.getBoundingClientRect().width / page.w;
    const base = { id: e.pointerId, pointerType: e.pointerType, el, page, pxPerUnit };
    const use = override || tool;
    setZone(null); // a framed zone lasts until the next gesture
    if (use === 'lasso') {
      g.current.draw = lassoGesture(base, page, x, y);
    } else if (use === 'capture' || use === 'mask') {
      // Resolved when the pointer lifts (see finishDraw): a frame captures (or
      // hides under a mask), a tap pastes (or reveals the mask under it).
      g.current.draw = { ...base, kind: use, start: [x, y], end: [x, y] };
    } else if (use === 'note') {
      // Resolved when the pointer lifts: a tap opens the note under it, or pins a new one.
      g.current.draw = { ...base, kind: 'note', start: [x, y] };
    } else if (use === 'text') {
      // Resolved when the pointer lifts (see finishDraw): a tap opens a text box.
      g.current.draw = { ...base, kind: 'text', start: [x, y], client: [e.clientX, e.clientY], moved: false };
    } else if (use === 'shape') {
      const stroke = { id: newId(), tool: 'shape', shape: settings.shapeType, color: settings.color.pen, size: settings.size.pen, pen: false };
      if (settings.shapeFill) stroke.fill = settings.color.pen;
      if (settings.shapeDash) stroke.dash = [...settings.dashPattern];
      g.current.draw = { ...base, kind: 'shape', start: [x, y], end: [x, y], stroke };
    } else if (use === 'eraser') {
      g.current.draw = {
        ...base, kind: 'erase', before: contentRef.current[page.id] || EMPTY, last: [x, y],
        radius: settings.size.eraser, precise: settings.eraserPrecise,
      };
      eraseTo(x, y);
    } else {
      const stroke = {
        id: newId(), tool: use, color: settings.color[use], size: settings.size[use],
        pen: e.pointerType === 'pen', points: [[x, y, pressureOf(e)]],
      };
      if (use === 'pen') {
        stroke.style = settings.penStyle;
        if (settings.penDash) stroke.dash = [...settings.dashPattern];
      }
      const d = { ...base, kind: 'ink', stroke, predicted: null };
      g.current.draw = d;
      // Starting against an instrument's edge: the line follows it.
      if (instrument?.pageId === page.id) {
        const edge = pickEdge(instrument, [x, y], EDGE_PX / pxPerUnit);
        if (edge) {
          const start = snapTo(edge, [x, y]);
          const angle0 = edge.kind === 'circle' ? circleAngle(instrument, [x, y]) : 0;
          d.snap = { edge, start, angle0, lastAngle: angle0, swept: 0 };
          followEdge(d, [x, y], pressureOf(e));
        }
      }
      watchHold(d, x, y);
    }
    setActivePage(page.id);
    requestLive();
  }

  function finishDraw(cancelled = false) {
    const d = g.current.draw;
    g.current.draw = null;
    clearTimeout(holdTimer.current);
    if (!d) return;
    const pid = d.page.id;
    const before = contentRef.current[pid] || EMPTY;
    const change = after => {
      commit(pid, after);
      record(pid, before, after);
    };
    const add = stroke => change({ ...before, strokes: [...before.strokes, stroke] });
    const tapped = (d.far ?? 0) * d.pxPerUnit < TAP_PX;
    const hitAt = p => hitTest(before, p, HIT_PX / d.pxPerUnit);

    if (d.kind === 'ink') {
      const pts = d.stroke.points;
      const dot = pts.every(p => Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) * d.pxPerUnit < TAP_PX);
      const hit = !cancelled && dot && !d.snap ? objectUnder(d.page, pts[0], d.pxPerUnit) : null;
      if (cancelled) { /* nothing */ } else if (hit) {
        // A tap on a note, a link or a mask uses it: no dot.
        activateObject(d.page, hit);
      } else if (d.pointerType === 'touch' && !d.snap && dot && fingerTapAt(d.page, pts[0], d.pxPerUnit)) {
        // A finger's tap on a shape or an image selected it (see fingerTap): no dot.
      } else {
        // Scribbling over strokes erases them (a scribble over nothing is ink).
        const crossed = d.stroke.tool === 'pen' && !d.snap && settings.scribbleErase && isScribble(d.stroke.points)
          ? scribbledOver(before.strokes, d.stroke) : [];
        if (crossed.length) change(remove(before, crossed));
        else add(d.stroke);
      }
    } else if (d.kind === 'recognized') {
      if (!cancelled) add(d.stroke);
    } else if (d.kind === 'shape') {
      if (cancelled) { /* nothing */ } else if (Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) > 3) {
        add({ ...d.stroke, points: shapePoints(d.stroke.shape, d.start, d.end, d.stroke.size) });
      } else {
        // A tap with the shape tool uses a page object, or selects what is under it (to change its properties).
        const hit = objectUnder(d.page, d.start, d.pxPerUnit);
        const id = !hit && hitAt(d.start);
        if (hit) activateObject(d.page, hit);
        else if (id) { setTool('lasso'); setSelection({ pageId: pid, ids: [id] }); }
      }
    } else if (d.kind === 'lasso') {
      if (cancelled) setSelection(null);
      else if (tapped && d.pointerType === 'touch') {
        // A finger's tap: as with the pen, and a tap on nothing gives back the tool it came from.
        fingerTapAt(d.page, d.start, d.pxPerUnit);
      } else if (tapped) {
        // A tap selects the one thing under it; a tap on nothing gives back the
        // tool the lasso took over from, if it did (a finger's tap, a paste).
        const id = hitAt(d.start);
        setSelection(id ? { pageId: pid, ids: [id] } : null);
        if (!id && tapReturnTool.current) { setTool(tapReturnTool.current); tapReturnTool.current = null; }
      } else {
        const loop = d.rect ? rectLoop(d.start, d.end) : d.pts;
        const ids = lassoSelect(before, loop);
        setSelection(ids.length ? { pageId: pid, ids } : null);
        // A frame around nothing (a printed exercise, say) is still a zone the bubble can copy or send for help.
        const xs = loop.map(p => p[0]), ys = loop.map(p => p[1]);
        const frame = !ids.length && captureFrame(d.page, [Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]);
        if (frame && Math.min(frame[2] - frame[0], frame[3] - frame[1]) * d.pxPerUnit >= CAPTURE_MIN_PX) setZone({ pageId: pid, frame });
      }
    } else if (d.kind === 'capture') {
      const frame = captureFrame(d.page, d.start, d.end);
      const side = frame ? Math.min(frame[2] - frame[0], frame[3] - frame[1]) * d.pxPerUnit : 0;
      const tap = Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) * d.pxPerUnit < TAP_PX;
      if (cancelled) { /* nothing */ } else if (side >= CAPTURE_MIN_PX) captureZone(d.page, frame);
      else if (tap && clip?.blob) pasteClip(d.page, d.start);
      else if (tap) {
        const hit = objectUnder(d.page, d.start, d.pxPerUnit);
        if (hit) activateObject(d.page, hit);
      }
    } else if (d.kind === 'mask') {
      const frame = captureFrame(d.page, d.start, d.end);
      const side = frame ? Math.min(frame[2] - frame[0], frame[3] - frame[1]) * d.pxPerUnit : 0;
      const tap = Math.hypot(d.end[0] - d.start[0], d.end[1] - d.start[1]) * d.pxPerUnit < TAP_PX;
      if (cancelled) { /* nothing */ } else if (side >= CAPTURE_MIN_PX) {
        change({ ...before, items: [...before.items, newMask(frame, settings.maskColor)] });
      } else if (tap) {
        const hit = objectUnder(d.page, d.start, d.pxPerUnit);
        if (hit) activateObject(d.page, hit);
      }
    } else if (d.kind === 'note') {
      if (!cancelled) {
        const hit = objectUnder(d.page, d.start, d.pxPerUnit);
        if (hit?.kind === 'note') openNote(pid, hit.item.id, false);
        else pinNote(d.page, d.start);
      }
    } else if (d.kind === 'text') {
      const used = !cancelled && !d.moved && objectUnder(d.page, d.start, d.pxPerUnit);
      if (used) activateObject(d.page, used);
      else if (!cancelled && !d.moved) {
        // A tap: edit the text box under it, or open a new one there.
        const [x, y] = d.start;
        const hit = before.items.find(it => {
          if (it.type !== 'text') return false;
          const [x0, y0, x1, y1] = itemBounds(it);
          return x >= x0 && x <= x1 && y >= y0 && y <= y1;
        });
        const size = settings.size.text;
        if (hit?.locked) { /* a locked text box stays as it is */ } else if (hit) beginText(pid, hit, false);
        else beginText(pid, newTextItem(x, y - size * 0.75, newTextFormat(settings)), true);
      }
    } else if (d.kind === 'vertex') {
      if (!cancelled && d.after) {
        commit(pid, d.after);
        record(pid, d.before, d.after);
      } else {
        contentRef.current = { ...contentRef.current, [pid]: d.before };
        setContent(contentRef.current);
      }
    } else if (d.kind === 'transform') {
      if (cancelled) { /* nothing */ } else if (!tapped) {
        const after = bake(before, selection.ids, d.m);
        commit(pid, after);
        record(pid, before, after);
      } else if (d.mode === 'move') {
        // A tap on the selection: a lone text box opens for typing; another thing under the tap gets selected.
        const id = hitAt(d.start);
        const item = before.items.find(it => it.id === id);
        if (item?.type === 'text' && selection.ids.length === 1 && selection.ids[0] === id) {
          setSelection(null);
          setTool('text');
          beginText(pid, item, false);
        } else if (id && !selection.ids.includes(id)) {
          setSelection({ pageId: pid, ids: [id] });
        }
      }
    } else if (before !== d.before) {
      record(pid, d.before, before);
    }
    // Same task as the commit: React draws the finished stroke before the next paint.
    clearLive(pid);
    showReadout(pid, null);
  }

  function startPan() {
    stopFling();
    const el = scrollRef.current;
    const pts = [...g.current.touches.values()];
    const c = centroid(pts);
    g.current.pan = { last: c, dist: spread(pts), zoom: zoomRef.current, count: pts.length, el, samples: [{ t: performance.now(), ...c }] };
  }

  function movePan() {
    const pan = g.current.pan;
    const pts = [...g.current.touches.values()];
    if (!pan || !pts.length) return;
    if (pts.length !== pan.count) { startPan(); return; } // a finger landed or lifted: new baseline
    const c = centroid(pts);
    if (pts.length >= 2 && pan.dist > 0) zoomTo(pan.zoom * (spread(pts) / pan.dist), c);
    pan.el.scrollLeft -= c.x - pan.last.x;
    pan.el.scrollTop -= c.y - pan.last.y;
    pan.last = c;
    const now = performance.now();
    pan.samples.push({ t: now, ...c });
    while (pan.samples.length > 2 && now - pan.samples[0].t > 90) pan.samples.shift();
  }

  /** The last pointer of a pan lifted: a flick keeps the pages gliding, slowing down. */
  function endPan(pan) {
    const samples = pan?.samples;
    if (!samples || samples.length < 2) return;
    const a = samples[0], b = samples[samples.length - 1];
    const dt = b.t - a.t;
    if (dt < 8 || performance.now() - b.t > 60) return; // held still before lifting
    let vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt;
    if (Math.hypot(vx, vy) < FLING_MIN) return;
    const el = pan.el;
    let last = performance.now();
    const step = now => {
      const ms = Math.min(40, now - last);
      last = now;
      const left = el.scrollLeft, top = el.scrollTop;
      el.scrollLeft -= vx * ms;
      el.scrollTop -= vy * ms;
      const decay = Math.exp(-FLING_DECAY * ms);
      vx *= decay;
      vy *= decay;
      const moved = el.scrollLeft !== left || el.scrollTop !== top;
      fling.current = moved && Math.hypot(vx, vy) > FLING_STOP ? requestAnimationFrame(step) : 0;
    };
    fling.current = requestAnimationFrame(step);
  }

  function stopFling() {
    cancelAnimationFrame(fling.current);
    fling.current = 0;
  }

  // iPadOS: keep the system's own touch gestures (Scribble handwriting,
  // long-press menus, drag and drop) off the pages — they would cancel a
  // stroke as soon as the pen pauses. Text boxes keep theirs (caret, selection).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // (The add-page button keeps its touches too: they make its click.)
    const keepOff = e => { if (!e.target.closest?.('textarea, input, [data-add-page]')) e.preventDefault(); };
    el.addEventListener('touchstart', keepOff, { passive: false });
    el.addEventListener('touchmove', keepOff, { passive: false });
    return () => {
      el.removeEventListener('touchstart', keepOff);
      el.removeEventListener('touchmove', keepOff);
    };
  }, [notebook]);

  useEffect(() => () => cancelAnimationFrame(fling.current), []);

  function onPointerDown(e) {
    const s = g.current;
    const gliding = fling.current !== 0; // a touch that stops a glide is not a tap
    stopFling();
    // The text box being typed in handles its own pointer (caret, selection);
    // a press anywhere else closes it. The add-page button is a plain button.
    if (e.target.closest?.('textarea, [data-add-page], [data-page-bubble]')) return;
    if (editRef.current) { finishText(); return; }
    // A press on the pages while a note is open closes it (and does nothing else).
    if (notePopRef.current) {
      e.preventDefault();
      if (noteCloser.current) noteCloser.current(); else closeNote(null);
      return;
    }

    // A pen or mouse pressing again while its last stroke is still open: that
    // stroke's end was never reported. Keep it, and go on with the new one.
    if (s.draw && e.pointerType !== 'touch' && s.draw.pointerType === e.pointerType) {
      if (s.draw.kind === 'instrument') s.draw = null; else finishDraw();
    }

    // Reading: every pointer scrolls (and pinches).
    if (reading) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      // A tap (one pointer that does not move) uses the page object under it.
      s.readTap = s.touches.size ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, t0: performance.now(), moved: false };
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      scrollRef.current.setPointerCapture(e.pointerId);
      startPan();
      return;
    }

    // A second finger while one moves the instrument: twist it.
    const held = s.draw;
    if (held?.kind === 'instrument' && held.pointerType === 'touch' && e.pointerType === 'touch' && held.fingers.size === 1) {
      held.fingers.set(e.pointerId, toPage(e, held.el, held.page));
      held.ids = [...held.fingers.keys()];
      held.fingers0 = new Map(held.fingers);
      held.inst0 = instrument;
      held.mode = 'twist';
      scrollRef.current.setPointerCapture(e.pointerId);
      return;
    }
    // A press on the instrument moves or turns it: a finger anywhere on it,
    // a pen or the mouse away from its edges (near one, they draw along it).
    if (instrument && !s.draw && !(e.pointerType === 'mouse' && e.button !== 0)) {
      const el = e.target.closest?.('[data-page-id]');
      const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
      const finger = e.pointerType === 'touch';
      const palm = finger && (s.penDown || performance.now() - s.penUpAt < PALM_GRACE_MS);
      if (page?.id === instrument.pageId && !palm) {
        const p = toPage(e, el, page);
        const pxPerUnit = el.getBoundingClientRect().width / page.w;
        const hit = hitInstrument(instrument, p, GRAB_PX / pxPerUnit, finger);
        if (hit) {
          e.preventDefault();
          scrollRef.current.setPointerCapture(e.pointerId);
          s.draw = {
            id: e.pointerId, pointerType: e.pointerType, el, page, kind: 'instrument',
            mode: hit === 'body' || hit === 'needle' ? 'move' : hit, start: p, inst0: instrument,
            fingers: new Map([[e.pointerId, p]]), fingers0: null, ids: [e.pointerId],
          };
          setActivePage(page.id);
          return;
        }
      }
    }

    const el = e.target.closest?.('[data-page-id]');
    const page = el && notebookRef.current?.pages.find(p => p.id === el.dataset.pageId);
    if (e.pointerType === 'touch') {
      // Palm rejection: a hand resting on the screen while the stylus writes.
      if (s.penDown || performance.now() - s.penUpAt < PALM_GRACE_MS) return;
      // Fingers tapping together: a two-finger tap undoes, a three-finger tap
      // redoes; one finger's tap selects (see fingerTap).
      if (!s.touches.size) s.tap = { t0: performance.now(), max: 0, moved: false, origin: new Map(), gliding };
      s.tap?.origin.set(e.pointerId, [e.clientX, e.clientY]);
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (s.tap) s.tap.max = Math.max(s.tap.max, s.touches.size);
      scrollRef.current.setPointerCapture(e.pointerId);
      // Stylus only: one finger still moves, scales, turns or reshapes the selection it lands on.
      if (penOnly && tool === 'lasso' && s.touches.size === 1 && page && !s.draw) {
        const [x, y] = toPage(e, el, page);
        const pxPerUnit = el.getBoundingClientRect().width / page.w;
        const grab = grabSelection({ id: e.pointerId, pointerType: e.pointerType, el, page, pxPerUnit }, page, x, y);
        if (grab) {
          e.preventDefault();
          s.tap = null;
          s.draw = grab;
          setActivePage(page.id);
          requestLive();
          return;
        }
      }
      if (penOnly || s.touches.size > 1 || !page) {
        // A second finger means the first one was a gesture, not a line.
        if (s.draw?.pointerType === 'touch') finishDraw(true);
        startPan();
        return;
      }
    } else if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }
    if (e.pointerType === 'pen') {
      s.penDown = true;
      if (!penOnlyChosen.current && !penOnly) setPenOnly(true);
    }
    if (!page && !s.draw) {
      // Beside the pages, any pointer scrolls.
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      scrollRef.current.setPointerCapture(e.pointerId);
      startPan();
      return;
    }
    if (!page || s.draw) return;
    e.preventDefault();
    if (e.pointerType !== 'touch') scrollRef.current.setPointerCapture(e.pointerId);
    // The eraser end of a stylus (Surface, Wacom…) erases whatever the tool.
    const eraserEnd = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    startDraw(e, el, page, eraserEnd ? 'eraser' : null);
  }

  function onPointerMove(e) {
    const s = g.current;
    if (s.readTap?.id === e.pointerId && Math.hypot(e.clientX - s.readTap.x, e.clientY - s.readTap.y) > FINGER_SLOP_PX) s.readTap.moved = true;
    const held = s.draw;
    if (held?.kind === 'instrument' && held.fingers.has(e.pointerId)) {
      const p = toPage(e.nativeEvent, held.el, held.page);
      held.fingers.set(e.pointerId, p);
      setInstrument(held.mode === 'twist' ? twistInstrument(held) : instrumentAt(held, p));
      return;
    }
    if (s.touches.has(e.pointerId)) {
      s.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const o = s.tap?.origin.get(e.pointerId);
      if (o && Math.hypot(e.clientX - o[0], e.clientY - o[1]) > FINGER_SLOP_PX) s.tap.moved = true;
      if (s.pan) { movePan(); return; }
    }
    const d = s.draw;
    if (!d || d.id !== e.pointerId) return;
    const ne = e.nativeEvent;
    if (d.kind === 'text') {
      // More than a few pixels: a drag, not a tap.
      if (Math.hypot(ne.clientX - d.client[0], ne.clientY - d.client[1]) > 8) d.moved = true;
      return;
    }
    if (d.kind === 'note') return;
    if (d.kind === 'recognized') {
      // A recognised line follows the pen until it lifts, a circle or an
      // ellipse grows and shrinks with it; other shapes stay as found.
      const p = toPage(ne, d.el, d.page);
      if (d.shape === 'line') {
        const a = d.stroke.points[0];
        const b = snapLine(a, p);
        d.stroke = { ...d.stroke, points: [a, a.length > 2 ? [b[0], b[1], a[2]] : b] };
      } else if (d.resize) {
        const { center: [cx, cy], r0, base } = d.resize;
        const k = Math.max(0.05, Math.hypot(p[0] - cx, p[1] - cy) / r0);
        d.stroke = { ...d.stroke, points: base.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]) };
      } else return;
      requestLive();
      return;
    }
    if (d.kind === 'vertex') {
      // Reshaping: the page shows the shape as it is now (saved when the pointer lifts).
      const p = toPage(ne, d.el, d.page);
      d.after = { ...d.before, strokes: d.before.strokes.map(s => (s.id === d.strokeId ? moveShapeHandle(s, d.index, p) : s)) };
      contentRef.current = { ...contentRef.current, [d.page.id]: d.after };
      setContent(contentRef.current);
      return;
    }
    if (d.kind === 'shape' || d.kind === 'capture' || d.kind === 'mask' || d.kind === 'transform') {
      // Only where the pointer is now matters.
      const [x, y] = toPage(ne, d.el, d.page);
      if (d.kind !== 'transform') d.end = [x, y];
      else {
        d.m = transformAt(d, x, y);
        d.far = Math.max(d.far, Math.hypot(x - d.start[0], y - d.start[1]));
      }
      requestLive();
      return;
    }
    if (d.kind === 'ink' && d.snap) {
      // Following an instrument: the line is rebuilt from the edge, only the pen's position matters.
      followEdge(d, toPage(ne, d.el, d.page), pressureOf(ne));
      requestLive();
      return;
    }
    const events = ne.getCoalescedEvents?.() || [];
    let x = 0, y = 0;
    for (const ev of events.length ? events : [ne]) {
      [x, y] = toPage(ev, d.el, d.page);
      // A stylus event without a pressure keeps the last one (not a jump to the default).
      if (d.kind === 'ink') d.stroke.points.push([x, y, pressureOf(ev, d.stroke.points[d.stroke.points.length - 1][2])]);
      else if (d.kind === 'lasso') {
        if (d.rect) d.end = [x, y]; else d.pts.push([x, y]);
        d.far = Math.max(d.far, Math.hypot(x - d.start[0], y - d.start[1]));
      } else eraseTo(x, y);
    }
    if (d.kind === 'ink') {
      // Drawn ahead of the pen only where the line ends thin: on a wide,
      // round-ended line (highlighter, felt-tip, dashes) the guess shows as a
      // wobbling tip.
      if (!isLineStroke(d.stroke)) {
        const lastP = d.stroke.points[d.stroke.points.length - 1][2];
        d.predicted = (ne.getPredictedEvents?.() || []).slice(0, PREDICTED_MAX)
          .map(ev => [...toPage(ev, d.el, d.page), lastP]);
      }
      watchHold(d, x, y);
    }
    requestLive();
  }

  function onPointerUp(e) {
    const s = g.current;
    const rt = s.readTap;
    if (rt?.id === e.pointerId) {
      s.readTap = null;
      if (reading && !rt.moved && e.type === 'pointerup' && performance.now() - rt.t0 < FINGER_SELECT_MS) readingTap(e.clientX, e.clientY);
    }
    const held = s.draw;
    if (held?.kind === 'instrument' && held.fingers.has(e.pointerId)) {
      held.fingers.delete(e.pointerId);
      if (held.fingers.size) {
        // Twist down to one finger: that one keeps moving the instrument.
        const [id, p] = [...held.fingers.entries()][0];
        Object.assign(held, { id, mode: 'move', start: p, inst0: instrument });
      } else {
        s.draw = null;
      }
      return;
    }
    if (s.touches.delete(e.pointerId)) {
      if (s.pan) {
        if (s.touches.size) startPan();
        else { endPan(s.pan); s.pan = null; }
      }
      if (!s.touches.size && s.tap) {
        const tap = s.tap;
        s.tap = null;
        const quick = performance.now() - tap.t0;
        if (!reading && !tap.moved && tap.max >= 2 && quick < FINGER_TAP_MS) {
          if (tap.max === 2) undo(); else redo();
        } else if (!reading && !tap.moved && !tap.gliding && tap.max === 1 && quick < FINGER_SELECT_MS && s.draw?.id !== e.pointerId) {
          fingerTap(e.clientX, e.clientY);
        }
      }
    }
    if (s.draw?.id === e.pointerId) {
      const d = s.draw;
      // Where a finger or the mouse lifted: the end of a fast stroke, past its
      // last move. (A stylus reports its whole path, and where it leaves the
      // glass can be a little off, which would hook the end of the line.)
      if (d.kind === 'ink' && !d.snap && e.type === 'pointerup' && e.pointerType !== 'pen') {
        const [x, y] = toPage(e, d.el, d.page);
        const pts = d.stroke.points;
        const last = pts[pts.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) > 0.5) pts.push([x, y, last[2]]);
      }
      finishDraw(e.type === 'pointercancel' && (d.kind !== 'ink' || d.stroke.points.length < 2));
    }
    if (e.pointerType === 'pen') { s.penDown = false; s.penUpAt = performance.now(); }
  }

  async function close() {
    if (editRef.current) finishText();
    await flush();
    onClose();
  }

  async function closeTab(id) {
    if (id === notebookId) {
      if (editRef.current) finishText();
      await flush();
    }
    onCloseTab?.(id);
  }

  const exportToast = exporting && (
    <div role="status" aria-live="polite"
      style={{ position: 'absolute', bottom: 64, left: '50%', transform: 'translateX(-50%)', zIndex: 8,
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px 10px 16px', borderRadius: 14, maxWidth: 'calc(100% - 32px)',
        background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 14px 34px -14px rgba(0,0,0,.6)',
        fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
      {exporting.busy && (
        <>
          <style>{'@keyframes nb-spin { to { transform: rotate(360deg); } }'}</style>
          <Loader2 size={16} strokeWidth={2.2} style={{ animation: 'nb-spin 1s linear infinite' }} />
          {exporting.total > 1 ? t('notebooks.exportProgress', { done: exporting.done, total: exporting.total }) : t('notebooks.exporting')}
        </>
      )}
      {exporting.ready && (
        <>
          <Check size={16} strokeWidth={2.4} color="var(--success)" /> {t('notebooks.exportReady')}
          <button onClick={() => { shareFile(exporting.ready.blob, exporting.ready.name); setExporting(null); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 10, border: 'none',
              cursor: 'pointer', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.78rem', fontWeight: 700 }}>
            <Share2 size={14} strokeWidth={2.2} /> {t('notebooks.exportSave')}
          </button>
        </>
      )}
      {exporting.done && <><Check size={16} strokeWidth={2.4} color="var(--success)" /> {t('notebooks.exportDone')}</>}
      {exporting.failed && <><AlertTriangle size={16} strokeWidth={2.2} color="var(--danger)" /> {t('notebooks.exportFailed')}</>}
      {!exporting.busy && (
        <button onClick={() => setExporting(null)} aria-label={t('common.close')}
          style={{ width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'transparent',
            color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={15} strokeWidth={2.2} />
        </button>
      )}
    </div>
  );

  // The selection bubble: beside the lasso's selection or its framed zone.
  const showBubble = !reading && tool === 'lasso' && Boolean(selection || zone);
  const bubblePage = zone?.pageId || selection?.pageId;
  const bubble = showBubble && (
    <NotebookSelectionBubble onCopy={copyFromBubble} onHelp={canShare ? helpFromBubble : null}
      paper={settings.capturePaper} onPaper={on => setSettings(s => ({ ...s, capturePaper: on }))} />
  );

  // The captured zone, waiting to be pasted: a preview, Paste (middle of the
  // page in view) and Discard. Busy while it is drawn; a failure says so.
  const chipBtn = { height: 34, borderRadius: 10, border: 'none', cursor: 'pointer', flexShrink: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'inherit' };
  const clipChip = clip && !reading && (
    <div role="status" aria-live="polite"
      style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 7,
        display: 'flex', alignItems: 'center', gap: 12, padding: 7, paddingRight: 8, borderRadius: 16, maxWidth: 'calc(100% - 32px)',
        background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 14px 34px -14px rgba(0,0,0,.6)',
        animation: 'nb-clip-in .22s ease-out' }}>
      <style>{'@keyframes nb-clip-in { from { opacity: 0; transform: translate(-50%, 10px); } } @keyframes nb-spin { to { transform: rotate(360deg); } }'}</style>
      <span aria-hidden="true"
        style={{ width: 48, height: 48, borderRadius: 10, flexShrink: 0, overflow: 'hidden', display: 'inline-flex',
          alignItems: 'center', justifyContent: 'center', background: clip.url ? PAPER_COLOR : 'var(--bg-card-hover)',
          boxShadow: 'inset 0 0 0 1px var(--border)', color: clip.failed ? 'var(--danger)' : 'var(--text-muted)' }}>
        {clip.url ? <img src={clip.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : clip.failed ? <AlertTriangle size={18} strokeWidth={2.2} />
          : <Loader2 size={18} strokeWidth={2.2} style={{ animation: 'nb-spin 1s linear infinite' }} />}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, marginRight: 4 }}>
        <span style={{ fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          {clip.failed ? t('notebooks.captureFailed') : clip.busy ? t('notebooks.capturing') : t('notebooks.clipReady')}
        </span>
        {clip.blob && tool === 'capture' && (
          <span style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>{t('notebooks.clipTapHint')}</span>
        )}
      </span>
      {clip.blob && canShare && (
        <button onClick={askHelp} title={t('notebooks.helpHint')}
          style={{ ...chipBtn, padding: '0 10px', background: 'var(--bg-card-hover)', color: 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 700 }}>
          <HandHelping size={15} strokeWidth={2.2} /> {t('notebooks.helpAsk')}
        </button>
      )}
      {clip.blob && (
        <button onClick={pasteClipInView} title={t('notebooks.clipPasteHint')}
          style={{ ...chipBtn, padding: '0 12px', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.78rem', fontWeight: 700 }}>
          <ClipboardPaste size={15} strokeWidth={2.2} /> {t('notebooks.paste')}
        </button>
      )}
      {!clip.busy && (
        <button onClick={() => showClip(null)} aria-label={t('notebooks.clipDiscard')} title={t('notebooks.clipDiscard')}
          style={{ ...chipBtn, width: 30, background: 'transparent', color: 'var(--text-muted)' }}>
          <X size={15} strokeWidth={2.2} />
        </button>
      )}
    </div>
  );

  const noticeToast = notice && !exporting && (
    <div role="status" aria-live="polite"
      style={{ position: 'absolute', bottom: clip && !reading ? 88 : 24, left: '50%', transform: 'translateX(-50%)', zIndex: 8,
        display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 14, maxWidth: 'calc(100% - 32px)',
        background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 14px 34px -14px rgba(0,0,0,.6)',
        fontSize: '.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
      {notice.error ? <AlertTriangle size={16} strokeWidth={2.2} color="var(--danger)" /> : <Check size={16} strokeWidth={2.4} color="var(--success)" />}
      {notice.text}
    </div>
  );

  // The menus of the main bar that need the editor's state.
  const currentPage = notebook?.pages[Math.min(current, notebook.pages.length - 1)];
  const renderStamps = close => <NotebookStampMenu uid={uid} onInsert={insertStamp} onClose={close} />;
  const renderStudy = close => (
    <NotebookStudyMenu page={currentPage} pageIndex={current}
      onToggleReview={() => toggleReview(current)} onReviewDone={() => reviewDone(current)}
      subject={linkedSubject} confidence={confidence} onConfidence={rateChapter}
      chapterLabel={linkedChapter != null ? chapterName(linkedSubject, linkedChapter, n => t('notebooks.chapterN', { count: n })) : null}
      maskCount={maskCount} onMasks={showMasks} aiAvailable={isAiFlashcardsAvailable()} onAi={setAiMode}
      compareOpen={compareOpen} onToggleCompare={() => setCompareOpen(v => !v)} onClose={close} />
  );
  const openNoteItem = notePop && (content[notePop.pageId] || EMPTY).items.find(it => it.id === notePop.id);

  const pxPerUnit = (baseW * zoom) / PAGE_W;
  return (
    <div role="dialog" aria-modal="true" aria-label={notebook?.title || t('notebooks.title')}
      style={{ position: 'fixed', inset: 0, zIndex: 2500, display: 'flex', flexDirection: 'column',
        background: 'var(--bg-base)', fontFamily: 'var(--font-family)' }}>

      <NotebookTabs tabs={tabs.length ? tabs : [{ id: notebookId, title: notebook?.title || '' }]} activeId={notebookId}
        onSwitch={id => onSwitchTab?.(id)} onCloseTab={closeTab} onLibrary={close} />
      <NotebookToolbar tool={tool} onTool={chooseTool} settings={settings} onSettings={changeSettings}
        onPickImage={() => imageInputRef.current?.click()}
        instrumentType={instrument?.type || null} onInstrument={placeInstrument}
        history={history} onUndo={undo} onRedo={redo} saveState={saveState}
        penOnly={penOnly} onTogglePenOnly={() => { penOnlyChosen.current = true; setPenOnly(v => !v); }}
        zoom={zoom} onZoomIn={() => zoomTo(zoomRef.current * 1.25)} onZoomOut={() => zoomTo(zoomRef.current / 1.25)}
        onZoomReset={() => zoomTo(1)} onAddPage={addPage} canAddPage={Boolean(notebook)}
        reading={reading} onToggleReading={toggleReading} pagesOpen={pagesOpen} onTogglePages={() => setPagesOpen(v => !v)}
        onExport={runExport} exportBusy={Boolean(exporting?.busy)} canShare={canShare}
        calcOpen={calcOpen} onToggleCalc={() => setCalcOpen(v => !v)}
        renderStamps={renderStamps} renderStudy={renderStudy}
        compareOpen={compareOpen} onToggleCompare={() => setCompareOpen(v => !v)} />
      {!reading && (
        <NotebookToolOptions tool={tool} settings={settings} onSettings={changeSettings} pxPerUnit={pxPerUnit}
          selection={tool === 'lasso' ? selectionInfo : null} onSelection={onSelection} onSymbol={insertSymbol} onMasks={showMasks} />
      )}
      <input ref={imageInputRef} type="file" accept="image/*" hidden
        onChange={e => { insertImage(e.target.files?.[0]); e.target.value = ''; }} />

      {error ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{error}</div>
      ) : !notebook ? (
        <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: '.9rem' }}>{t('common.loading')}</div>
      ) : (
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div ref={bodyRef} style={{ flex: 1, position: 'relative', minHeight: 0, minWidth: 0 }}>
          <div ref={scrollRef} data-notebook-scroll=""
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            onLostPointerCapture={e => { if (e.target === e.currentTarget) onPointerUp(e); }}
            style={{ position: 'absolute', inset: 0, overflow: 'auto', touchAction: 'none', overscrollBehavior: 'contain',
              scrollbarWidth: 'none', // the edge strip (NotebookScroller) takes the scrollbar's place
              cursor: reading ? 'grab' : tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : 'crosshair',
              WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
            <div style={{ width: 'max-content', minWidth: '100%', display: 'flex', flexDirection: 'column',
              alignItems: 'center', gap: PAGE_GAP, padding: `${PAGE_PAD}px ${PAGE_PAD}px 80px`, boxSizing: 'border-box' }}>
              {notebook.pages.map(page => (
                <NotebookPage key={page.id} page={page} paper={paperOf(notebook, page)} coverTitle={notebook.title}
                  width={baseW * zoom} resWidth={baseW * resZoom} content={content[page.id] || EMPTY}
                  pdf={pdf} active={activePage === page.id} scrollRootRef={scrollRef} onLive={onLive}
                  selectedIds={!reading && selection?.pageId === page.id ? selection.ids : null} assetUrl={assetUrl}
                  selectionLocked={Boolean(!reading && selection?.pageId === page.id && selectionInfo?.locked)}
                  vertices={!reading && selectedShape?.pageId === page.id ? selectedShape.handles : null}
                  shapeCenter={!reading && selectedShape?.pageId === page.id ? selectedShape.center : null}
                  editing={editing?.pageId === page.id ? editing.item : null}
                  onTextInput={onTextInput} onTextDone={onTextDone}
                  instrument={!reading && instrument?.pageId === page.id ? instrument : null}
                  pages={notebook.pages} revealed={revealed} maskEdit={!reading && tool === 'mask'}
                  openNoteId={notePop?.pageId === page.id ? notePop.id : null}
                  zone={showBubble && zone?.pageId === page.id ? zone.frame : null}
                  bubble={showBubble && bubblePage === page.id ? bubble : null} />
              ))}
              {/* Scrolled past the last page: room for a new one. */}
              {!reading && (
                <button data-add-page="" onClick={addPage}
                  style={{ width: baseW * zoom, height: Math.max(96, Math.min(160, baseW * zoom * 0.18)), flexShrink: 0,
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                    borderRadius: 14, border: '2px dashed color-mix(in srgb, var(--text-secondary) 35%, transparent)',
                    background: 'transparent', cursor: 'pointer',
                    color: 'var(--text-secondary)', fontSize: '.86rem', fontWeight: 600, fontFamily: 'inherit' }}>
                  <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: '50%', display: 'inline-flex',
                    alignItems: 'center', justifyContent: 'center', background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                    <Plus size={24} strokeWidth={2.4} />
                  </span>
                  {t('notebooks.addPage')}
                </button>
              )}
            </div>
          </div>
          <NotebookScroller scrollRef={scrollRef} count={notebook.pages.length} current={current}
            onOpenPages={() => setPagesOpen(true)} />
          {pagesOpen && (
            <NotebookPagesPanel notebook={notebook} content={content} pdf={pdf} assetUrl={assetUrl} current={current}
              onGo={i => { goToPage(i); if (window.innerWidth < 700) setPagesOpen(false); }}
              onInsert={insertPage} onDuplicate={duplicatePage} onDelete={deletePage} onMove={movePage}
              onRename={renamePage} onToggleReview={toggleReview} onReviewDone={reviewDone} onLink={linkToPage}
              onOpenNote={showNote} loadVersions={loadVersions} onRestoreVersion={restoreVersion}
              onClose={() => setPagesOpen(false)} />
          )}
          {openNoteItem && notePos && (
            <NotebookNotePopover key={openNoteItem.id} note={openNoteItem} pos={notePos} closeRef={noteCloser}
              onDone={closeNote} onDelete={deleteNote} />
          )}
          {exportToast}
          {noticeToast}
          {clipChip}
        </div>
        {compareOpen && (
          <NotebookComparePane user={user} currentId={notebookId} subjects={subjects} onClose={() => setCompareOpen(false)} />
        )}
        </div>
      )}
      {aiMode && notebook && (
        <NotebookAiModal user={user} notebook={notebook} contents={content} pageIndex={current} subjects={subjects}
          mode={aiMode} onClose={() => setAiMode(null)} />
      )}
      {cardDraft && notebook && (
        <NotebookCardModal user={user} notebook={notebook} subjects={subjects} question={cardDraft.question}
          hasDrawing={cardDraft.hasDrawing} onClose={() => setCardDraft(null)} />
      )}
      {shareFlow && notebook && (
        <NotebookShareFlow user={user} profile={profile} subjects={subjects} notebook={notebook} kind={shareFlow.kind}
          makeFile={shareFlow.makeFile} onClose={() => setShareFlow(null)} />
      )}
      {stampName !== null && (
        <NotebookModal title={t('notebooks.saveStamp')} onClose={() => setStampName(null)}
          actions={(
            <>
              <Button variant="ghost" onClick={() => setStampName(null)}>{t('common.cancel')}</Button>
              <Button variant="primary" disabled={!stampName.trim()}
                onClick={() => { const name = stampName.trim(); setStampName(null); saveSelectionStamp(name); }}>
                {t('common.save')}
              </Button>
            </>
          )}>
          <p style={{ margin: 0, fontSize: '.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{t('notebooks.saveStampHint')}</p>
          <input autoFocus value={stampName} maxLength={STAMP_NAME_MAX} placeholder={t('notebooks.stampNamePlaceholder')}
            aria-label={t('notebooks.stampName')} onChange={e => setStampName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && stampName.trim()) { const name = stampName.trim(); setStampName(null); saveSelectionStamp(name); } }}
            style={fieldStyle} />
        </NotebookModal>
      )}
      {/* Over the whole editor (the bars included), so it has room; it moves by its header. */}
      {calcOpen && notebook && (
        <NotebookCalculator onClose={() => setCalcOpen(false)} onInsertText={insertText} onInsertImage={insertImage} />
      )}
    </div>
  );
}
