import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { EmptyState } from '@lexdraft/ui';
import { isOffline, useNet } from '@/lib/connectivity';
import { worksOffline } from '@/lib/court/board';

/** Decide for the page being OPENED, never for one already open: losing the
 *  signal mid-page keeps it as it is (typed text stays). The content area is
 *  keyed by path, so this runs once per page opened. */
export function gateFor(path: string, offline: boolean): 'show' | 'court' | 'needs-internet' {
  if (!offline || worksOffline(path)) return 'show';
  return path === '/app' || path === '/app/dashboard' ? 'court' : 'needs-internet';
}

/** Court phones often show signal bars with no data: the browser says
 *  "online", so DifAi learns it is offline only when its first calls fail, a
 *  few seconds after opening. If that happens while the Dashboard is still the
 *  page just opened (nothing typed there), go to Court Mode as if it had been
 *  offline from the start (local test 2026-12-29). */
export const OPEN_GRACE_MS = 15_000;
export const isHome = (path: string) => path === '/app' || path === '/app/dashboard';

export function OfflineGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [gate, setGate] = useState(() => gateFor(pathname, isOffline()));
  const online = useNet((s) => s.status === 'online');

  useEffect(() => {
    if (gate !== 'show' || !isHome(pathname)) return undefined;
    const openedAt = Date.now();
    return useNet.subscribe((s, prev) => {
      if (prev.status === 'online' && s.status === 'offline' && Date.now() - openedAt < OPEN_GRACE_MS) {
        navigate('/app/court', { replace: true });
      }
    });
  }, [gate, pathname, navigate]);

  if (gate === 'show') return <>{children}</>;
  if (gate === 'court') return <Navigate to="/app/court" replace />; // opening the app with no signal
  return (
    <div style={{ marginTop: 24 }}>
      <EmptyState
        icon="globe"
        title="This needs internet"
        description="Turn on mobile data or Wi-Fi. Your saved cases, bare acts and calculators work without it."
        action={
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/app/court')}>Open Court Mode</button>
            <button type="button" className="btn" disabled={!online} onClick={() => setGate('show')}>Try again</button>
          </div>
        }
      />
    </div>
  );
}
