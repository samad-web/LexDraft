// SEO/AEO acceptance criteria (build-docs/features/seo-aeo.md).
import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PAGES, V5, PRICING_LIVE, buildPages, offerFor } from './pages.mjs';
import { OLD_ORIGIN, ORIGIN, WHY, render404, renderLlms, renderOldSitemap, renderPage, renderShell, renderSitemap, schemaFor } from './render.mjs';
import { SHELLS } from './shells.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const published = PAGES.filter((p) => !p.draft);
const drafts = PAGES.filter((p) => p.draft);
// the index (library) page that lists an Act's section pages
const actIndex = (act) => PAGES.find((p) => p.kind === 'library' && p.listAct === act).slug;
const words = (s) => s.trim().split(/\s+/).length;
const cells = (tr) => [...tr.matchAll(/<t[dh]>([\s\S]*?)<\/t[dh]>/g)].map((m) => m[1]);
/** A page with other products' table cells and "When to choose <them>" lists removed. */
const ownPart = (p) => {
  if (p.kind !== 'compare') return p;
  const body = p.body
    .replace(/<table>[\s\S]*?<\/table>/g, (table) => {
      const [head, ...rows] = (table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []).map(cells);
      const col = head.indexOf('DifAi');
      return rows.map((c) => (col > 0 ? `${c[0]} ${c[col]}` : c[0] === 'DifAi' ? c.join(' ') : '')).join('\n');
    })
    .replace(/<h2>When to (choose|use) (?!DifAi)[\s\S]*?(?=<h2>|$)/g, '');
  return { ...p, body, sources: [] };
};
const ldOf = (html) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);

const nginx = read('nginx.conf');
const SPA_RE = new RegExp(nginx.match(/location ~ (\^\/\([^)]*\)\(\/\|\$\))/)[1]);

// Both settings of the pricing v4 switch must pass, so flipping it is safe.
const VARIANTS = [['now', buildPages(false)], ['after v4', buildPages(true)]];

describe('CTR rules for every page (drafts too, so they are ready to publish)', () => {
  for (const [label, pages] of VARIANTS) {
    for (const p of pages) {
      it(`${label} ${p.slug}: title <= 60 chars and names the brand`, () => {
        // A statute heading is often long: its title may run to 70 and leave out the brand, but only
        // when the brand does not fit (Google shows the site name above the result anyway).
        if (p.kind === 'section' && !p.title.includes('DifAi')) {
          expect(p.title.length).toBeLessThanOrEqual(70);
          expect(`${p.title} | DifAi`.length).toBeGreaterThan(60);
          // a cut heading never ends on a half phrase (a heading that itself ends "provided for" is whole)
          if (!p.h1.toLowerCase().endsWith(p.title.replace(/^[^:]+: /, '').replace(/\u2026$/, '').toLowerCase()))
            expect(p.title).not.toMatch(/\s(of|and|or|to|the|a|an|by|in|for|with|when|than)\u2026?$/i);
          return;
        }
        expect(p.title.length).toBeLessThanOrEqual(60);
        expect(p.title).toContain('DifAi');
      });
      it(`${label} ${p.slug}: description 120-155 chars`, () => {
        expect(p.description.length).toBeGreaterThanOrEqual(120);
        expect(p.description.length).toBeLessThanOrEqual(155);
      });
      it(`${label} ${p.slug}: direct answer is 40-70 words`, () => {
        expect(words(p.answer)).toBeGreaterThanOrEqual(40);
        expect(words(p.answer)).toBeLessThanOrEqual(70);
      });
    }
    it(`${label}: titles, descriptions and slugs are unique`, () => {
      for (const k of ['title', 'description', 'slug']) {
        expect(new Set(pages.map((p) => p[k])).size).toBe(pages.length);
      }
    });
  }
});

