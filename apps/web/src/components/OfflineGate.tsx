import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { EmptyState } from '@lexdraft/ui';
import { isOffline, useNet, usePhoneOnline } from '@/lib/connectivity';
import { worksOffline } from '@/lib/court/board';

/** Decide for the page being OPENED, never for one already open: losing the
 *  signal mid-page keeps it as it is (typed text stays). The content area is
 *  keyed by path, so this runs once per page opened. */
export function gateFor(path: string, offline: boolean): 'show' | 'court' | 'needs-internet' {
  if (!offline || worksOffline(path)) return 'show';
  return path === '/app' || path === '/app/dashboard' ? 'court' : 'needs-internet';
}

export function OfflineGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [gate, setGate] = useState(() => gateFor(pathname, isOffline()));
  const online = useNet((s) => s.status === 'online');
  const phoneOnline = usePhoneOnline();
  // Signal back: open the page by itself instead of leaving "This needs
  // internet" under the "Back online" bar (walk 8).
  useEffect(() => { if (online && gate === 'needs-internet') setGate('show'); }, [online, gate]);

  if (gate === 'show') return <>{children}</>;
  if (gate === 'court') return <Navigate to="/app/court" replace />; // opening the app with no signal
  return (
    <div style={{ marginTop: 24 }}>
      <EmptyState
        icon="globe"
        title={phoneOnline ? "Can't reach DifAi" : 'This needs internet'}
        description={`${phoneOnline ? 'Check your signal or wait a moment. This page opens by itself once DifAi is reachable.' : 'Turn on mobile data or Wi-Fi.'} Saved cases in Court Mode, bare acts and calculators work without it.`}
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
