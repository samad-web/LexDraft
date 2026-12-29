import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageLoader } from '@/components/PageLoader';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { gateFor, errorText } from './api';
import { MfaSetupScreen, MfaVerifyScreen, NoSalesAccess } from './components/Gates';
import { isManager } from './format';
import { useSalesMe, useSalesViewer } from './queries';
import { canOpenSales } from './routing';
import { SalesShell } from './SalesShell';
import { SalesLoginView } from './views/SalesLoginView';
import { SalesSetPasswordView } from './views/SalesSetPasswordView';
import { TodayView } from './views/TodayView';
import { DealsView } from './views/DealsView';
import { LeadView } from './views/LeadView';
import { CalendarView } from './calendar/CalendarView';
import { ChatView } from './chat/ChatView';
import { PersonView } from './numbers/PersonView';
import { MissedView } from './views/MissedView';
import { TeamView } from './views/TeamView';
import './sales-team.css';

// DifAi Sales (/sales/*): its own sign-in, two-step login and a phone-first
// dashboard for the sales team (build-docs/features/sales-team.md). App.tsx
// mounts this above the terms / AI consent / onboarding gates: staff have no firm.
// The whole area is one lazy chunk (App.tsx), so the views load together.

function ManagerOnly({ children }: { children: ReactNode }) {
  const me = useSalesViewer();
  if (!me) return null;
  return isManager(me.role) ? <>{children}</> : <Navigate to="/sales" replace />;
}

/** The signed-in area: sign-in, access and two-step login checks, then the shell. */
export function SalesArea() {
  const user = useAuthStore((s) => s.user);
  const actAs = useAuthStore((s) => s.actAs);
  const mfaGate = useUIStore((s) => s.mfaGate);
  const setMfaGate = useUIStore((s) => s.setMfaGate);
  const me = useSalesMe();

  if (!user) return <Navigate to="/sales/login" replace />;
  if (!canOpenSales(user, !!actAs)) return <NoSalesAccess />;
  const gate = me.error ? gateFor(me.error) : null;
  if (gate === 'sign_in') return <Navigate to="/sales/login" replace />;
  if (gate === 'no_access') return <NoSalesAccess />;
  const done = () => { setMfaGate(null); void me.refetch(); };
  if (mfaGate === 'setup' || gate === 'mfa_setup') return <MfaSetupScreen onDone={done} />;
  if (mfaGate === 'verify' || gate === 'mfa_verify') return <MfaVerifyScreen onDone={done} />;
  if (me.isPending) return <PageLoader full />;
  if (me.isError || !me.data) {
    return (
      <div className="sl-app"><div className="sl-auth"><div className="card sl-auth-card" role="alert">
        <h1>Could not open DifAi Sales</h1>
        <p className="body-md" style={{ margin: 0 }}>{errorText(me.error, 'Check your connection and try again.')}</p>
        <button type="button" className="btn btn-primary btn-block" onClick={() => void me.refetch()}>Try again</button>
      </div></div></div>
    );
  }
  return <SalesShell me={me.data} />;
}

export function SalesApp() {
  return (
    <Routes>
      <Route path="/sales/login" element={<SalesLoginView />} />
      <Route path="/sales/set-password" element={<SalesSetPasswordView />} />
      <Route path="/sales" element={<SalesArea />}>
        <Route index element={<TodayView />} />
        <Route path="deals" element={<DealsView />} />
        <Route path="leads/:id" element={<LeadView />} />
        <Route path="calendar" element={<CalendarView />} />
        <Route path="meetings" element={<Navigate to="/sales/calendar" replace />} />
        <Route path="chat" element={<ChatView />} />
        <Route path="chat/:threadId" element={<ChatView />} />
        <Route path="missed" element={<ManagerOnly><MissedView /></ManagerOnly>} />
        <Route path="team" element={<ManagerOnly><TeamView /></ManagerOnly>} />
        <Route path="team/:userId" element={<ManagerOnly><PersonView /></ManagerOnly>} />
        <Route path="me" element={<PersonView />} />
        <Route path="*" element={<Navigate to="/sales" replace />} />
      </Route>
      <Route path="*" element={<Navigate to="/sales" replace />} />
    </Routes>
  );
}
