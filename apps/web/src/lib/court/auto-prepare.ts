// court-mode-prepare triggers: any online open (at most every 2 h), brief taps
// (they open the app), the signal coming back when today isn't saved yet, and
// the "Get ready for court" button. The advocate never has to remember.
import { create } from 'zustand';
import { api, apiClient } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/store/auth';
import { isOffline, useNet } from '@/lib/connectivity';
import { getStore, localDay, STATUS_KEY } from './store';
import type { PrepStatus, PrepareApi } from './prepare';
import { flush, listOutbox, useOutbox } from './outbox';
import { MY_NOTES_KEEP, saveMyNotes } from '@/lib/my-notes';
import type { CaseNote } from '@lexdraft/types';
import type { CourtStore } from './store-types';

/** my-notes: keep the person's own notes on the device (newest first). */
export async function saveMyNotesCopy(store: CourtStore): Promise<void> {
  const who = useAuthStore.getState().user?.id;
  if (!who) return;
  const r = await api.get<{ items: CaseNote[] }>('/case-notes/mine', { limit: MY_NOTES_KEEP });
  // Someone else signed in while the list was coming: don't keep it as theirs.
  if (useAuthStore.getState().user?.id !== who) return;
  await saveMyNotes(store, r.items, Date.now(), who);
}

export const AUTO_EVERY_MS = 2 * 60 * 60_000;

/** Send what's waiting in the outbox (signed in, online). */
export async function sendWaiting(): Promise<number> {
  const { token, signInAgain } = useAuthStore.getState();
  if (!token || signInAgain || isOffline()) return 0; // ran-out sign-in: it waits for the next one
  const store = await getStore();
  return store ? flush(store, apiClient).catch(() => 0) : 0;
}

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
  const { token, user, signInAgain } = useAuthStore.getState();
  if (!token || !user?.id) return null;
  const store = await getStore();
  if (!store) return null;
  // Always read when cases were last saved, offline too ("Ready for court · 8:40 AM").
  const last = (await store.get<PrepStatus>(STATUS_KEY))?.value ?? null;
  usePrep.setState({ last });
  if (isOffline() || signInAgain || usePrep.getState().running) return last;
  if (!force && !isDue(last, Date.now(), localDay())) return last;

  const run = async () => {
    usePrep.setState({ running: true });
    try {
      // Loaded only when a run starts, so this code stays out of the first page load.
      const [{ prepare }, { saveAllFormats }] = await Promise.all([import('./prepare'), import('./formats')]);
      await flush(store, apiClient).catch(() => undefined); // send what was written offline first
      const status = await prepare({ store, api: prepApi, userId: user.id, onWifi: onWifi(), stillOnline: () => !isOffline() });
      usePrep.setState({ last: status });
      // Formats open offline too: keep every one (only missing ones are fetched).
      await saveAllFormats(store, prepApi, () => !isOffline()).catch(() => undefined); // 403 for roles without drafting
      // my-notes: the Notes page opens offline too.
      await saveMyNotesCopy(store).catch(() => undefined); // 403 for roles without notes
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
  useNet.subscribe((s, prev) => {
    if (prev.status === 'online' && s.status === 'offline') useOutbox.setState({ lastSent: 0 });
    if (prev.status === 'offline' && s.status === 'online') void sendWaiting().then(() => runPrepare());
  });
  // Court Mode screens show the outbox: refresh them whenever it changes (device test 2026-12-02).
  useOutbox.subscribe((s, p) => {
    if (s.pending !== p.pending || s.failed !== p.failed || s.lastSent !== p.lastSent) void queryClient.invalidateQueries({ queryKey: ['court'] });
    // my-notes: something left the device, so the server's Notes list is out of date.
    if (s.pending < p.pending || (s.lastSent && s.lastSent !== p.lastSent)) {
      void queryClient.invalidateQueries({ queryKey: ['my-notes'] });
      void queryClient.invalidateQueries({ queryKey: ['case-notes'] });
    }
  });
  // Writes made offline go out as soon as there is signal, also between saving runs.
  setInterval(() => { void sendWaiting(); }, 30_000);
  void getStore().then((st) => st && listOutbox(st).then((items) => useOutbox.setState({
    pending: items.filter((i) => i.state === 'waiting').length, failed: items.filter((i) => i.state === 'failed').length,
  })));
  // A sign-in (first, or again after one ran out): send what waited, then save cases.
  useAuthStore.subscribe((s, prev) => {
    if (s.token && !s.signInAgain && (!prev.token || prev.signInAgain)) void runPrepare(true);
  });
}
