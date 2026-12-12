/**
 * URLs for files served from `public/`.
 * --------------------------------------------------------------------------
 * The app is published at the root of https://bloklystudy.app/ (base '/').
 *
 * Vite rewrites asset URLs it can see (imports, index.html), but not plain
 * strings in JavaScript. Every public file referenced from code goes through
 * `asset()`, which prefixes the base configured in vite.config.js
 * (`import.meta.env.BASE_URL`), so the app keeps working if it is ever served
 * from a sub-path again.
 *
 *   asset('soso/pouce.png')  →  '/soso/pouce.png'
 */

/** Resolve a path inside `public/` against the deployment base. */
export function asset(path) {
  return `${import.meta.env.BASE_URL}${String(path).replace(/^\/+/, '')}`;
}
