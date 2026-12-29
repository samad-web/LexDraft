/**
 * Shared fixtures for the case-visibility integration tests (migration 0144).
 *
 *   const f = await seedAccessFirm('Docs');      // admin, admin2, advA, advB
 *   const c = await newCase(f, 'A v B', f.advA); // advA adds it (and leads it)
 *   await asUser(f.advB.id, () => documentsService.list(f.firm.id));
 *   const app = await startApp([['/cases', casesRouter]]);
 *   const r = await app.call(f.advB, 'GET', `/cases/${c.id}`);  // 404
 *
 * Routers are mounted behind the real requireAuth, so HTTP calls run with
 * the signed-in user as the viewer exactly like production.
 */

import express, { type Router } from 'express';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { env } from '../env';
import { requireAuth } from '../middleware/auth';
import { errorHandler } from '../middleware/error';
import { invalidatePermissionsCache } from '../services/permissions.service';
import { runAsViewer } from '../services/case-access';
import { casesService } from '../services/cases.service';
import { getIntegrationSql } from './integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from './integration-fixtures';

export interface AccessFirm {
  firm: SeededFirm;
  /** Firm Admin (has matter.private). */
  admin: SeededUser;
  /** A second Firm Admin: must NOT see the first admin's private cases. */
  admin2: SeededUser;
  /** Two ordinary advocates (Associate). */
  advA: SeededUser;
  advB: SeededUser;
}

// The in-memory Postgres used by the integration run mixes up queries sent
// in parallel on separate connections; one connection keeps them in order.
// (db() reads this when it first connects, after the imports above.)
process.env['DB_POOL_MAX'] = process.env['DB_POOL_MAX'] || '1';

let seq = 0;

export async function seedAccessFirm(label: string): Promise<AccessFirm> {
  const firm = await seedFirm(`Access ${label} ${Date.now()}-${++seq}`, 'Firm');
  const sql = getIntegrationSql();
  await sql`update firms set plan_status = 'active' where id = ${firm.id}::uuid`;
  const admin = await seedUser(firm.id, { role: 'Firm Admin', systemRole: 'Firm Admin', name: `Admin ${label}` });
  const admin2 = await seedUser(firm.id, { role: 'Firm Admin', systemRole: 'Firm Admin', name: `Admin2 ${label}` });
  const advA = await seedUser(firm.id, { role: 'Associate', systemRole: 'Associate', name: `AdvA ${label}` });
  const advB = await seedUser(firm.id, { role: 'Associate', systemRole: 'Associate', name: `AdvB ${label}` });
  invalidatePermissionsCache();
  return { firm, admin, admin2, advA, advB };
}

let cnrSeq = 0;
/** A matter added by `creator` (who becomes its lead, as in the app). */
export async function newCase(
  f: AccessFirm,
  title: string,
  creator: SeededUser | null,
  over: Record<string, unknown> = {},
) {
  const c = await casesService.create({
    cnr: `TEST/ACC/${Date.now()}/${++cnrSeq}`, title, court: 'City Civil Court', stage: 'Pleadings',
    client: 'Access Client', status: 'Active', next: '', type: 'civil', visibleToClient: false, ...over,
  } as never, f.firm.id);
  if (creator) await casesService.makeCreatorLead(c.id, creator.id, f.firm.id);
  return c;
}

export async function setPrivate(caseId: string, isPrivate = true): Promise<void> {
  await getIntegrationSql()`update cases set is_private = ${isPrivate} where id = ${caseId}::uuid`;
}

export async function setOwnCasesOnly(firmId: string, on = true): Promise<void> {
  await getIntegrationSql()`update firms set own_cases_only = ${on} where id = ${firmId}::uuid`;
}

export async function addToCase(caseId: string, userId: string, role: 'lead' | 'collaborator' | 'observer' = 'collaborator'): Promise<void> {
  await getIntegrationSql()`
    insert into case_assignments (case_id, user_id, role_on_case)
    values (${caseId}::uuid, ${userId}::uuid, ${role})
    on conflict (case_id, user_id) do update set role_on_case = excluded.role_on_case`;
}

/** Run a service call as `userId` (the viewer the request would have). */
export function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  return runAsViewer(userId, fn);
}

export function tokenFor(u: { id: string; email: string; role: string }): string {
  return jwt.sign({ sub: u.id, email: u.email, role: u.role, isSuperadmin: false }, env.JWT_SECRET, { expiresIn: '10m' });
}

export interface TestApp {
  base: string;
  call: (u: SeededUser, method: string, path: string, body?: unknown) => Promise<{ status: number; json: any }>;
  close: () => Promise<void>;
}

export async function startApp(mounts: Array<[string, Router]>): Promise<TestApp> {
  const app = express();
  app.use(express.json());
  for (const [path, router] of mounts) app.use(path, requireAuth, router);
  app.use(errorHandler);
  const server: Server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    async call(u, method, path, body) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { authorization: `Bearer ${tokenFor(u)}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      return { status: res.status, json };
    },
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}
