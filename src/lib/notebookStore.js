/**
 * notebookStore — handwritten notebooks, kept in this browser (IndexedDB).
 * --------------------------------------------------------------------------
 * V1 of the notes tool stores everything locally, on purpose: it validates the
 * writing experience before any server storage is designed (that will be a
 * NEW location, proposed separately — nothing here touches Firestore).
 *
 * One database per account (`blokly-notebooks-{uid}`), so two accounts on the
 * same device never see each other's notes. Stores:
 *   notebooks : { id, title, kind: 'paper'|'pdf', paper: 'blank'|'lined'|'grid'|'dots',
 *                 color?, coverMotif?, folderId?, subjectId?, chapterIdx?, tags?: string[], trashedAt?,
 *                 pages: [{ id, w, h, pdfPage?, paper?, cover?: { color, motif? }, title?,
 *                           review?: { firstStudy, reviews: number[] } }],
 *                 createdAt, updatedAt }
 *               a page's `paper` overrides the notebook's (pages inserted
 *               later); `cover` makes it a cover page (`motif`: a pattern
 *               unlocked with the levels, lib/notebookCovers); `color` is the
 *               notebook's cover colour (`coverMotif` its motif, for cover pages
 *               added later), `folderId` the folder it is filed in;
 *               `subjectId` / `chapterIdx` link it to a subject (and chapter)
 *               of the account — read only, nothing is written to the
 *               subject; `trashedAt` puts it in the trash (purgeTrash deletes
 *               it for good TRASH_DAYS later); a page's `title` names it
 *               (table of contents, links), its `review` schedules it in the
 *               spaced repetition (data/repetition intervals)
 *   ink       : key `${notebookId}:${pageId}` → { strokes: Stroke[], items: Item[] }
 *   pdfs      : key notebookId → ArrayBuffer (the imported file)
 *   assets    : key `${notebookId}:${assetId}` → Blob (an image placed on a page)
 *   folders   : { id, name, createdAt } — notebooks are filed in at most one
 *   stamps    : { id, name, w, h, strokes, items, images: [[assetId, Blob]], createdAt }
 *               — reusable pieces of content the user saved (see lib/notebookStamps)
 *   history   : key `${notebookId}:${pageId}` → [{ at, strokes, items }], newest
 *               last — earlier versions of a page (addPageVersion)
 *
 * Page coordinates are resolution independent: every page is 1000 units wide,
 * its height follows its proportions (A4 for paper, the PDF page otherwise).
 *
 * Every call rejects with an Error when IndexedDB is unavailable (some private
 * modes); the page shows that instead of failing silently. A whole notebook
 * can be read out and written back (readNotebookData / writeNotebookData) for
 * backups and moving notes between devices (lib/notebookExport).
 */

const VERSION = 4; // 2: the assets store (images); 3: the folders store; 4: stamps and history
export const PAGE_W = 1000;
export const TRASH_DAYS = 30;
const DAY_MS = 86400000;
const VERSION_GAP_MS = 15 * 60 * 1000; // a page keeps a version at most this often…
const VERSIONS_MAX = 20;                // …and this many of them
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
        if (!db.objectStoreNames.contains('folders')) db.createObjectStore('folders', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('stamps')) db.createObjectStore('stamps', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('history')) db.createObjectStore('history');
      };
      req.onsuccess = () => {
        const db = req.result;
        // A newer version of the app opened in another tab: let it upgrade, reopen next time.
        db.onversionchange = () => { db.close(); dbs.delete(uid); };
        resolve(db);
      };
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

/** Saves a notebook record; `touch` (default) marks it as just edited. */
export function saveNotebook(uid, notebook, touch = true) {
  const nb = touch ? { ...notebook, updatedAt: Date.now() } : notebook;
  return tx(uid, ['notebooks'], 'readwrite', s => req(s.notebooks.put(nb))).then(() => nb);
}

// ── Trash ───────────────────────────────────────────────────────────────────

/** Puts a notebook in the trash: hidden from the library, restorable for TRASH_DAYS days. */
export const trashNotebook = (uid, nb) => saveNotebook(uid, { ...nb, trashedAt: Date.now() }, false);

