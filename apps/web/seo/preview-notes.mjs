// Review copy of the improved statute pages (statutes/notes.mjs), for the advocate who signs
// them off: `node seo/preview-notes.mjs <out-dir>`, then open <out-dir>/index.html.
// Unreviewed notes never reach dist/; this writes them only to the folder given.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGES } from './pages.mjs';
import { renderPage } from './render.mjs';
import { NOTES } from './statutes/notes.mjs';
import { sectionPages } from './statutes/sections.mjs';

const out = process.argv[2];
if (!out) {
  console.error('usage: node seo/preview-notes.mjs <out-dir>');
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const improved = new Map(sectionPages({ unreviewed: true }).filter((p) => NOTES[p.slug]).map((p) => [p.slug, p]));
const published = PAGES.filter((p) => !p.draft).map((p) => improved.get(p.slug) ?? p);
const status = (n) => (n.reviewedOn ? `Reviewed by ${n.reviewedBy} on ${n.reviewedOn}` : 'Draft: not reviewed, not published');

for (const [slug, page] of improved) {
  const n = NOTES[slug];
  const box = `<div style="border:3px solid currentColor;padding:12px 18px;margin:20px 0">
<p><strong>${esc(status(n))}.</strong> <a href="index.html">All pages for review</a></p>
<p>Notes for the reviewing advocate (not published):</p><ul>${n.review.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
<p>To publish: set reviewedBy and reviewedOn for this page in apps/web/seo/statutes/notes.mjs.</p></div>`;
  const html = renderPage({ ...page, noindex: true }, published)
    .replace('<main class="wrap">', `<main class="wrap">\n${box}`)
    .replace(/href="\/([a-z0-9-]+)"/g, (m, s) => (improved.has(s) ? `href="${s}.html"` : `href="https://difai.sirahdigital.in/${s}"`));
  writeFileSync(join(out, `${slug}.html`), html);
}

const rows = [...improved.keys()]
  .map((slug) => `<li><a href="${slug}.html">${esc(improved.get(slug).h1)}</a>: ${esc(status(NOTES[slug]))}</li>`)
  .join('\n');
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>DifAi section pages for review</title></head>
<body style="font:17px/1.6 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 16px">
<h1>Improved section pages for review</h1>
<p>Each page shows what will go live once it's reviewed. Check every fact against the Act, the practice notes and examples, and the notes in the box at the top of each page.</p>
<ul>${rows}</ul></body></html>
`,
);
console.log(`preview: ${improved.size} pages + index.html in ${out}`);
