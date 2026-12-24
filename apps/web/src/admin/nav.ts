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
      { id: 'nurture', label: 'WhatsApp nurture', icon: 'leads', to: '/admin/nurture' },
      { id: 'demo-requests', label: 'Demo requests', icon: 'calendar', to: '/admin/demo-requests' },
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

/** "Group · Page" for the top bar, e.g. "Clients & users · Firm detail". */
export function adminLabelFor(pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/admin';
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      if (item.to === path) return `${group.title} · ${item.label}`;
      if (item.to !== '/admin' && path.startsWith(item.to + '/')) return `${group.title} · ${item.label.replace(/s$/, '')} detail`;
    }
  }
  return 'Platform admin';
}
