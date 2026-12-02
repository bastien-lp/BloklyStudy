/**
 * notebookExport — notebooks out of the app, and back in.
 * --------------------------------------------------------------------------
 *   - renderPageCanvas(): a page drawn on a canvas as it looks in the editor
 *     (paper or cover, PDF page, images, highlighter, ink, text);
 *   - exportPdf(): the whole notebook as a .pdf, one picture per page
 *     (lib/pdfWriter, no library needed);
 *   - exportPng(): one page as a .png;
 *   - makeBackup() / readBackup(): a .blokly file holding everything — pages,
 *     ink, text, images and the imported PDF — to keep a copy or move a
 *     notebook to another device (written back by notebookStore);
 *   - fileName(), downloadFile(), shareFile(): handing a file to the user
 *     (a download, or the share sheet on touch devices).
 */

import { cachedGeometry } from './ink';
import { itemCenter, textCss, TEXT_LINE } from './notebookItems';
import { drawPaper, drawCover } from './notebookPaper';
import { jpegPagesToPdf } from './pdfWriter';
import { readNotebookData } from './notebookStore';

const PDF_PX = 1.75;        // canvas px per page unit in a PDF (≈ 210 dpi on A4)
const PNG_PX = 2;
const JPEG_QUALITY = 0.9;
const A4_PT_W = 595.28;     // A4 width in PDF points; pages keep their proportions
const SHAPE_FILL_OPACITY = 0.3; // as on screen (NotebookPage)
const BACKUP_FORMAT = 'blokly-notebook';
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

function paintStroke(ctx, s) {
  const g = cachedGeometry(s);
  const path = new Path2D(g.d);
  if (!g.line) {
    ctx.globalAlpha = g.opacity;
    ctx.fillStyle = s.color;
    ctx.fill(path);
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
  ctx.setLineDash(s.dash ? [s.size * 3, s.size * 2.4] : []);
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
  const lineH = it.size * TEXT_LINE;
  const lines = wrapLines(ctx, it.text, it.w);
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
  });
}

/**
 * A page drawn on a new canvas, `px` canvas pixels per page unit.
 * `loadAsset(assetId)` resolves to an image's Blob.
 */
export async function renderPageCanvas({ page, paper, content = EMPTY, pdf, title, loadAsset }, px) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.w * px);
  canvas.height = Math.round(page.h * px);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / page.w, canvas.height / page.h);

  if (page.cover) drawCover(ctx, page.cover.color, title || '', page.w, page.h);
  else drawPaper(ctx, paper, page.w, page.h, px);
  if (pdf && page.pdfPage) {
    const p = await pdf.getPage(page.pdfPage);
    const base = p.getViewport({ scale: 1 });
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: c.width / base.width }) }).promise;
    ctx.drawImage(c, 0, 0, page.w, page.h);
    c.width = c.height = 0; // free the bitmap now (iPad memory)
  }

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
  return canvas;
}

// ── Exports ─────────────────────────────────────────────────────────────────

/**
 * The whole notebook as a PDF. `contents` maps page ids to their content;
 * `onProgress(done, total)` follows the pages.
 */
export async function exportPdf({ notebook, contents, pdf, loadAsset, onProgress }) {
  const pages = [];
  for (const [i, page] of notebook.pages.entries()) {
    onProgress?.(i, notebook.pages.length);
    const canvas = await renderPageCanvas({
      page, paper: paperOf(notebook, page), content: contents[page.id], pdf, title: notebook.title, loadAsset,
    }, PDF_PX);
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', JPEG_QUALITY)).arrayBuffer());
    pages.push({ jpeg, pxW: canvas.width, pxH: canvas.height, ptW: A4_PT_W, ptH: (A4_PT_W * page.h) / page.w });
    canvas.width = canvas.height = 0;
  }
  onProgress?.(notebook.pages.length, notebook.pages.length);
  return jpegPagesToPdf(pages);
}

/** One page as a PNG. */
export async function exportPng({ notebook, page, content, pdf, loadAsset }) {
  const canvas = await renderPageCanvas({ page, paper: paperOf(notebook, page), content, pdf, title: notebook.title, loadAsset }, PNG_PX);
  const blob = await toBlob(canvas, 'image/png');
  canvas.width = canvas.height = 0;
  return blob;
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

/** A backup of a notebook: one JSON file with everything in it. */
export async function makeBackup(uid, notebookId) {
  const { notebook, contents, pdf, assets } = await readNotebookData(uid, notebookId);
  const body = {
    format: BACKUP_FORMAT, version: 1, exportedAt: Date.now(),
    notebook, contents,
    pdf: pdf ? await toDataUrl(new Blob([pdf], { type: 'application/pdf' })) : null,
    assets: await Promise.all(assets.map(async ([id, blob]) => [id, await toDataUrl(blob)])),
  };
  return new Blob([JSON.stringify(body)], { type: 'application/json' });
}

/** Reads a backup file into data for notebookStore.writeNotebookData; throws when it is not one. */
export async function readBackup(file) {
  let body;
  try { body = JSON.parse(await file.text()); } catch { throw new Error('not-a-backup'); }
  if (body?.format !== BACKUP_FORMAT || !Array.isArray(body.notebook?.pages)) throw new Error('not-a-backup');
  return {
    notebook: body.notebook,
    contents: body.contents || {},
    pdf: body.pdf ? await fromDataUrl(body.pdf).arrayBuffer() : null,
    assets: (body.assets || []).map(([id, url]) => [id, fromDataUrl(url)]),
  };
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

/** Opens the share sheet with the file (must run from a tap); falls back to a download. */
export async function shareFile(blob, name) {
  try {
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name });
  } catch (e) {
    if (e?.name !== 'AbortError') downloadFile(blob, name);
  }
}
