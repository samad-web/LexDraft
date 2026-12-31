// Static HTML for the public pages in pages.mjs. Crawlers and AI answer
// engines that don't run JavaScript read these files as-is; no React mounts
// on them. Plain functions, no dependencies, so `vite build` stays unchanged.

import { OFFER } from './pages.mjs';
import { TOOLS_CSS, TOOLS_TOP, toolsHtml, toolsSnippet } from './guide-tools.mjs';
import { INTERACTIVE, INTERACTIVE_CSS, INTERACTIVE_SNIPPET, withInteractive } from './interactive.mjs';
import { CAME_FROM_SNIPPET } from './came-from.mjs';
import { TRACK_SNIPPET } from './track.mjs';
import { THEME_BUTTON, THEME_BUTTON_SNIPPET, THEME_CSS, THEME_HEAD_SNIPPET } from './page-theme.mjs';
import { claritySnippet } from './clarity.mjs';

export const ORIGIN = 'https://difai.in';
export const BRAND = 'DifAi';
// The DifAi wordmark (the symbol is its D) from components/brand/Logo.tsx, in currentColor so it follows the theme.
export const LOGO_SVG = '<svg viewBox="0 -1.5 272.32 101.5" fill="currentColor" role="img" aria-label="DifAi"><path d="M0 0H50C80.9 0 101.5 20 101.5 50C101.5 80 80.9 100 50 100H0ZM17 15H50C71.3 15 85.5 29 85.5 50C85.5 71 71.3 85 50 85H17Z" fill-rule="evenodd"/><path d="M29 28H68V39H29Z"/><path d="M29 46H76V57H29Z"/><path d="M29 64H44V75H29Z"/><path d="M51 60H59V79H51Z"/><g transform="translate(6.32 0)"><path d="M111.18 30H111.18A7 7 0 0 1 118.18 37V93A7 7 0 0 1 111.18 100H111.18A7 7 0 0 1 104.18 93V37A7 7 0 0 1 111.18 30Z"/><path d="M103.2 6.98A7.98 7.98 0 1 0 119.16 6.98A7.98 7.98 0 1 0 103.2 6.98Z"/><path d="M137.08 100V21.7A21.7 21.7 0 0 1 158.78 0H165.78V12.88H158.78A7.7 8.82 0 0 0 151.08 21.7V100Z"/><path d="M125.18 30H167.18V41.48H125.18Z"/><path d="M156.68 100L195.8 -1.5H207.56L171.52 100Z"/><path d="M229.6 100L195.8 -1.5H207.56L246.68 100Z"/><path d="M178.47 63H223.34V74.2H178.47Z"/><path d="M259 30H259A7 7 0 0 1 266 37V93A7 7 0 0 1 259 100H259A7 7 0 0 1 252 93V37A7 7 0 0 1 259 30Z"/><path d="M252 -1H266V15.8H252Z"/></g></svg>';
const ORG_ID = `${ORIGIN}/#org`;
// The full Organization node lives on the homepage; pages name it too, so author and publisher resolve.
const ORG_REF = { '@type': 'Organization', '@id': ORG_ID, name: BRAND, url: `${ORIGIN}/` };
const SIGNUP = '/auth?signup=1';

/** "What is DifAi / Why DifAi": on every public page, right under the answer
 * (owner 2026-11-30). Only claims the product meets today (claims.test.mjs). */
export const WHY = {
  what: `${BRAND} is an AI drafting and case-tracking app for Indian advocates. It writes your documents in Indian court formats and keeps your eCourts cases in one place.`,
  why: [
    'Never invents facts: anything you did not give stays a marked blank, so nothing wrong goes out under your name.',
    'All court formats (notices, plaints, bail, writs, deeds) plus any other document on request, downloaded in Word.',
    'Translate district-court drafts into 11 Indian languages, including Tamil, Hindi, Telugu and Kannada.',
    'Your District Court and High Court cases sync from eCourts twice a day, with hearing reminders on your phone.',
    'Data stored in India.',
  ],
};
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Legal-content pages (guides and formats): Article schema, sources, "Last checked" note. */
const isArticle = (page) => page.kind === 'guide' || page.kind === 'format' || page.kind === 'section';

