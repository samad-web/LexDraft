// court-mode-prepare triggers: any online open (at most every 2 h), brief taps
// (they open the app), the signal coming back when today isn't saved yet, and
// the "Get ready for court" button. The advocate never has to remember.
import { create } from 'zustand';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { isOffline, useNet } from '@/lib/connectivity';
import { getStore, localDay } from './store';
import { prepare, STATUS_KEY, type PrepStatus, type PrepareApi } from './prepare';
import { saveAllFormats } from './formats';

export const AUTO_EVERY_MS = 2 * 60 * 60_000;

interface PrepStore { running: boolean; last: PrepStatus | null }
export const usePrep = create<PrepStore>(() => ({ running: false, last: null }));

/** Run now unless one ran recently (auto) — the button always runs. */
export function isDue(last: PrepStatus | null, now: number, today: string): boolean {
  if (!last) return true;
  if (last.day !== today) return true;
  return now - Date.parse(last.at) >= AUTO_EVERY_MS;
}

export const prepApi: PrepareApi = {
  get: (p, params) => api.get(p, params as never),
  getBlob: (p) => api.getBlob(p),
  postBlob: (p, b) => api.postBlob(p, b),
  fetchBytes: async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`download ${r.status}`);
    return r.blob();
  },
};

const onWifi = () => (navigator as Navigator & { connection?: { type?: string } }).connection?.type !== 'cellular';

export async function runPrepare(force = false): Promise<PrepStatus | null> {
  const { token, user } = useAuthStore.getState();
  if (!token || !user?.id) return null;
  const store = await getStore();
  if (!store) return null;
  // Always read when cases were last saved, offline too ("Ready for court · 8:40 AM").
  const last = (await store.get<PrepStatus>(STATUS_KEY))?.value ?? null;
  usePrep.setState({ last });
  if (isOffline() || usePrep.getState().running) return last;
  if (!force && !isDue(last, Date.now(), localDay())) return last;

  const run = async () => {
    usePrep.setState({ running: true });
    try {
      const status = await prepare({ store, api: prepApi, userId: user.id, onWifi: onWifi(), stillOnline: () => !isOffline() });
      usePrep.setState({ last: status });
      // Formats open offline too: keep every one (only missing ones are fetched).
      await saveAllFormats(store, prepApi, () => !isOffline()).catch(() => undefined); // 403 for roles without drafting
      return status;
    } catch {
      return null; // signal dropped mid-way or the server is down: next trigger resumes
    } finally {
      usePrep.setState({ running: false });
    }
  };
  // One run across tabs.
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks ? locks.request('difai-court-prepare', { ifAvailable: true }, (lock) => (lock ? run() : null)) : run();
}

let started = false;
export function initAutoPrepare(): void {
  if (started) return;
  started = true;
  setTimeout(() => { void runPrepare(); }, 3_000); // after the first screen has its data
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void runPrepare(); });
  useNet.subscribe((s, prev) => { if (prev.status === 'offline' && s.status === 'online') void runPrepare(); });
  useAuthStore.subscribe((s, prev) => { if (s.token && !prev.token) void runPrepare(); });
}
