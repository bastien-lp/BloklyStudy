/**
 * notebookObjects — page objects that do something when tapped, and the
 * contents page.
 * --------------------------------------------------------------------------
 * Items of a page's content, next to text boxes and images (notebookItems):
 *   mask: { id, type: 'mask', x, y, w, h, color }
 *         a coloured cover laid over a definition or a result (mode cache):
 *         it hides what is under it until a tap reveals it; another tap hides
 *         it again. Which masks are revealed is kept for the visit only.
 *   note: { id, type: 'note', x, y, w, h, kind: 'comment' | 'question', text, done?, at }
 *         a comment or a question pinned on a spot of a page; a tap opens it.
 *         `at` is when it was pinned (ms); a question can be marked answered.
 *   link: { id, type: 'link', x, y, w, h, target }
 *         "see page 12": a tap goes to the page whose id is `target`. Its label
 *         is that page's title or number as they are now, so it follows the
 *         page when pages move.
 * A contents page (`page.toc: true`) lists the notebook's titled pages
 * (`page.title`), always up to date; a tap on a line goes to that page.
 *
 * They are tapped with any tool but the lasso (which selects them, to move,
 * resize or delete them like any item) and in reading mode. NotebookPage, the
 * pages panel and the exports draw them; notes stay out of exports and
 * captures (they are the user's own remarks).
 */

import { newId } from './notebookStore';

/** The colours a mask can take (soft, like coloured paper laid on the sheet). */
export const MASK_COLORS = ['#E3A23B', '#7E9F65', '#5F87B0', '#C46A55', '#8E78B0'];
export const NOTE_SIZE = 44;     // a pin's side, page units
export const LINK_H = 48;        // a link's height, page units
export const LINK_FONT = 21;
export const LINK_INK = '#2F5C8A';
export const NOTE_COLORS = { comment: '#4F7FB0', question: '#C9822A', done: '#7C8B7A' };
const LINK_PAD = 64;             // room for the arrow and the margins of a link's label
const LINK_MAX_W = 640;

export const isPageObject = it => it.type === 'mask' || it.type === 'note' || it.type === 'link';

/** A mask covering the box [x0, y0, x1, y1]. */
export const newMask = ([x0, y0, x1, y1], color) => ({ id: newId(), type: 'mask', x: x0, y: y0, w: x1 - x0, h: y1 - y0, color });

/** A note pinned at (x, y): its pin is centred there. */
export const newNote = ([x, y], kind) => ({
  id: newId(), type: 'note', x: x - NOTE_SIZE / 2, y: y - NOTE_SIZE / 2, w: NOTE_SIZE, h: NOTE_SIZE, kind, text: '', at: Date.now(),
});

let measureCtx = null;
/** The width a link needs for `label` (page units). */
export function linkWidth(label) {
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = `600 ${LINK_FONT}px system-ui, sans-serif`;
  return Math.min(LINK_MAX_W, Math.ceil(measureCtx.measureText(label).width) + LINK_PAD);
}

/** A link to the page `target`, centred on (x, y). */
export function newLink([x, y], target, label) {
  const w = linkWidth(label);
  return { id: newId(), type: 'link', x: x - w / 2, y: y - LINK_H / 2, w, h: LINK_H, target };
}

/**
 * The label of a link to `pageId`: its title and number, or its number alone;
 * null when the page is gone. `t` is the i18n function.
 */
export function pageLabel(pages, pageId, t) {
  const i = pages.findIndex(p => p.id === pageId);
  if (i < 0) return null;
  const title = pages[i].title?.trim();
  return title ? t('notebooks.linkTitled', { title, page: i + 1 }) : t('notebooks.pageNumber', { page: i + 1 });
}

// ── Contents page ───────────────────────────────────────────────────────────

/** Where a contents page puts its heading and its lines (page units). */
export const TOC = { left: 90, right: 910, headingY: 150, top: 250, row: 60, size: 25, headingSize: 46, bottom: 90 };

/**
 * The lines of a contents page: the notebook's titled pages (contents pages
 * apart), as many as fit, each { pageId, number, title, y } (y: the middle
 * of its line).
 */
export function tocEntries(pages, tocPage) {
  const fit = Math.max(0, Math.floor((tocPage.h - TOC.bottom - TOC.top) / TOC.row));
  const out = [];
  pages.forEach((p, i) => {
    if (!p.title?.trim() || p.toc || out.length >= fit) return;
    out.push({ pageId: p.id, number: i + 1, title: p.title.trim(), y: TOC.top + out.length * TOC.row + TOC.row / 2 });
  });
  return out;
}

/** The pages with a title, for the contents (in the pages panel): [{ page, index }]. */
export const titledPages = pages => pages.map((page, index) => ({ page, index })).filter(({ page }) => page.title?.trim() && !page.toc);

// ── Taps ────────────────────────────────────────────────────────────────────

/**
 * What a tap at (x, y) of `page` (page units) uses: a note, a link, a mask
 * (topmost first) or a line of a contents page —
 * { kind: 'note' | 'link' | 'mask', item } | { kind: 'toc', pageId } — or
 * null. `reach` widens the targets (page units).
 */
export function objectAt(page, content, pages, [x, y], reach = 0) {
  const items = content?.items || [];
  const inBox = it => x >= it.x - reach && x <= it.x + it.w + reach && y >= it.y - reach && y <= it.y + it.h + reach;
  for (const kind of ['note', 'link', 'mask']) {
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].type === kind && inBox(items[i])) return { kind, item: items[i] };
    }
  }
  if (page?.toc && x >= TOC.left - reach && x <= TOC.right + reach) {
    const line = tocEntries(pages, page).find(e => Math.abs(y - e.y) <= TOC.row / 2);
    if (line) return { kind: 'toc', pageId: line.pageId };
  }
  return null;
}

/** Every note of a notebook, for the pages panel: [{ page, index, note }], open questions first. */
export function notebookNotes(pages, contents) {
  const out = [];
  pages.forEach((page, index) => {
    for (const it of contents[page.id]?.items || []) if (it.type === 'note') out.push({ page, index, note: it });
  });
  const rank = n => (n.kind === 'question' && !n.done ? 0 : n.done ? 2 : 1);
  return out.sort((a, b) => rank(a.note) - rank(b.note) || a.index - b.index || a.note.at - b.note.at);
}
