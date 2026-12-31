import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { create } from 'zustand';
import { EmptyState } from '@lexdraft/ui';
import { isOffline, useNet, usePhoneOnline } from '@/lib/connectivity';
import { worksOffline } from '@/lib/court/board';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { hasWork, noteWork } from '@/lib/work-guard';
import { apiBase } from '@/lib/origin';

export type GateResult = 'show' | 'court' | 'needs-internet' | 'sign-in-again';
export const isHome = (path: string) => path === '/app' || path === '/app/dashboard';

/** Decide for the page being OPENED. Pages that work offline always show.
 *  With no signal, or with a sign-in that ran out (court-offline, owner
 *  2026-12-29), the home screen becomes Court Mode and any other page says
 *  what it needs. */
export function gateFor(path: string, offline: boolean, signInAgain = false): GateResult {
  if (worksOffline(path) || (!offline && !signInAgain)) return 'show';
  if (isHome(path)) return 'court';
  return offline ? 'needs-internet' : 'sign-in-again';
}

// ── Work-in-progress guard ──────────────────────────────────────────────────
// Switching pages would lose what the advocate is doing, so DifAi never
// switches away by itself from a page with work on it: typing, drawing on a
// pad, dictation, a dropped or picked file, or any open dialog (the "You're
// offline" popup offers Court Mode instead).
let watching = false;
/** Pages the advocate chose to go back to: not switched away from again soon
 *  (weak signal flips on and off; review 2026-12-29). */
const held = new Map<string, number>();
export const HOLD_MS = 5 * 60_000;
export const noteTyping = noteWork;
export const typedOn = hasWork;
export function holdPage(path: string, now = Date.now()): void { held.set(path, now + HOLD_MS); }
const isHeld = (path: string, now = Date.now()) => (held.get(path) ?? 0) > now;
const dialogOpen = () => typeof document !== 'undefined' && !!document.querySelector('[role="dialog"][aria-modal="true"]');
function watchTyping(): void {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  const mark = () => noteTyping(window.location.pathname);
  document.addEventListener('input', mark, true);
  document.addEventListener('change', mark, true); // file pickers, selects
  document.addEventListener('drop', mark, true);
  document.addEventListener('pointerdown', (e) => { if ((e.target as Element | null)?.closest?.('canvas')) mark(); }, true);
}

/** Switch to Court Mode by itself? Only inside the app, from a page that
 *  needs the server, with no work in progress there. */
export function shouldSwitch(path: string, now = Date.now()): boolean {
  return path.startsWith('/app') && !worksOffline(path) && !typedOn(path) && !isHeld(path.split('?')[0]!, now) && !dialogOpen();
}

/** Is the network really gone? A failed health check can also mean the server
 *  is restarting (deploy) or slow; any answer at all, even an error page,
 *  means the signal is there, and then DifAi only shows the popup (review
 *  2026-12-29: online users must not be moved by a blip). */
