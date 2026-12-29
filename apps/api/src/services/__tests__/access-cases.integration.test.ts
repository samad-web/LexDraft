/**
 * Case visibility (migration 0144): the Private switch, the firm setting
 * "Advocates see only their own cases", People on this case, and task
 * assignees - on the cases API itself.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { casesRouter } from '../../routes/cases.routes';
import { firmRouter } from '../../routes/firm.routes';
import { casesService } from '../cases.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedUser } from '../../__tests__/integration-fixtures';
import { invalidatePermissionsCache } from '../permissions.service';
import {
  addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp,
  type AccessFirm, type TestApp,
} from '../../__tests__/access-harness';

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/cases', casesRouter], ['/firm', firmRouter]]);
});
afterAll(() => app.close());

const ids = (r: { json: { items: Array<{ id: string }> } }) => r.json.items.map((c) => c.id);

async function insertTask(f: AccessFirm, o: { caseId?: string | null; label: string; assignee: string; createdBy: string }) {
  await getIntegrationSql()`
    insert into tasks (firm_id, case_label, title, assignee, case_id, assignee_user_id, created_by_user_id)
    values (${f.firm.id}::uuid, ${o.label}, 'Do the thing', 'someone', ${o.caseId ?? null}, ${o.assignee}::uuid, ${o.createdBy}::uuid)`;
}

describe('both controls off (the default)', () => {
  it('every member sees every case, exactly as before', async () => {
    const f = await seedAccessFirm('Default');
    const a = await newCase(f, 'Default A v B', f.advA);
    const b = await newCase(f, 'Default C v D', f.advB);
    const none = await newCase(f, 'Default Nobody v X', null);
    for (const u of [f.admin, f.admin2, f.advA, f.advB]) {
      const list = await app.call(u, 'GET', '/cases');
      expect(list.status).toBe(200);
      expect(ids(list).sort()).toEqual([a.id, b.id, none.id].sort());
      expect((await app.call(u, 'GET', `/cases/${b.id}`)).status).toBe(200);
      expect((await app.call(u, 'GET', `/cases/${none.id}/acts`)).status).toBe(200);
    }
    // No request (a job) is not filtered either.
    expect((await casesService.list({ firmId: f.firm.id })).length).toBe(3);
    const v = await app.call(f.advA, 'GET', '/firm/case-visibility');
    expect(v.json).toEqual({ ownCasesOnly: false, canManage: false });
  });
});

describe('a private case', () => {
  it('is seen only by the people on it; others get 404 on every path', async () => {
    const f = await seedAccessFirm('Private');
    const secret = await newCase(f, 'Secret Holdings v State', f.advA);
    const open = await newCase(f, 'Open Matter v X', f.advB);

    // advB can't switch it (no matter.private), admin can; admin stays on it.
    expect((await app.call(f.advB, 'PUT', `/cases/${secret.id}/private`, { isPrivate: true })).status).toBe(403);
    const put = await app.call(f.admin, 'PUT', `/cases/${secret.id}/private`, { isPrivate: true });
    expect(put.status).toBe(200);
    expect(put.json.isPrivate).toBe(true);
    expect(put.json.people.map((p: { userId: string }) => p.userId).sort()).toEqual([f.admin.id, f.advA.id].sort());

    for (const u of [f.admin, f.advA]) {
      expect(ids(await app.call(u, 'GET', '/cases'))).toContain(secret.id);
      const one = await app.call(u, 'GET', `/cases/${secret.id}`);
      expect(one.status).toBe(200);
      expect(one.json.isPrivate).toBe(true);
    }
    for (const u of [f.advB, f.admin2]) {
      const list = await app.call(u, 'GET', '/cases');
      expect(ids(list)).not.toContain(secret.id);
      expect(ids(list)).toContain(open.id);
      for (const [m, p, body] of [
        ['GET', `/cases/${secret.id}`, undefined],
        ['GET', `/cases/${secret.id}/acts`, undefined],
        ['GET', `/cases/${secret.id}/parties`, undefined],
        ['GET', `/cases/${secret.id}/timeline`, undefined],
        ['GET', `/cases/${secret.id}/lead`, undefined],
        ['GET', `/cases/${secret.id}/people`, undefined],
        ['GET', `/cases/${secret.id}/pipeline`, undefined],
        ['PATCH', `/cases/${secret.id}`, { court: 'Hacked' }],
        ['DELETE', `/cases/${secret.id}`, undefined],
        ['POST', `/cases/${secret.id}/people`, { userId: u.id }],
        ['PUT', `/cases/${secret.id}/private`, { isPrivate: false }],
      ] as const) {
        const r = await app.call(u, m, p, body);
        // 404, never 403: existence doesn't leak (the case check runs
        // before the feature check, so even PUT /private is 404 for advB).
        expect([m, p, r.status]).toEqual([m, p, 404]);
      }
    }
    // Nothing was changed by the refused calls.
    const still = await asUser(f.advA.id, () => casesService.get(secret.id, f.firm.id));
    expect(still?.court).toBe('City Civil Court');
    // Service level, as each user.
    expect(await asUser(f.advB.id, () => casesService.get(secret.id, f.firm.id))).toBeUndefined();
    expect(await asUser(f.admin2.id, () => casesService.update(secret.id, { court: 'X' }, f.firm.id))).toBeUndefined();
    expect(await asUser(f.admin2.id, () => casesService.remove(secret.id, f.firm.id))).toBe(false);
  });

  it('people on the case: the lead adds and removes; a member cannot; the lead stays', async () => {
    const f = await seedAccessFirm('People');
    const c = await newCase(f, 'People Matter v Y', f.advA);
    await setPrivate(c.id);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(404);

    const add = await app.call(f.advA, 'POST', `/cases/${c.id}/people`, { userId: f.advB.id });
    expect(add.status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(200);

    // advB is on it but not lead/admin: may not add others.
    const nope = await app.call(f.advB, 'POST', `/cases/${c.id}/people`, { userId: f.admin2.id });
    expect(nope.status).toBe(403);
    const list = await app.call(f.advB, 'GET', `/cases/${c.id}/people`);
    expect(list.json.canManage).toBe(false);
    expect(list.json.people.find((p: { userId: string }) => p.userId === f.advA.id).onCaseAs).toBe('lead');

    // Someone outside the firm can't be added.
    const other = await seedAccessFirm('People Other');
    expect((await app.call(f.advA, 'POST', `/cases/${c.id}/people`, { userId: other.advA.id })).status).toBe(422);

    // The lead can't be removed (hand over first).
    expect((await app.call(f.advA, 'DELETE', `/cases/${c.id}/people/${f.advA.id}`)).status).toBe(422);
    const rm = await app.call(f.advA, 'DELETE', `/cases/${c.id}/people/${f.advB.id}`);
    expect(rm.status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(404);

    // Making it public again opens it to everyone.
    await addToCase(c.id, f.admin2.id);
    expect((await app.call(f.admin2, 'PUT', `/cases/${c.id}/private`, { isPrivate: false })).status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(200);
  });

  it('handing over the lead follows the same rule: a firm head on the case cannot bring someone in', async () => {
    const f = await seedAccessFirm('Lead');
    const pgl = await seedUser(f.firm.id, { role: 'Practice Group Lead', systemRole: 'Practice Group Lead', name: 'PGL Lead' });
    invalidatePermissionsCache();
    const c = await newCase(f, 'Lead Private v Q', f.advA);
    await setPrivate(c.id);
    await addToCase(c.id, pgl.id);

    // On the case, a firm head, but not an admin: may not hand it to advB.
    const no = await app.call(pgl, 'PUT', `/cases/${c.id}/lead`, { userId: f.advB.id });
    expect(no.status).toBe(403);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(404);
    // ...nor take it over.
    expect((await app.call(pgl, 'PUT', `/cases/${c.id}/lead`, { userId: pgl.id })).status).toBe(403);
    // Not on the case: 404, as everywhere else.
    expect((await app.call(f.advB, 'PUT', `/cases/${c.id}/lead`, { userId: f.advB.id })).status).toBe(404);

    // The lead hands it over; the new lead sees it.
    const ok = await app.call(f.advA, 'PUT', `/cases/${c.id}/lead`, { userId: f.advB.id });
    expect(ok.status).toBe(200);
    expect((await app.call(f.advB, 'GET', `/cases/${c.id}`)).status).toBe(200);
    // An admin on the case may too.
    await addToCase(c.id, f.admin.id);
    expect((await app.call(f.admin, 'PUT', `/cases/${c.id}/lead`, { userId: pgl.id })).status).toBe(200);

    // An open case: a firm head still reassigns it, as before.
    const open = await newCase(f, 'Lead Open v R', f.advA);
    expect((await app.call(pgl, 'PUT', `/cases/${open.id}/lead`, { userId: f.advB.id })).status).toBe(200);
    // An ordinary member who is not the lead may not.
    expect((await app.call(f.advA, 'PUT', `/cases/${open.id}/lead`, { userId: f.advA.id })).status).toBe(403);
  });

  it('a hidden case is also hidden in the trash and cannot be restored', async () => {
    const f = await seedAccessFirm('Trash');
    const c = await newCase(f, 'Trash Matter v Z', f.advA);
    await setPrivate(c.id);
    expect(await asUser(f.advA.id, () => casesService.remove(c.id, f.firm.id))).toBe(true);
    const seen = await asUser(f.advA.id, () => casesService.listDeleted(f.firm.id));
    expect(seen.map((x) => x.id)).toContain(c.id);
    const hidden = await asUser(f.admin2.id, () => casesService.listDeleted(f.firm.id));
    expect(hidden.map((x) => x.id)).not.toContain(c.id);
    expect(await asUser(f.admin2.id, () => casesService.restore(c.id, f.firm.id))).toBe(false);
    expect((await app.call(f.admin2, 'POST', `/cases/${c.id}/restore`)).status).toBe(404);
  });
});

describe('"Advocates see only their own cases"', () => {
  it('advocates see their own; admins see every non-private case; only admins switch it', async () => {
    const f = await seedAccessFirm('Own');
    const a = await newCase(f, 'Own A v B', f.advA);
    const b = await newCase(f, 'Own C v D', f.advB);
    const nobody = await newCase(f, 'Own Nobody v E', null);
    const priv = await newCase(f, 'Own Private v F', f.admin);
    await setPrivate(priv.id);

    expect((await app.call(f.advA, 'PUT', '/firm/case-visibility', { ownCasesOnly: true })).status).toBe(403);
    const on = await app.call(f.admin, 'PUT', '/firm/case-visibility', { ownCasesOnly: true });
    expect(on.status).toBe(200);
    expect((await app.call(f.advA, 'GET', '/firm/case-visibility')).json.ownCasesOnly).toBe(true);

    expect(ids(await app.call(f.advA, 'GET', '/cases'))).toEqual([a.id]);
    expect(ids(await app.call(f.advB, 'GET', '/cases'))).toEqual([b.id]);
    expect((await app.call(f.advA, 'GET', `/cases/${b.id}`)).status).toBe(404);
    expect((await app.call(f.advA, 'GET', `/cases/${nobody.id}`)).status).toBe(404);
    expect(ids(await app.call(f.admin, 'GET', '/cases')).sort()).toEqual([a.id, b.id, nobody.id, priv.id].sort());
    expect(ids(await app.call(f.admin2, 'GET', '/cases')).sort()).toEqual([a.id, b.id, nobody.id].sort());

    // A collaborator / observer counts as on the case.
    await addToCase(nobody.id, f.advA.id, 'observer');
    expect(ids(await app.call(f.advA, 'GET', '/cases')).sort()).toEqual([a.id, nobody.id].sort());

    // Off again: everyone sees all non-private cases.
    await setOwnCasesOnly(f.firm.id, false);
    expect(ids(await app.call(f.advB, 'GET', '/cases')).sort()).toEqual([a.id, b.id, nobody.id].sort());
  });

  it('a task assigned by an admin or by someone on the case opens it; a self-made task does not', async () => {
    const f = await seedAccessFirm('Tasks');
    await setOwnCasesOnly(f.firm.id);
    const a = await newCase(f, 'Task Case A v B', f.advA);
    const nobody = await newCase(f, 'Task Nobody v C', null);
    const priv = await newCase(f, 'Task Private v D', f.advA);
    await setPrivate(priv.id);

    // advB makes a task on a case they can't see, assigned to themselves.
    await insertTask(f, { caseId: nobody.id, label: nobody.title, assignee: f.advB.id, createdBy: f.advB.id });
    // ... and one by label only (the 0089 trigger fills case_id).
    await insertTask(f, { label: priv.title, assignee: f.advB.id, createdBy: f.advB.id });
    expect(ids(await app.call(f.advB, 'GET', '/cases'))).toEqual([]);

    // admin2 is not on the private case: a task from them doesn't open it.
    await insertTask(f, { label: priv.title, assignee: f.advB.id, createdBy: f.admin2.id });
    expect((await app.call(f.advB, 'GET', `/cases/${priv.id}`)).status).toBe(404);

    // An admin assigns work on a (non-private) case: it opens.
    await insertTask(f, { caseId: nobody.id, label: nobody.title, assignee: f.advB.id, createdBy: f.admin.id });
    expect(ids(await app.call(f.advB, 'GET', '/cases'))).toEqual([nobody.id]);

    // The lead of the private case assigns work on it: it opens.
    await insertTask(f, { caseId: priv.id, label: priv.title, assignee: f.advB.id, createdBy: f.advA.id });
    expect(ids(await app.call(f.advB, 'GET', '/cases')).sort()).toEqual([nobody.id, priv.id].sort());
    const people = await app.call(f.advA, 'GET', `/cases/${priv.id}/people`);
    expect(people.json.people.find((p: { userId: string }) => p.userId === f.advB.id)?.onCaseAs).toBe('task');
    expect((await app.call(f.advB, 'GET', `/cases/${a.id}`)).status).toBe(404);
  });
});

describe('migration 0144', () => {
  it('re-runs safely and decides admins like the permission resolver', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const sql = getIntegrationSql();
    const text = readFileSync(join(__dirname, '../../../migrations/0144_case_access.sql'), 'utf8');
    await sql.unsafe(text);
    await sql.unsafe(text);

    const f = await seedAccessFirm('Migration');
    const isAdmin = async (id: string) =>
      (await sql<{ ok: boolean }[]>`select user_is_case_admin(${id}::uuid) as ok`)[0]!.ok;
    expect(await isAdmin(f.admin.id)).toBe(true);
    expect(await isAdmin(f.advA.id)).toBe(false);
    // A deny override takes it away; a grant override gives it (plan permitting).
    await sql`insert into user_feature_overrides (user_id, feature_key, decision)
              values (${f.admin2.id}::uuid, 'matter.private', 'deny')`;
    await sql`insert into user_feature_overrides (user_id, feature_key, decision)
              values (${f.advB.id}::uuid, 'matter.private', 'grant')`;
    expect(await isAdmin(f.admin2.id)).toBe(false);
    expect(await isAdmin(f.advB.id)).toBe(true);
    // Nothing applies in a firm with both controls off and no private case.
    const applies = async (id: string) =>
      (await sql<{ ok: boolean }[]>`select case_filter_applies(${id}::uuid) as ok`)[0]!.ok;
    expect(await applies(f.advA.id)).toBe(false);
    await setOwnCasesOnly(f.firm.id);
    expect(await applies(f.advA.id)).toBe(true);
    expect(await applies(f.admin.id)).toBe(false);
    // An unknown user is always filtered.
    expect(await applies('00000000-0000-0000-0000-000000000000')).toBe(true);
  });
});
