import { useEffect } from 'react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountHeadless, settle } from './headless-react';

// useNativePush as mounted in App (iPhone app, build 4). react-router's
// navigate() changes identity on every page change (BrowserRouter /
// MemoryRouter), which must not restart the push set-up.
const env = vi.hoisted(() => ({ platform: 'ios', build: '4' as string | null, receive: 'granted' as string }));
const push = vi.hoisted(() => ({
  register: vi.fn(async () => undefined),
  checkPermissions: vi.fn(async () => ({ receive: env.receive })),
  requestPermissions: vi.fn(async () => ({ receive: 'granted' })),
  addListener: vi.fn(async () => ({ remove: vi.fn(async () => undefined) })),
}));
const post = vi.hoisted(() => vi.fn(async () => ({})));

vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => true } };
});
vi.mock('@capacitor/app', () => ({
  App: {
    // build null: the shell has no App plugin answer ("not implemented").
    getInfo: vi.fn(async () => { if (env.build === null) throw new Error('"App" plugin is not implemented on ios'); return { build: env.build }; }),
    addListener: vi.fn(async () => ({ remove: vi.fn(async () => undefined) })),
  },
}));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }));
vi.mock('@/lib/api', () => ({ api: { post } }));
// The in-app question before the iPhone system prompt (true = Continue).
const preAsk = vi.hoisted(() => ({ answer: true, fn: vi.fn() }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirmOrNative: () => async (o: unknown) => { preAsk.fn(o); return preAsk.answer; } }));

let go: NavigateFunction = () => undefined;

async function mount(start: string) {
  vi.resetModules();
  const { useNativePush } = await import('../useNativePush');
  function Probe() {
    const navigate = useNavigate();
    useEffect(() => { go = navigate; });
    useNativePush('user-1');
    return null;
  }
  return mountHeadless(<MemoryRouter initialEntries={[start]}><Probe /></MemoryRouter>);
}

const visit = async (path: string) => { await act(async () => { go(path); }); await settle(); };

beforeEach(() => {
  env.platform = 'ios'; env.build = '4'; env.receive = 'granted'; preAsk.answer = true;
  try { localStorage.clear(); } catch { /* no storage in this environment */ }
  vi.clearAllMocks();
  push.addListener.mockImplementation(async () => ({ remove: vi.fn(async () => undefined) }));
});
afterEach(() => { vi.useRealTimers(); });

