/**
 * Writes the privacy policy and the legal notice into public/, in every language.
 * --------------------------------------------------------------------------
 *   node scripts/build-legal-pages.mjs      (also run by `npm run build`)
 *
 * In:  src/legal/content/{lang}.js  the texts
 *      src/legal/identity.js        who runs the site (placeholders to fill in)
 *      src/legal/policy.js          version date, minimum age, addresses
 * Out: public/confidentialite/index.html, public/privacy/index.html, …
 *      (do not edit those: they are overwritten)
 *
 * WHY STATIC PAGES rather than screens of the app: GitHub Pages serves files, so
 * https://bloklystudy.app/confidentialite only answers if a file is there. They
 * also open at once, without an account, without JavaScript, and for crawlers.
 *
 * Look: the landing page's (Aube palette, Fraunces and DM Sans from
 * public/fonts), with the logo's three blocks for the three key points.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDENTITY } from '../src/legal/identity.js';
import { LEGAL_LANGS, LEGAL_PATHS, MIN_AGE, POLICY_VERSION, REPORT_RETENTION_MONTHS } from '../src/legal/policy.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://bloklystudy.app';
const LANG_NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch' };
const PLACEHOLDER = /\[[^\]]*\p{Lu}{2}[^\]]*\](?!\()/gu;

const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pageUrl = (page, lang) => `/${LEGAL_PATHS[page][lang]}/`;

/** "2026-12-15" → "15 décembre 2026", in the page's language. */
function longDate(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number);
  const locale = { fr: 'fr-BE', en: 'en-GB', es: 'es-ES', de: 'de-DE' }[lang];
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

/** Fills {tokens}, then turns the small markup (see content/fr.js) into HTML. */
function makeInline(lang) {
  const values = {
    ...IDENTITY,
    minAge: MIN_AGE,
    reportMonths: REPORT_RETENTION_MONTHS,
    date: longDate(POLICY_VERSION, lang),
    privacyUrl: pageUrl('privacy', lang),
  };
  const isEmail = /^[^\s@[\]]+@[^\s@[\]]+$/;
  return text => {
    const filled = String(text).replace(/\{(\w+)\}/g, (whole, key) => {
      if (!(key in values)) throw new Error(`Unknown token ${whole} (${lang})`);
      return key === 'email' && isEmail.test(values.email) ? `[${values.email}](mailto:${values.email})` : String(values[key]);
    });
    return escapeHtml(filled)
      .replace(PLACEHOLDER, m => `<mark>${m}</mark>`)
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => `<a href="${href}">${label}</a>`)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  };
}

function renderBlock(block, inline) {
  if (typeof block === 'string') return `<p>${inline(block)}</p>`;
  if (block.note) return `<p class="note">${inline(block.note)}</p>`;
  if (block.list) return `<ul>\n${block.list.map(item => `<li>${inline(item)}</li>`).join('\n')}\n</ul>`;
  if (block.facts) return `<dl>\n${block.facts.map(([k, v]) => `<div><dt>${inline(k)}</dt><dd>${inline(v)}</dd></div>`).join('\n')}\n</dl>`;
  if (block.table) {
    const { head, rows } = block.table;
    // data-label: on a phone each row becomes a small stack, headed by its column names.
    const body = rows.map(row => `<tr>${row.map((cell, i) => `<td data-label="${escapeHtml(head[i])}">${inline(cell)}</td>`).join('')}</tr>`);
    return `<table>\n<thead><tr>${head.map(h => `<th scope="col">${inline(h)}</th>`).join('')}</tr></thead>\n<tbody>\n${body.join('\n')}\n</tbody>\n</table>`;
  }
  throw new Error(`Unknown block: ${JSON.stringify(block).slice(0, 80)}`);
}

