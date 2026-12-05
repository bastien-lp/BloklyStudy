/**
 * notebookExport — notebooks out of the app, and back in.
 * --------------------------------------------------------------------------
 *   - renderPageCanvas(): a page (or a zone of it) drawn on a canvas as it
 *     looks in the editor (paper or cover, PDF page, the lines of a contents
 *     page, images, highlighter, ink, text, masks — covered — and links;
 *     pinned notes are the user's own remarks and stay out);
 *   - exportPdf(): the whole notebook as a .pdf, one picture per page
 *     (lib/pdfWriter, no library needed);
 *   - exportPng(): one page as a .png;
 *   - captureArea(): a zone of a page as a .png (the editor's capture tool),
 *     and copyImage() to put it on the system clipboard;
 *   - makeBackup() / readBackup(): a .blokly file holding everything — pages,
 *     ink, text, images and the imported PDF — to keep a copy or move a
 *     notebook to another device (written back by notebookStore);
 *     makeLibraryBackup() / readBackups(): several notebooks in one file, for
 *     the weekly backup (backupSchedule, weeklyBackupDue…);
 *   - fileName(), downloadFile(), shareFile(): handing a file to the user
 *     (a download, or the share sheet on touch devices).
 */

import { cachedGeometry, dashPattern, PENCIL_GRAIN } from './ink';
import { itemCenter, textCss, lineHeightOf, TEXT_FONTS } from './notebookItems';
import { LINK_FONT, LINK_INK, TOC, pageLabel, tocEntries } from './notebookObjects';
import { drawPaper, drawCover } from './notebookPaper';
import { jpegPagesToPdf } from './pdfWriter';
import { readNotebookData } from './notebookStore';

const PDF_PX = 1.75;        // canvas px per page unit in a PDF (≈ 210 dpi on A4)
const PNG_PX = 2;
const CAPTURE_PX = 3;       // canvas px per page unit of a captured zone…
const CAPTURE_MAX_PX = 2600; // …and the longest side of the capture at most
const JPEG_QUALITY = 0.9;
const A4_PT_W = 595.28;     // A4 width in PDF points; pages keep their proportions
const SHAPE_FILL_OPACITY = 0.3; // as on screen (NotebookPage)
const BACKUP_FORMAT = 'blokly-notebook';
const LIBRARY_FORMAT = 'blokly-notebooks'; // several notebooks in one file (the weekly backup)
const EMPTY = { strokes: [], items: [] };

/** The paper a page is drawn on: its own, else the notebook's; a PDF page has none. */
export const paperOf = (notebook, page) => (page.pdfPage ? 'blank' : page.paper || notebook.paper);

async function decode(blob) {
  if (window.createImageBitmap) return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas, type, quality) => new Promise((resolve, reject) => canvas.toBlob(
  b => (b ? resolve(b) : reject(new Error('canvas-encode'))), type, quality));

// ── Drawing a page ──────────────────────────────────────────────────────────

const GRAIN_PX = 4; // canvas pixels per page unit of the pencil's grain tile
const grainTiles = new Map(); // colour → tile canvas

/**
 * The pencil's grain in a colour, as a canvas pattern in page units: the
 * same specks as on screen (PENCIL_GRAIN), the paper showing through them.
 */
function grainPattern(ctx, color) {
  const { tile, base, specks } = PENCIL_GRAIN;
  let canvas = grainTiles.get(color);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = tile * GRAIN_PX;
    const c = canvas.getContext('2d');
    c.scale(GRAIN_PX, GRAIN_PX);
    c.fillStyle = color;
    c.globalAlpha = base;
    c.fillRect(0, 0, tile, tile);
    c.globalCompositeOperation = 'destination-out';
    for (const [x, y, size, alpha] of specks) {
      c.globalAlpha = alpha;
      c.fillRect(x, y, size, size * 0.8);
    }
    grainTiles.set(color, canvas);
  }
  const pattern = ctx.createPattern(canvas, 'repeat');
  pattern.setTransform(new DOMMatrix().scale(1 / GRAIN_PX));
  return pattern;
}

