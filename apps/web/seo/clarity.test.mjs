import { describe, expect, it } from 'vitest';
import { CLARITY_PROJECT_ID, GTM_ID, claritySnippet, startClarity } from './clarity.mjs';
import { renderPage } from './render.mjs';
import { PAGES } from './pages.mjs';

// Microsoft Clarity records public pages on difai.in only (seo/clarity.mjs).

function fakeWindow(href) {
  const u = new URL(href);
  const added = [];
  const w = {
    location: { hostname: u.hostname, pathname: u.pathname },
    document: {
      createElement: (tag) => ({ tag }),
      getElementsByTagName: () => [{ parentNode: { insertBefore: (el) => added.push(el) } }],
    },
  };
  return { w, added };
}

const loaded = ({ added }) => added.some((el) => el.src === `https://www.clarity.ms/tag/${CLARITY_PROJECT_ID}`);

describe('Clarity snippet', () => {
  it('loads on the public screens of difai.in', () => {
    for (const path of ['/', '/auth', '/auth/login', '/signup', '/privacy', '/terms', '/refund-policy', '/contact', '/legal/privacy']) {
      for (const host of ['difai.in', 'www.difai.in']) {
        const f = fakeWindow(`https://${host}${path}`);
        startClarity(f.w, CLARITY_PROJECT_ID, true);
        expect(loaded(f), `${host}${path}`).toBe(true);
        expect(f.w.difaiClarityOff).toBeUndefined();
      }
    }
  });

  it('never loads on a private screen of the app', () => {
    for (const path of ['/app/dashboard', '/app/cases/1', '/app/draft', '/admin', '/admin/nurture', '/onboarding',
      '/invite/abc', '/sign/abc', '/co-counsel/accept/abc', '/s', '/survey', '/delete-account', '/authx', '/legalese']) {
      const f = fakeWindow(`https://difai.in${path}`);
      startClarity(f.w, CLARITY_PROJECT_ID, true);
      expect(loaded(f), path).toBe(false);
      expect(f.w.difaiClarityOff, path).toBe(true);
    }
  });

  it('never loads off difai.in: the Android app, local dev, the old host', () => {
    for (const href of ['https://localhost/', 'http://localhost:5173/', 'https://difai.sirahdigital.in/']) {
      const f = fakeWindow(href);
      startClarity(f.w, CLARITY_PROJECT_ID, true);
      startClarity(f.w, CLARITY_PROJECT_ID, false);
      expect(loaded(f), href).toBe(false);
    }
  });

  it('stops for good when the page moves to a private screen', () => {
    const f = fakeWindow('https://difai.in/');
    startClarity(f.w, CLARITY_PROJECT_ID, true);
    f.w.difaiClarityRoute('/auth');
    expect(f.w.clarity.q).toBeUndefined();
    f.w.difaiClarityRoute('/app/dashboard');
    expect(f.w.clarity.q.map((a) => [...a])).toEqual([['stop']]);
    f.w.difaiClarityRoute('/');
    f.w.difaiClarityRoute('/admin');
    expect(f.w.clarity.q).toHaveLength(1);
    expect(f.w.difaiClarityOff).toBe(true);
  });

  it('prerendered pages are all public', () => {
    const f = fakeWindow('https://difai.in/pricing');
    startClarity(f.w, CLARITY_PROJECT_ID, false);
    expect(loaded(f)).toBe(true);
  });

  it('the inline snippet is the same code and runs on its own', () => {
    const pub = fakeWindow('https://difai.in/');
    new Function('window', claritySnippet(true))(pub.w);
    expect(loaded(pub)).toBe(true);
    const priv = fakeWindow('https://difai.in/app/cases');
    new Function('window', claritySnippet(true))(priv.w);
    expect(loaded(priv)).toBe(false);
    const page = fakeWindow('https://difai.in/features');
    new Function('window', claritySnippet(false))(page.w);
    expect(loaded(page)).toBe(true);
  });
});

const gtmLoaded = ({ added }) => added.some((el) => el.src === `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`);

describe('Google Tag Manager rides on the Clarity gate', () => {
  it('loads with the start event on public screens and prerendered pages', () => {
    for (const [href, spa] of [['https://difai.in/', true], ['https://www.difai.in/signup', true], ['https://difai.in/pricing', false]]) {
      const f = fakeWindow(href);
      new Function('window', claritySnippet(spa))(f.w);
      expect(gtmLoaded(f), href).toBe(true);
      expect(f.w.dataLayer.some((e) => e.event === 'gtm.js'), href).toBe(true);
      expect(f.w.dataLayer.some((e) => e[0] === 'js'), href).toBe(true);
    }
  });

  it('never loads on private screens or off difai.in', () => {
    const off = ['https://localhost/', 'http://localhost:5173/', 'https://difai.sirahdigital.in/'];
    for (const href of ['https://difai.in/app/dashboard', 'https://difai.in/onboarding', 'https://difai.in/admin', ...off]) {
      const f = fakeWindow(href);
      new Function('window', claritySnippet(true))(f.w);
      if (off.includes(href)) new Function('window', claritySnippet(false))(f.w);
      expect(gtmLoaded(f), href).toBe(false);
      expect(f.w.dataLayer, href).toBeUndefined();
    }
  });

  it('denies Google consent once, on the move to a private screen', () => {
    const f = fakeWindow('https://difai.in/');
    new Function('window', claritySnippet(true))(f.w);
    const consent = () => f.w.dataLayer.filter((e) => e[0] === 'consent').map((e) => [...e]);
    f.w.difaiClarityRoute('/signup');
    expect(consent()).toEqual([]);
    f.w.difaiClarityRoute('/app/dashboard');
    f.w.difaiClarityRoute('/admin');
    expect(consent()).toEqual([['consent', 'update', {
      ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    }]]);
  });
});

describe('SEO pages carry the Clarity snippet', () => {
  it('every published page has it once', () => {
    const published = PAGES.filter((x) => !x.draft);
    for (const p of published) {
      const html = renderPage(p, published);
      expect(html.split(claritySnippet(false)).length - 1).toBe(1);
    }
  });
});
