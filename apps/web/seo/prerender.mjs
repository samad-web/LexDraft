// Runs after `vite build` (web only, never the Android build): writes the
// public pages, 404 page, sitemap.xml and llms.txt into dist/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PAGES } from './pages.mjs';
import { SHELLS } from './shells.mjs';
import { render404, renderLlms, renderOldSitemap, renderPage, renderShell, renderSitemap } from './render.mjs';

// Optional output dir (tests); defaults to apps/web/dist.
const dist = process.argv[2] ? pathToFileURL(`${process.argv[2]}/`) : new URL('../dist/', import.meta.url);
const published = PAGES.filter((p) => !p.draft);
const newest = published.map((p) => p.updated).sort().at(-1);

for (const page of published) {
  writeFileSync(new URL(`${page.slug}.html`, dist), renderPage(page, published));
}
writeFileSync(new URL('404.html', dist), render404(published));
writeFileSync(new URL('sitemap.xml', dist), renderSitemap(published, newest));
writeFileSync(new URL('sitemap-old-domain.xml', dist), renderOldSitemap(published));
writeFileSync(new URL('llms.txt', dist), renderLlms(published));

// Policy pages React renders: a copy of the built shell with their own title and canonical (nginx.conf serves it).
const shell = new URL('index.html', dist);
if (existsSync(shell)) {
  const html = readFileSync(shell, 'utf8');
  mkdirSync(new URL('shell/', dist), { recursive: true });
  for (const s of SHELLS) writeFileSync(new URL(`shell/${s.path}.html`, dist), renderShell(html, s));
}

console.log(`prerendered ${published.length} pages + 404, sitemap.xml, llms.txt`);