export const urlOf = (page) => `${ORIGIN}/${page.slug}`;
/** When the page last changed. `updated` is the day its law was last checked, which can be earlier. */
const modifiedOf = (page) => page.modified ?? page.updated;

const LOGO = { '@type': 'ImageObject', url: `${ORIGIN}/brand/app-icon-512.png` };
// Same @id and facts as the homepage's nodes (index.html), so every page names one organisation and one site.
const ORG_NODE = { ...ORG_REF, logo: LOGO, parentOrganization: { '@type': 'Organization', '@id': 'https://sirahdigital.in/#organization', name: 'Sirah Digital', url: 'https://sirahdigital.in/' } };
const SITE_NODE = { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: BRAND, url: `${ORIGIN}/`, publisher: { '@id': ORG_ID }, inLanguage: 'en-IN' };
// A source is typed Legislation only when it is a statute; anything else is a plain CreativeWork.
const STATUTE = /\b(Act|Sanhita|Adhiniyam|Code|Rules|Schedule|Constitution|Regulations?)\b/;
const INDIA = { '@type': 'Country', name: 'India' };

/** The statute section a page is about: the section, inside its Act. */
function legislationNode(page, url) {
  const L = page.legislation;
  return {
    '@type': 'Legislation',
    '@id': `${url}#legislation`,
    name: `Section ${L.n}, ${L.act}`,
    alternateName: `Section ${L.n} ${L.short}`,
    legislationIdentifier: `${L.actNo}, section ${L.n}`,
    legislationJurisdiction: INDIA,
    ...(L.inForce ? { legislationLegalForce: { '@id': 'https://schema.org/InForce' } } : {}),
    inLanguage: 'en',
    isPartOf: {
      '@type': 'Legislation',
      name: L.act,
      legislationIdentifier: L.actNo,
      legislationType: 'Act',
      legislationJurisdiction: INDIA,
      url: L.url,
    },
  };
}

/** Every JSON-LD node for one page, as a single @graph. `parent`: the library page it is listed in;
 * `items`: for a library, the pages it lists (a CollectionPage with an ItemList). */
export function schemaFor(page, parent, items = []) {
  const isLibrary = page.kind === 'library' && items.length > 0;
  const url = urlOf(page);
  const crumbs = [{ name: BRAND, item: `${ORIGIN}/` }, ...(parent ? [{ name: parent.crumb, item: urlOf(parent) }] : []), { name: page.crumb, item: url }];
  const graph = [
    {
      '@type': isArticle(page) ? 'Article' : isLibrary ? 'CollectionPage' : 'WebPage',
      '@id': `${url}#page`,
      url,
      name: page.title,
      headline: page.h1,
      description: page.description,
      inLanguage: 'en-IN',
      isPartOf: { '@id': `${ORIGIN}/#website` },
      publisher: { '@id': ORG_ID },
      dateModified: modifiedOf(page),
      ...(isArticle(page)
        ? {
            mainEntityOfPage: url,
            ...(parent ? { articleSection: parent.crumb } : {}),
            isAccessibleForFree: true,
            author: { '@id': ORG_ID },
            image: `${ORIGIN}/og-image.png`,
            datePublished: page.published ?? page.updated,
            ...(page.legislation ? { about: { '@id': `${url}#legislation` } } : {}),
            citation: (page.sources ?? []).map((s) => ({ '@type': STATUTE.test(s.label) ? 'Legislation' : 'CreativeWork', name: s.label, url: s.url })),
          }
        : isLibrary
          ? {
              mainEntity: {
                '@type': 'ItemList',
                numberOfItems: items.length,
                itemListElement: items.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: urlOf(p), name: p.h1 })),
              },
            }
          : { about: { '@id': ORG_ID } }),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })),
    },
    ...(page.legislation ? [legislationNode(page, url)] : []),
    ORG_NODE,
    SITE_NODE,
  ];
  if (page.faq?.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: page.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}

