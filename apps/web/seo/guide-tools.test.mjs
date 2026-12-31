import { describe, expect, it } from 'vitest';
import { guideIndex, TARGET } from './guide-index.mjs';
import { isLatin, makeGuidePdf, plain } from './guide-pdf.mjs';
import { readFileSync } from 'node:fs';
import { REACTIONS, runGuideTools, toolsHtml } from './guide-tools.mjs';
import { INTERACTIVE, idOf } from './interactive.mjs';
import { PAGES } from './pages.mjs';
import { renderPage } from './render.mjs';

const published = PAGES.filter((p) => !p.draft);

describe('guide tools', () => {
  it('are on guides only, hidden and out of the search snippet until the script runs', () => {
    const guide = renderPage(published.find((p) => p.kind === 'guide'), published, { pdfSrc: '/assets/guide-pdf-abc.js' });
    expect(guide).toContain('"/assets/guide-pdf-abc.js"');
    expect(guide).toContain('id="take-it"');
    for (const id of ['take-it', 'comments']) expect(guide).toMatch(new RegExp(`<section class="gt" id="${id}"[^>]* hidden data-nosnippet>`));
    for (const kind of ['format', 'section']) expect(renderPage(published.find((p) => p.kind === kind), published)).not.toContain('id="take-it"');
  });
  it('offers "My answers" only where there are questions', () => {
    expect(toolsHtml('a', true)).toContain('name="answers"');
    expect(toolsHtml('a', false)).not.toContain('name="answers"');
  });
  it('has the same reactions as the server and the manager app, each with a word', () => {
    const types = readFileSync(new URL('../../../packages/types/src/blog-manager.ts', import.meta.url), 'utf8');
    const listed = [...types.matchAll(/\{ id: '(\w+)', emoji: '\\u\{(\w+)\}', label: '([^']+)' \}/g)].map((m) => [m[1], String.fromCodePoint(parseInt(m[2], 16)), m[3]]);
    expect(listed).toEqual(REACTIONS);
    expect(toolsHtml('a', true).match(/data-mood="/g)).toHaveLength(8);
    expect(toolsHtml('a', false).match(/data-mood="/g)).toHaveLength(4);
  });
  it('never puts reader text into HTML, and never sends the PDF name or notes', () => {
    const src = runGuideTools.toString();
    expect(src).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|outerHTML/);
    expect(src.match(/f\.notes\.value/g)).toHaveLength(2); // is there a note; hand it to the PDF maker
    expect(src).toContain('globalPrivacyControl');
    expect(src).not.toContain('</script');
  });
});

describe('guide index', () => {
  const index = guideIndex(published, '2026-12-31T00:00:00.000Z');
  it('lists every guide once, with the words behind each id', () => {
    expect(index.target).toEqual(TARGET);
    expect(index.guides).toHaveLength(published.filter((p) => p.kind === 'guide').length);
    for (const [slug, d] of Object.entries(INTERACTIVE)) {
      const g = index.guides.find((x) => x.slug === slug);
      expect(g.check.questions.map((q) => q.q)).toEqual(d.check.questions.map((q) => q.q));
      expect(g.need.options.map((o) => o.t)).toEqual(d.need.options.map((o) => o.t));
      expect(Object.keys(d.path.ends)).toEqual(g.path.ends.map((e) => e.id));
    }
  });
  it('ids are short, unique inside a question, and follow the words', () => {
    for (const g of index.guides.filter((x) => x.check)) {
      const sets = [g.check.questions.map((q) => q.id), ...g.check.questions.map((q) => q.options.map((o) => o.id)), g.need.options.map((o) => o.id)];
      for (const ids of sets) { expect(new Set(ids).size).toBe(ids.length); for (const id of ids) expect(id).toMatch(/^[a-z0-9]{1,8}$/); }
    }
    expect(idOf('a')).toBe(idOf('a'));
    expect(idOf('a')).not.toBe(idOf('b'));
  });
});

describe('guide PDF', () => {
  const run = (s, b = false) => [{ s, b }];
  const guide = {
    title: 'Stay of a suit', url: 'https://difai.in/stay-of-suit-section-10-cpc', date: '31 Dec 2026',
    blocks: [{ t: 'answer', runs: run('Short answer.') }, { t: 'h2', s: 'What is it?' }, { t: 'p', runs: [{ s: 'Pay ' }, { s: '₹500', b: true }, { s: ' today.' }] },
      { t: 'li', runs: run('One'), n: 1, depth: 0 }, { t: 'table', rows: [[{ s: 'A', b: true }, { s: 'B', b: true }], [{ s: 'x' }, { s: 'y'.repeat(300) }]] }, { t: 'source', s: 'CPC', url: `https://indiacode.gov.in/${'z'.repeat(200)}` }],
  };
  const text = (o) => makeGuidePdf({ ...guide, ...o }).doc.output();
  const raw = (o) => { const m = makeGuidePdf({ ...guide, ...o }); m.doc.internal.write; return m; };
  it('puts in only what was ticked', () => {
    const all = raw({ parts: { guide: true, answers: true, notes: true }, notes: 'Call the clerk', name: 'A. Advocate', answers: { check: [{ q: 'Q?', picked: 'P', ok: false, right: 'R', why: 'W' }], path: null, need: null } });
    const only = raw({ parts: { guide: false, answers: false, notes: true }, notes: 'Call the clerk' });
    const words = (m) => m.doc.internal.pages.flat().join(' ');
    expect(words(all)).toContain('Call the clerk');
    expect(words(all)).toContain('Right answer');
    expect(words(all)).toContain('What is it?');
    expect(words(only)).toContain('Call the clerk');
    expect(words(only)).not.toContain('What is it?');
    expect(words(only)).toContain('Made with DifAi');
  });
  it('long notes run over many pages, each with the DifAi footer', () => {
    const m = raw({ parts: { guide: true, notes: true }, notes: Array.from({ length: 200 }, (_, i) => `Line ${i}`).join('\n') });
    expect(m.pages).toBeGreaterThan(3);
    for (let i = 1; i <= m.pages; i++) expect(m.doc.internal.pages[i].join(' ')).toContain(`Page ${i} of ${m.pages}`);
    expect(text({ parts: { guide: true } }).startsWith('%PDF-')).toBe(true);
  });
  it('writes the rupee sign plainly and draws other scripts as pictures', () => {
    expect(plain('₹5,000 → paid')).toBe('Rs. 5,000 > paid');
    expect(isLatin('Fee ₹5,000: “paid”')).toBe(true);
    expect(isLatin('வணக்கம்')).toBe(false);
    const seen = [];
    raw({ parts: { notes: true }, notes: 'வணக்கம்', drawText: (s) => { seen.push(s); return []; } });
    expect(seen).toEqual(['வணக்கம்']);
  });
});
