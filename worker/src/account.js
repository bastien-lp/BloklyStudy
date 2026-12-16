/**
 * The whole of an account, as this worker knows it — export and deletion (GDPR).
 * --------------------------------------------------------------------------
 * Routes (behind the Firebase ID token check done by the router; the uid is the
 * token's, so nobody can read or erase someone else's data):
 *   GET    /account          { ready: true } — asked by the app BEFORE it erases
 *                            anything anywhere, to be sure this part will answer
 *   GET    /account/export   everything below, as plain objects
 *   DELETE /account          erases it all; needs a recent sign-in
 *
 * The app calls DELETE before it erases `users/{uid}/data/calendars`: that
 * document is how the kept copies of the imported calendars are found.
 *
 * Running DELETE again after a failure is safe: files go first, rows last, and
 * erasing what is already gone does nothing.
 *
 * ERASED: files and thumbnails (R2), documents, shares, library entries with
 * what others wrote on them, my own likes / favourites / ratings / comments /
 * reports on other entries (their counters are recomputed), highlights, followed
 * schools, devices, preferences, reminders, announcement keys, daily counters
 * and calendar copies (KV).
 * LEFT: my uid in other people's mute lists. It is their setting, invisible to
 * me, and points to nothing once the account is gone.
 *
 * ADDING A TABLE OR A KEY with a uid in it? Add it here, twice, and to
 * docs/data-inventory.md.
 */

import { fail, ok } from './docs.js';
import { feedCopyKey, readUserCalendars } from './userCalendars.js';

/** Erasing asks for a password or a Google sign-in this recent. */
const RECENT_SIGN_IN_SEC = 30 * 60;
const R2_DELETE_MAX = 1000; // keys per call

export const accountRoutes = [
  ['GET', /^\/account$/, getStatus],
  ['GET', /^\/account\/export$/, exportAccount],
  ['DELETE', /^\/account$/, deleteAccount],
];

function getStatus({ env }) {
  return env.DB ? ok({ ready: true }) : fail('account_unavailable', 503);
}

// ── Export ──

/** One query per heading of the export. Every `?` is the uid. */
const EXPORT_QUERIES = {
  documents: `SELECT id, name, kind, mime, file_size, subject_id, chapter_idx, created_at
                FROM documents WHERE owner_uid = ? ORDER BY created_at`,
  groupShares: 'SELECT group_id, doc_id, shared_by_pseudo, shared_at FROM group_shares WHERE shared_by = ?',
  libraryEntries: `SELECT doc_id, author_pseudo, title, subject, school, level, language, description,
                          published_at, updated_at, views, likes, rating_sum, rating_count, comment_count, hidden
                     FROM library_entries WHERE owner_uid = ?`,
  libraryLikes: 'SELECT doc_id, created_at FROM library_likes WHERE uid = ?',
  librarySaves: 'SELECT doc_id, created_at FROM library_saves WHERE uid = ?',
  libraryRatings: 'SELECT doc_id, stars, created_at FROM library_ratings WHERE uid = ?',
  libraryComments: 'SELECT id, doc_id, pseudo, body, created_at FROM library_comments WHERE uid = ?',
  libraryReports: 'SELECT doc_id, reason, created_at FROM library_reports WHERE uid = ?',
  libraryCommentReports: 'SELECT comment_id, created_at FROM library_comment_reports WHERE uid = ?',
  followedSchools: 'SELECT school_label, created_at FROM school_follows WHERE uid = ?',
  annotations: `SELECT doc_id, page, quote, color, note, subject_id, chapter_idx, created_at, updated_at
                  FROM doc_annotations WHERE uid = ?`,
  // The devices' encryption keys are left out: they are secrets, not information.
  notificationDevices: 'SELECT endpoint, lang, created_at, last_ok_at FROM push_subscriptions WHERE uid = ?',
  notificationSettings: 'SELECT prefs, lang, updated_at FROM notification_prefs WHERE uid = ?',
  scheduledReminders: 'SELECT send_at, kind, title, body FROM scheduled_notifications WHERE uid = ? ORDER BY send_at',
};

/** Epoch milliseconds read better as dates in a file made to be opened. */
function readable(row) {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => {
    if (/_at$/.test(k) && Number.isFinite(v)) return [k, new Date(v).toISOString()];
    if (k === 'prefs') { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } }
    return [k, v];
  }));
}

async function exportAccount({ env, uid }) {
  if (!env.DB) return fail('account_unavailable', 503);
  const names = Object.keys(EXPORT_QUERIES);
  const rows = await env.DB.batch(names.map(n => env.DB.prepare(EXPORT_QUERIES[n]).bind(uid)));
  const data = Object.fromEntries(names.map((n, i) => [n, rows[i].results.map(readable)]));
  data.dailyCounters = await readCounters(env, uid);
  return ok(data);
}

// ── Daily counters (KV) ──

/** Every per-day counter that carries the uid. They expire after two days. */
const COUNTER_PREFIXES = ['ai:flashcards', 'docs:uploads', 'library:comments', 'notify:group'];

