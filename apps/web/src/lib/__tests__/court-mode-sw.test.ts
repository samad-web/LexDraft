// court-mode-app-install: the website's service worker keeps an offline copy of
// the app. Runs public/sw.js against a small fake of the service-worker world.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://difai.test';
const code = readFileSync(path.resolve(__dirname, '../../../public/sw.js'), 'utf8');

type Handler = (e: unknown) => void;
type Route = Response | Error | (() => Promise<Response>);

function harness(routes: Record<string, Route>) {
  const handlers: Record<string, Handler> = {};
  const store = new Map<string, Map<string, Response>>();
  const key = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href;
  const openCache = async (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name)!;
    return {
      match: async (r: string | { url: string }) => m.get(key(r))?.clone(),
      put: async (r: string | { url: string }, res: Response) => { m.set(key(r), res.clone()); },
      delete: async (r: string | { url: string }) => m.delete(key(r)),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  };
  const caches = {
    open: openCache,
    match: async (r: string | { url: string }, o?: { cacheName?: string }) => (await openCache(o?.cacheName ?? 'difai-app')).match(r),
  };
  const fetched: string[] = [];
  const fetchMock = vi.fn(async (r: string | { url: string }) => {
    const p = new URL(key(r)).pathname;
    fetched.push(p);
    const route = routes[p];
    if (!route) return new Response('nope', { status: 404 });
    if (route instanceof Error) throw route;
    if (typeof route === 'function') return route();
    return route.clone();
  });
  const shown: unknown[] = [];
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, h: Handler) => { handlers[type] = h; },
    skipWaiting: () => undefined,
    clients: { claim: async () => undefined, matchAll: async () => [], openWindow: async () => undefined },
    registration: { showNotification: async (t: string, o: unknown) => { shown.push([t, o]); } },
  };
  new Function('self', 'caches', 'fetch', code)(self, caches, fetchMock);

  async function dispatch(type: string, init: Record<string, unknown> = {}) {
    let responded: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    const event = { ...init, respondWith: (p: Promise<Response>) => { responded = p; }, waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
    handlers[type]!(event);
    const res = responded ? await responded : undefined;
    await Promise.all(waits);
    return res;
  }
  const navigate = (p: string) => dispatch('fetch', { request: { method: 'GET', url: ORIGIN + p, mode: 'navigate' } });
  const get = (p: string) => dispatch('fetch', { request: { method: 'GET', url: ORIGIN + p, mode: 'cors' } });
  const cached = (p: string) => store.get('difai-app')?.get(ORIGIN + p);
  return { dispatch, navigate, get, cached, fetched, shown, store };
}

const manifest = (version: string, files: string[]) =>
  new Response(JSON.stringify({ version, builtAt: '2026-12-02T00:00:00Z', files }), { headers: { 'Content-Type': 'application/json' } });
const page = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html' } });

