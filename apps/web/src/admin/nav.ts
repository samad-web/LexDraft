import type { IconName } from '@lexdraft/ui';

// Admin v3 menu (build-docs/features/admin-v3-shell.md). One list feeds the
// sidebar and the top-bar breadcrumb. Items are added here as each admin v3
// screen ships, so the menu never links to a page that doesn't exist yet.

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
      { id: 'ai-usage', label: 'AI usage', icon: 'analytics', to: '/admin/ai-usage' },
    ],
  },
  {
    title: 'Clients & users',
    items: [
      { id: 'firms',   label: 'Firms',   icon: 'cases',    to: '/admin/firms' },
      { id: 'users',   label: 'Users',   icon: 'clients',  to: '/admin/users' },
      { id: 'billing', label: 'Billing', icon: 'invoices', to: '/admin/billing' },
      { id: 'demo-requests', label: 'Demo requests', icon: 'calendar', to: '/admin/demo-requests' },
    ],
  },
  {
    title: 'Sales',
    items: [
      { id: 'sales',            label: 'Pipeline',          icon: 'leads',    to: '/admin/sales' },
      { id: 'sales-wireflow',   label: 'Wireflow',          icon: 'map',      to: '/admin/sales/wireflow' },
      { id: 'sales-tasks',      label: 'Tasks',             icon: 'tasks',    to: '/admin/sales/tasks' },
      { id: 'sales-automations', label: 'Automations',      icon: 'sparkle',  to: '/admin/sales/automations' },
      { id: 'sales-flows',      label: 'WhatsApp flows',    icon: 'chat',     to: '/admin/sales/flows' },
      { id: 'sales-templates',  label: 'Message templates', icon: 'mail',     to: '/admin/sales/templates' },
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
      { id: 'templates', label: 'Templates',   icon: 'documents', to: '/admin/templates' },
      { id: 'team',      label: 'Team',        icon: 'clients',   to: '/admin/team' },
    ],
  },
];

/**
 * "Group · Page" for the top bar, e.g. "Clients & users · Firm detail".
 * The longest matching path wins, so /admin/sales/flows/:id is a flow detail,
 * not a Pipeline detail.
 */
export function adminLabelFor(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/admin';
  let best: { group: string; item: AdminNavItem; exact: boolean } | null = null;
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      const exact = item.to === path;
      const under = item.to !== '/admin' && path.startsWith(item.to + '/');
      if ((exact || under) && (!best || item.to.length > best.item.to.length)) best = { group: group.title, item, exact };
    }
  }
  if (!best) return 'Platform admin';
  return best.exact ? `${best.group} · ${best.item.label}` : `${best.group} · ${best.item.label.replace(/s$/, '')} detail`;
}
