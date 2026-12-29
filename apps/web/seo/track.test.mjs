import { describe, expect, it } from 'vitest';
import { TRACK_SNIPPET, sendPageView } from './track.mjs';
import { captureFirstVisit } from './came-from.mjs';
import { renderPage } from './render.mjs';
import { PAGES } from './pages.mjs';

// build-docs/features/admin-analytics.md

function fakeWindow({ href, referrer = '', local = {}, session = {}, gpc = false, dnt = null, beacon = true }) {
  const u = new URL(href);
  const ls = new Map(Object.entries(local));
  const ss = new Map(Object.entries(session));
  const sent = [];
  const store = (m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) });
  return {
    ls, ss, sent,
    navigator: {
      globalPrivacyControl: gpc, doNotTrack: dnt,
      sendBeacon: beacon ? (url, blob) => { sent.push({ url, blob }); return true; } : undefined,
    },
    location: { hostname: u.hostname, pathname: u.pathname, search: u.search },
    document: { referrer },
    localStorage: store(ls),
    sessionStorage: store(ss),
    innerWidth: 390,
    crypto: { randomUUID: () => `${Math.random().toString(16).slice(2, 10)}-aaaa-4bbb-8ccc-dddddddddddd` },
    Blob: class { constructor(parts, opts) { this.text = parts.join(''); this.type = opts.type; } },
    fetch: (url, init) => { sent.push({ url, init }); return Promise.resolve(); },
  };
}
const body = (w, i = 0) => JSON.parse(w.sent[i].blob ? w.sent[i].blob.text : w.sent[i].init.body);

describe('sendPageView (SEO pages)', () => {
  it('first view: new visitor + session, with where it came from (click ids as booleans only)', () => {
    const w = fakeWindow({ href: 'https://difai.in/bail-application-format?utm_source=meta&utm_campaign=dec&fbclid=IwAR0secret&ref=adv-ravi', referrer: 'https://l.instagram.com/' });
    sendPageView(w);
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].url).toBe('/api/t');
    expect(w.sent[0].blob.type).toBe('text/plain');
    const b = body(w);
    expect(b).toMatchObject({ type: 'page_view', path: '/bail-application-format', platform: 'web', w: 390,
      ref: 'l.instagram.com', utm_source: 'meta', utm_campaign: 'dec', fbclid: true, refCode: 'adv-ravi' });
    expect(JSON.stringify(b)).not.toContain('IwAR0secret');
    expect(b.vid).toBe(w.ls.get('difai-vid'));
    expect(b.sid).toBe(JSON.parse(w.ss.get('difai-sid')).id);
  });

  it('a later view in the same session sends no source again', () => {
    const now = Date.now();
    const w = fakeWindow({ href: 'https://difai.in/faq?utm_source=x', referrer: 'https://www.google.com/',
      local: { 'difai-vid': 'v_abcdefgh1234' }, session: { 'difai-sid': JSON.stringify({ id: 's_abcdefgh5678', at: now - 60_000 }) } });
    sendPageView(w);
    expect(body(w)).toEqual({ vid: 'v_abcdefgh1234', sid: 's_abcdefgh5678', type: 'page_view', path: '/faq', platform: 'web', w: 390 });
  });

  it('30 minutes idle starts a new session', () => {
    const w = fakeWindow({ href: 'https://difai.in/', local: { 'difai-vid': 'v_abcdefgh1234' },
      session: { 'difai-sid': JSON.stringify({ id: 's_abcdefgh5678', at: Date.now() - 31 * 60_000 }) } });
    sendPageView(w);
    expect(body(w).sid).not.toBe('s_abcdefgh5678');
    expect(body(w).vid).toBe('v_abcdefgh1234');
  });

  it('our own referrer is not a source', () => {
    const w = fakeWindow({ href: 'https://difai.in/faq', referrer: 'https://difai.in/' });
    sendPageView(w);
    expect(body(w).ref).toBeUndefined();
  });

  it('sends nothing under GPC / DNT, on admin pages, or in an internal browser', () => {
    for (const w of [
      fakeWindow({ href: 'https://difai.in/', gpc: true }),
      fakeWindow({ href: 'https://difai.in/', dnt: '1' }),
      fakeWindow({ href: 'https://difai.in/admin' }),
      fakeWindow({ href: 'https://difai.in/', local: { 'difai-track-off': '1' } }),
    ]) {
      sendPageView(w);
      expect(w.sent).toHaveLength(0);
      expect(w.ls.get('difai-vid')).toBeUndefined();
    }
  });

  it('falls back to fetch keepalive without sendBeacon, and never throws', () => {
    const w = fakeWindow({ href: 'https://difai.in/', beacon: false });
    sendPageView(w);
    expect(w.sent[0].init).toMatchObject({ method: 'POST', keepalive: true });
    expect(() => sendPageView({})).not.toThrow();
  });

  it('the inline snippet is the same code and runs on its own', () => {
    const w = fakeWindow({ href: 'https://difai.in/faq' });
    new Function('window', TRACK_SNIPPET)(w);
    expect(body(w).path).toBe('/faq');
  });

  it('every published SEO page carries it once', () => {
    const published = PAGES.filter((x) => !x.draft);
    for (const p of published) expect(renderPage(p, published).split(TRACK_SNIPPET).length - 1).toBe(1);
  });
});

describe('captureFirstVisit keeps click-id booleans and ?ref=', () => {
  it('fbclid / gclid as true, never the value', () => {
    const store = new Map();
    const u = new URL('https://difai.in/?gclid=Cj0secret&ref=adv-ravi');
    captureFirstVisit({ location: { hostname: u.hostname, pathname: u.pathname, search: u.search }, document: { referrer: '' },
      localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
    const saved = store.get('difai-came-from');
    expect(JSON.parse(saved)).toMatchObject({ gclid: true, refCode: 'adv-ravi' });
    expect(saved).not.toContain('Cj0secret');
  });
});