function paintStroke(ctx, s) {
  const g = cachedGeometry(s);
  const path = new Path2D(g.d);
  if (!g.line) {
    ctx.globalAlpha = g.opacity;
    ctx.fillStyle = g.grain ? grainPattern(ctx, s.color) : s.color;
    ctx.fill(path);
    if (g.edge) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = g.edge;
      ctx.lineJoin = 'round';
      ctx.setLineDash([]);
      ctx.stroke(path);
    }
    return;
  }
  if (s.fill) {
    ctx.globalAlpha = SHAPE_FILL_OPACITY;
    ctx.fillStyle = s.fill;
    ctx.fill(path);
  }
  ctx.globalAlpha = g.opacity;
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dashPattern(s) || []);
  ctx.stroke(path);
}

/** Splits text into the lines a box `width` wide shows (explicit line breaks kept, long words cut). */
function wrapLines(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue;
      if (ctx.measureText(line + word).width <= width || !line.trim()) {
        line += word;
      } else {
        lines.push(line.trimEnd());
        line = word.trimStart();
      }
      // A word wider than the box: cut it.
      while (ctx.measureText(line).width > width && line.length > 1) {
        let n = line.length - 1;
        while (n > 1 && ctx.measureText(line.slice(0, n)).width > width) n--;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    lines.push(line);
  }
  return lines;
}

