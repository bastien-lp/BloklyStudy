/**
 * notebookStore — handwritten notebooks, kept in this browser (IndexedDB).
 * --------------------------------------------------------------------------
 * V1 of the notes tool stores everything locally, on purpose: it validates the
 * writing experience before any server storage is designed (that will be a
 * NEW location, proposed separately — nothing here touches Firestore).
 *
 * One database per account (`blokly-notebooks-{uid}`), so two accounts on the
 * same device never see each other's notes. Three stores:
 *   notebooks : { id, title, kind: 'paper'|'pdf', paper: 'blank'|'lined'|'grid',
 *                 pages: [{ id, w, h, pdfPage? }], createdAt, updatedAt }
 *   ink       : key `${notebookId}:${pageId}` → { strokes: Stroke[], items: Item[] }
 *   pdfs      : key notebookId → ArrayBuffer (the imported file)
 *   assets    : key `${notebookId}:${assetId}` → Blob (an image placed on a page)
 *
 * Page coordinates are resolution independent: every page is 1000 units wide,
 * its height follows its proportions (A4 for paper, the PDF page otherwise).
 *
 * Every call rejects with an Error when IndexedDB is unavailable (some private
 * modes); the page shows that instead of failing silently.
 */

const VERSION = 2; // 2: the assets store (images)
export const PAGE_W = 1000;
export const A4_H = Math.round(PAGE_W * Math.SQRT2); // 1414

const dbs = new Map(); // uid → Promise<IDBDatabase>

function open(uid) {
  if (!dbs.has(uid)) {
    const p = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('indexeddb-unavailable')); return; }
      const req = indexedDB.open(`blokly-notebooks-${uid}`, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('notebooks')) db.createObjectStore('notebooks', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('ink')) db.createObjectStore('ink');
        if (!db.objectStoreNames.contains('pdfs')) db.createObjectStore('pdfs');
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('indexeddb-open-failed'));
    });
    p.catch(() => dbs.delete(uid)); // allow a retry
    dbs.set(uid, p);
  }
  return dbs.get(uid);
}

/** Runs `fn(stores)` in one transaction and resolves with its result once committed. */
async function tx(uid, names, mode, fn) {
  const db = await open(uid);
  return new Promise((resolve, reject) => {
    const t = db.transaction(names, mode);
    const stores = Object.fromEntries(names.map(n => [n, t.objectStore(n)]));
    let result;
    Promise.resolve(fn(stores)).then(r => { result = r; }, reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('transaction-aborted'));
  });
}

const req = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

/** Asks the browser not to evict this site's storage (best effort). */
export function askPersistentStorage() {
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* unsupported */ }
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** All notebooks, most recently edited first. */
export async function listNotebooks(uid) {
  const all = await tx(uid, ['notebooks'], 'readonly', s => req(s.notebooks.getAll()));
  return (all || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getNotebook(uid, id) {
  return tx(uid, ['notebooks'], 'readonly', s => req(s.notebooks.get(id)));
}

export function saveNotebook(uid, notebook) {
  const nb = { ...notebook, updatedAt: Date.now() };
  return tx(uid, ['notebooks'], 'readwrite', s => req(s.notebooks.put(nb))).then(() => nb);
}

/** A paper notebook with one empty page. */
export function createPaperNotebook(uid, { title, paper }) {
  const now = Date.now();
  return saveNotebook(uid, {
    id: newId(), title, kind: 'paper', paper, createdAt: now,
    pages: [{ id: newId(), w: PAGE_W, h: A4_H }],
  });
}

/**
 * A notebook made from a PDF: one page per PDF page, sized like it.
 * `sizes` are the PDF pages' [width, height] at scale 1. The bytes are stored
 * with it (a copy: pdf.js may take ownership of the buffer it is given).
 */
export async function createPdfNotebook(uid, { title, bytes, sizes }) {
  const now = Date.now();
  const nb = {
    id: newId(), title, kind: 'pdf', paper: 'blank', createdAt: now, updatedAt: now,
    pages: sizes.map(([w, h], i) => ({ id: newId(), w: PAGE_W, h: Math.round(PAGE_W * h / w), pdfPage: i + 1 })),
  };
  await tx(uid, ['notebooks', 'pdfs'], 'readwrite', s => {
    s.notebooks.put(nb);
    s.pdfs.put(bytes.slice(0), nb.id);
  });
  return nb;
}

/** Deletes a notebook, its ink and its PDF. */
export async function deleteNotebook(uid, id) {
  const nb = await getNotebook(uid, id);
  return tx(uid, ['notebooks', 'ink', 'pdfs', 'assets'], 'readwrite', s => {
    s.notebooks.delete(id);
    s.pdfs.delete(id);
    s.assets.delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
    for (const p of nb?.pages || []) s.ink.delete(`${id}:${p.id}`);
  });
}

/** Stores an image for a notebook; resolves to its asset id. */
export async function saveAsset(uid, notebookId, blob) {
  const assetId = newId();
  await tx(uid, ['assets'], 'readwrite', s => req(s.assets.put(blob, `${notebookId}:${assetId}`)));
  return assetId;
}

export function loadAsset(uid, notebookId, assetId) {
  return tx(uid, ['assets'], 'readonly', s => req(s.assets.get(`${notebookId}:${assetId}`)));
}

export function loadPdfBytes(uid, id) {
  return tx(uid, ['pdfs'], 'readonly', s => req(s.pdfs.get(id)));
}

/**
 * What is written on a page: { strokes, items } (items: text and images).
 * Pages saved before items existed hold only strokes; they read the same.
 */
export async function loadPageContent(uid, notebookId, pageId) {
  const rec = await tx(uid, ['ink'], 'readonly', s => req(s.ink.get(`${notebookId}:${pageId}`)));
  return { strokes: rec?.strokes || [], items: rec?.items || [] };
}

export function savePageContent(uid, notebookId, pageId, { strokes, items }) {
  return tx(uid, ['ink'], 'readwrite', s => req(s.ink.put({ strokes, items }, `${notebookId}:${pageId}`)));
}
