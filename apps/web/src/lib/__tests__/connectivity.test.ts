// court-mode-connectivity: DifAi decides by itself it is offline (no signal or
// lag) and switches back only when the signal is steady.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ native: true, plugin: true }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native, isPluginAvailable: () => h.plugin },
  registerPlugin: () => ({ open: vi.fn(async () => undefined) }),
}));

import { next, STEADY_GAP_MS, useNet, probe, type NetState } from '../connectivity';
import { bannerText } from '../../components/OfflineBanner';
import { canOpenNetworkSettings } from '../network-settings';

const online: NetState = { status: 'online', since: 0, okStreak: 0, lastOkAt: 0 };

describe('court-mode-connectivity: switching', () => {
  it('goes offline on the first failed check (no signal or no answer in 5 s)', () => {
    expect(next(online, { type: 'probe-fail' }, 1000).status).toBe('offline');
    expect(next(online, { type: 'browser-offline' }, 1000)).toMatchObject({ status: 'offline', since: 1000 });
  });

  it('one good check does not switch back (flapping signal)', () => {
    const off = next(online, { type: 'probe-fail' }, 0);
    const one = next(off, { type: 'probe-ok' }, 15_000);
    expect(one.status).toBe('offline');
  });

  it('two good checks at least 10 s apart switch back online', () => {
    const off = next(online, { type: 'probe-fail' }, 0);
    const one = next(off, { type: 'probe-ok' }, 15_000);
    expect(next(one, { type: 'probe-ok' }, 15_000 + STEADY_GAP_MS - 1).status).toBe('offline'); // too soon
    expect(next(one, { type: 'probe-ok' }, 15_000 + STEADY_GAP_MS).status).toBe('online');
  });

  it('a failure in between starts the count again', () => {
    const off = next(online, { type: 'probe-fail' }, 0);
    const one = next(off, { type: 'probe-ok' }, 15_000);
    const failed = next(one, { type: 'probe-fail' }, 20_000);
    expect(next(failed, { type: 'probe-ok' }, 30_000).status).toBe('offline');
  });
});

describe('court-mode-connectivity: the offline popup', () => {
  beforeEach(() => useNet.setState({ ...online, dialogOpen: false, dialogShownFor: 0 }));

  it('opens once when the phone goes offline, not again for the same spell', () => {
    useNet.getState().report({ type: 'probe-fail' });
    expect(useNet.getState().dialogOpen).toBe(true);
    useNet.getState().closeDialog();
    useNet.getState().report({ type: 'probe-fail' });
    expect(useNet.getState().dialogOpen).toBe(false);
  });

  it('opens again when something that needs the internet is tried offline', () => {
    useNet.getState().report({ type: 'probe-fail' });
    useNet.getState().closeDialog();
    useNet.getState().askForInternet();
    expect(useNet.getState().dialogOpen).toBe(true);
  });

  it('a save, send or AI request tried offline opens it again', async () => {
    vi.stubGlobal('window', { addEventListener: () => undefined });
    vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
    vi.stubGlobal('navigator', { onLine: true });
    const { initConnectivity } = await import('../connectivity');
    const { queryClient } = await import('../queryClient');
    initConnectivity();
    useNet.getState().report({ type: 'probe-fail' });
    useNet.getState().closeDialog();
    queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 1 });
    expect(useNet.getState().dialogOpen).toBe(true);
    vi.unstubAllGlobals();
  });

  it('never shows while online', () => {
    useNet.getState().askForInternet();
    expect(useNet.getState().dialogOpen).toBe(false);
  });

  it('"Open settings" only in the Android app version that has it', () => {
    h.native = true; h.plugin = true;
    expect(canOpenNetworkSettings()).toBe(true);
    h.plugin = false; // Play 2.4 and older (live site)
    expect(canOpenNetworkSettings()).toBe(false);
    h.native = false; h.plugin = true; // website
    expect(canOpenNetworkSettings()).toBe(false);
  });
});

describe('court-mode-connectivity: health check', () => {
  beforeEach(() => useNet.setState({ ...online, dialogOpen: false, dialogShownFor: 0 }));
  afterEach(() => vi.unstubAllGlobals());

  it('healthy answer keeps online; no answer goes offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true }))));
    await probe();
    expect(useNet.getState().status).toBe('online');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await probe();
    expect(useNet.getState().status).toBe('offline');
  });

  it('a captive portal or error page counts as offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>Login to Wi-Fi</html>')));
    await probe();
    expect(useNet.getState().status).toBe('offline');
  });

  it('the check gives up after 5 s', async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      expect(init.signal).toBeInstanceOf(AbortSignal);
      return new Response(JSON.stringify({ ok: true }));
    });
    vi.stubGlobal('fetch', f);
    await probe();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('court-mode-connectivity: offline bar', () => {
  it('says what still works offline, and "Back online" on return', () => {
    expect(bannerText('offline', false)).toMatch(/Saved cases open in Court Mode/);
    expect(bannerText('online', true)).toBe('Back online');
    expect(bannerText('online', false)).toBeNull();
  });
});
