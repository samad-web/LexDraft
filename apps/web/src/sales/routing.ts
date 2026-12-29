import type { User } from '@lexdraft/types';
import type { SalesViewerRole } from '@lexdraft/types';
import { badgeText } from './chat/logic';

// Where /sales sits in the app (App.tsx) and which tabs each role gets.

export const isSalesPath = (pathname: string) => pathname === '/sales' || pathname.startsWith('/sales/');

/** Pages a sales account may still open outside /sales: the legal documents. */
const STAFF_OPEN = /^\/(?:privacy|terms|legal|refund-policy|contact)(?:\/|$)/;

/** Sales staff live in /sales: any other address sends them there. Null = stay. */
export function salesRedirect(pathname: string, user: Pick<User, 'salesRole'> | null | undefined): string | null {
  if (!user?.salesRole) return null;
  if (isSalesPath(pathname) || STAFF_OPEN.test(pathname)) return null;
  return '/sales';
}

/** Who may open the signed-in sales area: staff, and superadmins (as managers). */
export const canOpenSales = (user: Pick<User, 'salesRole' | 'isSuperadmin'> | null | undefined, actingAs = false) =>
  !!user && !actingAs && (!!user.salesRole || !!user.isSuperadmin);

export interface SalesTab {
  to: string;
  label: string;
  icon: 'home' | 'leads' | 'calendar' | 'flag' | 'members' | 'chat' | 'user';
  /** Matches the current page for these paths too. */
  also?: RegExp;
  managerOnly?: boolean;
  /** Reps only (managers reach their own page from Team). */
  repOnly?: boolean;
  /** Shows a count on the tab: 'chat' = unread team chat messages. */
  badge?: 'chat';
}

export const SALES_TABS: SalesTab[] = [
  { to: '/sales', label: 'Today', icon: 'home' },
  { to: '/sales/deals', label: 'Deals', icon: 'leads', also: /^\/sales\/leads\// },
  // Phase 2: the calendar replaces the meetings list (/sales/meetings redirects there).
  { to: '/sales/calendar', label: 'Calendar', icon: 'calendar', also: /^\/sales\/meetings/ },
  { to: '/sales/chat', label: 'Chat', icon: 'chat', badge: 'chat' },
  { to: '/sales/missed', label: 'Missed', icon: 'flag', managerOnly: true },
  { to: '/sales/team', label: 'Team', icon: 'members', managerOnly: true },
  { to: '/sales/me', label: 'Me', icon: 'user', repOnly: true },
];

export const tabsFor = (role: SalesViewerRole | undefined) => {
  const manager = role === 'manager' || role === 'owner';
  return SALES_TABS.filter((t) => (!t.managerOnly || manager) && (!t.repOnly || role === 'rep'));
};

export const tabActive = (t: SalesTab, pathname: string) =>
  t.to === '/sales' ? pathname === '/sales' || pathname === '/sales/' : pathname.startsWith(t.to) || !!t.also?.test(pathname);

/** The number on a tab ('' = none): unread chat messages on Chat. */
export function tabBadge(t: SalesTab, counts: { chat?: number | null | undefined }): string {
  return t.badge === 'chat' ? badgeText(counts.chat) : '';
}
