// UX review round 4: POST /admin/impersonate/end must reach the end handler (and write the
// user.impersonate.end audit row), not the /impersonate/:userId start route.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ start: [] as unknown[][], end: [] as unknown[][] }));
vi.mock('../../services/impersonation.service', () => ({
  impersonationService: {
    start: async (...a: unknown[]) => { calls.start.push(a); return { token: 't' }; },
    end: async (...a: unknown[]) => { calls.end.push(a); },
  },
}));

import { adminRouter } from '../admin.routes';

let server: Server;
let base = '';
const target = '7d3c1c0e-2f7a-4d1b-9a43-0d6b2b9a1e11';

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: 'admin-1', email: 'owner@difai.test' }; next(); });
  app.use('/admin', adminRouter);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

describe('POST /admin/impersonate/end', () => {
  it('ends (and audits) the act-as session; it is not read as a user id', async () => {
    const res = await fetch(`${base}/impersonate/end`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ targetUserId: target }) });
    expect(res.status).toBe(204);
    expect(calls.end).toEqual([[{ id: 'admin-1', email: 'owner@difai.test' }, target]]);
    expect(calls.start).toEqual([]);
  });
  it('starting act-as still works', async () => {
    const res = await fetch(`${base}/impersonate/${target}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(200);
    expect(calls.start.at(-1)?.[0]).toBe(target);
  });
});
