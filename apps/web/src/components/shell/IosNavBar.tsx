import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { useUIStore } from '@/store/ui';
import { useUnreadCount } from '@/store/notifications';
import { useNotifications } from '@/hooks/useNotifications';
import { usePageMeta } from './page-meta';
import {
  backPlan, compactTitle, findLargeTitle, isTabRoot, largeTitleState,
  rememberTitle, screenAt, useNavAction,
} from './ios-nav';

const NotificationPanel = lazy(() => import('./NotificationPanel').then((m) => ({ default: m.NotificationPanel })));

const historyIdx = () => (window.history.state as { idx?: number } | null)?.idx ?? 0;

/** The iOS back chevron (SF Symbols "chevron.backward" proportions). */
function BackChevron() {
  return (
    <svg width="13" height="21" viewBox="0 0 13 21" aria-hidden className="ios-navbar-chevron">
      <path d="M11 1.75 2.25 10.5 11 19.25" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * iPhone app navigation bar (replaces Topbar when isIOSUI()). Apple HIG: 44pt
 * bar under the status bar, translucent material, back chevron with the
 * previous screen's title (never on a tab's own page), a small centred title
 * that appears once the page's large title scrolls away, and at most two
 * buttons on the right: the page's "+" (or search) and notifications.
 * Theme and sign-out live on the More page.
 */
export function IosNavBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const toggleCmdK = useUIStore((s) => s.toggleCmdK);
  const meta = usePageMeta();
  const action = useNavAction((s) => s.action);
  // Drives the server sync (poll + hydrate), as the Topbar does on the web.
  const { markRead, markAllRead } = useNotifications();
  const unreadCount = useUnreadCount();
  const [notifOpen, setNotifOpen] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [large, setLarge] = useState<{ state: 'none' | 'visible' | 'scrolled'; text: string | null }>({ state: 'none', text: null });

  const path = location.pathname;
  const root = isTabRoot(path);
  // A grouped page names its own tab ("Sanhita (IPC → BNS)", not "Legal Research").
  const title = compactTitle(path, meta.tab ?? meta.title, large.text);

  // Watch the page's large title (it arrives with the lazily loaded page).
  useEffect(() => {
    const main = document.getElementById('main-content');
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = findLargeTitle(main);
      const barBottom = bar.current?.getBoundingClientRect().bottom ?? 0;
      const loading = !el && !!main?.querySelector('.page-loader');
      const state = largeTitleState(el ? el.getBoundingClientRect().bottom : null, barBottom, loading);
      const text = el?.getAttribute('data-large-title') || el?.textContent || null;
      setScrolled(window.scrollY > 0);
      setLarge((prev) => (prev.state === state && prev.text === text ? prev : { state, text }));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const mo = new MutationObserver(schedule);
    if (main) mo.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      mo.disconnect();
    };
  }, [path]);

  // Remember what this screen is called, for the next screen's back button.
  useEffect(() => { rememberTitle(historyIdx(), title, path); }, [location.key, title, path]);

  // A new screen starts without the sheet open.
  useEffect(() => { setNotifOpen(false); }, [path]);

  const idx = historyIdx();
  const plan = backPlan(path, idx > 0 ? screenAt(idx - 1) : undefined, idx > 0);
  const back = plan.label;
  const goBack = () => {
    if (plan.pop && historyIdx() > 0) navigate(-1);
    else navigate(plan.to, { replace: true });
  };

  const showCompact = large.state !== 'visible';

  return (
    <header
      ref={bar}
      className={`ios-navbar${scrolled ? ' is-scrolled' : ''}${showCompact ? ' has-title' : ''}`}
    >
      <div className="ios-navbar-side ios-navbar-left">
        {!root && (
          <button type="button" className="ios-navbar-back" onClick={goBack} aria-label={`Back to ${back === 'Back' ? 'previous screen' : back}`}>
            <BackChevron />
            <span className="ios-navbar-back-label">{back}</span>
          </button>
        )}
      </div>

      <div className="ios-navbar-title" aria-hidden={!showCompact} role="heading" aria-level={2}>
        {title}
      </div>

      <div className="ios-navbar-side ios-navbar-right">
        {action ? (
          <button type="button" className="ios-navbar-btn" onClick={action.run} aria-label={action.ariaLabel}>
            <Icon name="plus" size={24} />
          </button>
        ) : (
          <button type="button" className="ios-navbar-btn" data-tour="search" onClick={() => toggleCmdK(true)} aria-label="Search">
            <Icon name="search" size={22} />
          </button>
        )}
        <button
          type="button"
          className="ios-navbar-btn"
          onClick={() => setNotifOpen((o) => !o)}
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        >
          <Icon name="bell" size={22} />
          {unreadCount > 0 && <span className="ios-navbar-badge" aria-hidden>{unreadCount > 9 ? '9+' : unreadCount}</span>}
        </button>
      </div>

      {notifOpen && (
        <Suspense fallback={null}>
          <NotificationPanel
            onClose={() => setNotifOpen(false)}
            onNav={(to) => navigate(`/app/${to}`)}
            onMarkRead={markRead}
            onMarkAllRead={markAllRead}
          />
        </Suspense>
      )}
    </header>
  );
}