/** Takes a notebook out of the trash, as it was. */
export function restoreNotebook(uid, nb) {
  const back = { ...nb };
  delete back.trashedAt;
  return saveNotebook(uid, back, false);
}

/** Days left before a notebook in the trash is deleted for good (at least 0). */
export const trashDaysLeft = (nb, now = Date.now()) =>
  Math.max(0, Math.ceil((nb.trashedAt + TRASH_DAYS * DAY_MS - now) / DAY_MS));

/** Deletes for good the notebooks that have been in the trash longer than TRASH_DAYS; resolves to how many. */
export async function purgeTrash(uid, now = Date.now()) {
  const old = (await listNotebooks(uid)).filter(nb => nb.trashedAt && now - nb.trashedAt > TRASH_DAYS * DAY_MS);
  for (const nb of old) await deleteNotebook(uid, nb.id);
  return old.length;
}

/** A paper notebook with one empty page, after a cover page when `cover` (in `color`); filed in `folderId` if given. */
export function createPaperNotebook(uid, { title, paper, color, cover = false, folderId = null }) {
  const now = Date.now();
  const pages = [{ id: newId(), w: PAGE_W, h: A4_H }];
  if (cover) pages.unshift({ id: newId(), w: PAGE_W, h: A4_H, cover: { color } });
  const nb = { id: newId(), title, kind: 'paper', paper, color, createdAt: now, pages };
  if (folderId) nb.folderId = folderId;
  return saveNotebook(uid, nb);
}

/**
 * A notebook made from a PDF: one page per PDF page, sized like it.
 * `sizes` are the PDF pages' [width, height] at scale 1. The bytes are stored
 * with it (a copy: pdf.js may take ownership of the buffer it is given).
 */
export async function createPdfNotebook(uid, { title, bytes, sizes, folderId = null }) {
  const now = Date.now();
  const nb = {
    id: newId(), title, kind: 'pdf', paper: 'blank', createdAt: now, updatedAt: now,
    pages: sizes.map(([w, h], i) => ({ id: newId(), w: PAGE_W, h: Math.round(PAGE_W * h / w), pdfPage: i + 1 })),
  };
  if (folderId) nb.folderId = folderId;
  await tx(uid, ['notebooks', 'pdfs'], 'readwrite', s => {
    s.notebooks.put(nb);
    s.pdfs.put(bytes.slice(0), nb.id);
  });
  return nb;
}