describe('useNativePush in the app shell', () => {
  it('registers once per sign-in, not again on every page', async () => {
    const m = await mount('/app/dashboard');
    await settle();
    // Under a loaded full run the async set-up can need more than one settle.
    for (let i = 0; i < 40 && push.register.mock.calls.length === 0; i++) await settle();
    expect(push.register).toHaveBeenCalledTimes(1);
    await visit('/app/cases');
    await visit('/app/calendar');
    await visit('/app/more');
    expect(push.register).toHaveBeenCalledTimes(1);
    expect(push.addListener).toHaveBeenCalledTimes(2); // registration + tap, once
    await m.unmount();
  });

  it('iPhone: the permission question comes on the second app page', async () => {
    env.receive = 'prompt';
    const m = await mount('/app/dashboard');
    await settle();
    await visit('/app/cases');
    await act(async () => { await new Promise((r) => setTimeout(r, 1_700)); });
    await settle();
    expect(preAsk.fn).toHaveBeenCalledTimes(1);
    expect(push.requestPermissions).toHaveBeenCalledTimes(1);
    await m.unmount();
  });

  it('iPhone: "Not now" on the in-app question leaves the system prompt unused', async () => {
    env.receive = 'prompt';
    preAsk.answer = false;
    const m = await mount('/app/dashboard');
    await settle();
    await visit('/app/cases');
    await act(async () => { await new Promise((r) => setTimeout(r, 1_700)); });
    await settle();
    expect(preAsk.fn).toHaveBeenCalledTimes(1);
    expect(push.requestPermissions).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('iPhone: "Not now" is remembered for 14 days on this phone (no ask on every launch)', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } });
    try {
      env.receive = 'prompt';
      preAsk.answer = false;
      let m = await mount('/app/dashboard');
      await settle();
      await visit('/app/cases');
      await act(async () => { await new Promise((r) => setTimeout(r, 1_700)); });
      await settle();
      await m.unmount();
      expect(preAsk.fn).toHaveBeenCalledTimes(1);
      const { preAskSnoozed, PRE_ASK_SNOOZE_MS } = await import('../useNativePush');
      expect(preAskSnoozed('user-1')).toBe(true);
      expect(preAskSnoozed('user-1', Date.now() + PRE_ASK_SNOOZE_MS + 1)).toBe(false);
      // Next launch: no question.
      m = await mount('/app/dashboard');
      await settle();
      await visit('/app/cases');
      await act(async () => { await new Promise((r) => setTimeout(r, 1_700)); });
      await settle();
      expect(preAsk.fn).toHaveBeenCalledTimes(1);
      await m.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('signed out while setting up: the listeners it added are removed', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => { open = r; });
    const removes: Array<ReturnType<typeof vi.fn>> = [];
    push.addListener.mockImplementation(async () => {
      await gate; // the native bridge answers after the sign-out
      const remove = vi.fn(async () => undefined);
      removes.push(remove);
      return { remove };
    });
    const m = await mount('/app/dashboard');
    await settle();
    expect(push.addListener).toHaveBeenCalled(); // set-up is waiting on the plugin
    await m.unmount();
    open();
    await settle();
    expect(removes.length).toBeGreaterThan(0);
    for (const r of removes) expect(r).toHaveBeenCalledTimes(1);
    expect(push.register).not.toHaveBeenCalled();
  });

  it('build 3 (the 1.0 shell): never touches the push plugin', async () => {
    env.build = '3';
    env.receive = 'prompt';
    const m = await mount('/app/dashboard');
    await settle();
    await visit('/app/cases');
    await act(async () => { await new Promise((r) => setTimeout(r, 1_700)); });
    expect(push.addListener).not.toHaveBeenCalled();
    expect(push.checkPermissions).not.toHaveBeenCalled();
    expect(push.requestPermissions).not.toHaveBeenCalled();
    expect(push.register).not.toHaveBeenCalled();
    await m.unmount();
  });
});

describe('the 1.0 shell (build 3) running this web code', () => {
  it.each([['3'], [null]] as const)('build %s: no push set-up, Settings says update the app, no plugin call', async (build) => {
    env.build = build;
    env.receive = 'prompt';
    vi.resetModules();
    const { useNativePush, useNativePushStatus } = await import('../useNativePush');
    const seen: string[] = [];
    function Probe() {
      useNativePush('user-1');
      const s = useNativePushStatus();
      useEffect(() => { seen.push(s.state); }, [s.state]);
      return null;
    }
    const m = await mountHeadless(<MemoryRouter initialEntries={['/app/settings']}><Probe /></MemoryRouter>);
    await settle();
    expect(seen.at(-1)).toBe('update-app');
    expect(push.addListener).not.toHaveBeenCalled();
    expect(push.checkPermissions).not.toHaveBeenCalled();
    expect(push.requestPermissions).not.toHaveBeenCalled();
    expect(push.register).not.toHaveBeenCalled();
    await m.unmount();
  });
});

describe('sign-out: forgetNativePushToken', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('asks the server to drop this phone\'s token, once', async () => {
    const m = await import('../useNativePush');
    m.rememberNativePushToken('a'.repeat(64));
    await m.forgetNativePushToken();
    expect(post).toHaveBeenCalledWith('/notifications/push/native/remove', { token: 'a'.repeat(64) });
    post.mockClear();
    await m.forgetNativePushToken(); // nothing left to remove
    expect(post).not.toHaveBeenCalled();
  });

  it('a request that never answers (weak signal) does not hold up sign-out', async () => {
    vi.useFakeTimers();
    const m = await import('../useNativePush');
    m.rememberNativePushToken('b'.repeat(64));
    post.mockImplementationOnce(() => new Promise(() => undefined));
    let done = false;
    const p = m.forgetNativePushToken().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(m.FORGET_TOKEN_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
  });
});
