import { useEffect, useRef } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { useNavHighlighter } from '@/hooks/useNavHighlighter';
import { useSignOut } from '@/hooks/useAuth';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { ADMIN_NAV_GROUPS } from './nav';

export function AdminSidebar() {
  const user = useAuthStore((s) => s.user);
  const initials = (user?.name || 'AD').split(' ').map((s) => s[0]).slice(0, 2).join('');
  const navRef = useRef<HTMLElement>(null);
  const hl = useNavHighlighter(navRef);
  const location = useLocation();
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const signOut = useSignOut();
  const navigate = useNavigate();

  useEffect(() => {
    if (sidebarOpen) toggleSidebar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Keep the current page's item in view when the menu is taller than the screen
  // (same as the app sidebar; the grouped admin menu overflows a 728 px window).
  useEffect(() => {
    const t = window.setTimeout(() => {
      navRef.current?.querySelector<HTMLElement>('.nav-item.active')?.scrollIntoView({ block: 'nearest' });
    }, 50);
    return () => window.clearTimeout(t);
  }, [location.pathname]);

  return (
    <>
      {sidebarOpen && (
        <div className="sidebar-scrim" aria-hidden onClick={() => toggleSidebar(false)} />
      )}
      <aside className={`sidebar${sidebarOpen ? ' is-open' : ''}`}>
      <div className="wordmark">
        <LogoMark size={26} className="wordmark-mark" />
        <Wordmark className="wordmark-full" height={22} />
        <button
          type="button"
          className="btn btn-ghost sidebar-close"
          onClick={() => toggleSidebar(false)}
          aria-label="Close navigation menu"
        >
          <Icon name="close" size={16} />
        </button>
      </div>

      <div style={{ padding: '0 20px 8px' }}>
        <span className="badge badge-vermillion mono" style={{ fontSize: 10 }}>
          PLATFORM ADMIN
        </span>
      </div>

      <div style={{ padding: '8px 20px 12px' }} className="wordmark-full">
        <div className="row" style={{ gap: 10 }}>
          <div className="avatar">{initials}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {user?.name || 'Platform admin'}
            </div>
            <div className="mono" style={{ color: 'var(--text-tertiary)', fontSize: 10 }}>
              {user?.email}
            </div>
          </div>
        </div>
      </div>

      <nav ref={navRef} style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
        <div
          className="nav-highlighter"
          aria-hidden
          style={{
            transform: `translateY(${hl.top}px)`,
            height: hl.height,
            opacity: hl.visible ? 1 : 0,
          }}
        />
        {ADMIN_NAV_GROUPS.map((group) => (
          <div key={group.title} className="nav-section">
            <div className="nav-group-title">{group.title}</div>
            {group.items.map((item) => (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.to === '/admin'}
                className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              >
                <Icon name={item.icon} className="nav-icon" />
                <span className="nav-label" style={{ flex: 1 }}>{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}

        <div className="nav-section">
          <div className="nav-group-title">The app</div>
          <NavLink to="/app/dashboard" className="nav-item">
            <Icon name="external" className="nav-icon" />
            <span className="nav-label" style={{ flex: 1 }}>Open DifAi app</span>
          </NavLink>
        </div>
      </nav>

      <div className="acc-sidebar-foot">
        <button
          type="button"
          className="nav-item acc-signout"
          onClick={async () => { await signOut(); navigate('/admin'); }}
        >
          <Icon name="logout" className="nav-icon" />
          <span className="nav-label" style={{ flex: 1, textAlign: 'left' }}>Sign out</span>
        </button>
      </div>
    </aside>
    </>
  );
}