/** Deletes a notebook, its ink and its PDF. */
export async function deleteNotebook(uid, id) {
  const nb = await getNotebook(uid, id);
  return tx(uid, ['notebooks', 'ink', 'pdfs', 'assets', 'history'], 'readwrite', s => {
    s.notebooks.delete(id);
    s.pdfs.delete(id);
    s.assets.delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
    s.history.delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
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

/** Forgets what was written on a page, and its earlier versions (the page was deleted). */
export function deletePageContent(uid, notebookId, pageId) {
  return tx(uid, ['ink', 'history'], 'readwrite', s => {
    s.ink.delete(`${notebookId}:${pageId}`);
    s.history.delete(`${notebookId}:${pageId}`);
  });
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

// ── Folders ─────────────────────────────────────────────────────────────────

export async function listFolders(uid) {
  const all = await tx(uid, ['folders'], 'readonly', s => req(s.folders.getAll()));
  return (all || []).sort((a, b) => a.name.localeCompare(b.name));
}

export function saveFolder(uid, folder) {
  return tx(uid, ['folders'], 'readwrite', s => req(s.folders.put(folder))).then(() => folder);
}

export const createFolder = (uid, name) => saveFolder(uid, { id: newId(), name, createdAt: Date.now() });

/** Deletes a folder; the notebooks filed in it move back to the library, untouched. */
export function deleteFolder(uid, id) {
  return tx(uid, ['folders', 'notebooks'], 'readwrite', async s => {
    s.folders.delete(id);
    const all = await req(s.notebooks.getAll());
    for (const nb of all) {
      if (nb.folderId !== id) continue;
      const unfiled = { ...nb };
      delete unfiled.folderId;
      s.notebooks.put(unfiled);
    }
  });
}

// ── Page history ────────────────────────────────────────────────────────────

const sameContent = (a, b) => a && b && JSON.stringify([a.strokes, a.items]) === JSON.stringify([b.strokes, b.items]);

/**
 * Keeps a version of a page, unless the last one is less than VERSION_GAP_MS
 * old (`force` ignores that) or identical; the oldest go past VERSIONS_MAX.
 * An empty page is not worth a version. Resolves to whether one was kept.
 */
export function addPageVersion(uid, notebookId, pageId, { strokes, items }, force = false) {
  if (!strokes.length && !items.length) return Promise.resolve(false);
  const key = `${notebookId}:${pageId}`;
  return tx(uid, ['history'], 'readwrite', async s => {
    const list = (await req(s.history.get(key))) || [];
    const last = list[list.length - 1];
    const now = Date.now();
    if (last && (sameContent(last, { strokes, items }) || (!force && now - last.at < VERSION_GAP_MS))) return false;
    s.history.put([...list, { at: now, strokes, items }].slice(-VERSIONS_MAX), key);
    return true;
  });
}

/** The kept versions of a page, newest first: [{ at, strokes, items }]. */
export async function listPageVersions(uid, notebookId, pageId) {
  const list = await tx(uid, ['history'], 'readonly', s => req(s.history.get(`${notebookId}:${pageId}`)));
  return [...(list || [])].reverse();
}

// ── Stamps ──────────────────────────────────────────────────────────────────

/** The user's stamps, newest first. */
export async function listStamps(uid) {
  const all = await tx(uid, ['stamps'], 'readonly', s => req(s.stamps.getAll()));
  return (all || []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveStamp(uid, stamp) {
  return tx(uid, ['stamps'], 'readwrite', s => req(s.stamps.put(stamp))).then(() => stamp);
}

export function deleteStamp(uid, id) {
  return tx(uid, ['stamps'], 'readwrite', s => req(s.stamps.delete(id)));
}

// ── Whole notebooks (backups) ───────────────────────────────────────────────

/** Everything a notebook is made of: { notebook, contents: { pageId: content }, pdf, assets: [[assetId, Blob]] }. */
export async function readNotebookData(uid, id) {
  return tx(uid, ['notebooks', 'ink', 'pdfs', 'assets'], 'readonly', async s => {
    const notebook = await req(s.notebooks.get(id));
    if (!notebook) throw new Error('missing');
    const contents = {};
    for (const p of notebook.pages) {
      const rec = await req(s.ink.get(`${id}:${p.id}`));
      contents[p.id] = { strokes: rec?.strokes || [], items: rec?.items || [] };
    }
    const pdf = (await req(s.pdfs.get(id))) || null;
    const range = IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);
    const keys = await req(s.assets.getAllKeys(range));
    const blobs = await req(s.assets.getAll(range));
    const assets = keys.map((k, i) => [k.slice(id.length + 1), blobs[i]]);
    return { notebook, contents, pdf, assets };
  });
}

/** Stores a notebook read by readNotebookData (from a backup) as a new one, filed in `folderId`; resolves to it. */
export async function writeNotebookData(uid, { notebook, contents, pdf, assets }, folderId = null) {
  const now = Date.now();
  const nb = { ...notebook, id: newId(), createdAt: now, updatedAt: now };
  delete nb.folderId; // folders are this device's
  delete nb.trashedAt;
  if (folderId) nb.folderId = folderId;
  await tx(uid, ['notebooks', 'ink', 'pdfs', 'assets'], 'readwrite', s => {
    s.notebooks.put(nb);
    for (const p of nb.pages) s.ink.put(contents[p.id] || { strokes: [], items: [] }, `${nb.id}:${p.id}`);
    if (pdf) s.pdfs.put(pdf, nb.id);
    for (const [assetId, blob] of assets) s.assets.put(blob, `${nb.id}:${assetId}`);
  });
  return nb;
}
