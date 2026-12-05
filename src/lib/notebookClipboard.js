/**
 * notebookClipboard — the zone last captured in a notebook.
 * --------------------------------------------------------------------------
 * The editor's capture tool frames a zone of a page and turns it into a
 * picture (notebookExport.captureArea). The picture is kept here, outside
 * the editor, so it can be pasted on any page of any notebook during this
 * visit — the editor is mounted again for each notebook tab. Nothing is
 * stored: a capture lives in memory until a new one replaces it, it is
 * discarded, or the app is closed.
 *
 * A clip is { blob, url, w, h }: the PNG, an object URL to show it, and the
 * size of the zone in page units (a paste keeps it at its original size).
 */

let clip = null;
const assetIds = new Map(); // notebookId → the asset the clip was saved as there

/** The clip, or null. */
export const getClip = () => clip;

/** Replaces the clip (null: discards it); the previous one's URL is let go. */
export function setClip(next) {
  if (clip?.url && clip.url !== next?.url) URL.revokeObjectURL(clip.url);
  clip = next;
  assetIds.clear();
}

/**
 * The asset id of the clip in a notebook: saved there the first time it is
 * pasted (`save(blob)` resolves to the new id), reused afterwards.
 */
export async function clipAsset(notebookId, save) {
  if (!clip) throw new Error('no-clip');
  if (assetIds.has(notebookId)) return assetIds.get(notebookId);
  const owner = clip;
  const id = await save(owner.blob);
  if (clip === owner) assetIds.set(notebookId, id); // not replaced meanwhile
  return id;
}
