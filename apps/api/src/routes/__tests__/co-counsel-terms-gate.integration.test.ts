/**
 * The co-counsel Terms gate end to end (co-counsel-lockdown.md, round 3):
 * real Postgres, real requireAuth, real plan state. A guest made from an
 * accept page without the Terms box gets 403 terms_required on the shared
 * matters until they agree, then the matter opens - without a plan.
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { coCounselRouter } from '../co-counsel.routes';
import { errorHandler } from '../../middleware/error';
import { casesService } from '../../services/cases.service';
import { coCounselService } from '../../services/co-counsel.service';
import { invalidatePlanStatusCache } from '../../services/plan-status.service';
import { TERMS_CONSENT_TYPE, TERMS_VERSION } from '../../lib/legal';

let server: Server;
let base = '';
const call = async (method: string, path: string, token?: string) => {
  const r = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  return { status: r.status, text: await r.text() };
};
const signupToken = (email: string, phone: string) => jwt.sign(
  { purpose: 'google-signup', google: { sub: `sub-${phone}`, email, name: 'Gate Guest', picture: null }, phone },
  `${process.env['JWT_SECRET']}:google-signup`, { expiresIn: '5m' },
);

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

describe('co-counsel Terms gate - real Postgres', () => {
  it('no Terms row: shared matters 403 terms_required; after agreeing they open, with no plan', async () => {
    const firm = await seedFirm('Gate Firm');
    const head = await seedUser(firm.id, { role: 'Managing Partner' });
    const base0 = { court: 'Madras HC', stage: 'Evidence', client: 'Client G', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };
    const caseId = (await casesService.create({ ...base0, cnr: 'CNR/GATE/1', title: 'Gate v. Terms' }, firm.id)).id;
    const phone = '+919876500021';
    const link = await coCounselService.requestHandover({
      caseId, firmId: firm.id, actor: { id: head.id, role: head.role, isSuperadmin: false },
      input: { target: { open: true, phone } },
    });
    // An accept page from before the Terms box: account made, nothing recorded.
    const res = await coCounselService.acceptByToken(link.shareToken!, {
      name: 'Gate Guest', signupToken: signupToken('gate-guest@integration.test', phone), password: 'Longenough1!',
    });
    const token = res.auth!.token;

    for (const p of ['/co-counsel/guest-cases', `/co-counsel/guest-cases/${caseId}`]) {
      const r = await call('GET', p, token);
      expect(r.status).toBe(403);
      expect(r.text).toContain('terms_required');
    }

    // Agreeing (what POST /me/dpdp/consent writes, then it clears the cache).
    await getIntegrationSql()`
      insert into consent_log (user_id, firm_id, consent_type, consent_version, granted)
      select id, firm_id, ${TERMS_CONSENT_TYPE}, ${TERMS_VERSION}, true from users where id = ${res.auth!.user.id}::uuid`;
    invalidatePlanStatusCache(res.auth!.user.id);

    const list = await call('GET', '/co-counsel/guest-cases', token);
    expect(list.status).toBe(200);
    expect(JSON.parse(list.text).items.map((c: { caseId: string }) => c.caseId)).toEqual([caseId]);
    expect((await call('GET', `/co-counsel/guest-cases/${caseId}`, token)).status).toBe(200);
    // Signed out stays 401.
    expect((await call('GET', '/co-counsel/guest-cases')).status).toBe(401);
  });
});