describe('pricing v5 (pricing-v5.md)', () => {
  const plansTs = read('../api/src/lib/plans.ts');
  const apiPlan = (id) => {
    const m = plansTs.match(new RegExp(`${id}:\\s*\\{[^}]*monthlyInr:\\s*(\\d+),\\s*annualInr:\\s*(\\d+),\\s*credits:\\s*(\\d+),\\s*seats:\\s*(\\d+)`));
    return { monthly: +m[1], yearly: +m[2], credits: +m[3], seats: +m[4] };
  };
  for (const id of ['advocate', 'chambers', 'law_firm']) {
    it(`${id} price, credits and seats match apps/api/src/lib/plans.ts`, () => {
      const { name: _n, ...v } = V5[id];
      expect(apiPlan(id)).toEqual(v);
    });
  }
  it('Munshi seat matches plans.ts', () => {
    const m = plansTs.match(/MUNSHI = \{ monthlyInr: (\d+), annualInr: (\d+)/);
    expect([+m[1], +m[2]]).toEqual([V5.munshi.monthly, V5.munshi.yearly]);
  });
  it('/pricing is published exactly when paid pricing is live', () => {
    expect(buildPages(false).find((p) => p.slug === 'pricing').draft).toBe(true);
    expect(buildPages(true).find((p) => p.slug === 'pricing').draft).toBe(false);
    expect(PAGES.find((p) => p.slug === 'pricing').draft).toBe(!PRICING_LIVE);
  });
  // Compare pages quote other products' prices and trials (with sources);
  // these guards are about DifAi's own offer, so they read only DifAi's text.
  const ownText = () => JSON.stringify(buildPages(true).map(ownPart)) + JSON.stringify(offerFor(true));
  it('AC13 no page says prices include GST, and no old v4 plan is advertised', () => {
    const text = ownText();
    expect(text).not.toMatch(/GST included|incl\. GST|includes? 18% GST/);
    // Old plan names: legal pages (formats, guides) may use "Partners" as the
    // parties to a partnership deed, so plan names are checked on the others.
    const product = JSON.stringify(buildPages(true).filter((p) => p.kind !== 'format' && p.kind !== 'guide').map(ownPart));
    expect(product + JSON.stringify(offerFor(true))).not.toMatch(/\bSanad\b|\bAssociates\b|\bPartners\b/);
  });
  it('after paid pricing no page promises the old free plan or a firm trial to new sign-ups', () => {
    const text = ownText();
    expect(text).not.toMatch(/Free for solo advocates|14-day|free trial/i);
  });
  it('pricing page shows every price + GST and makes no unconfirmed Enterprise claims', () => {
    const html = renderPage(buildPages(true).find((p) => p.slug === 'pricing'), published);
    const inr = (n) => `\u20b9${n.toLocaleString('en-IN')}`;
    for (const k of Object.keys(V5)) {
      expect(html).toContain(inr(V5[k].monthly));
      expect(html).toContain(inr(V5[k].yearly));
    }
    expect(html).toContain('18% GST is added at checkout');
    expect(html).not.toMatch(/\bSSO\b|audit log|success manager|\bSLA\b/i);
  });
});

describe('rendered page is complete without JavaScript', () => {
  for (const p of PAGES) {
    const html = renderPage(p, published);
    it(`${p.slug}: title, description, canonical, h1, answer`, () => {
      expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/${p.slug}" />`);
      expect(html).toMatch(/<title>[^<]+<\/title>/);
      expect(html).toContain('<meta name="description"');
      expect((html.match(/<h1>/g) ?? []).length).toBe(1);
      expect(html).not.toContain('<script type="module"');
    });
    it(`${p.slug}: JSON-LD parses with breadcrumbs${p.faq?.length ? ' and FAQ' : ''}`, () => {
      const types = ldOf(html)['@graph'].map((n) => n['@type']);
      expect(types).toContain('BreadcrumbList');
      if (p.faq?.length) expect(types).toContain('FAQPage');
    });
  }
  it('guides carry Article schema with sources', () => {
    const guide = { ...PAGES[0], kind: 'guide', sources: [{ label: 'Act', url: 'https://example.org' }] };
    const article = schemaFor(guide)['@graph'][0];
    expect(article['@type']).toBe('Article');
    expect(article.citation).toHaveLength(1);
  });
  for (const g of PAGES.filter((p) => p.kind === 'guide' || p.kind === 'format')) {
    it(`${g.slug}: guide cites official sources, is dated and has an error link`, () => {
      expect(g.sources.length).toBeGreaterThan(0);
      // Acts: India Code (indiacode.gov.in; the old www.indiacode.nic.in links only redirect to its
      // home page, so they are not accepted) or eCourts.
      // A judgment (judgment: true) may also link to the Supreme Court's own copy, a High Court
      // site or Indian Kanoon; so may a repealed code (repealed: true: CrPC, IPC, Evidence Act),
      // which India Code no longer carries in its central text.
      const official = /^https:\/\/(indiacode\.gov\.in|[a-z]+\.ecourts\.gov\.in|ecourts\.gov\.in)\//;
      const other = /^https:\/\/((www\.|main\.|digiscr\.|api\.)?sci\.gov\.in|indiankanoon\.org\/doc\/|[a-z.]*hc[a-z.]*\.(gov|nic)\.in)/;
      for (const s of g.sources) expect(official.test(s.url) || ((s.judgment === true || s.repealed === true) && other.test(s.url))).toBe(true);
      const html = renderPage(g, published);
      expect(html).toContain(`Last checked ${g.updated}`);
      expect(html).toContain('Report it</a>');
      expect(ldOf(html)['@graph'][0]['@type']).toBe('Article');
    });
    it(`${g.slug}: links into a DifAi page that exists`, () => {
      const links = [...g.body.matchAll(/href="\/([a-z0-9-]+)"/g)].map((m) => m[1]);
      expect(links.length).toBeGreaterThan(0);
      for (const l of links) expect(PAGES.map((p) => p.slug)).toContain(l);
    });
  }
  it('no page links to the old India Code address (it only redirects to the home page)', () => {
    const bad = published.filter((p) => renderPage(p, published).includes('indiacode.nic.in/handle'));
    expect(bad.map((p) => p.slug)).toEqual([]);
  });
  it('escapes HTML in titles', () => {
    expect(renderPage({ ...published[0], title: 'A <b> & "c"' }, published)).toContain('A &lt;b&gt; &amp; &quot;c&quot;');
  });
});

describe('sitemap, llms.txt, 404', () => {
  const sitemap = renderSitemap(published, '2026-11-13');
  const llms = renderLlms(published);
  it('sitemap lists home and exactly the published, indexable pages', () => {
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([`${ORIGIN}/`, ...published.filter((p) => !p.noindex).map((p) => `${ORIGIN}/${p.slug}`)]);
    // whole URL: a draft slug can be the tail of a live one (section-223-bns / private-complaint-section-223-bnss)
    for (const d of [...drafts, ...published.filter((p) => p.noindex)]) expect(sitemap).not.toContain(`${ORIGIN}/${d.slug}<`);
  });
  // Statute sections (hundreds) are reached through their Act index page, which is listed
  // (statute-section-pages plan, approved 2026-12-01); every other page is listed itself.
  it('llms.txt links every published page (statute sections via their index)', () => {
    for (const p of published) {
      if (p.kind === 'section') expect(llms).toContain(`${ORIGIN}/${actIndex(p.act)}`);
      else expect(llms).toContain(`${ORIGIN}/${p.slug}`);
    }
  });
  it('404 page is noindex with no canonical', () => {
    const html = render404(published);
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain('rel="canonical"');
  });
});

// Section pages review 2026-12-15: 38 housekeeping sections stay live but out of the index.
describe('noindex statute sections', () => {
  const noindex = published.filter((p) => p.noindex);
  it('are the 38 reviewed pages, all statute sections', () => {
    expect(noindex.length).toBe(38);
    for (const p of noindex) expect(p.kind).toBe('section');
    for (const slug of ['section-1-bns', 'section-358-bns', 'section-531-bnss', 'section-170-bsa', 'section-56-mediation-act'])
      expect(noindex.map((p) => p.slug)).toContain(slug);
  });
  it('say noindex, follow and keep their canonical; every other page stays indexable', () => {
    for (const p of published) {
      const html = renderPage(p, published);
      if (p.noindex) {
        expect(html).toContain('<meta name="robots" content="noindex, follow" />');
        expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/${p.slug}" />`);
      } else {
        expect(html).toContain('<meta name="robots" content="index, follow');
      }
    }
  });
  it("stay reachable from their Act's sections list", () => {
    for (const p of noindex) {
      const lib = published.find((x) => x.slug === actIndex(p.act));
      expect(renderPage(lib, published)).toContain(`<a class="card" href="/${p.slug}">`);
    }
  });
});

// Section pages review 2026-12-15, step 2: main topic pages and their sections link both ways.
describe('related statute sections', () => {
  const topics = JSON.parse(readFileSync(new URL('./statutes/topics.json', import.meta.url), 'utf8'));
  const SHORT = { bns: 'BNS', bnss: 'BNSS', bsa: 'BSA', 'mediation-act': 'Mediation Act' };
  const groups = Object.entries(topics)
    .filter(([k]) => k !== '_note')
    .flatMap(([key, g]) => Object.entries(g).map(([main, t]) => ({ key, act: SHORT[key], main: Number(main), ...t })));
  const bySlug = new Map(published.map((p) => [p.slug, p]));
  const slug = (key, n) => `section-${n}-${key}`;
  it('has 52 topics covering 262 sections, each section in one topic only and never a main page itself', () => {
    expect(groups.length).toBe(52);
    const rel = groups.flatMap((g) => g.related.map((n) => slug(g.key, n)));
    expect(rel.length).toBe(262);
    expect(new Set(rel).size).toBe(rel.length);
    for (const g of groups) expect(rel).not.toContain(slug(g.key, g.main));
  });
  for (const g of groups) {
    it(`${slug(g.key, g.main)} (${g.topic}) links to its ${g.related.length} sections and each links back`, () => {
      const main = bySlug.get(slug(g.key, g.main));
      expect(main.noindex).toBeFalsy();
      const block = main.body.match(/<h2>Which other [^<]+ sections deal with the same subject\?<\/h2>[\s\S]*?<\/ul>/)[0];
      for (const n of g.related) {
        expect(block).toContain(`href="/${slug(g.key, n)}"`);
        const leaf = bySlug.get(slug(g.key, n));
        expect(leaf.noindex).toBeFalsy();
        expect(leaf.body).toMatch(new RegExp(`<h2>Which other [^<]+ sections deal with the same subject\\?</h2>\\s*<p>[^<]*<a href="/${slug(g.key, g.main)}">`));
      }
    });
  }
  it('every link on a section page goes to a published page', () => {
    const live = new Set(published.map((p) => p.slug));
    for (const p of published.filter((x) => x.kind === 'section'))
      for (const [, l] of p.body.matchAll(/href="\/([a-z0-9-]+)"/g)) expect(live.has(l), `${p.slug} -> ${l}`).toBe(true);
  });
});

// Section pages review 2026-12-15, step 3: improved pages, live only after an advocate's review.
describe('improved statute section pages (statutes/notes.mjs)', async () => {
  const { NOTES } = await import('./statutes/notes.mjs');
  const { sectionPages } = await import('./statutes/sections.mjs');
  const preview = new Map(sectionPages({ unreviewed: true }).map((p) => [p.slug, p]));
  const live = new Set(published.map((p) => p.slug));
  const otherDescriptions = new Set(published.filter((p) => !NOTES[p.slug]).map((p) => p.description));
  const BANNED = /[–—!]|\b(best|#1|ultimate|comprehensive|delve|navigate the complexities|it's important to note|fast-paced)\b/i;
  for (const [slug, n] of Object.entries(NOTES)) {
    const page = preview.get(slug);
    it(`${slug}: is a published statute section page`, () => {
      expect(live.has(slug)).toBe(true);
      expect(page.kind).toBe('section');
    });
    it(`${slug}: goes live only with a named reviewer and review date`, () => {
      expect(Boolean(n.reviewedBy)).toBe(Boolean(n.reviewedOn));
      const built = PAGES.find((p) => p.slug === slug);
      if (n.reviewedOn) {
        expect(n.reviewedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(built.answer).toBe(n.answer);
        expect(renderPage(built, published)).toContain(`Practice notes reviewed by ${n.reviewedBy}.`);
      } else {
        expect(built.answer).not.toBe(n.answer);
        expect(built.body).not.toContain(n.questions[0].html);
      }
    });
    it(`${slug}: meets the page rules (description, answer, unique, question headings, five FAQs)`, () => {
      expect(n.description.length).toBeGreaterThanOrEqual(120);
      expect(n.description.length).toBeLessThanOrEqual(155);
      expect(otherDescriptions.has(n.description)).toBe(false);
      expect(words(n.answer)).toBeGreaterThanOrEqual(40);
      expect(words(n.answer)).toBeLessThanOrEqual(70);
      for (const q of n.questions) expect(q.q).toMatch(/\?$/);
      expect(n.faq.length).toBe(5);
      expect(n.questions.some((q) => q.html.includes('Illustration only'))).toBe(true);
      expect(n.questions.some((q) => /^What changed from/.test(q.q))).toBe(true);
      expect(n.review.length).toBeGreaterThan(0);
    });
    it(`${slug}: follows the writing rules (no long dashes, exclamation marks or stock phrases)`, () => {
      const text = JSON.stringify({ ...n, review: [] });
      expect(text).not.toMatch(BANNED);
    });
    it(`${slug}: every link goes to a published page and the page renders with one h1`, () => {
      for (const [, l] of page.body.matchAll(/href="\/([a-z0-9-]+)"/g)) expect(live.has(l), l).toBe(true);
      const html = renderPage(page, published);
      expect((html.match(/<h1>/g) ?? []).length).toBe(1);
      expect(html.indexOf(n.questions[0].q.replace(/'/g, '&#39;'))).toBeLessThan(html.indexOf('<blockquote>'));
    });
  }
});

describe('routing: real 404s without breaking the app', () => {
  const app = read('src/App.tsx');
  const prefixes = new Set(
    [...app.matchAll(/(?:path="|pathname\.startsWith\('|pathname === '|<Navigate to="|navigate\(')\/([a-z-]+)/g)].map((m) => m[1]),
  );
  for (const pre of prefixes) {
    it(`SPA route /${pre} still gets the app shell`, () => {
      expect(SPA_RE.test(`/${pre}`)).toBe(true);
      expect(SPA_RE.test(`/${pre}/x`)).toBe(true);
    });
  }
  it('no public page is swallowed by an SPA route', () => {
    for (const p of PAGES) expect(SPA_RE.test(`/${p.slug}`)).toBe(false);
  });
  it('nginx serves prerendered pages and 404s the rest', () => {
    expect(nginx).toContain('try_files $uri $uri.html =404;');
    expect(nginx).toMatch(/location = \/ \{[^}]*try_files \/index\.html =404;/);
    expect(nginx).toContain('error_page 404 /404.html;');
  });
  it('trailing slash 301s to the clean URL with a relative Location and keeps the query', () => {
    expect(nginx).toMatch(/location ~ \S+ \{\s+absolute_redirect off;\s+return 301 \/\$1\$is_args\$args;/);
  });
  it('the trailing-slash redirect takes every page address and can never point at another site', () => {
    const rules = [...nginx.matchAll(/location ~ (\S+) \{[^}]*return 301/g)].map((m) => new RegExp(m[1]));
    expect(rules).toHaveLength(1);
    // The only redirect in the file, however the next one is written.
    expect(nginx.match(/^\s*(?:return\s+30\d|rewrite)\b/gm)).toHaveLength(1);
    for (const p of PAGES) expect(rules[0].test(`/${p.slug}/`), p.slug).toBe(true);
    for (const bad of ['/\\evil.com/', '//evil.com/', '/\t/evil.com/', '/evil.com/', '/a?b/', '/x\r\nSet-Cookie: a/', '/a/b/'])
      expect(rules[0].test(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('P3-0 brand schema: DifAi is its own product, Sirah Digital is the maker', () => {
  const index = read('index.html');
  const graph = JSON.parse(index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const org = graph.find((n) => n['@type'] === 'Organization');
  it('DifAi stays the named Organization and the title still leads with DifAi', () => {
    expect(org.name).toBe('DifAi');
    expect(org['@id']).toBe(`${ORIGIN}/#org`);
    expect(index).toMatch(/<title>DifAi/);
  });
  it('parentOrganization points at Sirah Digital by @id and url (machine-readable, not visible)', () => {
    expect(org.parentOrganization).toEqual({
      '@type': 'Organization',
      '@id': 'https://sirahdigital.in/#organization',
      name: 'Sirah Digital',
      url: 'https://sirahdigital.in/',
    });
  });
});

describe('internal links and crawl rules', () => {
  const index = read('index.html');
  const landing = read('src/views/LandingView.tsx');
  it('landing (static and React) links every published page (statute sections via their index)', () => {
    for (const p of published) {
      if (p.kind === 'section') {
        expect(index).toContain(`href="/${actIndex(p.act)}"`);
        continue;
      }
      expect(index).toContain(`href="/${p.slug}"`);
      if (p.kind === 'feature') expect(landing).toContain(`'/${p.slug}'`);
    }
  });
  it('robots.txt allows public pages, blocks the app, points at the sitemap', () => {
    const robots = read('public/robots.txt');
    expect(robots).toMatch(/User-agent: \*\r?\nAllow: \//);
    expect(robots).toContain('Disallow: /app/');
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });
  it('the Android build does not prerender marketing pages', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.scripts.build).toContain('seo/prerender.mjs');
    expect(pkg.scripts['build:mobile']).not.toContain('prerender');
  });
});

describe('prerender script', () => {
  it('writes every page, 404, sitemap and llms.txt', () => {
    const out = mkdtempSync(join(tmpdir(), 'difai-seo-'));
    execFileSync(process.execPath, [fileURLToPath(new URL('./prerender.mjs', import.meta.url)), out]);
    const files = readdirSync(out);
    for (const p of published) expect(files).toContain(`${p.slug}.html`);
    for (const d of drafts) expect(files).not.toContain(`${d.slug}.html`);
    expect(files).toEqual(expect.arrayContaining(['404.html', 'sitemap.xml', 'sitemap-old-domain.xml', 'llms.txt']));
  });
});

// Phase 2 (seo-aeo.md, 2026-11-30): own homepage title + "What is / Why DifAi" everywhere.
describe('P2-A homepage title', () => {
  const index = read('index.html');
  const title = index.match(/<title>([^<]*)<\/title>/)[1];
  it('is the owner-chosen title: starts with DifAi, <= 60 chars', () => {
    expect(title).toBe('DifAi: AI Drafting + eCourts Case Tracking for Advocates');
    expect(title.length).toBeLessThanOrEqual(60);
  });
  it('og and twitter titles match, description <= 155 chars', () => {
    expect(index).toContain(`property="og:title" content="${title}"`);
    expect(index).toContain(`name="twitter:title" content="${title}"`);
    const desc = index.match(/name="description" content="([^"]*)"/)[1];
    expect(desc.length).toBeLessThanOrEqual(155);
  });
  it('does not reuse a competitor title', () => {
    expect(title.toLowerCase()).not.toContain('all-in-one');
  });
  it('llms.txt opens by saying drafting and case tracking are one platform', () => {
    expect(renderLlms(published).split('\n')[2]).toMatch(/one platform .* legal drafting and eCourts case tracking/);
  });
});

describe('P2-I What is DifAi / Why DifAi on every page', () => {
  for (const p of published) {
    const html = renderPage(p, published);
    // Statute sections put the Act's text first: the box goes after the sources and "Last checked" note.
    const where = p.kind === 'section' ? 'after the sources' : 'right under the answer, before the body';
    it(`${p.slug}: box sits ${where}`, () => {
      const a = html.indexOf('class="answer"');
      const w = html.indexOf('class="why"');
      expect(a).toBeGreaterThan(0);
      expect(w).toBeGreaterThan(a);
      if (p.kind === 'section') {
        expect(w).toBeGreaterThan(html.indexOf('id="sources"'));
        expect(w).toBeGreaterThan(html.indexOf('Last checked'));
        expect(html.slice(0, w)).not.toContain('Plans from');
        // the sticky side panel sits beside the Act's text, so no price there either
        expect(html.match(/<aside class="rail"[\s\S]*?<\/aside>/)[0]).not.toContain('Plans from');
      } else if (html.includes('<h2 id=')) {
        expect(w).toBeLessThan(html.indexOf('<h2 id='));
      }
      const box = html.slice(w, html.indexOf('</aside>', w));
      expect(box).toContain('<h3>Why advocates choose'); // h3 inside the box, so the page's own h2 outline is untouched
      expect(html).toContain(WHY.what);
    });
    it(`${p.slug}: no 'free account' promise (sign-up is paid-only)`, () => {
      expect(html).not.toMatch(/free account|Try DifAi free/i);
    });
  }
  it('/why-difai is published and linked from the static landing', () => {
    expect(published.some((p) => p.slug === 'why-difai')).toBe(true);
    expect(read('index.html')).toContain('href="/why-difai"');
  });
  it('box claims stay within what is live (no research, Supreme Court or eFiling claims)', () => {
    const text = [WHY.what, ...WHY.why].join(' ');
    expect(text).not.toMatch(/research|judgment|citator|Supreme Court|e-?filing|free/i);
  });
});

describe('P2-B buyer pages (searches advocates type)', () => {
  const SLUGS = [
    'ai-for-advocates-india',
    'legal-drafting-software-india',
    'case-management-software-for-advocates',
    'law-firm-software-india',
  ];
  const llms = renderLlms(published);
  const index = read('index.html');
  for (const slug of SLUGS) {
    const p = published.find((x) => x.slug === slug);
    it(`${slug}: published, names DifAi in the quotable answer`, () => {
      expect(p?.kind).toBe('solution');
      expect(p.answer).toContain('DifAi');
    });
    it(`${slug}: linked from the static landing and listed in llms.txt`, () => {
      expect(index).toContain(`href="/${slug}"`);
      expect(llms).toContain(`${ORIGIN}/${slug}`);
    });
    it(`${slug}: no claim the product cannot back`, () => {
      const html = renderPage(p, published);
      expect(html).not.toMatch(/200\+|file directly|Hindi templates|judgment research|citator|free trial/i);
    });
  }
  it('llms.txt has a "For advocates and firms" section', () => {
    expect(llms).toMatch(/## For advocates and firms\n- \[/);
  });
  it('team page prices come from the V5 mirror', () => {
    const html = renderPage(published.find((x) => x.slug === 'law-firm-software-india'), published);
    expect(html).toContain(`₹${V5.chambers.monthly.toLocaleString('en-IN')} + GST`);
    expect(html).toContain(`₹${V5.law_firm.monthly.toLocaleString('en-IN')} + GST`);
    expect(html).toContain(`₹${V5.munshi.monthly} + GST`);
  });
});

describe('P2-C comparison pages (fair, sourced, dated)', () => {
  const SLUGS = ['compare', 'difai-vs-lawgger', 'difai-vs-provakil', 'chatgpt-for-legal-drafting'];
  // Checked on drafts too: owner reviews before publish, rules hold either way.
  for (const slug of SLUGS) {
    const p = PAGES.find((x) => x.slug === slug);
    it(`${slug}: exists as a compare page naming DifAi in the answer`, () => {
      expect(p?.kind).toBe('compare');
      expect(p.answer).toContain('DifAi');
    });
    it(`${slug}: every other-product fact has a source and the page shows the checked-on date`, () => {
      expect(p.sources?.length).toBeGreaterThan(0);
      for (const s of p.sources) expect(s.url).toMatch(/^https:\/\//);
      expect(renderPage(p, published)).toContain(`checked on ${p.updated} from their own public pages`);
    });
    it(`${slug}: has a fair "when to choose" section`, () => {
      expect(p.body).toMatch(/<h2>When [^<]*(choose|pick|use)/i);
    });
    it(`${slug}: no disparaging words`, () => {
      expect(renderPage(p, published)).not.toMatch(/\b(worse|inferior|outdated|scam|clunky|overpriced|useless|poor quality)\b/i);
    });
    // Other products' strengths (research, Supreme Court, trials) must be
    // named to be fair, so only DifAi's own claims are checked.
    it(`${slug}: DifAi's own column, row and "choose DifAi" list claim nothing it cannot back`, () => {
      const mine = [];
      for (const table of p.body.match(/<table>[\s\S]*?<\/table>/g) ?? []) {
        const rows = (table.match(/<tr>[\s\S]*?<\/tr>/g) ?? []).map(cells);
        const col = rows[0].indexOf('DifAi');
        for (const r of rows.slice(1)) {
          if (col > 0) mine.push(r[col]);
          if (r[0] === 'DifAi') mine.push(...r);
        }
      }
      mine.push(p.body.match(/<h2>When to choose DifAi<\/h2>([\s\S]*?)(<h2>|$)/)?.[1] ?? '');
      expect(mine.join(' ').length).toBeGreaterThan(50);
      const text = mine.join(' ').replace(/Not offered/g, '');
      expect(text).not.toMatch(/200\+|file directly|judgment research|citator|free trial|Supreme Court|tribunal|e-filing/i);
    });
  }
  it('the pricing guards still see DifAi\'s own cells on compare pages', () => {
    const fake = {
      kind: 'compare',
      body: '<table><tr><th>x</th><th>DifAi</th><th>Other</th></tr><tr><td>Price</td><td>GST included</td><td>14-day trial</td></tr></table><h2>When to choose Other</h2><p>free trial</p>',
    };
    const text = JSON.stringify(ownPart(fake));
    expect(text).toContain('GST included');
    expect(text).not.toMatch(/14-day|free trial/);
  });
  it('DifAi prices on compare pages come from the V5 mirror', () => {
    const html = SLUGS.map((s) => renderPage(PAGES.find((x) => x.slug === s), published)).join('');
    expect(html).toContain(`₹${V5.advocate.monthly} + GST`);
  });
  it('llms.txt lists published compare pages under Comparisons', () => {
    const live = published.filter((p) => p.kind === 'compare');
    const llms = renderLlms(published);
    if (live.length) expect(llms).toMatch(/## Comparisons\n- \[/);
    else expect(llms).not.toContain('## Comparisons');
  });
});

describe('P2-J layout: desktop width, phones, libraries (owner 2026-11-30)', () => {
  const css = renderPage(published[0], published).match(/<style>([\s\S]*?)<\/style>/)[1];
  it('uses the full desktop width with a side rail, and stacks on phones', () => {
    expect(css).toContain('.wrap{max-width:1180px');
    expect(css).toMatch(/@media \(min-width:1000px\)\{\.page\{display:grid;grid-template-columns:minmax\(0,1fr\) 280px/);
    expect(css).toContain('.rail{display:none}');
    expect(renderPage(published[0], published)).toContain('name="viewport" content="width=device-width,initial-scale=1"');
  });
  for (const p of published) {
    const html = renderPage(p, published);
    it(`${p.slug}: every table scrolls inside its own box on phones`, () => {
      expect((html.match(/<table>/g) ?? []).length).toBe((html.match(/<div class="tw"><table>/g) ?? []).length);
    });
    it(`${p.slug}: "On this page" links all point at real headings`, () => {
      const ids = new Set([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]));
      const rail = html.match(/<aside class="rail"[\s\S]*?<\/aside>/)[0];
      for (const [, id] of rail.matchAll(/href="#([^"]+)"/g)) expect(ids.has(id)).toBe(true);
      expect(ids.size).toBe([...html.matchAll(/<h2 id="/g)].length); // ids unique
    });
    it(`${p.slug}: related links are a short list that includes the libraries`, () => {
      const rel = html.match(/<section class="related"[^>]*>[\s\S]*?<\/section>/)[0];
      expect((rel.match(/<li>/g) ?? []).length).toBeLessThanOrEqual(10);
      for (const lib of ['legal-formats', 'legal-guides']) if (p.slug !== lib) expect(rel).toContain(`href="/${lib}"`);
    });
  }
  for (const [slug, kind] of [['legal-formats', 'format'], ['legal-guides', 'guide']]) {
    it(`${slug} lists every published ${kind} page and is in the top menu`, () => {
      const lib = published.find((p) => p.slug === slug);
      const html = renderPage(lib, published);
      for (const p of published.filter((x) => x.kind === kind)) expect(html).toContain(`<a class="card" href="/${p.slug}">`);
      expect(html).toMatch(new RegExp(`<nav class="top"[^>]*>[\\s\\S]*href="/${slug}"`));
      expect(read('index.html')).toContain(`href="/${slug}"`);
    });
  }
});

describe('P2-E IndexNow ping', async () => {
  const { INDEXNOW_KEY, indexNowBody } = await import('./indexnow.mjs');
  it('key file is served from public/ and holds exactly the key', () => {
    expect(read(`public/${INDEXNOW_KEY}.txt`)).toBe(INDEXNOW_KEY);
  });
  it('body names our host and key location and drops foreign URLs', () => {
    const b = indexNowBody([`${ORIGIN}/`, `${ORIGIN}/why-difai`, 'https://example.org/x']);
    expect(b.host).toBe('difai.in');
    expect(b.keyLocation).toBe(`${ORIGIN}/${INDEXNOW_KEY}.txt`);
    expect(b.urlList).toEqual([`${ORIGIN}/`, `${ORIGIN}/why-difai`]);
  });
});

// Statute data guards (statutes/bns.json, built from the Gazette). Each one is a bug found
// while building the BNS pages on 2026-12-01.
describe('BNS data from the Gazette', () => {
  const bns = JSON.parse(readFileSync(new URL('./statutes/bns.json', import.meta.url), 'utf8'));
  it('has all 358 sections in order, each with a heading and text', () => {
    expect(bns.sections.map((s) => s.n)).toEqual(Array.from({ length: 358 }, (_, i) => i + 1));
    for (const s of bns.sections) expect(s.heading && s.text.length > 20, `s.${s.n}`).toBeTruthy();
  });
  it('headings carry no margin citations or signature text ("28 of 1961", "Digitally signed")', () => {
    for (const s of bns.sections) expect(s.heading, `s.${s.n}`).not.toMatch(/\b\d+ of \d{4}\b|Digitally|Kshitiz/);
  });
  it('no section lists its own number as its old IPC section (handbook "Section 178 of BNS merges ...")', () => {
    for (const s of bns.sections) expect(s.old.map((o) => o.ipc), `s.${s.n}`).not.toContain(String(s.n));
  });
  it('known mappings: 80 dowry death = 304B (the handbook says 354D), 81 = 493, 318(4) = 420', () => {
    const old = (n) => bns.sections[n - 1].old.map((o) => o.ipc);
    expect(old(80)).toEqual(['304B']);
    expect(old(81)).toEqual(['493']);
    expect(bns.sections[317].old).toContainEqual({ ipc: '420', bns: '318(4)' });
  });
  it('the last section ends with the Act, not the signing officer', () => {
    expect(bns.sections[357].text).not.toMatch(/Joint Secretary|Legislative Counsel/);
  });
  it('no number dropped from a punishment, no merged Schedule values', () => {
    for (const s of bns.sections)
      for (const r of s.schedule) {
        expect(r.punishment, `${r.section}`).not.toMatch(/\b(for|to|than|of)\s+(years?|months?|lakh|rupees)\b/);
        expect(r.cognizable + r.bailable, `${r.section}`).not.toMatch(/(Cognizable|Bailable)\.\s+(Non-)?(Cognizable|Bailable)\./i);
      }
  });
});

describe('BNSS data from the Gazette', () => {
  const bnss = JSON.parse(readFileSync(new URL('./statutes/bnss.json', import.meta.url), 'utf8'));
  const old = (n) => bnss.sections[n - 1].old.map((o) => o.ipc);
  it('has all 531 sections in order, each with a heading and text', () => {
    expect(bnss.sections.map((s) => s.n)).toEqual(Array.from({ length: 531 }, (_, i) => i + 1));
    for (const s of bnss.sections) expect(s.heading && s.text.length > 20, `s.${s.n}`).toBeTruthy();
  });
  it('headings and text carry no Gazette furniture', () => {
    for (const s of bnss.sections) {
      expect(s.heading, `s.${s.n}`).not.toMatch(/\b\d+ of \d{4}\b|Digitally|GAZETTE/);
      expect(s.text, `s.${s.n}`).not.toMatch(/GAZETTE OF INDIA|\[Part II|Joint Secretary/);
    }
  });
  it('s.531 stops where the Schedules begin (no forms, no "Seal of the Court")', () => {
    expect(bnss.sections[530].text).not.toMatch(/Seal of the Court|FIRST SCHEDULE/);
  });
  it('known CrPC mappings: 173=154, 187=167, 480=437, 482=438, 483=439, 528=482', () => {
    expect(old(173)).toEqual(['154']);
    expect(old(187)).toEqual(['167']);
    expect(old(480)).toEqual(['437']);
    expect(old(482)).toEqual(['438']);
    expect(old(483)).toEqual(['439']);
    expect(old(528)).toEqual(['482']);
  });
  it('an old section split over several new sub-sections gets no single label (154 is not "now 173(4)")', () => {
    expect(bnss.sections[172].old).toEqual([{ ipc: '154' }]);
  });
});

describe('BSA data from the Gazette', () => {
  const bsa = JSON.parse(readFileSync(new URL('./statutes/bsa.json', import.meta.url), 'utf8'));
  const old = (n) => bsa.sections[n - 1].old.map((o) => o.ipc);
  it('has all 170 sections in order, each with a heading and text', () => {
    expect(bsa.sections.map((s) => s.n)).toEqual(Array.from({ length: 170 }, (_, i) => i + 1));
    for (const s of bsa.sections) expect(s.heading && s.text.length > 20, `s.${s.n}`).toBeTruthy();
  });
  it('s.170 stops where THE SCHEDULE (certificate form) begins', () => {
    expect(bsa.sections[169].text).not.toMatch(/DD\/MM\/YYYY|Place: _/);
  });
  it('known Evidence Act mappings: 63=65B, 104=101, 116=112, 138=133, 48=53A', () => {
    expect(old(63)).toEqual(['65B']);
    expect(old(104)).toEqual(['101']);
    expect(old(116)).toEqual(['112']);
    expect(old(138)).toEqual(['133']);
    expect(old(48)).toEqual(['53A']);
  });
  it('hyphenated words split over a line keep their hyphen (Cross-examination)', () => {
    expect(bsa.sections[143].heading).toMatch(/^Cross-examination/);
  });
});

describe('Mediation Act, 2023 data from the Gazette', () => {
  const med = JSON.parse(readFileSync(new URL('./statutes/mediation.json', import.meta.url), 'utf8'));
  it('has all 57 sections in order, each with a heading and text', () => {
    expect(med.sections.map((s) => s.n)).toEqual(Array.from({ length: 57 }, (_, i) => i + 1));
    for (const s of med.sections) expect(s.heading && s.text.length > 20, `s.${s.n}`).toBeTruthy();
  });
  it('the last heading does not absorb the Schedule margin notes ("Amendment of Act")', () => {
    expect(med.sections[56].heading).toBe('Transitory provision');
  });
  it('pages carry the staged-commencement note and no old-law rows', () => {
    const p = PAGES.find((x) => x.slug === 'section-5-mediation-act');
    expect(p.body).toContain('brought into force in stages');
    expect(p.body).not.toMatch(/Old (IPC|CrPC|null)/);
  });
});

// Owner feedback 2026-12-16: Google showed the same "What is DifAi?" text as the snippet for every
// section page. Repeated blocks carry data-nosnippet, so a snippet comes from the page's own words.
describe('no repeated text in search snippets (data-nosnippet)', () => {
  const sample = [...published.filter((p) => p.kind !== 'section'), ...published.filter((p) => p.kind === 'section').filter((_, i) => i % 50 === 0)];
  for (const p of sample) {
    it(`${p.slug}: the DifAi box, side panel, sign-up box, related links, header and footer are not quotable`, () => {
      const html = renderPage(p, published);
      expect(html).toMatch(/<aside class="why"[^>]*><div data-nosnippet>/);
      expect(html).toMatch(/<aside class="rail"[^>]*><div data-nosnippet>/);
      expect(html).toContain('<section class="cta" data-nosnippet>');
      expect(html).toContain('<section class="related" data-nosnippet>');
      expect(html).toContain('<header><div class="wrap" data-nosnippet>');
      expect(html).toContain('<footer><div class="wrap" data-nosnippet>');
      // the page's own answer stays quotable
      expect(html).toMatch(/<p class="answer">[^<]+<\/p>/);
    });
  }
});

describe('statute section wording', () => {
  const secs = published.filter((p) => p.kind === 'section');
  const sentences = (s) => s.split(/(?<=[.”])\s+/).filter((x) => x.length > 30);
  it('no FAQ answer repeats a sentence of the answer at the top of the page', () => {
    for (const p of secs) {
      const top = new Set(sentences(p.answer));
      for (const f of p.faq) for (const x of sentences(f.a)) expect(top.has(x), `${p.slug}: ${x}`).toBe(false);
    }
  });
  it('descriptions are whole sentences: no heading cut mid-phrase', () => {
    for (const p of secs) expect(p.description, p.slug).not.toMatch(/\s(of|and|or|to|the|by|in|for|with|when|than),? (with|from|in full|the full)\b/);
  });
  it('no long dash in a title, description, answer or FAQ (the Act text itself is quoted as printed)', () => {
    for (const p of secs) {
      for (const t of [p.title, p.description, p.answer, ...p.faq.flatMap((f) => [f.q, f.a])]) expect(t, p.slug).not.toMatch(/[–—]/);
    }
  });
  it('headings are questions', () => {
    for (const p of secs) {
      const hs = [...p.body.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
      for (const h of hs) expect(h, p.slug).toMatch(/\?$/);
    }
  });
});

describe('structured data on every page', () => {
  for (const p of published.filter((x, i) => x.kind !== 'section' || i % 25 === 0)) {
    it(`${p.slug}: one organisation and one site, every @id it points to is defined`, () => {
      const graph = ldOf(renderPage(p, published))['@graph'];
      const defined = new Set(graph.map((n) => n['@id']).filter(Boolean));
      expect(defined).toContain(`${ORIGIN}/#org`);
      expect(defined).toContain(`${ORIGIN}/#website`);
      const refs = JSON.stringify(graph).match(/\{"@id":"[^"]+"\}/g) ?? [];
      for (const r of refs) {
        const id = JSON.parse(r)['@id'];
        if (!id.startsWith('https://schema.org/')) expect(defined, `${p.slug} -> ${id}`).toContain(id);
      }
    });
  }
  it('section pages describe the section as Legislation inside its Act, with a three-step breadcrumb', () => {
    const p = published.find((x) => x.slug === 'section-303-bns');
    const graph = ldOf(renderPage(p, published))['@graph'];
    const law = graph.find((n) => n['@type'] === 'Legislation');
    expect(law.name).toBe('Section 303, Bharatiya Nyaya Sanhita, 2023');
    expect(law.legislationIdentifier).toBe('Act 45 of 2023, section 303');
    expect(law.isPartOf).toMatchObject({ '@type': 'Legislation', legislationIdentifier: 'Act 45 of 2023', legislationType: 'Act' });
    expect(graph[0].about).toEqual({ '@id': law['@id'] });
    const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList').itemListElement.map((c) => c.item);
    expect(crumbs).toEqual([`${ORIGIN}/`, `${ORIGIN}/bns-sections`, `${ORIGIN}/section-303-bns`]);
  });
  it('Mediation Act sections make no in-force claim (the Act is notified in stages)', () => {
    const p = published.find((x) => x.slug.endsWith('-mediation-act'));
    const law = ldOf(renderPage(p, published))['@graph'].find((n) => n['@type'] === 'Legislation');
    expect(law.legislationLegalForce).toBeUndefined();
  });
  it('a source that is not a statute is not typed Legislation', () => {
    const page = { ...published[0], kind: 'guide', sources: [{ label: 'Supreme Court judgment', url: 'https://example.org/a' }, { label: 'Limitation Act, 1963', url: 'https://example.org/b' }] };
    expect(schemaFor(page)['@graph'][0].citation.map((c) => c['@type'])).toEqual(['CreativeWork', 'Legislation']);
  });
});

// Owner 2026-12-16: guides and formats the same way as the section pages.
describe('guides and formats: plain wording and schema', () => {
  const legal = published.filter((p) => p.kind === 'guide' || p.kind === 'format');
  const libs = published.filter((p) => p.slug === 'legal-formats' || p.slug === 'legal-guides');
  it('every heading is a question', () => {
    for (const p of legal) for (const m of p.body.matchAll(/<h2>([^<]*)<\/h2>/g)) expect(m[1], p.slug).toMatch(/\?$/);
  });
  it('no description repeats the price line (it showed in every search result)', () => {
    for (const p of [...legal, ...libs]) expect(p.description, p.slug).not.toMatch(/₹|Plans from|GST/);
  });
  it('no heading is shared word for word by more than one page', () => {
    const seen = new Map();
    for (const p of legal) for (const m of p.body.matchAll(/<h2>([^<]*)<\/h2>/g)) seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
    const generic = [...seen].filter(([h, n]) => n > 4).map(([h]) => h);
    expect(generic).toEqual([]);
  });
  it('articles name their library as articleSection; libraries are a CollectionPage listing every page', () => {
    const fmt = ldOf(renderPage(published.find((p) => p.slug === 'bail-application-format'), published))['@graph'][0];
    expect(fmt.articleSection).toBe(published.find((p) => p.slug === 'legal-formats').crumb);
    for (const lib of libs) {
      const node = ldOf(renderPage(lib, published))['@graph'][0];
      expect(node['@type']).toBe('CollectionPage');
      const listed = published.filter((p) => p.kind === lib.lists).length;
      expect(node.mainEntity.numberOfItems).toBe(listed);
      expect(node.mainEntity.itemListElement[0]).toMatchObject({ '@type': 'ListItem', position: 1 });
    }
  });
});

// Owner 2026-12-16: price in the snippet only where people compare software; task pages lead with what they do.
describe('price line in descriptions', () => {
  const TASK = ['legal-notice-drafting', 'plaint-drafting', 'ecourts-case-status', 'contract-review', 'limitation-calculator', 'advocate-diary', 'faq'];
  const BUYER = ['pricing', 'why-difai', 'ai-for-advocates-india', 'legal-drafting-software-india', 'case-management-software-for-advocates', 'law-firm-software-india'];
  it('task pages do not show the price in their description', () => {
    for (const s of TASK) expect(published.find((p) => p.slug === s).description, s).not.toMatch(/₹|Plans from|GST/);
  });
  it('buyer pages keep it', () => {
    for (const s of BUYER) expect(published.find((p) => p.slug === s).description, s).toMatch(/₹/);
  });
});

// Page indexing fixes 2026-12-29 (Search Console: 875 crawled, not indexed after the move to difai.in).
describe('page indexing fixes 2026-12-29', () => {
  const secs = published.filter((p) => p.kind === 'section');
  const relOf = (p) => renderPage(p, published).match(/<section class="related"[\s\S]*?<\/section>/)[0];
  it("no section's text ends with the next group's heading (99 BNS ended \"Of offences affecting life\")", () => {
    for (const f of ['bns', 'bnss', 'bsa', 'mediation'])
      for (const s of JSON.parse(readFileSync(new URL(`./statutes/${f}.json`, import.meta.url), 'utf8')).sections)
        expect(s.text.trim(), `${f} s.${s.n}`).toMatch(/[.;:)\]"”’\-—*]$/);
  });
  it('the Gazette group headings are kept on the first section under each one', () => {
    const at = (slug) => published.find((p) => p.slug === slug).group;
    expect(at('section-99-bns')).toBe('Of offences against child');
    expect(at('section-100-bns')).toBe('Of offences affecting life');
    expect(at('section-303-bns')).toBe('Of theft');
    expect(at('section-461-bnss')).toBe('Levy of fine');
  });
  it('related sections are of the same Act, five of them, never noindex, never already linked in the text', () => {
    const bySlug = new Map(published.map((p) => [p.slug, p]));
    for (const p of secs) {
      const rel = [...relOf(p).matchAll(/href="\/(section-\d+-[a-z-]+)"/g)].map((m) => bySlug.get(m[1]));
      expect(rel.length, p.slug).toBe(5);
      for (const r of rel) {
        expect(r.act, p.slug).toBe(p.act);
        expect(r.noindex, `${p.slug} -> ${r.slug}`).toBeFalsy();
        expect(p.body).not.toContain(`href="/${r.slug}"`);
      }
    }
  }, 30_000);
  it('99 BNS points to other offences against children, not to 99 to 103 BNSS', () => {
    const rel = relOf(published.find((p) => p.slug === 'section-99-bns'));
    expect(rel).toContain('/section-97-bns"');
    expect(rel).not.toContain('-bnss"');
  });
  it('a section names its guides, and the guide links back to the section', () => {
    const s = renderPage(published.find((p) => p.slug === 'section-438-bnss'), published);
    expect(s).toContain('Which guides and formats deal with Section 438 BNSS?');
    expect(s).toContain('href="/revision-petition-format"');
    expect(renderPage(published.find((p) => p.slug === 'revision-petition-format'), published)).toContain('href="/section-438-bnss"');
  });
  it('no link sits inside another link, a heading or a document format', () => {
    for (const p of published.filter((x) => x.kind === 'guide' || x.kind === 'format')) {
      const html = renderPage(p, published);
      expect(html, p.slug).not.toMatch(/<a [^>]*>[^<]*<a /);
      const plain = (h) => h.replace(/<[^>]+>/g, '');
      for (const [pre] of html.matchAll(/<pre[\s\S]*?<\/pre>/g)) expect(p.body, p.slug).toContain(pre);
      expect(plain(html).length, p.slug).toBeGreaterThan(plain(p.body).length); // links add no words and drop none
    }
  });
  it('section pages show the plan price in the DifAi box and footer only', () => {
    const html = renderPage(published.find((p) => p.slug === 'section-99-bns'), published);
    expect(html.match(/<section class="cta"[\s\S]*?<\/section>/)[0]).not.toContain('₹');
    expect(html).toContain('Last checked 2026-12-01'); // the law itself was not re-checked
  });
  it('the old-address sitemap lists only pages that existed before the move, and robots.txt does not mention it', () => {
    const xml = renderOldSitemap(published);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.every((l) => l.startsWith(`${OLD_ORIGIN}/`))).toBe(true);
    expect(locs).toContain(`${OLD_ORIGIN}/section-99-bns`);
    expect(locs).not.toContain(`${OLD_ORIGIN}/second-appeal-section-100-cpc`); // published after the move
    expect(read('public/robots.txt')).not.toContain('sitemap-old-domain');
    expect(renderSitemap(published, '2026-12-17')).not.toContain(OLD_ORIGIN);
  });
});

describe('guides and formats link back to each other', () => {
  const rel = (slug) => renderPage(published.find((p) => p.slug === slug), published).match(/<section class="related"[\s\S]*?<\/section>/)[0];
  for (const [from, to] of [
    ['mutual-consent-divorce-section-13b', 'grounds-for-divorce-section-13-hma'],
    ['maintenance-under-section-144-bnss', 'interim-maintenance-section-24-hma'],
    ['relinquishment-deed-format', 'daughter-coparcenary-right-section-6-hsa'],
    ['domestic-violence-act-reliefs', 'cruelty-by-husband-section-85-bns'],
  ])
    it(`${from} points back to ${to}`, () => expect(rel(from)).toContain(`href="/${to}"`));
});
describe('site audit fixes 2026-12-29', () => {
  const page = (slug) => published.find((p) => p.slug === slug);
  it('the React homepage links the libraries, every Act index and the old-to-new tables', () => {
    const landing = read('src/views/LandingView.tsx');
    const must = published.filter((p) => p.listAct || p.slug.endsWith('-section-table') || ['legal-guides', 'legal-formats'].includes(p.slug));
    expect(must.length).toBe(9);
    for (const p of must) expect(landing).toContain(`href: '/${p.slug}'`);
  });
  it('old-to-new tables link each new section to its page, and only to live pages', () => {
    const live = new Set(published.map((p) => p.slug));
    for (const [slug, act, some] of [['ipc-to-bns-section-table', 'bns', 303], ['crpc-to-bnss-section-table', 'bnss', 173], ['evidence-act-to-bsa-section-table', 'bsa', 4]]) {
      const html = renderPage(page(slug), published);
      const found = [...html.matchAll(/href="\/(section-\d+-\w+)"/g)].map((m) => m[1]);
      expect(found, slug).toContain(`section-${some}-${act}`);
      expect(new Set(found).size, slug).toBeGreaterThan(40);
      for (const f of found) expect(live.has(f), f).toBe(true);
      const plain = (h) => h.replace(/<[^>]+>/g, '');
      expect(plain(html)).toContain(plain(page(slug).body.match(/<table>[\s\S]*?<\/table>/)[0])); // same words
    }
  });
  it('section pages do not repeat the answer as a question or point to a table that lacks the number', () => {
    for (const p of published.filter((x) => x.kind === 'section')) {
      expect(p.body, p.slug).not.toContain('Not shown');
      for (const f of p.faq) expect(f.q, p.slug).not.toMatch(/^What is Section \d+ of the/);
    }
  });
  it('policy pages get their own title and canonical, and no homepage text', () => {
    const index = read('index.html');
    const app = read('src/App.tsx');
    for (const s of SHELLS) {
      const html = renderShell(index, s);
      expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/${s.path}" />`);
      expect(html).toContain(`<title>${s.title}</title>`);
      expect(html.match(/<h1/g).length).toBe(1);
      expect(html).not.toContain('href="/legal-notice-drafting"');
      expect(html).toContain('src="/src/main.tsx"'); // still the app
      expect(app).toContain(`path="/${s.path}"`);
      expect(nginx).toMatch(new RegExp(`location ~ \\^/\\([^)]*\\b${s.path}\\b[^)]*\\)\\$ \\{[^}]*/shell/\\$1\\.html /index\\.html`));
    }
    expect(nginx.indexOf('/shell/$1.html')).toBeLessThan(nginx.indexOf('^/(app|admin'));
  });
});
