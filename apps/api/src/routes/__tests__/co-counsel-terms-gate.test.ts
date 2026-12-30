import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Signed-in co-counsel routes skip the plan check but not the Terms check
// (co-counsel-lockdown.md, round 3). Auth, plan state and the service are faked.
const state = { termsAccepted: true as boolean | undefined };
vi.mock('../../middleware/auth', () => ({
  requireAuth: (req: { user?: unknown; headers: Record<string, string> }, _res: unknown, next: () => void) => {
    req.user = { id: req.headers['x-user'] ?? 'u1', role: 'Solo Advocate', isSuperadmin: req.headers['x-super'] === '1' };
    next();
  },
}));
vi.mock('../../services/plan-status.service', () => ({
  getPlanState: vi.fn(async () => ({ firmId: 'f1', planStatus: 'unpaid', onboarded: false, termsAccepted: state.termsAccepted })),
  evaluatePlanState: vi.fn(),
}));
vi.mock('../../services/co-counsel.service', () => ({
  coCounselService: {
    listGuestCases: vi.fn(async () => [{ caseId: 'c1' }]),
    guestCaseDetail: vi.fn(async () => ({ summary: {} })),
    acceptByTokenAsUser: vi.fn(async () => ({ grant: { caseId: 'c1' }, upsell: { eligible: true } })),
    lookupInviteByToken: vi.fn(async () => ({ caseTitle: 'X' })),
  },
}));
vi.mock('../../middleware/rateLimit', async (orig) => {
  const real = await orig<typeof import('../../middleware/rateLimit')>();
  return { ...real, tokenLookupLimiter: (_q: unknown, _s: unknown, next: () => void) => next() };
});

import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { coCounselRouter } from '../co-counsel.routes';
import { errorHandler } from '../../middleware/error';

let server: Server;
let base = '';
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/co-counsel', coCounselRouter);
  app.use(errorHandler);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { state.termsAccepted = true; });

const call = async (method: string, path: string, headers: Record<string, string> = {}) => {
  const r = await fetch(`${base}${path}`, { method, headers: { 'content-type': 'application/json', ...headers } });
  return { status: r.status, text: await r.text() };
};
const CASE = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(32);

describe('co-counsel Terms gate', () => {
  it('a guest who has not agreed gets 403 terms_required on the shared-matter routes', async () => {
    state.termsAccepted = false;
    for (const p of ['/co-counsel/guest-cases', `/co-counsel/guest-cases/${CASE}`]) {
      const r = await call('GET', p);
      expect(r.status).toBe(403);
      expect(r.text).toContain('terms_required');
    }
  });

  it('after agreeing (or with no Terms version to check) the routes open, unpaid or not', async () => {
    for (const v of [true, undefined]) {
      state.termsAccepted = v;
      expect((await call('GET', '/co-counsel/guest-cases')).status).toBe(200);
      expect((await call('GET', `/co-counsel/guest-cases/${CASE}`)).status).toBe(200);
    }
  });

  it('"accept as me" and the public link preview stay open before agreeing', async () => {
    state.termsAccepted = false;
    expect((await call('POST', `/co-counsel/accept/by-token/${TOKEN}/as-me`)).status).toBe(201);
    expect((await call('GET', `/co-counsel/accept/by-token/${TOKEN}`)).status).toBe(200);
  });

  it('superadmins are not stopped', async () => {
    state.termsAccepted = false;
    expect((await call('GET', '/co-counsel/guest-cases', { 'x-super': '1' })).status).toBe(200);
  });
});
