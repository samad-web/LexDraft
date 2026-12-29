/**
 * Owner 2026-12-30: a deadline is filed to the case picked for it (caseId),
 * on a real Postgres with the 0089 trigger and the 0144 visibility rules.
 * Needs TEST_DATABASE_URL (pnpm --filter @lexdraft/api test:integration).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limitationsRouter } from '../../routes/limitations.routes';
import { limitationsService } from '../limitations.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { asUser, newCase, seedAccessFirm, setPrivate, startApp, type TestApp } from '../../__tests__/access-harness';

let app: TestApp;
beforeAll(async () => { app = await startApp([['/limitations', limitationsRouter]]); });
afterAll(() => app.close());

const sql = () => getIntegrationSql();
const base = { cnr: '', filingType: 'Appeal against decree', forum: '', deadline: '2027-01-30', filedBy: 'RM' };
const caseIdOf = async (id: string) =>
  (await sql()<{ case_id: string | null }[]>`select case_id from limitations where id = ${id}::uuid`)[0]?.case_id ?? null;

describe('limitation filed to a picked case', () => {
  it('two cases with one title: each deadline stays on the case it was picked for, also after an edit', async () => {
    const f = await seedAccessFirm('LimPick');
    const one = await newCase(f, 'LimPick Ravi v State', f.advA);
    const two = await newCase(f, 'LimPick Ravi v State', f.advA);

    const a = await asUser(f.advA.id, () => limitationsService.create({ ...base, caseLabel: 'x', caseId: two.id }, f.firm.id));
    expect(a.caseId).toBe(two.id);
    expect(a.caseLabel).toBe(two.title);
    expect(a.cnr).toBe(two.cnr);
    expect(a.forum).toBe('City Civil Court');
    expect(await caseIdOf(a.id)).toBe(two.id);

    // Typed name only (older apps): ambiguous title -> unlinked, as before.
    const b = await asUser(f.advA.id, () => limitationsService.create({ ...base, caseLabel: one.title }, f.firm.id));
    expect(b.caseId).toBeNull();

    // Edit of a row linked to `two` under another name and no CNR: the new
    // name (the shared title) makes the 0089 trigger re-link by name and find
    // two cases; the picked case must still win.
    const [old] = await sql()<{ id: string }[]>`
      insert into limitations (firm_id, case_label, cnr, filing_type, deadline, case_id)
      values (${f.firm.id}::uuid, 'old typed name', '', 'Appeal', '2027-02-01', ${two.id}::uuid) returning id`;
    expect(await caseIdOf(old!.id)).toBe(two.id);
    const e = await asUser(f.advA.id, () => limitationsService.update(old!.id, { caseId: two.id }, f.firm.id));
    expect(e?.caseId).toBe(two.id);
    expect(e?.caseLabel).toBe(two.title);
    expect(await caseIdOf(old!.id)).toBe(two.id);

    // Move it to the other case of the same title.
    const m = await asUser(f.advA.id, () => limitationsService.update(a.id, { caseId: one.id }, f.firm.id));
    expect(m?.caseId).toBe(one.id);

    // Edit without caseId (older apps) keeps the link when the name is unchanged.
    const k = await asUser(f.advA.id, () => limitationsService.update(a.id, { forum: 'High Court' }, f.firm.id));
    expect(k?.caseId).toBe(one.id);
  });

  it("another firm's case is refused (404) and nothing is saved", async () => {
    const f = await seedAccessFirm('LimPickA');
    const g = await seedAccessFirm('LimPickB');
    const theirs = await newCase(g, 'LimPickB Theirs v X', g.advA);
    await expect(asUser(f.advA.id, () =>
      limitationsService.create({ ...base, caseLabel: 'y', caseId: theirs.id }, f.firm.id))).rejects.toMatchObject({ status: 404 });
    expect((await sql()`select 1 from limitations where firm_id = ${f.firm.id}::uuid`).length).toBe(0);
  });

  it('a private case the advocate is not on is refused (404); its lead can file to it', async () => {
    const f = await seedAccessFirm('LimPickPriv');
    const secret = await newCase(f, 'LimPickPriv Secret v State', f.advA);
    await setPrivate(secret.id);
    await expect(asUser(f.advB.id, () =>
      limitationsService.create({ ...base, caseLabel: 'z', caseId: secret.id }, f.firm.id))).rejects.toMatchObject({ status: 404 });
    const ok = await asUser(f.advA.id, () =>
      limitationsService.create({ ...base, caseLabel: 'z', caseId: secret.id }, f.firm.id));
    expect(ok.caseId).toBe(secret.id);
    await expect(asUser(f.advB.id, () =>
      limitationsService.update(ok.id, { caseId: secret.id }, f.firm.id))).rejects.toMatchObject({ status: 404 });
  });

  it('over HTTP: picked case 201, hidden or other firm 404, bad id 400, no caseId as before', async () => {
    const f = await seedAccessFirm('LimHttp');
    const g = await seedAccessFirm('LimHttpOther');
    const mine = await newCase(f, 'LimHttp Mine v State', f.admin);
    // A private case of the other admin: hidden from this one.
    const secret = await newCase(f, 'LimHttp Secret v State', f.admin2);
    await setPrivate(secret.id);
    const theirs = await newCase(g, 'LimHttp Theirs v X', g.advA);
    const body = { caseLabel: 'typed', filingType: 'Appeal', deadline: '2027-01-30' };

    const ok = await app.call(f.admin, 'POST', '/limitations', { ...body, caseId: mine.id });
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ caseId: mine.id, caseLabel: mine.title, cnr: mine.cnr, forum: 'City Civil Court' });
    expect((await app.call(f.admin, 'POST', '/limitations', { ...body, caseId: secret.id })).status).toBe(404);
    expect((await app.call(f.admin, 'POST', '/limitations', { ...body, caseId: theirs.id })).status).toBe(404);
    expect((await app.call(f.admin, 'POST', '/limitations', { ...body, caseId: 'not-a-uuid' })).status).toBe(400);

    const old = await app.call(f.admin, 'POST', '/limitations', { ...body, caseLabel: mine.title });
    expect(old.status).toBe(201);
    expect(old.json).toMatchObject({ caseLabel: mine.title, caseId: mine.id, cnr: '' }); // linked by the trigger, as before

    const edit = await app.call(f.admin, 'PATCH', `/limitations/${old.json.id}`, { caseId: theirs.id });
    expect(edit.status).toBe(404);
  });
});