describe('court-mode-app-install: website offline copy (sw.js)', () => {
  beforeEach(() => { vi.useRealTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('install saves every file listed in app-version.json', async () => {
    const h = harness({
      '/app-version.json': manifest('aaa111', ['index.html', 'assets/a.js', 'assets/b.css']),
      '/index.html': page('APP v1'), '/assets/a.js': new Response('A'), '/assets/b.css': new Response('B'),
    });
    await h.dispatch('install');
    expect(await h.cached('/assets/a.js')?.text()).toBe('A');
    expect(await h.cached('/index.html')?.text()).toBe('APP v1');
    expect(h.cached('/app-version.json')).toBeDefined();
  });

  it('opens the saved app when there is no signal (/app page, network fails)', async () => {
    const routes: Record<string, Route> = {
      '/app-version.json': manifest('aaa111', ['index.html']), '/index.html': page('APP v1'),
    };
    const h = harness(routes);
    await h.dispatch('install');
    routes['/app/court'] = new TypeError('Failed to fetch');
    const res = await h.navigate('/app/court');
    expect(await res!.text()).toBe('APP v1');
  });

  it('the sign-in page opens from the saved app too, so it can say what works offline', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html']), '/index.html': page('APP v1') };
    const h = harness(routes);
    await h.dispatch('install');
    routes['/auth'] = new TypeError('Failed to fetch');
    expect(await (await h.navigate('/auth'))!.text()).toBe('APP v1');
    expect(await h.navigate('/authors')).toBeUndefined();
  });

  it('lag: no answer in 5 s opens the saved app instead of spinning', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html']), '/index.html': page('APP v1') };
    const h = harness(routes);
    await h.dispatch('install');
    vi.useFakeTimers();
    routes['/app/dashboard'] = () => new Promise<Response>(() => undefined); // never answers
    const pending = h.navigate('/app/dashboard');
    await vi.advanceTimersByTimeAsync(5000);
    expect(await (await pending)!.text()).toBe('APP v1');
  });

  it('server error (5xx) falls back to the saved app', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html']), '/index.html': page('APP v1') };
    const h = harness(routes);
    await h.dispatch('install');
    routes['/app/dashboard'] = page('Bad gateway', 502);
    expect(await (await h.navigate('/app/dashboard'))!.text()).toBe('APP v1');
  });

  it('online page loads always come from the network (new deploys show up)', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html']), '/index.html': page('APP v1') };
    const h = harness(routes);
    await h.dispatch('install');
    routes['/app/dashboard'] = page('APP v2 live');
    expect(await (await h.navigate('/app/dashboard'))!.text()).toBe('APP v2 live');
  });

  it('a new version replaces the saved files and keeps the previous version one more round', async () => {
    const routes: Record<string, Route> = {
      '/app-version.json': manifest('v1v1v1', ['index.html', 'assets/old.js']), '/index.html': page('v1'), '/assets/old.js': new Response('old'),
    };
    const h = harness(routes);
    await h.dispatch('install');
    Object.assign(routes, { '/app-version.json': manifest('v2v2v2', ['index.html', 'assets/new.js']), '/index.html': page('v2'), '/assets/new.js': new Response('new'), '/app/x': page('live') });
    await h.navigate('/app/x');
    expect(await h.cached('/index.html')?.text()).toBe('v2');
    expect(h.cached('/assets/new.js')).toBeDefined();
    expect(h.cached('/assets/old.js')).toBeDefined(); // previous version kept for one more update
    Object.assign(routes, { '/app-version.json': manifest('v3v3v3', ['index.html', 'assets/newer.js']), '/index.html': page('v3'), '/assets/newer.js': new Response('newer') });
    await h.navigate('/app/x');
    expect(h.cached('/assets/old.js')).toBeUndefined();
    expect(h.cached('/assets/new.js')).toBeDefined();
  });

  it('downloads at most 4 files at a time, so the open page keeps the connection', async () => {
    let active = 0;
    let peak = 0;
    const slow = (body: string) => async () => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return new Response(body);
    };
    const files = Array.from({ length: 12 }, (_, i) => `assets/f${i}.js`);
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html', ...files]), '/index.html': page('v1') };
    for (const f of files) routes['/' + f] = slow(f);
    const h = harness(routes);
    await h.dispatch('install');
    expect(peak).toBe(4);
    for (const f of files) expect(await h.cached('/' + f)?.text()).toBe(f);
  });

  it('a failed file download keeps the old version marker so it retries', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('v1v1v1', ['index.html', 'assets/a.js']), '/index.html': page('v1') };
    const h = harness(routes); // assets/a.js missing → 404
    await h.dispatch('install');
    expect(h.cached('/app-version.json')).toBeUndefined();
  });

  it('assets are served from the saved copy first', async () => {
    const routes: Record<string, Route> = { '/app-version.json': manifest('aaa111', ['index.html', 'assets/a.js']), '/index.html': page('v1'), '/assets/a.js': new Response('A') };
    const h = harness(routes);
    await h.dispatch('install');
    routes['/assets/a.js'] = new TypeError('offline');
    expect(await (await h.get('/assets/a.js'))!.text()).toBe('A');
  });

  it('leaves the landing clips alone and never saves a part of a file', async () => {
    const h = harness({ '/assets/x.bin': new Response('part', { status: 206 }) });
    expect(await h.get('/media/hero-clock-phone-light-A1.mp4')).toBeUndefined();
    expect((await h.get('/assets/x.bin'))!.status).toBe(206);
    expect(await h.cached('/assets/x.bin')).toBeUndefined();
  });

  it('never touches /api, the landing page or SEO pages', async () => {
    const h = harness({});
    expect(await h.get('/api/cases')).toBeUndefined();
    expect(await h.navigate('/')).toBeUndefined();
    expect(await h.navigate('/legal-formats')).toBeUndefined();
    expect(await h.dispatch('fetch', { request: { method: 'POST', url: ORIGIN + '/app/x', mode: 'navigate' } })).toBeUndefined();
  });

  it('push notifications still show', async () => {
    const h = harness({});
    await h.dispatch('push', { data: { json: () => ({ title: 'Hearing tomorrow', body: '3 cases', url: '/app/causelist' }) } });
    expect(h.shown[0]).toEqual(['Hearing tomorrow', expect.objectContaining({ body: '3 cases', data: { url: '/app/causelist' } })]);
  });
});
