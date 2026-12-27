// court-mode-app-install: the Android app carries its own copy of DifAi (so it
// opens with no signal) and updates itself from the live site when online.
//
// 1. checkForUpdate(): newer /app-version.json on the site → download every file
//    into Data/web/<version>/ (Library/web on iOS) → remember it as "ready".
// 2. applyReadyUpdate() on the next start: switch the WebView to that folder
//    (once; a version that never reports OK is not tried again).
// 3. markBootOk() after the new version has run cleanly: keep it for later
//    starts and delete older folders. If it never gets there, the next start
//    is back on the previous version. A new Play install starts from its own files.
import { Capacitor, WebView } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LIVE_ORIGIN } from './origin';

export interface AppManifest { version: string; builtAt: string; files: string[] }
interface UpdateState { ready?: string; readyBuiltAt?: string; tried?: string[] }

/** Android: Data (the app's private files). iOS: Library, not Data, which is
 *  the user-facing Documents folder there (2026-12-26). */
const appDir = (): Directory => (Capacitor.getPlatform?.() === 'ios' ? Directory.Library : Directory.Data);

const KEY = 'difai-app-update';
const ROOT = 'web';
const PARALLEL = 4;
export const BOOT_OK_AFTER_MS = 10_000;

export function isManifest(m: unknown): m is AppManifest {
  const x = m as AppManifest | null;
  return !!x && typeof x.version === 'string' && /^[a-f0-9]{6,64}$/.test(x.version)
    && typeof x.builtAt === 'string' && !Number.isNaN(Date.parse(x.builtAt))
    && Array.isArray(x.files) && x.files.length > 0
    && x.files.every((f) => typeof f === 'string' && !f.includes('..') && !f.startsWith('/'));
}

/** Only ever move forward in time, and never retry a version that failed to boot. */
export function shouldDownload(running: AppManifest, remote: AppManifest, state: UpdateState): boolean {
  if (remote.version === running.version) return false;
  if (Date.parse(remote.builtAt) <= Date.parse(running.builtAt)) return false;
  if (state.tried?.includes(remote.version)) return false;
  return state.ready !== remote.version;
}

export function shouldApply(running: AppManifest, state: UpdateState): boolean {
  if (!state.ready || state.ready === running.version || !state.readyBuiltAt) return false;
  if (state.tried?.includes(state.ready)) return false;
  return Date.parse(state.readyBuiltAt) > Date.parse(running.builtAt);
}

function readState(): UpdateState {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as UpdateState; } catch { return {}; }
}
function writeState(s: UpdateState): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full: update waits */ }
}

/** The version this WebView is running (its own app-version.json). */
async function runningManifest(): Promise<AppManifest | null> {
  try {
    const res = await fetch('/app-version.json', { cache: 'no-store' });
    const m: unknown = await res.json();
    return isManifest(m) ? m : null;
  } catch { return null; }
}

/** Native download: no CORS needed for the live site's static files. */
async function download(url: string, path: string, directory: Directory): Promise<void> {
  await Filesystem.downloadFile({ url, path, directory, recursive: true });
}

async function remoteManifest(): Promise<AppManifest | null> {
  const path = 'app-version-remote.json';
  await download(`${LIVE_ORIGIN}/app-version.json?t=${Date.now()}`, path, Directory.Cache);
  const { data } = await Filesystem.readFile({ path, directory: Directory.Cache, encoding: Encoding.UTF8 });
  const m: unknown = JSON.parse(String(data));
  return isManifest(m) ? m : null;
}

async function removeDir(path: string): Promise<void> {
  await Filesystem.rmdir({ path, directory: appDir(), recursive: true }).catch(() => undefined);
}

/** Every folder the files go into, parents first (web/<v>, web/<v>/assets, …). */
export function foldersFor(dir: string, files: string[]): string[] {
  const out = new Set<string>([dir]);
  for (const f of files) {
    const parts = f.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) out.add(`${dir}/${parts.slice(0, i).join('/')}`);
  }
  return [...out].sort((a, b) => a.split('/').length - b.split('/').length);
}

async function fetchVersion(m: AppManifest): Promise<void> {
  const dir = `${ROOT}/${m.version}`;
  await removeDir(dir); // a half-finished earlier attempt
  const queue = [...m.files.filter((f) => f !== 'index.html'), 'app-version.json', 'index.html'];
  try {
    // The phone's downloader does not create folders (found on a device,
    // 2026-12-02): make web/<version>/, assets/, brand/ … first.
    for (const d of foldersFor(dir, queue)) {
      await Filesystem.mkdir({ path: d, directory: appDir(), recursive: true }).catch(() => undefined); // already there
    }
    // index.html and app-version.json come last, so a folder without them is never used.
    const head = queue.slice(0, -2);
    for (let i = 0; i < head.length; i += PARALLEL) {
      await Promise.all(head.slice(i, i + PARALLEL).map((f) => download(`${LIVE_ORIGIN}/${f}`, `${dir}/${f}`, appDir())));
    }
    await download(`${LIVE_ORIGIN}/app-version.json?t=${Date.now()}`, `${dir}/app-version.json`, appDir());
    await download(`${LIVE_ORIGIN}/index.html`, `${dir}/index.html`, appDir());
  } catch (err) {
    await removeDir(dir);
    throw err;
  }
}