function counterKeys(uid, now = Date.now()) {
  const days = [0, 1, 2].map(n => new Date(now - n * 86_400_000).toISOString().slice(0, 10));
  return COUNTER_PREFIXES.flatMap(p => days.map(day => `${p}:${uid}:${day}`));
}

async function readCounters(env, uid) {
  if (!env.KV) return {};
  const entries = await Promise.all(counterKeys(uid).map(async key => [key.replace(`:${uid}`, ''), await env.KV.get(key)]));
  return Object.fromEntries(entries.filter(([, v]) => v !== null).map(([k, v]) => [k, Number(v)]));
}

// ── Deletion ──

/** When the caller last proved who they are. The token was verified by the router. */
function signedInAt(idToken) {
  const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return Number(JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))).auth_time) || 0;
}

async function deleteAccount({ env, uid, idToken }) {
  if (!env.DB) return fail('account_unavailable', 503);
  if (Date.now() / 1000 - signedInAt(idToken) > RECENT_SIGN_IN_SEC) return fail('recent_login_required', 403);

  await deleteCalendarCopies(env, uid, idToken);
  await deleteFiles(env, uid);
  if (env.KV) await Promise.all(counterKeys(uid).map(key => env.KV.delete(key)));
  await env.DB.batch(deletionStatements(env, uid));
  return ok({ deleted: true });
}

/** The copies of a feed are found by its address, which only `data/calendars` holds. */
async function deleteCalendarCopies(env, uid, idToken) {
  if (!env.KV) return;
  const calendars = await readUserCalendars(uid, idToken, env.FIREBASE_PROJECT_ID);
  for (const { url } of calendars) if (url) await env.KV.delete(await feedCopyKey(url));
}

/** Everything stored under my uid, including a file whose row was lost. */
async function deleteFiles(env, uid) {
  if (!env.DOCS) return;
  for (const prefix of [`docs/${uid}/`, `thumbs/${uid}/`]) {
    for (;;) {
      const { objects } = await env.DOCS.list({ prefix, limit: R2_DELETE_MAX });
      if (!objects.length) break;
      await env.DOCS.delete(objects.map(o => o.key));
    }
  }
}

/**
 * One transaction. Others' counters are recomputed WITHOUT me before my rows go:
 * afterwards, nothing would say which entries they were on. One statement covers
 * every entry, which also keeps the whole batch within D1's free query limit.
 */
function deletionStatements(env, uid) {
  const run = sql => env.DB.prepare(sql).bind(uid);
  const mine = '(SELECT id FROM documents WHERE owner_uid = ?1)';
  return [
    run(`UPDATE library_entries
            SET likes = (SELECT COUNT(*) FROM library_likes k WHERE k.doc_id = library_entries.doc_id AND k.uid != ?1)
          WHERE doc_id IN (SELECT doc_id FROM library_likes WHERE uid = ?1)`),
    run(`UPDATE library_entries
            SET rating_sum   = (SELECT COALESCE(SUM(stars), 0) FROM library_ratings r WHERE r.doc_id = library_entries.doc_id AND r.uid != ?1),
                rating_count = (SELECT COUNT(*) FROM library_ratings r WHERE r.doc_id = library_entries.doc_id AND r.uid != ?1)
          WHERE doc_id IN (SELECT doc_id FROM library_ratings WHERE uid = ?1)`),
    run(`UPDATE library_entries
            SET comment_count = (SELECT COUNT(*) FROM library_comments c WHERE c.doc_id = library_entries.doc_id AND c.hidden = 0 AND c.uid != ?1)
          WHERE doc_id IN (SELECT doc_id FROM library_comments WHERE uid = ?1)`),

    // My library entries, and what others left on them.
    run(`DELETE FROM library_fts WHERE doc_id IN ${mine}`),
    run(`DELETE FROM library_comment_reports
          WHERE uid = ?1
             OR comment_id IN (SELECT id FROM library_comments WHERE uid = ?1 OR doc_id IN ${mine})`),
    run(`DELETE FROM library_comments WHERE uid = ?1 OR doc_id IN ${mine}`),
    run(`DELETE FROM library_likes WHERE uid = ?1 OR doc_id IN ${mine}`),
    run(`DELETE FROM library_saves WHERE uid = ?1 OR doc_id IN ${mine}`),
    run(`DELETE FROM library_ratings WHERE uid = ?1 OR doc_id IN ${mine}`),
    run(`DELETE FROM library_reports WHERE uid = ?1 OR doc_id IN ${mine}`),
    run('DELETE FROM library_entries WHERE owner_uid = ?1'),

    // My documents.
    run(`DELETE FROM doc_annotations WHERE uid = ?1 OR doc_id IN ${mine}`),
    run(`DELETE FROM group_shares WHERE shared_by = ?1 OR doc_id IN ${mine}`),
    run('DELETE FROM documents WHERE owner_uid = ?1'),

    // My settings, devices and reminders.
    run('DELETE FROM school_follows WHERE uid = ?1'),
    run('DELETE FROM push_subscriptions WHERE uid = ?1'),
    run('DELETE FROM notification_prefs WHERE uid = ?1'),
    run('DELETE FROM scheduled_notifications WHERE uid = ?1'),
    run('DELETE FROM notify_sent WHERE instr(key, ?1) > 0'),
  ];
}