const STYLE = `
:root{--paper:#FAF8F3;--tint:#F5EDE2;--line:rgba(150,90,20,.18);--ink:#1A1612;--text:#5A4020;--muted:#7A6142;--accent:#A24A08;--green:#1FB557;--yellow:#F4C017;--red:#E8473C}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:1.5rem;background:var(--paper)}
body{margin:0;color:var(--text);font:400 1.0625rem/1.65 'DM Sans',system-ui,-apple-system,'Segoe UI',sans-serif;-webkit-font-smoothing:antialiased;overflow-wrap:break-word}
a{color:var(--accent);text-underline-offset:3px}
a:hover{color:var(--ink)}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:6px}
.wrap{max-width:1080px;margin:0 auto;padding:0 clamp(1.25rem,4vw,2.5rem)}
.skip{position:absolute;left:1rem;top:-4rem;padding:.6rem 1rem;border-radius:10px;background:var(--ink);color:#F6EFE4}
.skip:focus{top:1rem;color:#F6EFE4}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem 1.5rem;padding-top:1.5rem;padding-bottom:1.5rem}
.brand{display:inline-flex;align-items:center;gap:.7rem;color:var(--ink);text-decoration:none;font-weight:600;font-size:.95rem;letter-spacing:.24em;min-height:44px}
.langs{display:flex;flex-wrap:wrap;gap:.25rem 1rem;margin:0;padding:0;list-style:none;font-size:.95rem}
.langs a{display:inline-flex;align-items:center;min-height:44px}
.langs a[aria-current]{color:var(--ink);font-weight:700;text-decoration:none}
h1,h2{font-family:Fraunces,Georgia,'Times New Roman',serif;color:var(--ink);font-weight:600;letter-spacing:-.015em;margin:0;text-wrap:balance}
h1{font-size:clamp(2.3rem,6vw,3.8rem);line-height:1.04}
h2{font-size:clamp(1.45rem,2.6vw,1.9rem);line-height:1.15;margin-bottom:1rem}
header.hero{padding-top:clamp(2rem,6vw,4.5rem);padding-bottom:clamp(2.5rem,6vw,4rem)}
.hero .lead{font-size:clamp(1.1rem,1.8vw,1.28rem);line-height:1.6;max-width:40rem;margin:1.4rem 0 0}
.version{margin:1rem 0 0;color:var(--muted);font-size:.95rem}
.brief{list-style:none;margin:2.25rem 0 0;padding:0;display:grid;gap:.85rem;color:var(--ink);font-weight:500}
.brief li{display:grid;grid-template-columns:auto 1fr;gap:1rem;align-items:start;margin-left:var(--step,0)}
.brief li::before{content:'';width:58px;height:14px;margin-top:.42rem;border-radius:5px;background:linear-gradient(90deg,transparent 12%,rgba(255,255,255,.38) 12% 41%,transparent 41%) center/100% 3px no-repeat var(--c)}
.brief li:nth-child(1){--c:var(--green);--step:36px}
.brief li:nth-child(2){--c:var(--yellow);--step:18px}
.brief li:nth-child(3){--c:var(--red)}
.body{display:grid;gap:0 4rem;padding-bottom:5rem}
.toc a{color:var(--text);text-decoration:none;display:block;padding:.35rem 0}
.toc a:hover{color:var(--accent);text-decoration:underline}
.toc ul{list-style:none;margin:0;padding:0}
.toc-title{font-weight:700;color:var(--ink);margin:0 0 .5rem}
.toc-wide{display:none}
details.toc{border-block:1px solid var(--line);margin-bottom:1rem}
details.toc summary{cursor:pointer;font-weight:700;color:var(--ink);padding:.9rem 0}
details.toc ul{padding-bottom:1rem}
section{padding:2.25rem 0}
section+section{border-top:1px solid var(--line)}
section>*{max-width:44rem}
p{margin:0 0 1rem}
section>:last-child{margin-bottom:0}
strong{color:var(--ink);font-weight:650}
section ul{margin:0 0 1rem;padding-left:1.2rem}
section li{margin-bottom:.6rem}
section li::marker{color:var(--accent)}
.note{background:var(--tint);border-radius:14px;padding:1.1rem 1.3rem}
mark{background:#FCE7A1;color:var(--ink);border-radius:4px;padding:0 .25em}
table{width:100%;max-width:none!important;border-collapse:collapse;margin:0 0 1.25rem;font-size:1rem;line-height:1.5}
th{text-align:left;color:var(--muted);font-weight:600;font-size:.92rem;padding:.5rem 1.25rem .6rem 0;border-bottom:2px solid var(--line)}
td{vertical-align:top;padding:.8rem 1.25rem .8rem 0;border-bottom:1px solid var(--line)}
td:first-child{width:46%}
th:last-child,td:last-child{padding-right:0}
dl{margin:0}
dl div{display:grid;grid-template-columns:minmax(9rem,14rem) 1fr;gap:.2rem 1.5rem;padding:.7rem 0;border-bottom:1px solid var(--line)}
dt{color:var(--muted)}
dd{margin:0;color:var(--ink)}
footer{border-top:1px solid var(--line);padding:2rem 0 3rem}
footer .wrap{display:flex;flex-wrap:wrap;gap:.5rem 1.75rem}
footer a{display:inline-flex;align-items:center;min-height:44px}
@media(min-width:960px){
.body{grid-template-columns:13.5rem minmax(0,1fr)}
.toc-wide{display:block;position:sticky;top:1.5rem;align-self:start;padding-top:2.25rem;font-size:.95rem;line-height:1.4;max-height:100vh;overflow-y:auto}
details.toc{display:none}
main>section:first-of-type{padding-top:2rem}
}
@media(max-width:680px){
thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
table,tbody,tr,td{display:block;width:100%!important}
tr{padding:.9rem 0;border-bottom:1px solid var(--line)}
td{padding:0;border:0}
td+td{margin-top:.5rem}
td+td::before{content:attr(data-label)' : ';color:var(--muted);font-weight:600}
dl div{grid-template-columns:1fr}
.brief li{--step:0!important}
.brief li::before{width:40px;height:11px}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{.toc,.langs,.skip,footer{display:none!important}body{font-size:11pt}}
`.trim().replace(/\n/g, '');