const CSS = `
${THEME_CSS}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.65 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
a{color:inherit}
.wrap{max-width:1180px;margin:0 auto;padding:0 20px}
article{min-width:0;overflow-wrap:break-word}
.rail{display:none}
@media (min-width:1000px){.page{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:56px;align-items:start}
.rail{display:block;position:sticky;top:24px;margin-top:56px;font-size:15px}}
.rail-h{font-weight:600;margin:0 0 8px}
.rail ol{margin:0 0 20px;padding-left:20px;line-height:1.5}
.rail li{margin:6px 0}
.rail a{text-decoration:none}
.rail a:hover{text-decoration:underline}
.rail-cta{border:2px solid var(--ink);border-radius:12px;padding:16px}
.rail-cta p{margin:0 0 10px}
.tw{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:16px 0}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px}
.card{display:block;border:1px solid var(--line);border-radius:10px;padding:14px 16px;text-decoration:none}
.card:hover{border-color:var(--ink)}
.card-h{display:block;font-weight:600;margin-bottom:4px}
.card-p{display:block;font-size:14px;color:var(--muted);line-height:1.5}
.related ul{columns:2 280px;column-gap:32px}
header{border-bottom:1px solid var(--line)}
header .wrap{display:flex;align-items:center;gap:20px;min-height:64px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:20px;text-decoration:none}
.brand svg{display:block;height:28px;width:auto}
nav.top{margin-left:auto;display:flex;gap:16px;flex-wrap:wrap;font-size:15px}
nav.top a{text-decoration:none}
.btn{display:inline-block;background:var(--ink);color:var(--paper);padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
.crumbs{font-size:14px;color:var(--muted);margin:24px 0 0}
h1,h2,h3{font-family:Georgia,'Times New Roman',serif;line-height:1.2;font-weight:600}
h1{font-size:clamp(30px,5vw,44px);margin:12px 0 16px}
h2{font-size:26px;margin:40px 0 12px}
h3{font-size:20px;margin:24px 0 8px}
.answer{font-size:19px;border-left:3px solid var(--ink);padding-left:16px}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top;min-width:110px}
details{border-top:1px solid var(--line);padding:12px 0}
summary{cursor:pointer;font-weight:600}
.why{border:2px solid var(--ink);border-radius:12px;padding:20px 24px;margin:28px 0}
.why h2{margin:0 0 8px;font-size:22px}
.why ul{margin:8px 0 12px;padding-left:20px}
.cta{border:1px solid var(--ink);border-radius:12px;padding:24px;margin:48px 0}
.note{font-size:14px;color:var(--muted)}
pre.format{white-space:pre-wrap;font:15px/1.6 Georgia,'Times New Roman',serif;border:1px solid var(--line);border-radius:8px;padding:20px;overflow-x:auto}
@media (max-width:640px){body{font-size:16px}.wrap{padding:0 16px}h2{font-size:23px}.answer{font-size:18px}
.why{padding:16px}.cta{padding:18px}pre.format{font-size:14px;padding:14px}
header .wrap{gap:10px;padding-top:10px}nav.top{order:3;width:100%;margin:0;flex-wrap:nowrap;overflow-x:auto;gap:18px;padding-bottom:10px;white-space:nowrap}header .theme-btn{margin-left:auto}header .theme-btn[hidden]+.btn{margin-left:auto}header .btn{padding:8px 14px}}
footer{border-top:1px solid var(--line);margin-top:64px;padding:32px 0;font-size:14px;color:var(--muted)}
footer ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px 20px}
`.trim();

