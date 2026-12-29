import { useLocation, useNavigate } from 'react-router-dom';
import type { FeatureKey } from '@lexdraft/types';
import { Icon, type IconName } from '@lexdraft/ui';
import { useUIStore } from '@/store/ui';
import { useMeFeatures } from '@/hooks/useFirmAdmin';
import { isIOSUI } from '@/lib/ios-ui';
import { IOS_TABS, tabForPath } from './ios-nav';

interface NavEntry {
  id: string;
  label: string;
  icon: IconName;
  to?: string;
  action?: 'menu';
  /** Hide the entry unless the resolver grants this feature. Mirrors the
   *  sidebar's per-item gating so we don't surface paid affordances to
   *  free-tier users. */
  requiresFeature?: FeatureKey;
  /** Other routes that should also light this entry up. */
  alsoActiveOn?: string[];
  /** The raised centre button. */
  center?: boolean;
}

// Phone use is mostly in court: Hearings sits next to Home, and Draft (the
// flagship) takes the raised centre slot. Tasks and everything else are one
// tap away under More.
const ITEMS: ReadonlyArray<NavEntry> = [
  { id: 'dashboard', label: 'Home',     icon: 'home',      to: '/app/dashboard' },
  { id: 'hearings',  label: 'Hearings', icon: 'causelist', to: '/app/causelist', requiresFeature: 'matter.view', alsoActiveOn: ['/app/calendar', '/app/diary'] },
  { id: 'draft',     label: 'Draft',    icon: 'draft',     to: '/app/draft',     requiresFeature: 'drafting.ai', center: true },
  { id: 'cases',     label: 'Cases',    icon: 'cases',     to: '/app/cases',     requiresFeature: 'matter.view' },
  { id: 'more',      label: 'More',     icon: 'more',      action: 'menu' },
];

export function MobileNav() {
  const location = useLocation();
  const navigate = useNavigate();
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const meFeatures = useMeFeatures();
  const granted = meFeatures.data?.features ?? [];

  const visible = ITEMS.filter(
    (it) => !it.requiresFeature || granted.includes(it.requiresFeature),
  );

  // iPhone app: a standard iOS tab bar. More is a page (/app/more), not the
  // drawer; every page that is not a tab belongs to More; switching tabs is
  // not history (replace), and tapping the current tab goes back to its top.
  if (isIOSUI()) {
    const current = tabForPath(location.pathname);
    const onTab = (id: string, to: string) => {
      if (id !== current) { navigate(to, { replace: true }); return; }
      const roots = IOS_TABS.find((t) => t.id === id)?.roots as readonly string[] | undefined;
      if (roots?.includes(location.pathname)) window.scrollTo({ top: 0, behavior: 'smooth' });
      else navigate(to);
    };
    return (
      <nav className="mobile-nav ios-tabbar" data-tour="mobile-nav" aria-label="Primary mobile">
        {visible.map((it) => {
          const to = it.action === 'menu' ? '/app/more' : it.to!;
          const active = it.id === current;
          return (
            <button
              key={it.id}
              type="button"
              onClick={() => onTab(it.id, to)}
              className={`mobile-nav-item${active ? ' active' : ''}`}
              aria-label={it.label}
              aria-current={active ? 'page' : undefined}
            >
              <span className="mobile-nav-icon"><Icon name={it.icon} className="nav-icon" size={24} /></span>
              <span className="mobile-nav-label">{it.label}</span>
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <nav className="mobile-nav" data-tour="mobile-nav" aria-label="Primary mobile">
      {visible.map((it) => {
        const path = location.pathname;
        const active = [it.to, ...(it.alsoActiveOn ?? [])].some(
          (to) => to !== undefined && (path === to || path.startsWith(to + '/')),
        );
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => {
              if (it.action === 'menu') {
                toggleSidebar(true);
              } else if (it.to) {
                navigate(it.to);
              }
            }}
            className={`mobile-nav-item${active ? ' active' : ''}${it.center ? ' mobile-nav-center' : ''}`}
            aria-label={it.label}
            aria-current={active ? 'page' : undefined}
          >
            <span className="mobile-nav-icon">
              <Icon name={it.icon} className="nav-icon" size={20} />
            </span>
            <span className="mobile-nav-label">{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
