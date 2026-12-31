import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// build-docs/features/admin-analytics.md: page views to /api/t, the signed-in
// heartbeat to /api/t/active, nothing from superadmins, act-as, admin pages or
// opted-out browsers.

const env = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => env.platform !== 'web' } };
});

import type { User } from '@lexdraft/types';
import { useAuthStore } from '@/store/auth';
import { scrubPath, sendHeartbeat, trackEvent, trackPageView, trackingOff } from '../track';

const mapStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear() };
};
let beacons: { url: string; body: Record<string, unknown> }[] = [];
let fetches: { url: string; init: RequestInit }[] = [];
let nav: Record<string, unknown> = {};

beforeEach(() => {
  beacons = []; fetches = [];
  env.platform = 'web';
  nav = {
    sendBeacon: (url: string, blob: Blob) => { void blob.text().then((t) => beacons.push({ url, body: JSON.parse(t) })); return true; },
  };
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('localStorage', mapStorage());
  vi.stubGlobal('sessionStorage', mapStorage());
  vi.stubGlobal('location', { hostname: 'difai.in', search: '?utm_source=whatsapp&utm_campaign=nurture&gclid=Cj0secret' });
  vi.stubGlobal('document', { referrer: 'https://www.google.com/', visibilityState: 'visible' });
  vi.stubGlobal('window', { innerWidth: 1280 });
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => { fetches.push({ url, init }); return Promise.resolve(new Response(null, { status: 204 })); });
  useAuthStore.setState({ user: null, token: null, actAs: null });
});
afterEach(() => vi.unstubAllGlobals());
const flush = () => new Promise((r) => setTimeout(r, 10));

describe('page views', () => {
  it('first view of a session carries the source; later views do not', async () => {
    trackPageView('/');
    trackPageView('/pricing');
    await flush();
    expect(beacons).toHaveLength(2);
    expect(beacons[0]!.url).toMatch(/(^|\/\/[^/]+)\/api\/t$/);
    expect(beacons[0]!.body).toMatchObject({ type: 'page_view', path: '/', platform: 'web', w: 1280, ref: 'www.google.com',
      utm_source: 'whatsapp', utm_campaign: 'nurture', gclid: true });
    expect(JSON.stringify(beacons[0]!.body)).not.toContain('Cj0secret');
    expect(beacons[1]!.body).toEqual({ vid: beacons[0]!.body.vid, sid: beacons[0]!.body.sid, type: 'page_view', path: '/pricing', platform: 'web', w: 1280 });
    expect(localStorage.getItem('difai-vid')).toBe(beacons[0]!.body.vid);
  });

  it('the app reports its platform', async () => {
    env.platform = 'android';
    trackPageView('/app');
    await flush();
    expect(beacons[0]!.body).toMatchObject({ platform: 'android' });
  });

  it('never on admin pages, under GPC / DNT, or in a browser marked internal', async () => {
    trackPageView('/admin/analytics');
    trackPageView('/blogs');
    trackPageView('/blogs/set-password');
    nav.globalPrivacyControl = true;
    trackPageView('/');
    nav.globalPrivacyControl = false;
    nav.doNotTrack = '1';
    trackPageView('/');
    nav.doNotTrack = null;
    localStorage.setItem('difai-track-off', '1');
    expect(trackingOff()).toBe(true);
    trackPageView('/');
    await flush();
    expect(beacons).toHaveLength(0);
  });
});