async function paintText(ctx, it) {
  const css = textCss(it);
  const font = `${css.fontStyle} ${css.fontWeight} ${it.size}px ${css.fontFamily}`;
  await document.fonts?.load(font).catch(() => {});
  ctx.font = font;
  const lineH = it.size * lineHeightOf(it);
  const lines = wrapLines(ctx, it.caps ? it.text.toUpperCase() : it.text, it.w);
  if (it.highlight) {
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = it.highlight;
    ctx.beginPath();
    ctx.roundRect(it.x, it.y, it.w, Math.max(it.h, lines.length * lineH), 3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = it.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  lines.forEach((line, i) => {
    const y = it.y + lineH * (i + 0.5);
    const w = ctx.measureText(line).width;
    const x = it.align === 'center' ? it.x + (it.w - w) / 2 : it.align === 'right' ? it.x + it.w - w : it.x;
    ctx.fillText(line, x, y);
    if (it.underline && line) ctx.fillRect(x, y + it.size * 0.42, w, Math.max(1, it.size / 14));
    if (it.strike && line) ctx.fillRect(x, y - it.size * 0.04, w, Math.max(1, it.size / 14));
  });
}

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Text cut to fit `width`, with an ellipsis. */
function fitText(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  let n = text.length;
  while (n > 1 && ctx.measureText(`${text.slice(0, n)}…`).width > width) n--;
  return `${text.slice(0, n)}…`;
}

/** The heading and lines of a contents page (as NotebookObjects.TocLines). */
async function paintToc(ctx, page, pages, t) {
  const heading = `700 ${TOC.headingSize}px ${TEXT_FONTS.serif}`;
  await document.fonts?.load(heading).catch(() => {});
  const width = TOC.right - TOC.left;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#3A3129';
  ctx.font = heading;
  ctx.fillText(t('notebooks.tocTitle'), TOC.left, TOC.headingY);
  ctx.fillStyle = '#B5532C';
  ctx.fillRect(TOC.left, TOC.headingY + TOC.headingSize * 0.55, width, 2);
  const lines = tocEntries(pages, page);
  ctx.font = `400 ${TOC.size}px ${SANS}`;
  if (!lines.length) {
    ctx.fillStyle = '#8C7B6B';
    ctx.font = `400 22px ${SANS}`;
    ctx.fillText(fitText(ctx, t('notebooks.tocEmpty'), width), TOC.left, TOC.top + 16);
  }
  for (const line of lines) {
    const number = String(line.number);
    ctx.font = `700 ${TOC.size}px ${SANS}`;
    const nw = ctx.measureText(number).width;
    ctx.fillStyle = '#B5532C';
    ctx.fillText(number, TOC.right - nw, line.y);
    ctx.font = `400 ${TOC.size}px ${SANS}`;
    const title = fitText(ctx, line.title, width * 0.8);
    ctx.fillStyle = '#2B2F36';
    ctx.fillText(title, TOC.left, line.y);
    const from = TOC.left + ctx.measureText(title).width + 10, to = TOC.right - nw - 10;
    if (to > from) {
      ctx.strokeStyle = '#B9AC9C';
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 5]);
      ctx.beginPath();
      ctx.moveTo(from, line.y + TOC.size * 0.35);
      ctx.lineTo(to, line.y + TOC.size * 0.35);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.restore();
}

/** Masks (covered) and links (with their label), as on screen; notes stay out. */
function paintObjects(ctx, items, pages, t) {
  ctx.save();
  for (const it of items) {
    if (it.type === 'mask') {
      ctx.fillStyle = it.color;
      ctx.beginPath();
      ctx.roundRect(it.x, it.y, it.w, it.h, 6);
      ctx.fill();
    } else if (it.type === 'link') {
      const label = pageLabel(pages, it.target, t) || t('notebooks.linkMissing');
      ctx.fillStyle = '#EAF1F8';
      ctx.strokeStyle = '#B9CDE2';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(it.x, it.y, it.w, it.h, it.h / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = LINK_INK;
      ctx.font = `600 ${LINK_FONT}px ${SANS}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, `↗ ${label}`, it.w - 26), it.x + 14, it.y + it.h / 2);
    }
  }
  ctx.restore();
}

/**
 * A page drawn on a new canvas, `px` canvas pixels per page unit.
 * `loadAsset(assetId)` resolves to an image's Blob. With `area`
 * ([x0, y0, x1, y1], page units) only that part of the page is drawn; without
 * `background` the paper (or the cover) is left out, transparent. `pages`
 * (the notebook's) and `t` (i18n) give links and contents pages their labels.
 */
export async function renderPageCanvas({
  page, paper, content = EMPTY, pdf, title, loadAsset, area, background = true, pages = [], t = k => k,
}, px) {
  const [x0, y0, x1, y1] = area || [0, 0, page.w, page.h];
  const w = x1 - x0, h = y1 - y0;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * px));
  canvas.height = Math.max(1, Math.round(h * px));
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.translate(-x0, -y0);

  if (!background) { /* transparent */ } else if (page.cover) drawCover(ctx, page.cover.color, title || '', page.w, page.h, page.cover.motif);
  else drawPaper(ctx, paper, page.w, page.h, px);
  if (pdf && page.pdfPage) {
    const p = await pdf.getPage(page.pdfPage);
    const base = p.getViewport({ scale: 1 });
    const k = canvas.width / w; // canvas px per page unit
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    await p.render({
      canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: (k * page.w) / base.width }),
      ...(area ? { transform: [1, 0, 0, 1, -x0 * k, -y0 * k] } : null), // the part of the page in the area
    }).promise;
    ctx.drawImage(c, x0, y0, w, h);
    c.width = c.height = 0; // free the bitmap now (iPad memory)
  }
  if (page.toc) await paintToc(ctx, page, pages, t);

  for (const it of content.items) {
    if (it.type !== 'image') continue;
    const blob = await loadAsset(it.assetId).catch(() => null);
    if (!blob) continue;
    const bmp = await decode(blob);
    const [cx, cy] = itemCenter(it);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(((it.rot || 0) * Math.PI) / 180);
    ctx.drawImage(bmp, -it.w / 2, -it.h / 2, it.w, it.h);
    ctx.restore();
    bmp.close?.();
  }

  // Highlighter under the ink, multiplied with what is under it (as on screen).
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  for (const s of content.strokes) if (s.tool === 'highlighter') paintStroke(ctx, s);
  ctx.restore();
  ctx.save();
  for (const s of content.strokes) if (s.tool !== 'highlighter') paintStroke(ctx, s);
  ctx.restore();

  for (const it of content.items) if (it.type === 'text') await paintText(ctx, it);
  paintObjects(ctx, content.items, pages, t);
  return canvas;
}

// ── Exports ─────────────────────────────────────────────────────────────────

/**
 * The whole notebook as a PDF. `contents` maps page ids to their content;
 * `onProgress(done, total)` follows the pages.
 */
export async function exportPdf({ notebook, contents, pdf, loadAsset, onProgress, t }) {
  const pages = [];
  for (const [i, page] of notebook.pages.entries()) {
    onProgress?.(i, notebook.pages.length);
    const canvas = await renderPageCanvas({
      page, paper: paperOf(notebook, page), content: contents[page.id], pdf, title: notebook.title, loadAsset,
      pages: notebook.pages, t,
    }, PDF_PX);
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', JPEG_QUALITY)).arrayBuffer());
    pages.push({ jpeg, pxW: canvas.width, pxH: canvas.height, ptW: A4_PT_W, ptH: (A4_PT_W * page.h) / page.w });
    canvas.width = canvas.height = 0;
  }
  onProgress?.(notebook.pages.length, notebook.pages.length);
  return jpegPagesToPdf(pages);
}

/** One page as a PNG. */
export async function exportPng({ notebook, page, content, pdf, loadAsset, t }) {
  const canvas = await renderPageCanvas({
    page, paper: paperOf(notebook, page), content, pdf, title: notebook.title, loadAsset, pages: notebook.pages, t,
  }, PNG_PX);
  const blob = await toBlob(canvas, 'image/png');
  canvas.width = canvas.height = 0;
  return blob;
}

/**
 * A zone of a page as a PNG, as it looks in the editor (the capture tool):
 * `area` is [x0, y0, x1, y1] in page units; without `background`, the paper
 * (or the cover) is left out and the picture is transparent around the
 * content. Small zones get more pixels per unit, so they stay sharp when
 * pasted and enlarged.
 */
export async function captureArea({ notebook, page, content, pdf, loadAsset, area, background = true, t }) {
  const px = Math.min(CAPTURE_PX, CAPTURE_MAX_PX / Math.max(area[2] - area[0], area[3] - area[1]));
  const canvas = await renderPageCanvas({
    page, paper: paperOf(notebook, page), content, pdf, title: notebook.title, loadAsset, area, background,
    pages: notebook.pages, t,
  }, px);
  try {
    return await toBlob(canvas, 'image/png');
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// ── Backups (.blokly) ───────────────────────────────────────────────────────

const toDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

function fromDataUrl(url) {
  const [head, data] = url.split(',');
  const type = /data:([^;]*)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** The JSON body of one notebook's backup. */
async function backupBody(uid, notebookId) {
  const { notebook, contents, pdf, assets } = await readNotebookData(uid, notebookId);
  return {
    format: BACKUP_FORMAT, version: 1, exportedAt: Date.now(),
    notebook, contents,
    pdf: pdf ? await toDataUrl(new Blob([pdf], { type: 'application/pdf' })) : null,
    assets: await Promise.all(assets.map(async ([id, blob]) => [id, await toDataUrl(blob)])),
  };
}

/** A backup of a notebook: one JSON file with everything in it. */
export async function makeBackup(uid, notebookId) {
  return new Blob([JSON.stringify(await backupBody(uid, notebookId))], { type: 'application/json' });
}

/**
 * A backup of several notebooks in one file (the weekly backup): the backups
 * of each, side by side. Read back by readBackups.
 */
export async function makeLibraryBackup(uid, notebookIds) {
  const notebooks = [];
  for (const id of notebookIds) notebooks.push(await backupBody(uid, id));
  const body = { format: LIBRARY_FORMAT, version: 1, exportedAt: Date.now(), notebooks };
  return new Blob([JSON.stringify(body)], { type: 'application/json' });
}

/** One notebook's backup body as data for notebookStore.writeNotebookData. */
async function fromBody(body) {
  if (body?.format !== BACKUP_FORMAT || !Array.isArray(body.notebook?.pages)) throw new Error('not-a-backup');
  return {
    notebook: body.notebook,
    contents: body.contents || {},
    pdf: body.pdf ? await fromDataUrl(body.pdf).arrayBuffer() : null,
    assets: (body.assets || []).map(([id, url]) => [id, fromDataUrl(url)]),
  };
}

/** Reads a backup file into data for notebookStore.writeNotebookData; throws when it is not one. */
export async function readBackup(file) {
  const [one] = await readBackups(file);
  return one;
}

/**
 * Reads a backup file — one notebook, or several (makeLibraryBackup) — into a
 * list of data for notebookStore.writeNotebookData; throws when it is not one.
 */
export async function readBackups(file) {
  let body;
  try { body = JSON.parse(await file.text()); } catch { throw new Error('not-a-backup'); }
  if (body?.format === LIBRARY_FORMAT && Array.isArray(body.notebooks) && body.notebooks.length) {
    return Promise.all(body.notebooks.map(fromBody));
  }
  return [await fromBody(body)];
}

// ── The weekly backup ───────────────────────────────────────────────────────
// Remembered in this browser, per account: { on, last } — whether it is
// wanted, and when the last one was made. Due once a week, when a notebook
// changed since the last one.

const WEEK_MS = 7 * 86400000;
const SNOOZE_MS = 86400000;
const scheduleKey = uid => `blokly-notebooks-backup-${uid}`;

/** The weekly backup's state: { on, last, snoozedUntil }. */
export function backupSchedule(uid) {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(scheduleKey(uid)) || '{}') || {}; } catch { /* unavailable */ }
  return { on: s.on !== false, last: Number(s.last) || 0, snoozedUntil: Number(s.snoozedUntil) || 0 };
}

function writeSchedule(uid, patch) {
  try { localStorage.setItem(scheduleKey(uid), JSON.stringify({ ...backupSchedule(uid), ...patch })); } catch { /* private mode */ }
}

export const setWeeklyBackup = (uid, on) => writeSchedule(uid, { on });

/** Starts the weekly clock on the first visit: the first backup comes a week later, not at once. */
export function startBackupClock(uid) {
  if (!backupSchedule(uid).last) writeSchedule(uid, { last: Date.now() });
}
export const markBackupMade = uid => writeSchedule(uid, { last: Date.now(), snoozedUntil: 0 });
export const snoozeBackup = uid => writeSchedule(uid, { snoozedUntil: Date.now() + SNOOZE_MS });

/** Whether the weekly backup is due for these notebooks (the ones not in the trash). */
export function weeklyBackupDue(uid, notebooks, now = Date.now()) {
  const s = backupSchedule(uid);
  if (!s.on || now < s.snoozedUntil || now - s.last < WEEK_MS) return false;
  return notebooks.some(nb => !nb.trashedAt && (nb.updatedAt || 0) > s.last);
}

// ── Handing files to the user ───────────────────────────────────────────────

/** A file name made from a title (characters file systems refuse are dropped). */
export const fileName = (title, ext) => `${(title || '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'notebook'}.${ext}`;

export function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Whether this device hands files over with its share sheet (iPad, phones) rather than a download. */
export function prefersShare(blob, name) {
  try {
    return navigator.maxTouchPoints > 0 && Boolean(navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] }));
  } catch {
    return false;
  }
}

/**
 * Puts a picture (a promise of a PNG Blob) on the system clipboard, for other
 * apps; does nothing where that is not allowed. Call it straight from the
 * user's gesture (Safari asks for that) — hence a promise, not a Blob.
 */
export function copyImage(picture) {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]).catch(() => {});
  } catch { /* not allowed here */ }
}

/** Opens the share sheet with the file (must run from a tap); falls back to a download. */
export async function shareFile(blob, name) {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name });
  } catch (e) {
    if (e?.name !== 'AbortError') downloadFile(blob, name);
  }
}
