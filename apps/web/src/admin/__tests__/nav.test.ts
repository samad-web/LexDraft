// admin-v3-shell.md + admin-command-center.md: the menu reads like a product,
// every item has a route (or is waiting on another branch), titles are plain.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_GROUPS, ADMIN_PENDING_ROUTES, activeNavId, adminLabelFor, adminPageFor } from '../nav';

const appSource = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');
const items = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

describe('admin menu', () => {
  it('groups: Insights, Leads & sales, Clients, Operations, Configuration', () => {
    expect(ADMIN_NAV_GROUPS.map((g) => g.title)).toEqual(['Insights', 'Leads & sales', 'Clients', 'Operations', 'Configuration']);
  });

  it('starts with Overview, Live users, Traffic & sources', () => {
    expect(ADMIN_NAV_GROUPS[0]!.items.map((i) => i.label)).toEqual(['Overview', 'Live users', 'Traffic & sources', 'AI usage']);
  });

  it('has Leads and Free accounts', () => {
    expect(items.find((i) => i.to === '/admin/sales/leads')?.label).toBe('Leads');
    expect(items.find((i) => i.to === '/admin/complimentary')?.label).toBe('Free accounts');
  });

  it('never links to a page without a route, except pages on their way from another branch', () => {
    for (const item of items) {
      if (item.to === '/admin') continue;
      const sub = item.to.replace('/admin/', '');
      const routed = appSource.includes(`path="${sub}"`);
      if (ADMIN_PENDING_ROUTES.includes(item.to)) continue;
      expect(routed, `${item.to} has no <Route>`).toBe(true);
    }
  });

  it('pending entries are real menu items (drop them from the list once routed)', () => {
    for (const p of ADMIN_PENDING_ROUTES) expect(items.some((i) => i.to === p)).toBe(true);
  });

  it('has unique ids and paths', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.to)).size).toBe(items.length);
  });

  it.each([
    ['/admin', 'Insights', 'Overview'],
    ['/admin/', 'Insights', 'Overview'],
    ['/admin/live', 'Insights', 'Live users'],
    ['/admin/traffic', 'Insights', 'Traffic & sources'],
    ['/admin/firms', 'Clients', 'Firms'],
    ['/admin/firms/0b6a6c1e-0000-4000-8000-000000000000', 'Clients', 'Firm detail'],
    ['/admin/errors', 'Operations', 'Error log'],
    ['/admin/sales', 'Leads & sales', 'Pipeline'],
    ['/admin/sales/leads', 'Leads & sales', 'Leads'],
    ['/admin/sales/tasks', 'Leads & sales', 'Tasks'],
    ['/admin/sales/flows/0b6a6c1e-0000-4000-8000-000000000000', 'Leads & sales', 'WhatsApp flow detail'],
    ['/admin/complimentary', 'Clients', 'Free accounts'],
    ['/admin/unknown', 'Platform admin', 'Admin console'],
  ])('%s → %s / %s', (path, group, title) => {
    expect(adminPageFor(path)).toMatchObject({ group, title });
  });

  it('names the two kinds of template apart', () => {
    expect(items.find((i) => i.to === '/admin/sales/templates')?.label).toBe('WhatsApp templates');
    expect(items.find((i) => i.to === '/admin/templates')?.label).toBe('Document templates');
    expect(adminPageFor('/admin/sales/templates')).toMatchObject({ group: 'Leads & sales', title: 'WhatsApp templates' });
    expect(adminPageFor('/admin/templates')).toMatchObject({ group: 'Configuration', title: 'Document templates' });
  });

  it.each([
    ['/admin', 'overview'],
    ['/admin/sales', 'sales'],
    ['/admin/sales/', 'sales'],
    ['/admin/sales/leads', 'sales-leads'],
    ['/admin/sales/tasks', 'sales-tasks'],
    ['/admin/sales/flows/0b6a6c1e-0000-4000-8000-000000000000', 'sales-flows'],
    ['/admin/sales/wireflow', 'sales-wireflow'],
    ['/admin/firms/0b6a6c1e-0000-4000-8000-000000000000', 'firms'],
    ['/admin/unknown', null],
  ])('only one menu item is lit on %s → %s', (path, id) => {
    expect(activeNavId(path)).toBe(id);
  });

  it('label keeps the "Group · Page" form', () => {
    expect(adminLabelFor('/admin/demo-requests')).toBe('Clients · Demo requests');
    expect(adminLabelFor('/admin/nope')).toBe('Platform admin');
  });
});
