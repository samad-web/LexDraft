// admin-v3-shell.md AC: the menu shows the groups, every item has a route, labels read "Group · Page".
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_NAV_GROUPS, adminLabelFor } from '../nav';

const appSource = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');

describe('admin-v3 A1: admin menu', () => {
  it('groups items under Insights, Clients & users, Sales, Operations, Configuration', () => {
    expect(ADMIN_NAV_GROUPS.map((g) => g.title)).toEqual(['Insights', 'Clients & users', 'Sales', 'Operations', 'Configuration']);
  });

  it('never links to a page without a route', () => {
    for (const item of ADMIN_NAV_GROUPS.flatMap((g) => g.items)) {
      if (item.to === '/admin') continue;
      const sub = item.to.replace('/admin/', '');
      expect(appSource, `${item.to} has no <Route>`).toContain(`path="${sub}"`);
    }
  });

  it('has unique ids and paths', () => {
    const items = ADMIN_NAV_GROUPS.flatMap((g) => g.items);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.to)).size).toBe(items.length);
  });

  it.each([
    ['/admin', 'Insights · Overview'],
    ['/admin/', 'Insights · Overview'],
    ['/admin/firms', 'Clients & users · Firms'],
    ['/admin/firms/0b6a6c1e-0000-4000-8000-000000000000', 'Clients & users · Firm detail'],
    ['/admin/errors', 'Operations · Error log'],
    ['/admin/sales', 'Sales · Pipeline'],
    ['/admin/sales/tasks', 'Sales · Tasks'],
    ['/admin/sales/wireflow', 'Sales · Wireflow'],
    ['/admin/sales/flows', 'Sales · WhatsApp flows'],
    ['/admin/sales/flows/0b6a6c1e-0000-4000-8000-000000000000', 'Sales · WhatsApp flow detail'],
    ['/admin/sales/templates', 'Sales · Message templates'],
    ['/admin/templates', 'Configuration · Templates'],
    ['/admin/demo-requests', 'Clients & users · Demo requests'],
    ['/admin/unknown', 'Platform admin'],
  ])('%s → %s', (path, label) => {
    expect(adminLabelFor(path)).toBe(label);
  });
});
