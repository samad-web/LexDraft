// admin-v3-shell.md AC: a malformed id on any admin route answers 400, never 500.
// The routers are mounted bare (no auth) because the check under test is the
// router's own param guard; auth is covered by the /admin mount in routes/index.ts.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminRouter } from '../admin.routes';
import { adminErrorsRouter } from '../admin-errors.routes';

let server: Server;
let base = '';

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use('/admin/errors', adminErrorsRouter);
  app.use('/admin', adminRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('admin-v3 A1: non-uuid ids are rejected with 400', () => {
  it.each([
    ['GET', '/firms/not-a-uuid'],
    ['PATCH', '/firms/1'],
    ['DELETE', '/firms/abc'],
    ['GET', '/firms/xyz/payments'],
    ['POST', '/firms/xyz/extend'],
    ['PATCH', '/users/42'],
    ['POST', '/users/42/reset-password'],
    ['POST', '/impersonate/nope'],
    ['PATCH', '/demo-requests/not-a-uuid'],
    ['GET', '/templates/t1'],
    ['GET', '/errors/e1'],
    ['POST', '/errors/e1/resolve'],
  ])('%s /admin%s → 400', async (method, path) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/^Invalid (id|userId)$/);
  });

  it('non-id params (free-plan switch key) are not uuid-checked', async () => {
    const res = await fetch(base + '/free-plan/switches/some_key', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{}' });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    expect(body.error ?? '').not.toMatch(/^Invalid key$/);
  });
});
