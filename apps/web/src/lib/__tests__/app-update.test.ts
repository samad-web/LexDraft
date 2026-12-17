// court-mode-app-install: the Android app updates its own copy of DifAi.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: true,
  store: new Map<string, string>(),
  files: new Map<string, string>(),
  remote: new Map<string, string>(),
  downloads: [] as string[],
  failOn: '' as string,
  basePath: '' as string,
  persisted: false,
  running: '' as string,
  dirs: new Set<string>(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native },
  WebView: {
    setServerBasePath: vi.fn(async ({ path }: { path: string }) => { h.basePath = path; }),
    persistServerBasePath: vi.fn(async () => { h.persisted = true; }),
  },
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async () => ({ remove: () => undefined })) } }));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    mkdir: vi.fn(async ({ path, directory }: { path: string; directory: string }) => { h.dirs.add(`${directory}:${path}`); }),
    downloadFile: vi.fn(async ({ url, path, directory }: { url: string; path: string; directory: string }) => {
      const u = new URL(url);
      // Like the phone (found on a device): no folder, no download.
      const parent = path.split('/').slice(0, -1).join('/');
      if (directory === 'DATA' && parent && !h.dirs.has(`${directory}:${parent}`)) throw new Error(`open failed: ENOENT ${path}`);
      if (h.failOn && u.pathname.endsWith(h.failOn)) throw new Error('network');
      const body = h.remote.get(u.pathname);
      if (body === undefined) throw new Error('404');
      h.downloads.push(`${directory}:${path}`);
      h.files.set(`${directory}:${path}`, body);
    }),
    readFile: vi.fn(async ({ path, directory }: { path: string; directory: string }) => ({ data: h.files.get(`${directory}:${path}`) })),
    rmdir: vi.fn(async ({ path, directory }: { path: string; directory: string }) => {
      for (const k of [...h.files.keys()]) if (k.startsWith(`${directory}:${path}/`)) h.files.delete(k);
    }),
    readdir: vi.fn(async ({ path, directory }: { path: string; directory: string }) => {
      const names = new Set<string>();
      for (const k of h.files.keys()) if (k.startsWith(`${directory}:${path}/`)) names.add(k.slice(`${directory}:${path}/`.length).split('/')[0]!);
      return { files: [...names].map((name) => ({ name })) };
    }),
    getUri: vi.fn(async ({ path }: { path: string }) => ({ uri: `file:///data/user/0/app/files/${path}` })),
  },
}));

vi.stubGlobal('localStorage', {
  getItem: (k: string) => h.store.get(k) ?? null,
  setItem: (k: string, v: string) => { h.store.set(k, v); },
  removeItem: (k: string) => { h.store.delete(k); },
});
vi.stubGlobal('fetch', vi.fn(async () => new Response(h.running)));
vi.stubGlobal('window', { addEventListener: () => undefined });
vi.stubGlobal('location', { hostname: 'localhost' });

const m = (version: string, builtAt: string, files = ['index.html', 'assets/a.js', 'favicon.svg']) => ({ version, builtAt, files });
const running = m('aaaaaa', '2026-12-01T00:00:00Z');
const newer = m('bbbbbb', '2026-12-02T00:00:00Z');
const older = m('cccccc', '2026-11-30T00:00:00Z');

async function load() {
  vi.resetModules();
  return import('../app-update');
}

beforeEach(() => {
  h.native = true; h.dirs.clear(); h.store.clear(); h.files.clear(); h.remote.clear(); h.downloads = []; h.failOn = ''; h.basePath = ''; h.persisted = false;
  h.running = JSON.stringify(running);
});

function serve(manifest: ReturnType<typeof m>) {
  h.remote.set('/app-version.json', JSON.stringify(manifest));
  for (const f of manifest.files) h.remote.set(`/${f}`, `<${f}>`);
}