export async function reallyOffline(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  try {
    await fetch(`${apiBase()}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return false;
  } catch {
    return true;
  }
}

/** Where the advocate was before DifAi moved to Court Mode, for "Back to…". */
export const useCourtSwitch = create<{ from: string | null }>(() => ({ from: null }));

const PAGE_NAMES: Array<[RegExp, string]> = [
  [/^\/app\/?(dashboard)?(\?|$)/, 'Home'], [/^\/app\/cases/, 'Cases'], [/^\/app\/draft/, 'Drafting'],
  [/^\/app\/calendar/, 'Calendar'], [/^\/app\/diary/, 'Diary'], [/^\/app\/tasks/, 'Tasks'],
  [/^\/app\/documents/, 'Documents'], [/^\/app\/research/, 'Research'], [/^\/app\/clients/, 'Clients'],
];
export const pageName = (path: string): string => PAGE_NAMES.find(([r]) => r.test(path))?.[1] ?? 'the last page';

/** court-offline (owner 2026-12-29): the moment the signal goes, or the
 *  server says the sign-in ran out, DifAi moves to Court Mode by itself. When
 *  the signal is steady again it offers the way back. Mounted once in the app shell. */
export function AutoCourtSwitch() {
  const navigate = useNavigate();
  const location = useLocation();
  const here = useRef(location.pathname + location.search);
  here.current = location.pathname + location.search;
  // A new page starts untyped.
  useEffect(() => { if (!typedOn(location.pathname)) noteTyping(null); }, [location.pathname]);

  useEffect(() => {
    watchTyping();
    const toast = (t: Parameters<ReturnType<typeof useUIStore.getState>['showToast']>[0]) => useUIStore.getState().showToast(t);
    const go = async (why: 'offline' | 'sign-in') => {
      const path = window.location.pathname;
      if (!shouldSwitch(path)) return; // decided now: the "You're offline" popup opening meanwhile is not work
      if (why === 'offline') {
        const gone = await reallyOffline();
        if (!gone || !isOffline() || window.location.pathname !== path || typedOn(path)) return;
      }
      useCourtSwitch.setState({ from: here.current });
      navigate('/app/court');
      if (why === 'offline') useNet.getState().closeDialog(); // the switch says it all
      toast({
        type: 'cobalt',
        text: why === 'offline'
          ? 'No internet, so DifAi moved to Court Mode. Your saved cases, notes and calculators work here.'
          : 'Your sign-in ran out. Court Mode and your saved cases still work. Sign in again when you can.',
        durationMs: 7000,
      });
    };
    const offerBack = () => {
      const { from } = useCourtSwitch.getState();
      useCourtSwitch.setState({ from: null });
      if (!from || !window.location.pathname.startsWith('/app/court') || useAuthStore.getState().signInAgain) return;
      toast({ type: 'sage', text: 'Back online', action: { label: `Back to ${pageName(from)}`, onClick: () => { holdPage(from.split('?')[0]!); navigate(from); } }, durationMs: 10_000 });
    };
    const unNet = useNet.subscribe((s, prev) => {
      if (prev.status === 'online' && s.status === 'offline') void go('offline');
      if (prev.status === 'offline' && s.status === 'online') offerBack();
    });
    const unAuth = useAuthStore.subscribe((s, prev) => { if (s.signInAgain && !prev.signInAgain) void go('sign-in'); });
    return () => { unNet(); unAuth(); };
  }, [navigate]);
  return null;
}

export function OfflineGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const signInAgain = useAuthStore((s) => s.signInAgain);
  const [gate, setGate] = useState(() => gateFor(pathname, isOffline(), useAuthStore.getState().signInAgain));
  const online = useNet((s) => s.status === 'online');
  const phoneOnline = usePhoneOnline();
  // Signal back: open the page by itself instead of leaving "This needs
  // internet" under the "Back online" bar (walk 8).
  // A sign-in that ran out while offline asks to sign in again instead.
  useEffect(() => { if (online && gate === 'needs-internet') setGate(gateFor(pathname, false, useAuthStore.getState().signInAgain)); }, [online, gate, pathname]);

  // Signed in again (here or in another tab): the page can load now.
  useEffect(() => { if (gate === 'sign-in-again' && !signInAgain) setGate('show'); }, [gate, signInAgain]);

  if (gate === 'show') return <>{children}</>;
  if (gate === 'court') return <Navigate to="/app/court" replace />; // opening the app with no signal
  if (gate === 'sign-in-again') {
    return (
      <div style={{ marginTop: 24 }}>
        <EmptyState
          icon="key"
          title="Sign in again to open this page"
          description="Your sign-in ran out. Court Mode, your saved cases, bare acts and calculators work without signing in."
          action={
            <div className="row" style={{ gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" disabled={!online} onClick={() => navigate('/auth', { state: { from: { pathname } } })}>
                {online ? 'Sign in again' : 'Sign in again (needs internet)'}
              </button>
              <button type="button" className="btn" onClick={() => navigate('/app/court')}>Open Court Mode</button>
            </div>
          }
        />
      </div>
    );
  }
  return (
    <div style={{ marginTop: 24 }}>
      <EmptyState
        icon="globe"
        title={phoneOnline ? "Can't reach DifAi" : 'This needs internet'}
        description={`${phoneOnline ? 'Check your signal or wait a moment. This page opens by itself once DifAi is reachable.' : 'Turn on mobile data or Wi-Fi.'} Court Mode, your saved cases, bare acts, formats and calculators work without it.`}
        action={
          // No "Try again": the page opens by itself once the signal is back.
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/app/court')}>Open Court Mode</button>
          </div>
        }
      />
    </div>
  );
}