describe('signed-in page views (the session is linked to the user, admin-accuracy fix round 3)', () => {
  it('carry the Bearer header (fetch, not sendBeacon), from the app and the website', async () => {
    env.platform = 'ios';
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok' });
    trackPageView('/app/cases');
    await flush();
    expect(beacons).toHaveLength(0);
    expect(fetches).toHaveLength(1);
    expect(fetches[0]!.url).toMatch(/\/api\/t$/);
    const init = fetches[0]!.init;
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect((init.headers as Record<string, string>)['content-type']).toBe('text/plain');
    expect(init.keepalive).toBeUndefined();
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ type: 'page_view', path: '/app/cases', platform: 'ios' });
    // Nothing about the person in the body: the server reads who it is from the header.
    expect(Object.keys(body).sort()).toEqual(expect.arrayContaining(['vid', 'sid', 'type', 'path', 'platform']));
    expect(JSON.stringify(body)).not.toMatch(/u1|tok|@/);
  });

  it('fall back to the anonymous beacon when the signed-in request cannot go out', async () => {
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => { fetches.push({ url, init }); return Promise.reject(new TypeError('Load failed')); });
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok' });
    trackPageView('/app');
    await flush();
    expect(fetches).toHaveLength(1);
    expect(beacons).toHaveLength(1);
    expect(beacons[0]!.body).toMatchObject({ type: 'page_view', path: '/app' });
  });

  it('signed out: the anonymous beacon, no header', async () => {
    trackPageView('/');
    await flush();
    expect(fetches).toHaveLength(0);
    expect(beacons).toHaveLength(1);
  });
});

describe('funnel events', () => {
  it('signup_started once a session; demo_opened every time', async () => {
    trackPageView('/signup');
    trackEvent('signup_started');
    trackEvent('signup_started');
    trackEvent('demo_opened');
    await flush();
    expect(beacons.map((b) => b.body.type)).toEqual(['page_view', 'signup_started', 'demo_opened']);
  });

  it('nothing from a superadmin or an act-as session', async () => {
    useAuthStore.setState({ user: { id: 'a', isSuperadmin: true } as User, token: 't' });
    trackEvent('demo_opened');
    useAuthStore.setState({ user: { id: 'u' } as User, token: 't', actAs: { adminId: 'a', adminEmail: 'a@b.c' } });
    trackEvent('demo_opened');
    await flush();
    expect(beacons).toHaveLength(0);
  });
});

describe('heartbeat', () => {
  it('signed-in customer: authenticated POST /api/t/active with the current page', () => {
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok' });
    trackPageView('/app/cases');
    sendHeartbeat();
    const hb = fetches.filter((f) => f.url.endsWith('/api/t/active'));
    expect(hb).toHaveLength(1);
    expect((hb[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(hb[0]!.init.body))).toMatchObject({ path: '/app/cases', platform: 'web' });
  });

  it('not when signed out, hidden, a superadmin, act-as, or on an admin page', () => {
    sendHeartbeat();
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok' });
    (document as { visibilityState: string }).visibilityState = 'hidden';
    sendHeartbeat();
    (document as { visibilityState: string }).visibilityState = 'visible';
    useAuthStore.setState({ user: { id: 'a', isSuperadmin: true } as User, token: 'tok' });
    sendHeartbeat();
    useAuthStore.setState({ user: { id: 's', salesRole: 'rep' } as User, token: 'tok' });
    sendHeartbeat();
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok', actAs: { adminId: 'a', adminEmail: 'a@b.c' } });
    sendHeartbeat();
    useAuthStore.setState({ user: { id: 'u1' } as User, token: 'tok', actAs: null });
    trackPageView('/admin');
    sendHeartbeat();
    expect(fetches).toHaveLength(0);
  });
});

describe('link tokens never reach page-view records', () => {
  it('replaces the token in co-counsel, invite and e-sign links', () => {
    expect(scrubPath('/co-counsel/accept/AbC-123_xyz')).toBe('/co-counsel/accept/:token');
    expect(scrubPath('/invite/tok123')).toBe('/invite/:token');
    expect(scrubPath('/sign/tok123')).toBe('/sign/:token');
  });
  it('leaves other pages alone', () => {
    for (const p of ['/', '/app/co-counsel', '/app/co-counsel/c1', '/app/cases/c1', '/signup', '/auth', '/s']) expect(scrubPath(p)).toBe(p);
  });
});