/** The guides have a PDF download and comments (guide-tools.mjs). */
const hasTools = (page) => page.kind === 'guide';

function layout({ page, body, pdfSrc = '/assets/guide-pdf.js', canonical, robots = 'index, follow, max-image-preview:large', schema, nav }) {
  const ogTitle = page.ogTitle ?? page.title;
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}" />
<meta name="robots" content="${robots}" />
${canonical ? `<link rel="canonical" href="${canonical}" />` : ''}
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<meta name="theme-color" content="#fafafa" />
<meta property="og:type" content="${isArticle(page) ? 'article' : 'website'}" />
<meta property="og:site_name" content="${BRAND}" />
<meta property="og:locale" content="en_IN" />
${canonical ? `<meta property="og:url" content="${canonical}" />` : ''}
<meta property="og:title" content="${esc(ogTitle)}" />
<meta property="og:description" content="${esc(page.description)}" />
<meta property="og:image" content="${ORIGIN}/og-image.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(ogTitle)}" />
<meta name="twitter:description" content="${esc(page.description)}" />
<meta name="twitter:image" content="${ORIGIN}/og-image.png" />
${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}
<style>${CSS}${INTERACTIVE[page.slug] ? INTERACTIVE_CSS : ''}${hasTools(page) ? TOOLS_CSS : ''}</style>
<script>${THEME_HEAD_SNIPPET}</script>
<script>${CAME_FROM_SNIPPET}</script>
<script>${TRACK_SNIPPET}</script>
<script>${claritySnippet(false)}</script>
</head>
<body>
<header><div class="wrap" data-nosnippet>
<a class="brand" href="/">${LOGO_SVG}</a>
<nav class="top" aria-label="Main">${nav}</nav>
${THEME_BUTTON}<a class="btn" href="${SIGNUP}">Get started</a>
</div></header>
<script>${THEME_BUTTON_SNIPPET}</script>
<main class="wrap">
${body}
</main>
<footer><div class="wrap" data-nosnippet>${page.footer}</div></footer>
${hasTools(page) ? `<script>${toolsSnippet(pdfSrc)}</script>
` : ''}${INTERACTIVE[page.slug] ? `<script>${INTERACTIVE_SNIPPET}</script>
` : ''}</body>
</html>
`;
}

function navHtml(pages) {
  const top = pages.filter((p) => p.nav).map((p) => `<a href="/${p.slug}">${esc(p.nav)}</a>`);
  return [...top, '<a href="/auth">Sign in</a>'].join('');
}

// Product pages and the libraries; each format and guide is reached through its library.
function footerHtml(pages) {
  const links = pages
    .filter((p) => p.kind !== 'format' && p.kind !== 'guide' && p.kind !== 'section')
    .map((p) => `<li><a href="/${p.slug}">${esc(p.crumb)}</a></li>`)
    .join('');
  return `<ul><li><a href="/">${BRAND} home</a></li>${links}<li><a href="/terms">Terms</a></li><li><a href="/privacy">Privacy</a></li></ul>
<p>${BRAND} is built by Sirah Digital, India. ${OFFER.line}</p>`;
}

function whyHtml() {
  return `<aside class="why" aria-label="What is ${BRAND}"><div data-nosnippet><h2>What is ${BRAND}?</h2>
