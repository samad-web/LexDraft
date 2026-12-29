import { describe, expect, it } from 'vitest';
import { pushUrl } from '../push.service';
import { alertPath } from '../sales-team/alerts';

describe('push link (sales-team.md)', () => {
  it('keeps /app/<view> for everything else', () => {
    expect(pushUrl({ view: 'reminders' })).toBe('/app/reminders');
    expect(pushUrl({})).toBe('/app/dashboard');
    expect(pushUrl({ view: '/cases' })).toBe('/app/cases');
  });

  it('allows /sales and /admin/sales links only', () => {
    expect(pushUrl({ url: '/sales' })).toBe('/sales');
    expect(pushUrl({ url: '/sales/leads/abc' })).toBe('/sales/leads/abc');
    expect(pushUrl({ url: '/admin/sales?lead=abc' })).toBe('/admin/sales?lead=abc');
    for (const bad of ['https://evil.example/sales', '//evil.example/sales', '/salesforce', '/sales/../admin', '/admin', '/app/x', 'sales']) {
      expect(pushUrl({ url: bad, view: 'dashboard' }), bad).toBe('/app/dashboard');
    }
  });

  it('staff open /sales, a superadmin opens the admin pipeline', () => {
    expect(alertPath({ salesRole: 'rep' }, 'L1')).toBe('/sales/leads/L1');
    expect(alertPath({ salesRole: 'manager' }, null)).toBe('/sales');
    expect(alertPath({ salesRole: null }, 'L1')).toBe('/admin/sales?lead=L1');
    expect(alertPath({ salesRole: null }, null)).toBe('/admin/sales');
  });
});
