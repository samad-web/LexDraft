import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';
import { useMeFeatures } from '@/hooks/useFirmAdmin';
import { ROUTE_TITLES, locateInNav, pathMatches, visibleNavGroups } from './nav-config';

/**
 * "Section › Page" for the current route, straight from the sidebar config so
 * the bar always names a page exactly as the sidebar does. ROUTE_TITLES covers
 * routes that aren't in the sidebar (or that this user can't see there).
 */
export function usePageMeta(): { title: string; eyebrow: string; tab?: string } {
  const location = useLocation();
  const meFeatures = useMeFeatures();
  const user = useAuthStore((s) => s.user);
  const located = useMemo(
    () => locateInNav(visibleNavGroups(meFeatures.data?.features ?? [], user?.plan), location.pathname),
    [meFeatures.data, location.pathname, user?.plan],
  );
  const segment = location.pathname.split('/')[2] || 'dashboard';
  const fallback = ROUTE_TITLES[segment] || { title: segment, eyebrow: '' };
  if (!located) return fallback;
  // The active tab of a grouped entry (e.g. "Sanhita (IPC → BNS)" under Legal
  // Research), for the iPhone nav bar title.
  const tab = located.item.tabs?.find((t) => pathMatches(location.pathname, t.to))?.label;
  return { title: located.item.label, eyebrow: located.group.title, ...(tab ? { tab } : {}) };
}
