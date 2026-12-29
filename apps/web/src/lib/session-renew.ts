// session-renew (2026-12-29): an advocate who keeps opening DifAi is never
// signed out by the 7-day session limit. When the app is open with signal and
// its token is over 12 hours old, it swaps it for a fresh one
// (POST /api/session/renew). Offline nothing happens; the old token keeps
// working on the device, and Court Mode never checks it.
import { api } from './api';
import { isOffline, useNet } from './connectivity';
import { useAuthStore } from '@/store/auth';

export const RENEW_AFTER_MS = 12 * 60 * 60_000;

/** Seconds-since-epoch `iat` of a JWT, or null if unreadable. */
export function issuedAt(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { iat?: unknown };
    return typeof json.iat === 'number' ? json.iat : null;
  } catch {
    return null;
  }
}

/** Renew when the token is older than RENEW_AFTER_MS (unknown age: renew). */
export function renewDue(token: string, now = Date.now()): boolean {
  const iat = issuedAt(token);
  return iat === null || now - iat * 1000 >= RENEW_AFTER_MS;
}

let running: Promise<void> | null = null;
/** The token the server would not renew (30 days since the sign-in): no more asking with it. */
let limitReached: string | null = null;

export function renewSessionIfDue(): Promise<void> {
  if (running) return running;
  const { token, actAs, signInAgain } = useAuthStore.getState();
  if (!token || actAs || signInAgain || isOffline() || token === limitReached || !renewDue(token)) return Promise.resolve();
  running = (async () => {
    try {
      const r = await api.post<{ token?: string }>('/session/renew');
      // Only if the same session is still there (no sign-out meanwhile).
      if (r?.token && useAuthStore.getState().token === token) useAuthStore.getState().renewToken(r.token);
    } catch (err) {
      if ((err as { response?: { status?: number } })?.response?.status === 403) limitReached = token;
      // No signal or server busy: try again next time. A 401 is handled by api.ts.
    } finally {
      running = null;
    }
  })();
  return running;
}

let started = false;
export function initSessionRenew(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  setTimeout(() => { void renewSessionIfDue(); }, 8_000); // after the first screen has its data
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void renewSessionIfDue(); });
  useNet.subscribe((s, prev) => { if (prev.status === 'offline' && s.status === 'online') void renewSessionIfDue(); });
  setInterval(() => { void renewSessionIfDue(); }, 60 * 60_000);
}
