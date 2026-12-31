// court-mode-connectivity: in court the signal is gone or lags (bars showing,
// nothing loading). DifAi decides by itself that it is offline, and switches
// back only when the signal is steady, so the screen doesn't flip back and forth.
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { onlineManager } from '@tanstack/react-query';
import { apiBase } from './origin';
import { queryClient } from './queryClient';

export type NetStatus = 'online' | 'offline';
export interface NetState {
  status: NetStatus;
  /** When the current status began (ms). */
  since: number;
  /** Good probes in a row while offline. */
  okStreak: number;
  lastOkAt: number;
}
export type NetEvent = { type: 'probe-ok' } | { type: 'probe-fail' } | { type: 'browser-offline' };

export const PROBE_TIMEOUT_MS = 5_000;
export const SLOW_REQUEST_MS = 5_000;
export const OFFLINE_PROBE_EVERY_MS = 15_000;
export const STEADY_PROBES = 2;
export const STEADY_GAP_MS = 10_000;

/** Pure state machine. Offline on the first failure; online again only after
 *  STEADY_PROBES good probes at least STEADY_GAP_MS apart. */
export function next(s: NetState, e: NetEvent, now: number): NetState {
  if (e.type !== 'probe-ok') {
    return s.status === 'offline' ? { ...s, okStreak: 0 } : { status: 'offline', since: now, okStreak: 0, lastOkAt: s.lastOkAt };
  }
  if (s.status === 'online') return { ...s, lastOkAt: now };
  if (s.okStreak > 0 && now - s.lastOkAt < STEADY_GAP_MS) return s; // too soon to count
  const okStreak = s.okStreak + 1;
  return okStreak >= STEADY_PROBES
    ? { status: 'online', since: now, okStreak: 0, lastOkAt: now }
    : { ...s, okStreak, lastOkAt: now };
}

interface NetStore extends NetState {
  /** The "You're offline" popup. Opens once per offline spell, and again when
   *  something that needs the internet is tried. */
  dialogOpen: boolean;
  dialogShownFor: number;
  report: (e: NetEvent) => void;
  askForInternet: () => void;
  closeDialog: () => void;
}

export const useNet = create<NetStore>((set, get) => ({
  status: 'online',
  since: Date.now(),
  okStreak: 0,
  lastOkAt: 0,
  dialogOpen: false,
  dialogShownFor: 0,
  report: (e) => {
    const prev = get();
    const s = next(prev, e, Date.now());
    const wentOffline = prev.status === 'online' && s.status === 'offline';
    const backOnline = prev.status === 'offline' && s.status === 'online';
    set({
      ...s,
      ...(wentOffline && prev.dialogShownFor !== s.since ? { dialogOpen: true, dialogShownFor: s.since } : {}),
      ...(backOnline ? { dialogOpen: false } : {}),
    });
  },
  askForInternet: () => { if (get().status === 'offline') set({ dialogOpen: true }); },
  closeDialog: () => set({ dialogOpen: false }),
}));

export const isOffline = (): boolean => useNet.getState().status === 'offline';

let probing: Promise<void> | null = null;

/** One health check at a time; no answer in 5 s counts as offline. */
export function probe(): Promise<void> {
  if (probing) return probing;
  probing = (async () => {
    try {
      const res = await fetch(`${apiBase()}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
      const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      useNet.getState().report({ type: res.ok && body?.ok === true ? 'probe-ok' : 'probe-fail' });
    } catch {
      useNet.getState().report({ type: 'probe-fail' });
    } finally {
      probing = null;
    }
  })();
  return probing;
}

/** An API call failed with no response, or a read is still waiting after 5 s. */
export function noteNetworkTrouble(): void { void probe(); }

/** Whether the phone itself reports a network (navigator.onLine), live. When
 *  it does and DifAi still doesn't answer, the server is the problem: say
 *  "Can't reach DifAi", not "turn on mobile data" (walk 15). */
function subscribePhoneOnline(cb: () => void): () => void {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
}
export function usePhoneOnline(): boolean {
  return useSyncExternalStore(
    subscribePhoneOnline,
    () => navigator.onLine !== false,
    () => true,
  );
}

let started = false;

/** Wire-up for main.tsx: browser events, background probes while offline, and
 *  TanStack Query paused while offline (no error screens, refetch on return). */
export function initConnectivity(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  onlineManager.setEventListener((setOnline) => useNet.subscribe((s) => setOnline(s.status === 'online')));
  // Anything that writes or asks the AI needs the internet: say so when tried offline.
  // Calculators run on the device (meta.offline): no popup for those.
  queryClient.getMutationCache().subscribe((e) => {
    if (e.type === 'added' && !e.mutation.options.meta?.offline) useNet.getState().askForInternet();
  });
  window.addEventListener('offline', () => useNet.getState().report({ type: 'browser-offline' }));
  window.addEventListener('online', () => { void probe(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && isOffline()) void probe(); });
  setInterval(() => { if (isOffline() && document.visibilityState !== 'hidden') void probe(); }, OFFLINE_PROBE_EVERY_MS);
  if (navigator.onLine === false) useNet.getState().report({ type: 'browser-offline' });
}