/** Only the new app runs from its own files (https://localhost). Older Play
 *  versions (2.2–2.4) load the live site: they must never download a copy. */
function ownsItsFiles(): boolean {
  return Capacitor.isNativePlatform() && typeof location !== 'undefined' && location.hostname === 'localhost';
}

let checking = false;

export const UPDATE_READY_EVENT = 'difai:update-ready';

/** A newer version is downloaded and would be used on the next start. */
export async function isUpdateReady(): Promise<boolean> {
  if (!ownsItsFiles()) return false;
  const running = await runningManifest();
  return !!running && shouldApply(running, readState());
}

/** Look for a newer version and download it (native app, online). Never throws. */
export async function checkForUpdate(): Promise<void> {
  if (!ownsItsFiles() || checking) return;
  checking = true;
  try {
    const running = await runningManifest();
    const remote = await remoteManifest();
    if (!running || !remote || !shouldDownload(running, remote, readState())) return;
    await fetchVersion(remote);
    writeState({ ...readState(), ready: remote.version, readyBuiltAt: remote.builtAt });
    // quick-win: tell the "Update ready" bar (UpdateReadyBanner).
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(UPDATE_READY_EVENT));
  } catch {
    // Offline, lagging or the site is down: the next start or reconnect tries again.
  } finally {
    checking = false;
  }
}

/** On start: switch to a downloaded version once (the WebView reloads into it). */
export async function applyReadyUpdate(): Promise<void> {
  if (!ownsItsFiles()) return;
  const state = readState();
  const running = await runningManifest();
  if (!running || !shouldApply(running, state)) return;
  writeState({ ...state, tried: [...(state.tried ?? []), state.ready!].slice(-10) });
  const { uri } = await Filesystem.getUri({ path: `${ROOT}/${state.ready}`, directory: appDir() });
  await WebView.setServerBasePath({ path: uri.replace(/^file:\/\//, '') });
}

let bootFailed = false;
/** ErrorBoundary reports a crash so a broken version is never kept. */
export function reportBootError(): void { bootFailed = true; }

/** The running version has worked for a while: keep it and delete older folders. */
export async function markBootOk(): Promise<void> {
  if (!ownsItsFiles() || bootFailed) return;
  const running = await runningManifest();
  const state = readState();
  if (!running || state.ready !== running.version) return;
  await WebView.persistServerBasePath();
  writeState({ tried: state.tried });
  const { files } = await Filesystem.readdir({ path: ROOT, directory: appDir() }).catch(() => ({ files: [] }));
  for (const f of files) if (f.name !== running.version) await removeDir(`${ROOT}/${f.name}`);
}

export const RESUME_APPLY_AFTER_MS = 30 * 60_000;

/** Something typed but not sent yet on screen (a note, a draft, a form)? */
export function hasTypedText(doc: Pick<Document, 'querySelectorAll'>): boolean {
  const fields = doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLElement>(
    'textarea, input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="number"], [contenteditable="true"]',
  );
  return Array.from(fields).some((el) => ('value' in el ? String(el.value).trim() : (el.textContent ?? '').trim()) !== '');
}

/** Coming back after 30+ minutes away with an update ready: use it now, unless
 *  something typed is on screen (then it waits for the next open). */
export function shouldApplyOnResume(awayMs: number, typed: boolean): boolean {
  return awayMs >= RESUME_APPLY_AFTER_MS && !typed;
}

/** Wire-up for main.tsx (native only). */
export function initAppUpdate(): void {
  if (!ownsItsFiles()) return;
  void applyReadyUpdate().catch(() => undefined);
  setTimeout(() => { void markBootOk().catch(() => undefined); }, BOOT_OK_AFTER_MS);
  void checkForUpdate();
  window.addEventListener('online', () => { void checkForUpdate(); });
  // Android keeps apps running in the background: an advocate who never closes
  // DifAi still gets updates when coming back after a long break.
  let awaySince = 0;
  void App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) { awaySince = Date.now(); return; }
    if (awaySince && shouldApplyOnResume(Date.now() - awaySince, hasTypedText(document))) {
      void applyReadyUpdate().catch(() => undefined);
    }
    void checkForUpdate();
  });
}
