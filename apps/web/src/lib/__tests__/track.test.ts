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
import { sendHeartbeat, trackEvent, trackPageView, trackingOff } from '../track';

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
    expect(beacons[0]!.url).toBe('/api/t');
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
    expect(fetches).toHaveLength(1);
    expect(fetches[0]!.url).toBe('/api/t/active');
    expect((fetches[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    expect(JSON.parse(String(fetches[0]!.init.body))).toMatchObject({ path: '/app/cases', platform: 'web' });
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
