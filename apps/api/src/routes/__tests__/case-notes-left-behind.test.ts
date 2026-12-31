import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Owner 2026-12-30: the Notes page asks for notes left by former members in
// the background for every firm admin. An admin whose two-step login is not
// done gets an empty list (locked), not the 403 that opens the two-step
// dialog on the Notes page. Auth, permissions, the two-step rule and the
// service are faked.
const state = { admin: true, refusal: null as null | { status: number; body: { code: string } } };
vi.mock('../../middleware/auth', () => ({
  requireAuth: (req: { user?: unknown }, _res: unknown, next: () => void) => { req.user = { id: 'u1', role: 'Firm Admin' }; next(); },
}));
vi.mock('../../services/permissions.service', () => ({
  requireFeature: () => (_req: unknown, _res: unknown, next: () => void) => next(),
  userCan: vi.fn(async (_u: string, key: string) => (key === 'admin.users' ? state.admin : true)),
}));
vi.mock('../../services/mfa-policy.service', () => ({ adminMfaRefusal: vi.fn(async () => state.refusal) }));
vi.mock('../../services/tenant', () => ({ firmIdForUser: vi.fn(async () => 'f1') }));
vi.mock('../../services/case-notes.service', () => ({
  caseNotesService: { leftBehind: vi.fn(async () => [{ id: 'n1', body: 'secret text' }]) },
  noteKeyPrefix: () => '',
}));

import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { caseNotesRouter } from '../case-notes.routes';
import { caseNotesService } from '../../services/case-notes.service';

let server: Server;
let base = '';
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { user: unknown }).user = { id: 'u1', role: 'Firm Admin' }; next(); });
  app.use('/case-notes', caseNotesRouter);
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => { state.admin = true; state.refusal = null; vi.mocked(caseNotesService.leftBehind).mockClear(); });

const get = async () => { const r = await fetch(`${base}/case-notes/left-behind`); return { status: r.status, json: (await r.json()) as { items: unknown[]; locked?: string } }; };

describe('GET /case-notes/left-behind', () => {
  it('a firm admin with two-step login done gets the notes', async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.json.items).toHaveLength(1);
    expect(r.json.locked).toBeUndefined();
  });

  it('two-step login not done: 200 with an empty list and locked, never the 403 that opens the dialog; notes not read', async () => {
    for (const code of ['mfa_setup_required', 'mfa_verification_required']) {
      state.refusal = { status: 403, body: { code } };
      const r = await get();
      expect(r.status).toBe(200);
      expect(r.json).toEqual({ items: [], locked: code });
    }
    expect(caseNotesService.leftBehind).not.toHaveBeenCalled();
  });

  it('someone who is not a firm admin: 403, notes not read', async () => {
    state.admin = false;
    const r = await get();
    expect(r.status).toBe(403);
    expect(caseNotesService.leftBehind).not.toHaveBeenCalled();
  });
});
