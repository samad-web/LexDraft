/* DifAi service worker: phone/computer notifications (web-push.md) and the
   offline copy of the app (court-mode-app-install.md).

   Offline copy: the files listed in /app-version.json are kept in one cache.
   - /app/* and /auth page loads: the network first (5 s), else the saved
     index.html, so the app opens in court with no signal, and the sign-in page
     says what works offline instead of a browser error (court-offline
     2026-12-29). Online users always get the live build.
   - /assets/*: saved copy first (file names are hashed, so they never change).
   - Everything else (landing, SEO pages, /api) is never touched. */
const CACHE = 'difai-app';
const META = '/app-version.json';
const NAV_TIMEOUT_MS = 5000;
const APP_PAGE = /^\/(app|auth)(\/|$)/;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(precache().catch(() => undefined));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const toPath = (f) => '/' + String(f).replace(/^\/+/, '');

/* A few downloads at a time: ~190 files at once took the whole connection
   from the page the person had just opened (slow server, 2026-12-17). */
const PRECACHE_PARALLEL = 4;

/** Promise.allSettled over items, running at most `limit` of fn at once. */
async function allSettledPooled(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try { results[i] = { status: 'fulfilled', value: await fn(items[i]) }; }
      catch (reason) { results[i] = { status: 'rejected', reason }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Save the current version's files. Keeps the previous version's files for one
 *  more update, so a page opened before a deploy can still load its screens. */
async function precache() {
  const res = await fetch(META, { cache: 'no-store' });
  if (!res.ok) return;
  const next = await res.json();
  if (!next || typeof next.version !== 'string' || !Array.isArray(next.files)) return;
  const cache = await caches.open(CACHE);
  const savedRes = await cache.match(META);
  const saved = savedRes ? await savedRes.json() : null;
  if (saved && saved.version === next.version) return;

  const urls = next.files.map(toPath);
  const results = await allSettledPooled(urls, PRECACHE_PARALLEL, async (u) => {
    if (u !== '/index.html' && (await cache.match(u))) return;
    const r = await fetch(u, { cache: 'no-store' });
    if (!r.ok) throw new Error(`${u}: ${r.status}`);
    await cache.put(u, r);
  });
  if (results.some((r) => r.status === 'rejected')) return; // try again on the next page load

  const prevFiles = saved ? saved.files : [];
  await cache.put(META, new Response(JSON.stringify({ version: next.version, files: next.files, prevFiles }), {
    headers: { 'Content-Type': 'application/json' },
  }));
  const keep = new Set([META, ...urls, ...prevFiles.map(toPath)].map((u) => new URL(u, self.location.origin).href));
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function appPage(event) {
  const network = fetch(event.request);
  network.catch(() => undefined); // a late failure after the timeout is expected, not an error
  try {
    const res = await Promise.race([network, timeout(NAV_TIMEOUT_MS)]);
    if (res.ok) {
      event.waitUntil(precache().catch(() => undefined));
      return res;
    }
    const saved = await caches.match('/index.html', { cacheName: CACHE });
    return saved || res; // server error: the saved app beats an error page
  } catch (_) {
    const saved = await caches.match('/index.html', { cacheName: CACHE });
    return saved || network; // nothing saved yet: let the browser show its own error
  }
}

async function savedFirst(request) {
  const saved = await caches.match(request, { cacheName: CACHE });
  if (saved) return saved;
  const res = await fetch(request);
  if (res.status === 200) { // a part of a file (206) cannot be saved
    const cache = await caches.open(CACHE);
    await cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && APP_PAGE.test(url.pathname)) event.respondWith(appPage(event));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(savedFirst(req));
});

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { title: 'DifAi', body: event.data ? event.data.text() : '' }; }
  // /app/* pages, and the sales dashboard (/sales, sales-team.md).
  const url = typeof data.url === 'string' && !data.url.includes('//') && /^\/(app\/|sales(\/|\?|$))/.test(data.url) ? data.url : '/app/dashboard';
  event.waitUntil(self.registration.showNotification(data.title || 'DifAi', {
    body: data.body || '',
    icon: '/apple-touch-icon.png',
    badge: '/favicon-32.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/app/dashboard';
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus();
        if ('navigate' in c) return c.navigate(url);
        return undefined;
      }
    }
    return self.clients.openWindow(url);
  })());
});
