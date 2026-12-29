import { Outlet, useLocation } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { AdminSidebar } from './AdminSidebar';
import { useUIStore } from '@/store/ui';
import { adminLabelFor } from './nav';
import { MfaPromptBanner } from '@/components/MfaPromptBanner';
import { MfaGateDialog } from '@/components/MfaGateDialog';

export function AdminShell() {
  const location = useLocation();
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);

  return (
    <div className="app">
      <AdminSidebar />
      <div className="main">
        {/* Two-step login for admins (review item 18). */}
        <MfaPromptBanner />
        <MfaGateDialog />
        <header className="admin-header">
          <button
            type="button"
            className="btn btn-ghost topbar-menu"
            onClick={() => toggleSidebar(true)}
            aria-label="Open navigation menu"
          >
            <Icon name="menu" size={18} />
          </button>
          <div>
            <div className="eyebrow">{adminLabelFor(location.pathname)}</div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-tertiary)', marginTop: 4 }}>
              {location.pathname}
            </div>
          </div>
        </header>
        <div className="content" key={location.pathname}>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