const MARK = '<svg viewBox="0 0 145 90" width="39" height="24" aria-hidden="true"><rect x="36" width="109" height="26" rx="7.6" fill="#1FB557"/><rect x="48.8" y="10" width="31.7" height="4" rx="2" fill="#68D08E"/><rect x="18" y="32" width="109" height="26" rx="7.6" fill="#F4C017"/><rect x="30.8" y="42" width="31.7" height="4" rx="2" fill="#D4A511"/><rect y="64" width="109" height="26" rx="7.6" fill="#E8473C"/><rect x="12.8" y="74" width="31.7" height="4" rx="2" fill="#F4827A"/></svg>';

function renderPage(page, lang, content) {
  const { ui } = content;
  const doc = content[page];
  const inline = makeInline(lang);
  const toc = `<ul>\n${doc.sections.map(s => `<li><a href="#${s.id}">${inline(s.title)}</a></li>`).join('\n')}\n</ul>`;
  const other = page === 'privacy' ? 'notice' : 'privacy';
  return `<!doctype html>
<!-- Generated by scripts/build-legal-pages.mjs from src/legal/ — do not edit. -->
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(doc.title)} · Blokly Study</title>
<meta name="description" content="${escapeHtml(doc.description)}">
<meta name="robots" content="${page === 'notice' ? 'noindex, follow' : 'index, follow'}">
<link rel="canonical" href="${SITE}${pageUrl(page, lang)}">
${LEGAL_LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${SITE}${pageUrl(page, l)}">`).join('\n')}
<link rel="icon" type="image/svg+xml" href="/icons/icon.svg">
<link rel="stylesheet" href="/fonts/brand.css">
<meta name="theme-color" content="#FAF8F3">
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#content">${ui.skip}</a>
<div class="wrap top">
<a class="brand" href="/" aria-label="${escapeHtml(ui.home)}">${MARK}BLOKLY</a>
<nav aria-label="${escapeHtml(ui.otherLanguages)}"><ul class="langs">
${LEGAL_LANGS.map(l => `<li><a href="${pageUrl(page, l)}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="page"' : ''}>${LANG_NAMES[l]}</a></li>`).join('\n')}
</ul></nav>
</div>
<header class="wrap hero">
<h1>${inline(doc.title)}</h1>
<p class="lead">${inline(doc.lead)}</p>
${doc.brief ? `<ul class="brief">\n${doc.brief.map(b => `<li><span>${inline(b)}</span></li>`).join('\n')}\n</ul>\n<p class="version">${inline(ui.updated)}</p>` : ''}
</header>
<div class="wrap body">
<nav class="toc toc-wide" aria-label="${escapeHtml(ui.contents)}"><p class="toc-title">${ui.contents}</p>
${toc}
</nav>
<main id="content">
<details class="toc"><summary>${ui.contents}</summary>
${toc}
</details>
${doc.sections.map(s => `<section id="${s.id}">\n<h2>${inline(s.title)}</h2>\n${s.blocks.map(b => renderBlock(b, inline)).join('\n')}\n</section>`).join('\n')}
</main>
</div>
<footer><div class="wrap">
<a href="/">${ui.home}</a>
<a href="${pageUrl(other, lang)}">${ui[other]}</a>
</div></footer>
</body>
</html>
`;
}

for (const lang of LEGAL_LANGS) {
  const { default: content } = await import(`../src/legal/content/${lang}.js`);
  for (const page of Object.keys(LEGAL_PATHS)) {
    const dir = join(ROOT, 'public', LEGAL_PATHS[page][lang]);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), renderPage(page, lang, content));
  }
}

const left = Object.entries(IDENTITY).filter(([, value]) => /^\[.*\]$/.test(value));
console.log(`Legal pages written (version ${POLICY_VERSION}).`);
if (left.length) console.warn(`  Still to fill in src/legal/identity.js: ${left.map(([key, value]) => `${key} ${value}`).join(', ')}`);
