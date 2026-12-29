import { describe, expect, it } from 'vitest';
import { BEACON_MAX_BYTES, cleanPath, cleanRefHost, deviceClass, isBot, parseBeacon, sessionStartOf } from '../track-beacon';

// build-docs/features/admin-analytics.md

const VID = 'v_abcdefgh1234';
const SID = 's_abcdefgh5678';
const base = { vid: VID, sid: SID, type: 'page_view', path: '/bail-application-format', platform: 'web' };
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

describe('parseBeacon', () => {
  it('reads a sendBeacon text/plain body and a parsed JSON body', () => {
    expect(parseBeacon(JSON.stringify(base))).toMatchObject(base);
    expect(parseBeacon(base)).toMatchObject(base);
    expect(parseBeacon(Buffer.from(JSON.stringify(base)))).toMatchObject(base);
  });

  it('drops junk without throwing', () => {
    for (const raw of [undefined, null, '', 'not json', '[]', 42, { ...base, vid: 'short' }, { ...base, sid: 'has spaces in it' },
      { ...base, type: 'click' }, { ...base, platform: 'windows' }, { ...base, w: -1 }, { ...base, fbclid: 'IwAR123' }]) {
      expect(parseBeacon(raw)).toBeNull();
    }
  });

  it('is strict: unknown keys refuse the beacon', () => {
    expect(parseBeacon({ ...base, email: 'a@b.c' })).toBeNull();
  });

  it('refuses a body over the size cap', () => {
    expect(parseBeacon(JSON.stringify({ ...base, path: `/${'a'.repeat(BEACON_MAX_BYTES)}` }))).toBeNull();
  });

  it('cuts over-long text instead of refusing, and strips control characters', () => {
    const b = parseBeacon({ ...base, utm_campaign: `  dec\u0000${'x'.repeat(300)}`, refCode: 'adv-ravi' })!;
    expect(b.utm_campaign).toBe(`dec${'x'.repeat(97)}`);
    expect(b.refCode).toBe('adv-ravi');
  });
});

describe('isBot', () => {
  it('drops crawlers, link previews, scripts and empty user agents', () => {
    for (const ua of [undefined, '', 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'facebookexternalhit/1.1',
      'WhatsApp/2.23 preview', 'curl/8.4.0', 'python-requests/2.31', 'Mozilla/5.0 HeadlessChrome/120.0', 'Chrome-Lighthouse',
      'Mozilla/5.0 (compatible; bingbot/2.0)', 'axios/1.6.0']) {
      expect(isBot(ua)).toBe(true);
    }
  });
  it('keeps real browsers and app web views', () => {
    expect(isBot(CHROME)).toBe(false);
    expect(isBot(IPHONE)).toBe(false);
    expect(isBot('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe(false);
  });
});

describe('deviceClass', () => {
  it('uses the screen width, with the phone user agent winning', () => {
    expect(deviceClass(390, CHROME, 'web')).toBe('mobile');
    expect(deviceClass(820, CHROME, 'web')).toBe('tablet');
    expect(deviceClass(1440, CHROME, 'web')).toBe('desktop');
    expect(deviceClass(900, IPHONE, 'web')).toBe('mobile');
    expect(deviceClass(1366, CHROME, 'android')).toBe('tablet');
  });
  it('guesses from the user agent when the width is missing', () => {
    expect(deviceClass(undefined, IPHONE, 'web')).toBe('mobile');
    expect(deviceClass(undefined, 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', 'web')).toBe('tablet');
    expect(deviceClass(undefined, CHROME, 'web')).toBe('desktop');
  });
});

describe('cleanPath', () => {
  it('keeps the path only and hides ids and secret tokens', () => {
    expect(cleanPath('/bail-application-format?utm_source=x#top')).toBe('/bail-application-format');
    expect(cleanPath('/app/cases/5d4bef59-1234-4abc-8def-0123456789ab/notes')).toBe('/app/cases/:id/notes');
    expect(cleanPath('/sign/abcdef')).toBe('/sign/:token');
    expect(cleanPath('/invite/Zx9kQ2mP7vL3nR8tYw')).toBe('/invite/:token');
    expect(cleanPath('/s/aB3dE6gH9jK2mN5pQ8')).toBe('/s/:token');
    expect(cleanPath('/app/orders/123456')).toBe('/app/orders/:id');
    expect(cleanPath('/section-480-bnss-bail/')).toBe('/section-480-bnss-bail');
    expect(cleanPath(`/${'a'.repeat(400)}`)!.length).toBe(200);
  });
  it('never keeps admin pages or foreign URLs', () => {
    expect(cleanPath('/admin')).toBeNull();
    expect(cleanPath('/admin/analytics')).toBeNull();
    expect(cleanPath('https://evil.example/')).toBeNull();
    expect(cleanPath('//evil.example/x')).toBeNull();
    expect(cleanPath(undefined)).toBeNull();
    expect(cleanPath('/administrator-guide')).toBe('/administrator-guide');
  });
});

describe('cleanRefHost', () => {
  it('keeps other sites, drops our own and junk', () => {
    expect(cleanRefHost('WWW.Google.com')).toBe('www.google.com');
    expect(cleanRefHost('difai.in')).toBeUndefined();
    expect(cleanRefHost('www.difai.in')).toBeUndefined();
    expect(cleanRefHost('localhost')).toBeUndefined();
    expect(cleanRefHost('https://x.com/a')).toBeUndefined();
  });
});

describe('sessionStartOf: channel decided on the first beacon', () => {
  const start = (extra: Record<string, unknown>, ua = CHROME) => sessionStartOf(parseBeacon({ ...base, ...extra })!, ua);

  it('classifies with the shared classifier', () => {
    expect(start({ ref: 'www.google.com' })).toMatchObject({ channel: 'organic_search', source: 'google.com', refHost: 'www.google.com' });
    expect(start({ utm_source: 'instagram', utm_medium: 'paid', utm_campaign: 'dec-awareness', fbclid: true }))
      .toMatchObject({ channel: 'paid_social', source: 'instagram', medium: 'paid', campaign: 'dec-awareness' });
    expect(start({ utm_source: 'whatsapp', utm_campaign: 'nurture-day-3' })).toMatchObject({ channel: 'whatsapp', source: 'whatsapp' });
    expect(start({ gclid: true })).toMatchObject({ channel: 'paid_search' });
    expect(start({ refCode: 'adv-ravi' })).toMatchObject({ channel: 'referral', refCode: 'adv-ravi' });
    expect(start({ ref: 'chatgpt.com' })).toMatchObject({ channel: 'ai_assistant' });
    expect(start({})).toMatchObject({ channel: 'direct', source: '(direct)' });
    expect(start({ platform: 'android', path: '/app' })).toMatchObject({ channel: 'app', source: '(android app)', platform: 'android' });
  });

  it('our own referrer counts as no referrer', () => {
    expect(start({ ref: 'difai.in' })).toMatchObject({ channel: 'direct', refHost: null });
  });

  it('records the landing page and a device class, never the user agent', () => {
    const s = start({ path: '/pricing?x=1', w: 390 });
    expect(s).toMatchObject({ landingPath: '/pricing', device: 'mobile' });
    expect(JSON.stringify(s)).not.toContain('Mozilla');
  });
});
