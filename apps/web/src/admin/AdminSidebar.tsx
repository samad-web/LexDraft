import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { useNavHighlighter } from '@/hooks/useNavHighlighter';
import { useSignOut } from '@/hooks/useAuth';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { ADMIN_NAV_GROUPS, activeNavId } from './nav';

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

  const activeId = activeNavId(location.pathname);

  // The menu is taller than a 900 px window: show a fade and a "More" cue
  // while items are hidden below (and a fade at the top once scrolled).
  // The "More" pill sits in its own row under the menu (never over an item);
  // the row is there only while the menu is taller than its space.
  const [cue, setCue] = useState({ above: false, below: false, overflows: false });
  const measureCue = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const above = el.scrollTop > 4;
    const below = el.scrollTop + el.clientHeight < el.scrollHeight - 4;
    const overflows = el.scrollHeight > el.clientHeight + 4;
    setCue((c) => (c.above === above && c.below === below && c.overflows === overflows ? c : { above, below, overflows }));
  }, []);
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    measureCue();
    el.addEventListener('scroll', measureCue, { passive: true });
    window.addEventListener('resize', measureCue);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureCue) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', measureCue);
      window.removeEventListener('resize', measureCue);
      ro?.disconnect();
    };
  }, [measureCue]);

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
        <span className="badge badge-vermillion mono acc-badge-xs" style={{ fontSize: 10 }}>
          PLATFORM ADMIN
        </span>
      </div>

      <div style={{ padding: '8px 20px 12px' }} className="wordmark-full acc-sidebar-me">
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
            <div className="acc-sidebar-email" title={user?.email ?? undefined}>
              {user?.email}
            </div>
          </div>
        </div>
      </div>

      <div className={`acc-nav-wrap${cue.above ? ' has-above' : ''}${cue.below ? ' has-below' : ''}${cue.overflows ? ' has-more-row' : ''}`}>
      <nav ref={navRef} aria-label="Admin menu" style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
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
              // One item lit at a time: the longest match (Pipeline is
              // /admin/sales, so NavLink's own matching lit it on every
              // /admin/sales/* page as well).
              <Link
                key={item.id}
                to={item.to}
                className={`nav-item${item.id === activeId ? ' active' : ''}`}
                aria-current={item.id === activeId ? 'page' : undefined}
              >
                <Icon name={item.icon} className="nav-icon" />
                <span className="nav-label" style={{ flex: 1 }}>{item.label}</span>
              </Link>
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
      {cue.overflows && (
        <div className="acc-nav-more-row">
          <button
            type="button"
            className="acc-nav-more"
            disabled={!cue.below}
            style={{ visibility: cue.below ? 'visible' : 'hidden' }}
            onClick={() => navRef.current?.scrollBy({ top: Math.round((navRef.current?.clientHeight ?? 300) * 0.7), behavior: 'smooth' })}
            aria-label="Show more menu items"
          >
            More <Icon name="chevronD" size={12} />
          </button>
        </div>
      )}
      </div>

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