<p>${esc(WHY.what)}</p>
<h3>Why advocates choose ${BRAND}</h3>
<ul>${WHY.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
<p>${esc(OFFER.line)} <a href="/why-difai">Why ${BRAND}</a> · <a href="${SIGNUP}">Get started</a></p></div></aside>`;
}

const tablesWrapped = (html) => html.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>');

/** Gives every h2 a unique id and returns the list for "On this page". */
function withIds(html) {
  const toc = [];
  const seen = new Set();
  const out = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner) => {
    const text = inner.replace(/<[^>]+>/g, '');
    let id = text.toLowerCase().replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
    for (let n = 2; seen.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
    seen.add(id);
    toc.push({ id, text });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html: out, toc };
}

/** The pages a library lists: statute sections in section order; everything else A-Z. */
const libraryItems = (page, published) =>
  page.kind === 'library'
    ? published
        .filter((p) => p.kind === page.lists && (!page.listAct || p.act === page.listAct))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.h1.localeCompare(b.h1))
    : [];

/** Library page: a card for every published page of the listed kind. */
function libraryHtml(page, published) {
  const items = libraryItems(page, published);
  const first = (s) => s.split(/(?<=\.)\s/)[0];
  return `<h2>All ${esc(page.listTitle)}</h2><div class="cards">${items
    .map((p) => `<a class="card" href="/${p.slug}"><span class="card-h">${esc(p.h1)}</span><span class="card-p">${esc(first(p.answer))}</span></a>`)
    .join('')}</div>`;
}

/** For a statute section: the closest sections on the same subject (the Gazette's own group heading,
 * then the chapter, then the Act), leaving out the ones its text already links to. */
function nearestSections(page, others) {
  const far = (p) => (p.group === page.group && p.chapter === page.chapter ? 0 : p.chapter === page.chapter ? 1000 : 2000) + Math.abs(p.order - page.order);
  return others
    .filter((p) => p.kind === 'section' && p.act === page.act && !p.noindex && !page.body.includes(`href="/${p.slug}"`))
    .sort((a, b) => far(a) - far(b) || a.order - b.order)
    .slice(0, 5)
    .sort((a, b) => a.order - b.order);
}

/** Statute section slugs a guide or format deals with: linked, or named as "Section 482 BNSS" in its text. */
const NAMED = /\bSection (\d{1,3})(?:\(\w{1,4}\))* (?:of the )?(BNSS|BNS|BSA)\b/g;
const slugNamed = (m) => `section-${m[1]}-${m[2].toLowerCase()}`;
const sectionsIn = (page) =>
  new Set([
    ...[...page.body.matchAll(/href="\/(section-\d+-(?:bnss|bns|bsa))"/g)].map((m) => m[1]),
    ...[...`${page.answer} ${page.body}`.replace(/<[^>]+>/g, ' ').matchAll(NAMED)].map(slugNamed),
  ]);

/** section slug -> the guides and formats that deal with it (worked out once per list of pages).
 * The old-to-new number tables are left out: they only give the number. */
const guideMaps = new WeakMap();
function guidesFor(page, published) {
  if (!guideMaps.has(published)) {
    const map = new Map();
    for (const g of published) {
      if ((g.kind !== 'guide' && g.kind !== 'format') || g.slug.endsWith('-section-table')) continue;
      for (const s of sectionsIn(g)) map.set(s, [...(map.get(s) ?? []), g]);
    }
    guideMaps.set(published, map);
  }
  return guideMaps.get(published).get(page.slug) ?? [];
}
function guidesHtml(page, published) {
  const items = page.kind === 'section' ? guidesFor(page, published).filter((g) => !page.body.includes(`href="/${g.slug}"`)).slice(0, 6) : [];
  return items.length
    ? `<h2>Which guides and formats deal with Section ${page.order} ${esc(page.act)}?</h2><ul>${items
        .map((g) => `<li><a href="/${g.slug}">${esc(g.h1)}</a></li>`)
        .join('')}</ul>`
    : '';
}

/** In a guide or format, the first mention of each statute section links to that section's page.
 * Text already in a link, a heading or the document format itself is left alone. */
function linkSections(page, published) {
  if ((page.kind !== 'guide' && page.kind !== 'format') || page.slug.endsWith('-section-table')) return page.body;
  const live = new Set(published.filter((p) => p.kind === 'section' && !p.noindex).map((p) => p.slug));
  const done = new Set([...page.body.matchAll(/href="\/([^"#]+)"/g)].map((m) => m[1]));
  let skip = 0;
  return page.body
    .split(/(<[^>]+>)/)
    .map((part) => {
      const tag = part.match(/^<(\/?)(a|h[1-6]|pre|blockquote)\b/i);
      if (tag) skip += tag[1] ? -1 : 1;
      if (part.startsWith('<') || skip > 0) return part;
      return part.replace(NAMED, (text, n, act) => {
        const slug = slugNamed([text, n, act]);
        if (!live.has(slug) || done.has(slug)) return text;
        done.add(slug);
        return `<a href="/${slug}">${text}</a>`;
      });
    })
    .join('');
}

/** In an old-to-new table ("ipc-to-bns-section-table"), each new section number links to its page. */
function linkTableNumbers(page, published) {
  const act = page.slug.match(/-to-(bnss|bns|bsa)-section-table$/)?.[1];
  if (!act) return page.body;
  const live = new Set(published.filter((p) => p.kind === 'section' && !p.noindex).map((p) => p.slug));
  return page.body.replace(/<td>([^<]*)<\/td><\/tr>/g, (_, cell) => {
    const done = new Set();
    const linked = cell.replace(/(?<![\w(])(\d{1,3})((?:\(\w+\))*)(?!\w)/g, (text, n) => {
      const slug = `section-${n}-${act}`;
      if (!live.has(slug) || done.has(slug)) return text;
      done.add(slug);
      return `<a href="/${slug}">${text}</a>`;
    });
    return `<td>${linked}</td></tr>`;
  });
}

/** The app shell for a page React renders (/terms, /privacy ...), with its own title, description and
 * address instead of the homepage's, and without the homepage's static text. */
export function renderShell(indexHtml, { path, title, description }) {
  const url = `${ORIGIN}/${path}`;
  const put = (html, re, value) => {
    if (!re.test(html)) throw new Error(`renderShell: ${re} not found in index.html`);
    return html.replace(re, (_, before, after) => `${before}${value}${after}`);
  };
  let html = indexHtml;
  html = put(html, /(<title>)[^<]*(<\/title>)/, esc(title));
  html = put(html, /(<link rel="canonical" href=")[^"]*(")/, url);
  html = put(html, /(<meta property="og:url" content=")[^"]*(")/, url);
  for (const k of ['property="og:title"', 'name="twitter:title"']) html = put(html, new RegExp(`(<meta ${k} content=")[^"]*(")`), esc(title));
  for (const k of ['name="description"', 'property="og:description"', 'name="twitter:description"'])
    html = put(html, new RegExp(`(<meta ${k} content=")[^"]*(")`), esc(description));
  return put(html, /(<main id="seo-static"[^>]*>)[\s\S]*?(<\/main>)/, `<h1>${esc(title.replace(/ \| DifAi$/, ''))}</h1><p>${esc(description)}</p>`);
}

/** A few pages of the same kind (the next ones, so links spread evenly) + the libraries.
 * Statute sections list the closest sections of their own Act instead. */
/** Guides and formats whose text links to this guide or format, newest first, at most 3. So a page on
 * divorce petitions points back to the guide on the grounds for divorce without a hand-kept list. */
const isGuide = (p) => p.kind === 'guide' || p.kind === 'format';
const linkBacks = (page, others) =>
  isGuide(page)
    ? others
        .filter((p) => isGuide(p) && p.slug !== page.slug && p.body.includes(`href="/${page.slug}"`) && !page.body.includes(`href="/${p.slug}"`))
        .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? '') || a.slug.localeCompare(b.slug))
        .slice(0, 3)
    : [];
