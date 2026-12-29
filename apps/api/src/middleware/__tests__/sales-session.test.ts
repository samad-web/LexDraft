import { describe, expect, it } from 'vitest';
import { salesSessionAllowed } from '../auth';

const at = (full: string, method = 'GET') => {
  // Express splits the mount path (baseUrl) from the rest (path); any split works.
  const i = full.indexOf('/', 5);
  return { baseUrl: i > 0 ? full.slice(0, i) : full, path: i > 0 ? full.slice(i) : '/', method };
};

describe('sales staff sessions (sales-team.md)', () => {
  it.each([
    '/api/sales/today', '/api/sales', '/api/sales/leads/123/messages',
    '/api/auth/sign-out', '/api/me/mfa/enroll/start', '/api/me/mfa/verify',
    '/api/notifications/push/subscription', '/api/notifications/push/key',
  ])('may use %s', (p) => expect(salesSessionAllowed(at(p, 'POST'))).toBe(true));

  it('may read GET /api/me but not change it', () => {
    expect(salesSessionAllowed({ baseUrl: '/api/me', path: '/', method: 'GET' })).toBe(true);
    expect(salesSessionAllowed({ baseUrl: '/api/me', path: '/preferences', method: 'PATCH' })).toBe(false);
  });

  it.each([
    '/api/cases', '/api/cases/1', '/api/admin/sales', '/api/admin', '/api/admin/sales-team/staff',
    '/api/team-chat/stream', '/api/leads', '/api/documents/x', '/api/notifications', '/api/me/usage',
    '/api/salesx', '/api/sales-report', '/api/exports', '/api/firm',
  ])('may not use %s', (p) => expect(salesSessionAllowed(at(p))).toBe(false));
});