describe('court-mode-app-install: Android self-update', () => {
  it('manifest check refuses paths that leave the app folder', async () => {
    const { isManifest } = await load();
    expect(isManifest(newer)).toBe(true);
    expect(isManifest({ ...newer, files: ['../../evil.js'] })).toBe(false);
    expect(isManifest({ ...newer, files: ['/abs.js'] })).toBe(false);
    expect(isManifest({ ...newer, version: 'x y' })).toBe(false);
    expect(isManifest({ ...newer, files: [] })).toBe(false);
  });

  it('only moves forward: never the same, an older, or a version that failed to boot', async () => {
    const { shouldDownload } = await load();
    expect(shouldDownload(running, newer, {})).toBe(true);
    expect(shouldDownload(running, running, {})).toBe(false);
    expect(shouldDownload(running, older, {})).toBe(false);
    expect(shouldDownload(running, newer, { tried: ['bbbbbb'] })).toBe(false);
    expect(shouldDownload(running, newer, { ready: 'bbbbbb' })).toBe(false);
  });

  it('downloads every file of a newer version, index.html last, then marks it ready', async () => {
    serve(newer);
    const { checkForUpdate } = await load();
    await checkForUpdate();
    const data = h.downloads.filter((d) => d.startsWith('DATA:'));
    expect(data).toContain('DATA:web/bbbbbb/assets/a.js');
    expect(data).toContain('DATA:web/bbbbbb/favicon.svg');
    expect(data.at(-1)).toBe('DATA:web/bbbbbb/index.html');
    expect(data.at(-2)).toBe('DATA:web/bbbbbb/app-version.json');
    expect(JSON.parse(h.store.get('difai-app-update')!)).toMatchObject({ ready: 'bbbbbb', readyBuiltAt: newer.builtAt });
  });

  it('an interrupted download leaves nothing behind and nothing marked ready', async () => {
    serve(newer);
    h.failOn = 'favicon.svg';
    const { checkForUpdate } = await load();
    await checkForUpdate();
    expect([...h.files.keys()].some((k) => k.startsWith('DATA:web/bbbbbb/'))).toBe(false);
    expect(h.store.get('difai-app-update')).toBeUndefined();
  });

  it('no signal: the check fails quietly', async () => {
    const { checkForUpdate } = await load();
    await expect(checkForUpdate()).resolves.toBeUndefined();
  });

  it('switches to a ready version once on the next start', async () => {
    h.store.set('difai-app-update', JSON.stringify({ ready: 'bbbbbb', readyBuiltAt: newer.builtAt }));
    const { applyReadyUpdate } = await load();
    await applyReadyUpdate();
    expect(h.basePath).toBe('/data/user/0/app/files/web/bbbbbb');
    h.basePath = '';
    await applyReadyUpdate(); // the version crashed before reporting OK → never tried again
    expect(h.basePath).toBe('');
  });

  it('never switches back to an older download after a newer Play install', async () => {
    h.store.set('difai-app-update', JSON.stringify({ ready: 'cccccc', readyBuiltAt: older.builtAt }));
    const { applyReadyUpdate } = await load();
    await applyReadyUpdate();
    expect(h.basePath).toBe('');
  });

  it('keeps a new version only after it has run cleanly, then deletes older folders', async () => {
    h.running = JSON.stringify(newer);
    h.store.set('difai-app-update', JSON.stringify({ ready: 'bbbbbb', readyBuiltAt: newer.builtAt, tried: ['bbbbbb'] }));
    h.files.set('DATA:web/old999/index.html', 'x');
    h.files.set('DATA:web/bbbbbb/index.html', 'y');
    const { markBootOk } = await load();
    await markBootOk();
    expect(h.persisted).toBe(true);
    expect(h.files.has('DATA:web/old999/index.html')).toBe(false);
    expect(h.files.has('DATA:web/bbbbbb/index.html')).toBe(true);
  });

  it('a version that crashed is not kept', async () => {
    h.running = JSON.stringify(newer);
    h.store.set('difai-app-update', JSON.stringify({ ready: 'bbbbbb', readyBuiltAt: newer.builtAt }));
    const { markBootOk, reportBootError } = await load();
    reportBootError();
    await markBootOk();
    expect(h.persisted).toBe(false);
  });

  it('an older Play version that loads the live site never downloads a copy', async () => {
    vi.stubGlobal('location', { hostname: 'difai.in' });
    serve(newer);
    const { checkForUpdate } = await load();
    await checkForUpdate();
    expect(h.downloads).toEqual([]);
    vi.stubGlobal('location', { hostname: 'localhost' });
  });

  it('does nothing on the website', async () => {
    h.native = false;
    serve(newer);
    const { checkForUpdate, applyReadyUpdate } = await load();
    await checkForUpdate();
    await applyReadyUpdate();
    expect(h.downloads).toEqual([]);
  });

  it('coming back after 30+ minutes applies a ready update, unless something typed is on screen', async () => {
    const { shouldApplyOnResume, hasTypedText, RESUME_APPLY_AFTER_MS } = await load();
    expect(shouldApplyOnResume(RESUME_APPLY_AFTER_MS, false)).toBe(true);
    expect(shouldApplyOnResume(RESUME_APPLY_AFTER_MS - 1, false)).toBe(false);
    expect(shouldApplyOnResume(RESUME_APPLY_AFTER_MS * 2, true)).toBe(false);
    const doc = (fields: Array<{ value?: string; textContent?: string }>) => ({ querySelectorAll: () => fields }) as unknown as Document;
    expect(hasTypedText(doc([{ value: '' }, { value: '  ' }]))).toBe(false);
    expect(hasTypedText(doc([{ value: 'Adjourned to 15 Jan' }]))).toBe(true);
    expect(hasTypedText(doc([{ textContent: 'draft paragraph' }]))).toBe(true);
  });

  it('folders are made parents first before downloading (the phone does not create them)', async () => {
    const { foldersFor } = await load();
    expect(foldersFor('web/v1', ['index.html', 'assets/a.js', 'brand/x/y.png'])).toEqual(['web/v1', 'web/v1/assets', 'web/v1/brand', 'web/v1/brand/x']);
  });
});
