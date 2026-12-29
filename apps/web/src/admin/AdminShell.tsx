import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AdminSidebar } from './AdminSidebar';
import { useUIStore } from '@/store/ui';
import { adminPageFor } from './nav';
import { MfaPromptBanner } from '@/components/MfaPromptBanner';
import { MfaGateDialog } from '@/components/MfaGateDialog';

export function AdminShell() {
  const location = useLocation();
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const page = adminPageFor(location.pathname);

  useEffect(() => {
    document.title = `${page.title} · DifAi admin`;
  }, [page.title]);

  return (
    <div className="app acc-shell">
      <a href="#admin-main" className="skip-link">Skip to content</a>
      <AdminSidebar />
      <div className="main">
        {/* Two-step login for admins (review item 18). */}
        <MfaPromptBanner />
        <MfaGateDialog />
        <header className="admin-header acc-topbar">
          <button
            type="button"
            className="btn btn-ghost topbar-menu"
            onClick={() => toggleSidebar(true)}
            aria-label="Open navigation menu"
          >
            <Icon name="menu" size={18} />
          </button>
          <div className="acc-topbar-titles">
            <div className="eyebrow">{page.group}</div>
            <div className="acc-topbar-title">{page.title}</div>
          </div>
          <span className="spacer" />
          <div className="acc-topbar-theme" title="Light / dark mode">
            <ThemeToggle />
          </div>
          <Link to="/app/dashboard" className="btn btn-primary acc-open-app no-underline" title="Use DifAi as an advocate would">
            <Icon name="external" size={15} />
            <span className="acc-open-app-long">Open DifAi app</span>
            <span className="acc-open-app-short">App</span>
          </Link>
        </header>
        <main className="content" id="admin-main" tabIndex={-1} key={location.pathname}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
