/**
 * Team chat's second way to put people on a case (POST /team-chat/matters/
 * :caseId/members) follows the rule of POST /cases/:id/people
 * (case-people.service, migration 0144): firm admins (matter.private) and the
 * case's lead only - not a Practice Group Lead or other "head" without
 * matter.private - and never on a case hidden from the caller, which stays
 * 404 (no assignee list, no adding anyone, themselves included).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { teamChatRouter } from '../../routes/team-chat.routes';
import { casesRouter } from '../../routes/cases.routes';
import { invalidatePermissionsCache } from '../permissions.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedUser, type SeededUser } from '../../__tests__/integration-fixtures';
import {
  addToCase, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp, type AccessFirm, type TestApp,
} from '../../__tests__/access-harness';

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/team-chat', teamChatRouter], ['/cases', casesRouter]]);
});
afterAll(() => app.close());

async function seed(label: string): Promise<AccessFirm & { pgl: SeededUser }> {
  const f = await seedAccessFirm(label);
  const pgl = await seedUser(f.firm.id, {
    role: 'Practice Group Lead', systemRole: 'Practice Group Lead', name: `PGL ${label}`,
  });
  invalidatePermissionsCache();
  return { ...f, pgl };
}

async function onCase(caseId: string, userId: string): Promise<string | null> {
  const [row] = await getIntegrationSql()<Array<{ role_on_case: string }>>`
    select role_on_case from case_assignments where case_id = ${caseId}::uuid and user_id = ${userId}::uuid`;
  return row?.role_on_case ?? null;
}

const add = (u: SeededUser, caseId: string, userId: string) =>
  app.call(u, 'POST', `/team-chat/matters/${caseId}/members`, { userId });

describe('team chat: adding people to a case', () => {
  it('a Practice Group Lead or an advocate who is not the lead cannot add anyone (themselves included)', async () => {
    const f = await seed('ChatHeads');
    const c = await newCase(f, 'ChatHeads A v B', f.advA);
    for (const u of [f.pgl, f.advB]) {
      const r = await app.call(u, 'GET', `/team-chat/matters/${c.id}`);
      expect(r.status).toBe(200);
      expect(r.json.canManageMembers).toBe(false);
      expect((await add(u, c.id, u.id)).status).toBe(403);
      expect((await add(u, c.id, f.admin2.id)).status).toBe(403);
    }
    expect(await onCase(c.id, f.pgl.id)).toBeNull();
    expect(await onCase(c.id, f.advB.id)).toBeNull();
    expect(await onCase(c.id, f.admin2.id)).toBeNull();
    // Same answer as the case page's People panel.
    const people = await app.call(f.pgl, 'GET', `/cases/${c.id}/people`);
    expect(people.status).toBe(200);
    expect(people.json.canManage).toBe(false);
    expect((await app.call(f.pgl, 'POST', `/cases/${c.id}/people`, { userId: f.pgl.id })).status).toBe(403);
  });

  it("the case's lead and a firm admin can; the person joins as a collaborator", async () => {
    const f = await seed('ChatLead');
    const c = await newCase(f, 'ChatLead A v B', f.advA);
    expect((await app.call(f.advA, 'GET', `/team-chat/matters/${c.id}`)).json.canManageMembers).toBe(true);
    const r = await add(f.advA, c.id, f.advB.id);
    expect(r.status).toBe(200);
    expect(r.json.assignees.map((a: { userId: string }) => a.userId)).toContain(f.advB.id);
    expect(await onCase(c.id, f.advB.id)).toBe('collaborator');

    expect((await app.call(f.admin, 'GET', `/team-chat/matters/${c.id}`)).json.canManageMembers).toBe(true);
    expect((await add(f.admin, c.id, f.pgl.id)).status).toBe(200);
    expect(await onCase(c.id, f.pgl.id)).toBe('collaborator');
    // Being added does not make the PGL a manager of the case.
    expect((await app.call(f.pgl, 'GET', `/team-chat/matters/${c.id}`)).json.canManageMembers).toBe(false);

    // Someone outside the firm can't be added.
    const other = await seedAccessFirm('ChatLeadOther');
    expect((await add(f.advA, c.id, other.advA.id)).status).toBe(422);
    expect(await onCase(c.id, other.advA.id)).toBeNull();
  });

  it('removing follows the same rule; anyone can leave', async () => {
    const f = await seed('ChatRemove');
    const c = await newCase(f, 'ChatRemove A v B', f.advA);
    await addToCase(c.id, f.advB.id);
    await addToCase(c.id, f.pgl.id);
    expect((await app.call(f.pgl, 'DELETE', `/team-chat/matters/${c.id}/members/${f.advB.id}`)).status).toBe(403);
    expect(await onCase(c.id, f.advB.id)).toBe('collaborator');
    expect((await app.call(f.pgl, 'DELETE', `/team-chat/matters/${c.id}/members/${f.pgl.id}`)).status).toBe(200);
    expect(await onCase(c.id, f.pgl.id)).toBeNull();
    expect((await app.call(f.admin, 'DELETE', `/team-chat/matters/${c.id}/members/${f.advB.id}`)).status).toBe(200);
    expect(await onCase(c.id, f.advB.id)).toBeNull();
  });

  it('a private case is 404 to everyone not on it, admins too, and nobody can add themselves', async () => {
    const f = await seed('ChatPrivate');
    const c = await newCase(f, 'ChatPrivate A v B', f.admin);
    await setPrivate(c.id);
    for (const u of [f.admin2, f.pgl, f.advA, f.advB]) {
      expect((await app.call(u, 'GET', `/team-chat/matters/${c.id}`)).status).toBe(404);
      expect((await add(u, c.id, u.id)).status).toBe(404);
      expect((await add(u, c.id, f.advA.id)).status).toBe(404);
      expect((await app.call(u, 'DELETE', `/team-chat/matters/${c.id}/members/${f.admin.id}`)).status).toBe(404);
      expect(await onCase(c.id, u.id)).toBeNull();
    }
    // Its lead (the admin who added it) adds someone, who then sees it.
    expect((await add(f.admin, c.id, f.advB.id)).status).toBe(200);
    const b = await app.call(f.advB, 'GET', `/team-chat/matters/${c.id}`);
    expect(b.status).toBe(200);
    expect(b.json).toMatchObject({ isMember: true, canManageMembers: false });
    // Still 404 to the others.
    expect((await app.call(f.admin2, 'GET', `/team-chat/matters/${c.id}`)).status).toBe(404);
  });

  it('"advocates see only their own cases": a case they are not on is 404 to a PGL', async () => {
    const f = await seed('ChatOwn');
    const c = await newCase(f, 'ChatOwn A v B', f.advA);
    await setOwnCasesOnly(f.firm.id);
    for (const u of [f.pgl, f.advB]) {
      expect((await app.call(u, 'GET', `/team-chat/matters/${c.id}`)).status).toBe(404);
      expect((await add(u, c.id, u.id)).status).toBe(404);
      expect(await onCase(c.id, u.id)).toBeNull();
    }
    // Admins still see (and manage) every case that is not private.
    expect((await app.call(f.admin2, 'GET', `/team-chat/matters/${c.id}`)).json.canManageMembers).toBe(true);
    expect((await add(f.admin2, c.id, f.advB.id)).status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/team-chat/matters/${c.id}`)).status).toBe(200);
  });
});
