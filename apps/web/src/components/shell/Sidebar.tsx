import { useEffect, useMemo, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { pathMatches, visibleNavGroups } from './nav-config';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { useNavHighlighter } from '@/hooks/useNavHighlighter';
import { useCredits } from '@/hooks/useCredits';
import { useLandAccess } from '@/hooks/useLandAccess';
import { useMeFeatures } from '@/hooks/useFirmAdmin';
import { useBilling } from '@/hooks/useBilling';
import { useTeamChatStream, useTeamChatUnreadTotal } from '@/hooks/useTeamChat';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { AccountMenu } from './AccountMenu';
import { creditAmount } from '@/lib/credit-costs';

export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const initials = (user?.name || 'AS').split(' ').map((s) => s[0]).slice(0, 2).join('');
  const navRef = useRef<HTMLElement>(null);
  const hl = useNavHighlighter(navRef);
  const credits = useCredits();
  const meFeatures = useMeFeatures();
  // Solo: Team Chat only with a Munshi seat (someone to message).
  const billing = useBilling();
  const hasTeam = (billing.data?.current?.munshiSeats ?? 0) > 0;
  const navGroups = useMemo(
    () => visibleNavGroups(meFeatures.data?.features ?? [], user?.plan, { hasTeam, comingSoon: user?.comingSoon }),
    [meFeatures.data, user?.plan, hasTeam, user?.comingSoon],
  );
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  // The Sidebar is mounted once for the whole app shell, so it owns the
  // team-chat live stream as well as rendering its unread badge.
  useTeamChatStream();
  const chatUnread = useTeamChatUnreadTotal();
  // Land Records: "Soon" unless turned on for the firm; hidden when switched off.
  const land = useLandAccess(!!user);

  // Close the drawer on route change (mobile UX).
  useEffect(() => {
    if (sidebarOpen) toggleSidebar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Keep the current page's item in view when the menu is taller than the screen.
  useEffect(() => {
    const t = window.setTimeout(() => {
      navRef.current?.querySelector<HTMLElement>('.nav-item.active')?.scrollIntoView({ block: 'nearest' });
    }, 50);
    return () => window.clearTimeout(t);
  }, [location.pathname, navGroups]);

  // Close on Esc.
  useEffect(() => {
    if (!sidebarOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggleSidebar(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [sidebarOpen, toggleSidebar]);

  return (
    <>
      {sidebarOpen && (
        <div
          className="sidebar-scrim"
          aria-hidden
          onClick={() => toggleSidebar(false)}
        />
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

        {/* Superadmins get a way back to the console from anywhere in the app,
            on the phone too (the dock's More opens this drawer). */}
        {user?.isSuperadmin && (
          <div className="sidebar-admin-entry">
            <NavLink to="/admin" className="nav-item sidebar-admin-link" aria-label="Admin console">
              <Icon name="shield" className="nav-icon" />
              <span className="nav-label" style={{ flex: 1 }}>Admin console</span>
              <span className="badge mono nav-label" style={{ fontSize: 9.5 }}>SUPERADMIN</span>
            </NavLink>
          </div>
        )}

        <nav ref={navRef} data-tour="nav" style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
          <div
            className="nav-highlighter"
            aria-hidden
            style={{
              transform: `translateY(${hl.top}px)`,
              height: hl.height,
              opacity: hl.visible ? 1 : 0,
            }}
          />
          {navGroups.map((g) => {
            return (
              <div key={g.title} className="nav-section">
                <div className="nav-group-title">{g.title}</div>
                {g.items.filter((item) => !(item.id === 'land-records' && land.data?.status === 'disabled')).map((rawItem) => {
                  const item = rawItem.id === 'land-records' && land.data?.status === 'coming_soon' ? { ...rawItem, badge: 'SOON' } : rawItem;
                  // Exact match OR /-bounded prefix (so /app/review doesn't
                  // claim /app/review-queue); tabbed items stay active on
                  // every one of their tabs.
                  const path = location.pathname;
                  const active = item.tabs
                    ? item.tabs.some((t) => pathMatches(path, t.to))
                    : pathMatches(path, item.to);
                  return (
                    <NavLink
                      key={item.id}
                      to={item.to}
                      className={`nav-item${active ? ' active' : ''}`}
                      end={false}
                    >
                      <Icon name={item.icon} className="nav-icon" />
                      <span className="nav-label" style={{ flex: 1 }}>
                        {item.label}
                      </span>
                      {item.id === 'team-chat' && chatUnread > 0 && (
                        <span
                          className="badge nav-label"
                          aria-label={`${chatUnread} unread messages`}
                          // Monochrome solid pill (red is reserved for mandatory issues).
                          style={{ fontSize: 10, padding: '0 6px', background: 'var(--text-primary)', color: 'var(--bg-base)', borderColor: 'var(--text-primary)', fontWeight: 600 }}
                        >
                          {chatUnread > 99 ? '99+' : chatUnread}
                        </span>
                      )}
                      {item.badge && (
                        <span
                          className="mono nav-label"
                          style={{ fontSize: 9, color: 'var(--text-tertiary)', letterSpacing: '0.1em' }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="quota">
            <div className="quota-head">
              <span className="quota-label">AI credits</span>
              <span className="quota-count">
                {!credits.data ? '-' : credits.data.unlimited ? 'Unlimited' : `${creditAmount(credits.data.balance)} left`}
              </span>
            </div>
            {credits.data && !credits.data.unlimited && credits.data.allowance > 0 && (
              <div className="quota-track">
                <div
                  className="quota-fill"
                  style={{ width: `${Math.min(100, Math.round((credits.data.usedThisCycle / credits.data.allowance) * 100))}%` }}
                />
              </div>
            )}
            <div className="quota-note">
              {!credits.data || credits.data.unlimited
                ? 'A draft uses credits by its length'
                : credits.data.allowance > 0
                  ? `${credits.data.usedThisCycle} of ${credits.data.allowance} used this month`
                  : 'Credits arrive with your plan'}
            </div>
          </div>
          <AccountMenu
            name={user?.name || 'Advocate'}
            detail={[user?.role, user?.plan && `${user.plan} plan`].filter(Boolean).join(' · ')}
            initials={initials}
          />
        </div>
      </aside>
    </>
  );
}