function relatedHtml(page, others) {
  const same = others.filter((p) => p.kind === page.kind);
  const at = same.findIndex((p) => p.slug > page.slug);
  const next = page.kind === 'section'
    ? nearestSections(page, others)
    : [...new Set([...linkBacks(page, others), ...same.slice(Math.max(at, 0)), ...same.slice(0, Math.max(at, 0))])].slice(0, 5); // 5 + 3 libraries + 2 hubs = 10
  // Libraries: formats and guides everywhere; a statute index (BNS, BNSS ...) only on its own Act's pages.
  const hubs = others.filter(
    (p) => (p.kind === 'library' && (!p.listAct || p.listAct === page.act)) || p.slug === 'why-difai' || p.slug === 'pricing',
  );
  const links = [...next, ...hubs.filter((h) => !next.includes(h))];
  return `<section class="related" data-nosnippet><h2>More from ${BRAND}</h2><ul>${links
    .map((p) => `<li><a href="/${p.slug}">${esc(p.h1)}</a></li>`)
    .join('')}</ul></section>`;
}

/** The library a page is listed in (formats, guides, an Act's sections), for the breadcrumb. */
const parentOf = (page, published) =>
  published.find((p) => p.kind === 'library' && p.lists === page.kind && (!p.listAct || p.listAct === page.act) && p.slug !== page.slug);

