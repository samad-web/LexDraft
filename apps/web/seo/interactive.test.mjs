import { describe, expect, it } from 'vitest';
import { INTERACTIVE, INTERACTIVE_SNIPPET, withInteractive } from './interactive.mjs';
import { PAGES } from './pages.mjs';

const published = PAGES.filter((p) => !p.draft);
const bySlug = new Map(published.map((p) => [p.slug, p]));

describe('interactive guides', () => {
  for (const [slug, d] of Object.entries(INTERACTIVE)) {
    const page = bySlug.get(slug);
    it(`${slug}: is a live guide and every block finds its heading`, () => {
      expect(page?.kind).toBe('guide');
      const html = withInteractive(slug, page.body);
      expect((html.match(/data-ia="/g) ?? []).length).toBe(3);
      // The guide itself is untouched: take the blocks out again and it is the same text.
      expect(html.replace(/<h2>[^<]*<\/h2><section class="ia"[\s\S]*?<\/section>\n/g, '')).toBe(page.body);
    });
    it(`${slug}: three questions, one right answer each, a reason for every option`, () => {
      expect(d.check.questions).toHaveLength(3);
      expect(d.check.done).toHaveLength(3);
      for (const q of d.check.questions) {
        expect(q.options.filter((o) => o.ok)).toHaveLength(1);
        for (const o of q.options) expect(o.why.length).toBeGreaterThan(10);
      }
      // The right answer is not always in the same place.
      expect(new Set(d.check.questions.map((q) => q.options.findIndex((o) => o.ok))).size).toBeGreaterThan(1);
    });
    it(`${slug}: every path answer leads somewhere, only forward, and nothing is unreachable`, () => {
      const { steps, ends, start } = d.path;
      const order = Object.keys(steps);
      const seen = new Set([start]);
      expect(order[0]).toBe(start);
      for (const k of order) for (const to of [steps[k].yes, steps[k].no]) {
        expect(steps[to] || ends[to], to).toBeTruthy();
        if (steps[to]) expect(order.indexOf(to)).toBeGreaterThan(order.indexOf(k));
        seen.add(to);
      }
      expect([...seen].sort()).toEqual([...order, ...Object.keys(ends)].sort());
    });
    it(`${slug}: links go to live pages or to a heading on the page`, () => {
      const ids = [...page.body.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
      for (const o of d.need.options) {
        if (o.href.startsWith('#')) expect(ids).toContain(o.href.slice(1));
        else expect(bySlug.has(o.href.slice(1)), o.href).toBe(true);
      }
    });
    it(`${slug}: plain wording, no claim of an advocate's review`, () => {
      const text = JSON.stringify(d);
      expect(text).not.toMatch(/[–—!]/);
      expect(text).not.toMatch(/reviewed by|many advocates|most advocates|guarantee/i);
    });
  }
  it('the inline script sends and stores nothing', () => {
    expect(INTERACTIVE_SNIPPET).not.toMatch(/fetch|sendBeacon|XMLHttpRequest|localStorage|sessionStorage|cookie/);
    expect(INTERACTIVE_SNIPPET).not.toContain('</script');
  });
  it('a page without interactive blocks is unchanged', () => {
    expect(withInteractive('legal-notice-format', '<h2>A</h2>')).toBe('<h2>A</h2>');
  });
});
