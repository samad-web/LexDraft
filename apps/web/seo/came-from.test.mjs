import { describe, expect, it } from 'vitest';
import { CAME_FROM_KEY, CAME_FROM_SNIPPET, captureFirstVisit } from './came-from.mjs';
import { renderPage } from './render.mjs';
import { PAGES } from './pages.mjs';

// features/came-from.md

function fakeWindow({ href, referrer = '', stored = null, blocked = false }) {
  const store = new Map(stored ? [[CAME_FROM_KEY, stored]] : []);
  const u = new URL(href);
  return {
    store,
    location: { hostname: u.hostname, pathname: u.pathname, search: u.search },
    document: { referrer },
    localStorage: {
      getItem: (k) => { if (blocked) throw new Error('blocked'); return store.get(k) ?? null; },
      setItem: (k, v) => { if (blocked) throw new Error('blocked'); store.set(k, v); },
    },
  };
}
const saved = (w) => JSON.parse(w.store.get(CAME_FROM_KEY));

describe('captureFirstVisit', () => {
  it('key is the one src/lib/came-from.ts reads', () => {
    expect(CAME_FROM_KEY).toBe('difai-came-from');
  });

  it('Google search landing on a format page', () => {
    const w = fakeWindow({ href: 'https://difai.in/bail-application-format', referrer: 'https://www.google.com/' });
    captureFirstVisit(w);
    expect(saved(w)).toMatchObject({ ref: 'www.google.com', landing: '/bail-application-format' });
    expect(Date.parse(saved(w).firstSeen)).not.toBeNaN();
  });

  it('keeps utm tags, not the rest of the query', () => {
    const w = fakeWindow({ href: 'https://difai.in/pricing?utm_source=whatsapp&utm_medium=social&utm_campaign=launch&email=a@b.c' });
    captureFirstVisit(w);
    expect(saved(w)).toMatchObject({ landing: '/pricing', utm_source: 'whatsapp', utm_medium: 'social', utm_campaign: 'launch' });
    expect(w.store.get(CAME_FROM_KEY)).not.toContain('a@b.c');
    expect(saved(w).ref).toBeUndefined();
  });

  it('keeps only the host of the referrer', () => {
    const w = fakeWindow({ href: 'https://difai.in/', referrer: 'https://chatgpt.com/c/abc123?secret=1' });
    captureFirstVisit(w);
    expect(saved(w).ref).toBe('chatgpt.com');
    expect(w.store.get(CAME_FROM_KEY)).not.toContain('abc123');
  });

  it("DifAi's own addresses are not a source", () => {
    for (const referrer of ['https://difai.in/pricing', 'https://www.difai.in/', 'https://difai.sirahdigital.in/faq']) {
      const w = fakeWindow({ href: 'https://difai.in/auth', referrer });
      captureFirstVisit(w);
      expect(saved(w).ref).toBeUndefined();
    }
  });

  it('first visit wins: a later visit never overwrites it', () => {
    const first = JSON.stringify({ ref: 'www.google.com', landing: '/', firstSeen: '2026-12-01T00:00:00.000Z' });
    const w = fakeWindow({ href: 'https://difai.in/?utm_source=ad', referrer: 'https://facebook.com/', stored: first });
    captureFirstVisit(w);
    expect(w.store.get(CAME_FROM_KEY)).toBe(first);
  });

  it('blocked storage or a bad referrer never throws', () => {
    expect(() => captureFirstVisit(fakeWindow({ href: 'https://difai.in/', blocked: true }))).not.toThrow();
    const w = fakeWindow({ href: 'https://difai.in/', referrer: 'not a url' });
    captureFirstVisit(w);
    expect(saved(w).ref).toBeUndefined();
  });

  it('the inline snippet is the same code and runs on its own', () => {
    const w = fakeWindow({ href: 'https://difai.in/faq', referrer: 'https://www.bing.com/' });
    new Function('window', CAME_FROM_SNIPPET)(w);
    expect(saved(w)).toMatchObject({ ref: 'www.bing.com', landing: '/faq' });
  });
});

describe('SEO pages carry the snippet', () => {
  it('every published page has it once', () => {
    const published = PAGES.filter((x) => !x.draft);
    for (const p of published) {
      const html = renderPage(p, published);
      expect(html.split(CAME_FROM_SNIPPET).length - 1).toBe(1);
    }
  });
});