/** `pdfSrc`: address of the built PDF maker (prerender.mjs finds it). */
export function renderPage(page, published, { pdfSrc } = {}) {
  const others = published.filter((p) => p.slug !== page.slug);
  const parent = parentOf(page, published);
  const faq = page.faq?.length
    ? `<h2>Frequently asked questions</h2>${page.faq
        .map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`)
        .join('')}`
    : '';
  const sources = page.sources?.length
    ? `<h2>Sources</h2><ul>${page.sources
        .map((s) => `<li><a href="${esc(s.url)}" rel="noopener">${esc(s.label)}</a></li>`)
        .join('')}</ul>`
    : '';
  const report = `Spotted an error? <a href="mailto:support@sirahdigital.in?subject=${encodeURIComponent(`Error on /${page.slug}`)}">Report it</a>.`;
  const checked = isArticle(page)
    ? `<p class="note">Last checked ${esc(page.updated)} against ${esc(page.checkedAgainst ?? 'the bare Act')}.${page.reviewedBy ? ` Practice notes reviewed by ${esc(page.reviewedBy)}.` : ''} <span data-nosnippet>This is general information, not legal advice. ${report}</span></p>`
    : page.kind === 'compare'
      ? `<p class="note">Facts about other products checked on ${esc(page.updated)} from their own public pages, listed under Sources. Prices and features change, so check their site before you decide. ${report}</p>`
      : '';
  // Tables scroll sideways inside their own box on phones; h2s get ids for "On this page".
  const { html: content, toc } = withIds(
    `${tablesWrapped(page.slug.endsWith('-section-table') ? linkTableNumbers(page, published) : withInteractive(page.slug, linkSections(page, published)))}${guidesHtml(page, published)}${page.kind === 'library' ? libraryHtml(page, published) : ''}${faq}${sources}`,
  );
  // Statute sections: the Act's text comes first, the plans box after the sources (review 2026-12-15).
  const whyLast = page.kind === 'section';
  const body = `<div class="page">
