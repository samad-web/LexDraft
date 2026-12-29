// legal-pack-email.md: /admin/legal-pack is superadmin-only; "Send again" is
// audited and goes through the service's manual_resend path.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminLegalPackResendResponse, AdminLegalPackSends } from '@lexdraft/types';
import { errorHandler } from '../../middleware/error';

const FIRM = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const row = {
  id: 'r1', user_id: USER, firm_id: FIRM, firm_name: 'Rao Chambers', email: 'asha@example.in', legal_version: '1.2',
  reason: 'manual_resend', status: 'sent', error: null, created_at: new Date('2026-12-29T10:00:00Z'), sent_at: new Date('2026-12-29T10:00:01Z'),
};
const h = vi.hoisted(() => ({
  audits: [] as Array<Record<string, unknown>>,
  listArgs: [] as unknown[],
  resend: vi.fn(),
}));

vi.mock('../../services/audit.service', () => ({ auditService: { write: vi.fn(async (a: Record<string, unknown>) => { h.audits.push(a); }) } }));
vi.mock('../../services/legal-pack-email.service', () => ({
  loadLegalDocument: vi.fn(async () => ({ ok: true, pdf: Buffer.from('%PDF-'), version: '1.2', effective: '16 November 2026' })),
  legalPackEmailService: {
    list: vi.fn(async (a: unknown) => { h.listArgs.push(a); return [row]; }),
    owner: vi.fn(async () => ({ user_id: USER, email: 'asha@example.in', name: 'Asha Rao' })),
    get: vi.fn(async () => row),
    resend: h.resend,
  },
}));

import { adminLegalPackRouter } from '../admin-legal-pack.routes';

let server: Server;
let base = '';
let who: 'superadmin' | 'user' | 'none' = 'superadmin';

beforeAll(() => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (who !== 'none') {
      (req as unknown as { user: unknown }).user = { id: '00000000-0000-4000-8000-000000000001', email: 'support@example.in', isSuperadmin: who === 'superadmin' };
    }
    next();
  });
  app.use('/admin/legal-pack', adminLegalPackRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/admin/legal-pack`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => {
  who = 'superadmin'; h.audits = []; h.listArgs = [];
  h.resend.mockReset();
  h.resend.mockResolvedValue({ status: 'sent', id: 'r1', error: null });
});

const post = (body: unknown) => fetch(`${base}/resend`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('access', () => {
  it.each([['none', 401], ['user', 403]] as const)('%s → %i on both endpoints', async (w, code) => {
    who = w;
    expect((await fetch(`${base}/sends`)).status).toBe(code);
    expect((await post({ userId: USER })).status).toBe(code);
    expect(h.resend).not.toHaveBeenCalled();
  });
});

describe('GET /sends', () => {
  it('lists the latest sends with the document status; ?firmId adds the owner', async () => {
    const res = await fetch(`${base}/sends?firmId=${FIRM}`);
    expect(res.status).toBe(200);
    const b = (await res.json()) as AdminLegalPackSends;
    expect(b.document).toEqual({ ready: true, version: '1.2', effective: '16 November 2026', error: null });
    expect(b.owner).toEqual({ userId: USER, email: 'asha@example.in', name: 'Asha Rao' });
    expect(b.items[0]).toEqual({
      id: 'r1', userId: USER, firmId: FIRM, firmName: 'Rao Chambers', email: 'asha@example.in', version: '1.2',
      reason: 'manual_resend', status: 'sent', error: null, createdAt: '2026-12-29T10:00:00.000Z', sentAt: '2026-12-29T10:00:01.000Z',
    });
    expect(h.listArgs).toEqual([{ firmId: FIRM, limit: 200 }]);
  });

  it('a bad firmId is a 400', async () => {
    expect((await fetch(`${base}/sends?firmId=nope`)).status).toBe(400);
  });
});

describe('POST /resend', () => {
  it('sends again and writes an audit row', async () => {
    const res = await post({ userId: USER });
    expect(res.status).toBe(200);
    const b = (await res.json()) as AdminLegalPackResendResponse;
    expect(b).toMatchObject({ status: 'sent', error: null, send: { id: 'r1', reason: 'manual_resend' } });
    expect(h.resend).toHaveBeenCalledWith(USER);
    expect(h.audits).toEqual([expect.objectContaining({
      action: 'legal_pack.resend', targetType: 'user', targetId: USER, actorEmail: 'support@example.in',
      payload: expect.objectContaining({ status: 'sent', firmId: FIRM, email: 'asha@example.in', sendId: 'r1' }),
    })]);
  });

  it('a failed resend is still audited and reported', async () => {
    h.resend.mockResolvedValue({ status: 'failed', id: 'r1', error: 'the mail server did not accept the email', retry: true });
    const b = (await (await post({ userId: USER })).json()) as AdminLegalPackResendResponse;
    expect(b).toMatchObject({ status: 'failed', error: 'the mail server did not accept the email' });
    expect(h.audits[0]!.payload).toMatchObject({ status: 'failed' });
  });

  it('unknown user 404 (not audited); extra fields or a bad id are refused', async () => {
    h.resend.mockResolvedValue(null);
    expect((await post({ userId: USER })).status).toBe(404);
    expect(h.audits).toHaveLength(0);
    expect((await post({ userId: 'x' })).status).toBe(400);
    expect((await post({ userId: USER, force: true })).status).toBe(400);
  });
});
