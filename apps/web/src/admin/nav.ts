import type { IconName } from '@lexdraft/ui';

// Admin menu (admin-v3-shell.md, regrouped in admin-command-center.md). One
// list feeds the sidebar and the top-bar title.

export interface AdminNavItem {
  id: string;
  label: string;
  icon: IconName;
  to: string;
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    title: 'Insights',
    items: [
      { id: 'overview', label: 'Overview', icon: 'dashboard', to: '/admin' },
      { id: 'live', label: 'Live users', icon: 'pulse', to: '/admin/live' },
      { id: 'traffic', label: 'Traffic & sources', icon: 'trend', to: '/admin/traffic' },
      { id: 'ai-usage', label: 'AI usage', icon: 'analytics', to: '/admin/ai-usage' },
    ],
  },
  {
    title: 'Leads & sales',
    items: [
      { id: 'sales-leads',       label: 'Leads',             icon: 'leads',   to: '/admin/sales/leads' },
      { id: 'sales',             label: 'Pipeline',          icon: 'cases',   to: '/admin/sales' },
      { id: 'sales-tasks',       label: 'Tasks',             icon: 'tasks',   to: '/admin/sales/tasks' },
      { id: 'sales-flows',       label: 'WhatsApp flows',    icon: 'chat',    to: '/admin/sales/flows' },
      { id: 'sales-templates',   label: 'WhatsApp templates', icon: 'mail',     to: '/admin/sales/templates' },
      { id: 'sales-automations', label: 'Automations',       icon: 'sparkle', to: '/admin/sales/automations' },
      { id: 'sales-wireflow',    label: 'Wireflow',          icon: 'map',     to: '/admin/sales/wireflow' },
      { id: 'sales-team',        label: 'Sales team',        icon: 'members', to: '/admin/sales-team' },
    ],
  },
  {
    title: 'Clients',
    items: [
      { id: 'firms',         label: 'Firms',         icon: 'building',  to: '/admin/firms' },
      { id: 'users',         label: 'Users',         icon: 'clients',   to: '/admin/users' },
      { id: 'billing',       label: 'Billing',       icon: 'invoices',  to: '/admin/billing' },
      { id: 'complimentary', label: 'Free accounts', icon: 'handshake', to: '/admin/complimentary' },
      { id: 'demo-requests', label: 'Demo requests', icon: 'calendar',  to: '/admin/demo-requests' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'errors', label: 'Error log', icon: 'flag',    to: '/admin/errors' },
      { id: 'audit',  label: 'Audit log', icon: 'archive', to: '/admin/audit' },
    ],
  },
  {
    title: 'Configuration',
    items: [
      { id: 'free-plan', label: 'Free launch', icon: 'settings',  to: '/admin/free-plan' },
      { id: 'switches',  label: 'Feature switches', icon: 'flag', to: '/admin/switches' },
      { id: 'templates', label: 'Document templates', icon: 'documents', to: '/admin/templates' },
      { id: 'team',      label: 'Team',        icon: 'members',   to: '/admin/team' },
    ],
  },
];

/**
 * Menu items whose page is built on another branch (merged separately).
 * Until then the link lands on the Overview. Remove an entry once its
 * <Route> is in App.tsx (admin/__tests__/nav.test.ts enforces the rest).
 */
export const ADMIN_PENDING_ROUTES: readonly string[] = [];

export interface AdminPage {
  group: string;
  title: string;
  /** True on a page under a menu item, e.g. one firm. */
  detail: boolean;
}

/**
 * Group and page title for the top bar. The longest matching path wins, so
 * /admin/sales/flows/:id is a flow, not a Pipeline detail.
 */
function bestNavMatch(pathname: string): { group: string; item: AdminNavItem; exact: boolean } | null {
  const path = pathname.replace(/\/+$/, '') || '/admin';
  let best: { group: string; item: AdminNavItem; exact: boolean } | null = null;
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      const exact = item.to === path;
      const under = item.to !== '/admin' && path.startsWith(item.to + '/');
      if ((exact || under) && (!best || item.to.length > best.item.to.length)) best = { group: group.title, item, exact };
    }
  }
  return best;
}

/**
 * The one menu item to highlight for a path: the longest match, so on
 * /admin/sales/leads only Leads lights up, not Pipeline (/admin/sales) too.
 */
export function activeNavId(pathname: string): string | null {
  return bestNavMatch(pathname)?.item.id ?? null;
}

export function adminPageFor(pathname: string): AdminPage {
  const best = bestNavMatch(pathname);
  if (!best) return { group: 'Platform admin', title: 'Admin console', detail: false };
  return best.exact
    ? { group: best.group, title: best.item.label, detail: false }
    : { group: best.group, title: `${best.item.label.replace(/s$/, '')} detail`, detail: true };
}

/** "Group · Page", e.g. "Clients · Firm detail" (window title, older callers). */
export function adminLabelFor(pathname: string): string {
  const p = adminPageFor(pathname);
  return p.group === 'Platform admin' ? 'Platform admin' : `${p.group} · ${p.title}`;
}