<article>
<p class="crumbs"><a href="/">${BRAND}</a> › ${parent ? `<a href="/${parent.slug}">${esc(parent.crumb)}</a> › ` : ''}${esc(page.crumb)}</p>
<h1>${esc(page.h1)}</h1>
<p class="answer">${esc(page.answer)}</p>
${hasTools(page) ? TOOLS_TOP : ''}
${whyLast ? '' : whyHtml()}
${content}
${checked}
${hasTools(page) ? toolsHtml(page.slug, !!INTERACTIVE[page.slug]) : ''}
${whyLast ? whyHtml() : ''}
</article>
<aside class="rail" aria-label="On this page"><div data-nosnippet>
${toc.length > 1 ? `<p class="rail-h">On this page</p><ol>${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join('')}</ol>` : ''}
<div class="rail-cta"><p><strong>${esc(page.cta ?? `Draft your next matter in ${BRAND}`)}</strong></p>${whyLast ? '' : `<p>${OFFER.line}</p>`}<a class="btn" href="${SIGNUP}">Get started</a></div>
</div></aside>
</div>
<section class="cta" data-nosnippet><h2 style="margin-top:0">${esc(page.cta ?? `Draft your next matter in ${BRAND}`)}</h2>
${whyLast ? '' : `<p>${OFFER.line}</p>`}
<a class="btn" href="${SIGNUP}">Create your ${BRAND} account</a></section>
${relatedHtml(page, others)}`;
  return layout({
    page: { ...page, footer: footerHtml(published) },
    body,
    pdfSrc,
    canonical: urlOf(page),
    ...(page.noindex ? { robots: 'noindex, follow' } : {}),
    schema: schemaFor(page, parent, libraryItems(page, published)),
    nav: navHtml(published),
  });
}

/** 404 body: real HTTP 404 from nginx, page tells people where to go. */
export function render404(published) {
  const page = {
    title: `Page not found | ${BRAND}`,
    description: 'This page does not exist.',
    footer: footerHtml(published),
  };
  const body = `<h1>Page not found</h1>
<p>The link may be old or mistyped. Try one of these:</p>
<ul><li><a href="/">${BRAND} home</a></li>${published
    .filter((p) => p.kind !== 'section') // hundreds of statute sections are reached via their Act index
    .map((p) => `<li><a href="/${p.slug}">${esc(p.h1)}</a></li>`)
    .join('')}</ul>`;
  return layout({ page, body, robots: 'noindex', nav: navHtml(published) });
}

export function renderSitemap(published, homeUpdated) {
  const urls = [
    { loc: `${ORIGIN}/`, lastmod: homeUpdated },
    ...published.filter((p) => !p.noindex).map((p) => ({ loc: urlOf(p), lastmod: modifiedOf(p) })),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
}

/** The site moved from here to ORIGIN on 2026-12-16; every page visit there is a 301 to the same path here. */
export const OLD_ORIGIN = 'https://difai.sirahdigital.in';
const MOVED_ON = '2026-12-16';
/** Old addresses of the pages that existed before the move, so Google revisits them and sees the redirects.
 * Served on the old host (files with a dot are not redirected); submitted in the old Search Console property only. */
export function renderOldSitemap(published) {
  const paths = ['', ...published.filter((p) => (p.published ?? p.updated) <= MOVED_ON).map((p) => p.slug)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((s) => `  <url><loc>${OLD_ORIGIN}/${s}</loc><lastmod>${MOVED_ON}</lastmod></url>`).join('\n')}
</urlset>
`;
}

/** llms.txt: plain-markdown map of the site for AI agents (llmstxt.org). */
export function renderLlms(published) {
  const section = (kind) =>
    published
      .filter((p) => p.kind === kind)
      .map((p) => `- [${p.h1}](${urlOf(p)}): ${p.description}`)
      .join('\n');
  // A heading only when the section has pages (drafts are not listed).
  const block = (title, kind) => (section(kind) ? `## ${title}\n${section(kind)}\n\n` : '');
  return `# ${BRAND}

> ${BRAND} is one platform for Indian advocates and law firms that does both legal drafting and eCourts case tracking, built by Sirah Digital. It drafts notices, plaints, petitions and deeds in all court formats, plus any other document on request, tracks District Court and High Court cases through eCourts by CNR number, reviews contracts clause by clause, tracks limitation deadlines, and handles billing. Web and Android. ${OFFER.line} Data is stored in India.

## Product
${section('feature')}

${block('Libraries', 'library')}${block('For advocates and firms', 'solution')}${block('Comparisons', 'compare')}${block('Formats', 'format')}## Guides
${section('guide')}

## About
${section('hub')}
- [Sign up](${ORIGIN}${SIGNUP})
`;
}
