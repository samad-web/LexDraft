/**
 * Review item 11 (owner decision 2026-12-29): a draft filed to a case is
 * visible to everyone who can see that case (case-access.ts, migration 0144).
 * Teammates read it (and its Word copy) and change it only by "Make a copy";
 * editing, renaming, deleting and re-filing stay with the author plus firm
 * admins who can see the case. Unfiled drafts stay private. Someone who can't
 * see the draft always gets 404, never 403.
 */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SavedDraft } from '@lexdraft/types';
import { documentsRouter } from '../../routes/documents.routes';
import { draftsRouter } from '../../routes/drafts.routes';
import { documentsService } from '../documents.service';
import { draftsService } from '../drafts.service';
import { casesService } from '../cases.service';
import { creditService } from '../credit.service';
import { searchService } from '../search.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import {
  addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp,
  type TestApp,
} from '../../__tests__/access-harness';
import type { SeededUser } from '../../__tests__/integration-fixtures';

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/drafts', draftsRouter], ['/documents', documentsRouter]]);
});
afterAll(() => app.close());

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const body = (title: string, matter: string) => ({
  title, docType: 'Legal Notice', language: 'EN' as const, tone: 'Professional' as const, fields: { a: '1' },
  editedHtml: `<p>${title}</p>`, bodyText: title, matter,
});

/** advA leads two cases ("shared", "secret") and writes a draft in each, plus
 *  one filed to no case. Made with no viewer, as a job would. */
async function setup(label: string) {
  const f = await seedAccessFirm(label);
  const shared = await newCase(f, `${label} Shared v State`, f.advA);
  const secret = await newCase(f, `${label} Secret v State`, f.advA);
  const dShared = await draftsService.create(body('Shared notice', shared.title), { userId: f.advA.id });
  const dSecret = await draftsService.create(body('Secret notice', secret.title), { userId: f.advA.id });
  const dLoose = await draftsService.create(body('Loose notice', ''), { userId: f.advA.id });
  return { f, shared, secret, dShared, dSecret, dLoose };
}

async function listedDrafts(u: SeededUser): Promise<Array<{ id: string; draftReadOnly?: boolean; createdByName?: string }>> {
  const r = await app.call(u, 'GET', '/documents');
  expect(r.status).toBe(200);
  return r.json.items.filter((d: { kind?: string }) => d.kind === 'draft');
}

/** Every change to `id` answers `status` for `u`, and the draft is unchanged. */
async function expectNoChange(u: SeededUser, d: SavedDraft, status: 404 | 403) {
  const put = await app.call(u, 'PUT', `/drafts/${d.id}`, { ...body('Hacked', d.matter ?? ''), baseUpdatedAt: d.updatedAt });
  expect(put.status).toBe(status);
  if (status === 403) expect(put.json.error).toBe('draft_read_only');
  expect((await app.call(u, 'PUT', `/drafts/${d.id}`, body('Hacked', d.matter ?? ''))).status).toBe(status);
  expect((await app.call(u, 'PATCH', `/drafts/${d.id}/matter`, { matter: '' })).status).toBe(status);
  expect((await app.call(u, 'PUT', `/drafts/${d.id}/edited-file`, { paragraphs: ['x'] })).status).toBe(status);
  expect((await app.call(u, 'DELETE', `/drafts/${d.id}`)).status).toBe(status);
  const filed = await app.call(u, 'POST', '/documents', {
    name: 'Word', type: 'Legal Notice', updated: 'just now', case: d.matter ?? '', fromDraftId: d.id,
    fileName: 'w.docx', fileMime: DOCX_MIME, fileSize: 4, fileBase64: Buffer.from('word').toString('base64'),
  });
  expect(filed.status).toBe(status);
  const [row] = await getIntegrationSql()<Array<{ title: string; matter: string }>>`
    select title, matter from drafts where id = ${d.id}::uuid`;
  expect(row).toEqual({ title: d.title, matter: d.matter });
}

describe('a draft filed to a case, both controls off', () => {
  it('teammates read it (author + updated time shown) but cannot change it; unfiled drafts stay private', async () => {
    const s = await setup('DraftOff');
    for (const u of [s.f.advB, s.f.admin, s.f.admin2]) {
      const r = await app.call(u, 'GET', `/drafts/${s.dShared.id}`);
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({
        id: s.dShared.id, title: 'Shared notice', authorId: s.f.advA.id, authorName: s.f.advA.name, mine: false,
        updatedAt: expect.any(String),
      });
      const listed = await listedDrafts(u);
      expect(listed.map((d) => d.id)).toEqual(expect.arrayContaining([s.dShared.id, s.dSecret.id]));
      expect(listed.map((d) => d.id)).not.toContain(s.dLoose.id);
      expect(listed.find((d) => d.id === s.dShared.id)?.createdByName).toBe(s.f.advA.name);
      // "My drafts" is still only their own.
      const mine = await app.call(u, 'GET', '/drafts');
      expect(mine.json.items.map((d: SavedDraft) => d.id)).not.toContain(s.dShared.id);
      // The unfiled draft: 404 by id, for reading and for every change.
      expect((await app.call(u, 'GET', `/drafts/${s.dLoose.id}`)).status).toBe(404);
      expect((await app.call(u, 'POST', `/drafts/${s.dLoose.id}/copy`, {})).status).toBe(404);
      await expectNoChange(u, s.dLoose, 404);
    }

    // advB (an advocate) is read-only: 403 on every change, nothing changes.
    expect((await app.call(s.f.advB, 'GET', `/drafts/${s.dShared.id}`)).json.canEdit).toBe(false);
    expect((await listedDrafts(s.f.advB)).find((d) => d.id === s.dShared.id)?.draftReadOnly).toBe(true);
    await expectNoChange(s.f.advB, s.dShared, 403);

    // The author: theirs, editable, never marked read-only.
    const own = await app.call(s.f.advA, 'GET', `/drafts/${s.dLoose.id}`);
    expect(own.json).toMatchObject({ mine: true, canEdit: true });
    expect((await listedDrafts(s.f.advA)).find((d) => d.id === s.dShared.id)?.draftReadOnly).toBeUndefined();

    // A firm admin may edit and re-file it; the author stays the author.
    expect((await app.call(s.f.admin, 'GET', `/drafts/${s.dShared.id}`)).json.canEdit).toBe(true);
    const put = await app.call(s.f.admin, 'PUT', `/drafts/${s.dShared.id}`, body('Shared notice v2', s.shared.title));
    expect(put.status).toBe(200);
    expect(put.json.title).toBe('Shared notice v2');
    const [row] = await getIntegrationSql()<Array<{ user_id: string }>>`select user_id from drafts where id = ${s.dShared.id}::uuid`;
    expect(row!.user_id).toBe(s.f.advA.id);
    expect((await app.call(s.f.admin2, 'PATCH', `/drafts/${s.dShared.id}/matter`, { matter: s.secret.title })).status).toBe(200);
  });

  it('global search finds a teammate\'s shared draft (read-only, with its case) but not an unfiled one', async () => {
    const s = await setup('DraftSearch');
    const res = await asUser(s.f.advB.id, () => searchService.search(s.f.advB.id, 'notice'));
    const ids = res.drafts.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining([s.dShared.id, s.dSecret.id]));
    expect(ids).not.toContain(s.dLoose.id);
    expect(res.drafts.find((d) => d.id === s.dShared.id)).toMatchObject({ readOnly: true, caseId: s.shared.id });
    const own = await asUser(s.f.advA.id, () => searchService.search(s.f.advA.id, 'loose'));
    expect(own.drafts.map((d) => d.id)).toEqual([s.dLoose.id]);
    expect(own.drafts[0]!.readOnly).toBeUndefined();
  });

  it('a deleted case, or a case of another firm with the same title, shares nothing', async () => {
    const s = await setup('DraftGone');
    const other = await seedAccessFirm('DraftGoneOther');
    await newCase(other, s.shared.title, other.advA);
    expect((await app.call(other.advA, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(404);
    expect((await app.call(other.admin, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(404);
    expect((await listedDrafts(other.advA)).map((d) => d.id)).not.toContain(s.dShared.id);
    await getIntegrationSql()`update cases set deleted_at = now() where id = ${s.shared.id}::uuid`;
    expect((await app.call(s.f.advB, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(404);
    expect((await app.call(s.f.admin, 'DELETE', `/drafts/${s.dShared.id}`)).status).toBe(404);
    expect((await app.call(s.f.advA, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(200);
  });

  it('a malformed id is 404, not a server error', async () => {
    const s = await setup('DraftBadId');
    expect((await app.call(s.f.advA, 'GET', '/drafts/not-a-uuid')).status).toBe(404);
    expect((await app.call(s.f.advA, 'DELETE', '/drafts/not-a-uuid')).status).toBe(404);
  });
});

describe('a private case', () => {
  it('its drafts are 404 to everyone not on it (admins too); people put on it read them', async () => {
    const s = await setup('DraftPrivate');
    await setPrivate(s.secret.id);
    for (const u of [s.f.advB, s.f.admin, s.f.admin2]) {
      expect((await app.call(u, 'GET', `/drafts/${s.dSecret.id}`)).status).toBe(404);
      expect((await app.call(u, 'POST', `/drafts/${s.dSecret.id}/copy`, {})).status).toBe(404);
      await expectNoChange(u, s.dSecret, 404);
      const listed = (await listedDrafts(u)).map((d) => d.id);
      expect(listed).not.toContain(s.dSecret.id);
      expect(listed).toContain(s.dShared.id);
      const found = await asUser(u.id, () => searchService.search(u.id, 'secret notice'));
      expect(found.drafts).toHaveLength(0);
    }
    // The author keeps it.
    expect((await app.call(s.f.advA, 'GET', `/drafts/${s.dSecret.id}`)).json.canEdit).toBe(true);

    // On the case: advB reads it (read-only); admin2 may now edit it.
    await addToCase(s.secret.id, s.f.advB.id, 'observer');
    await addToCase(s.secret.id, s.f.admin2.id);
    const b = await app.call(s.f.advB, 'GET', `/drafts/${s.dSecret.id}`);
    expect(b.status).toBe(200);
    expect(b.json.canEdit).toBe(false);
    await expectNoChange(s.f.advB, s.dSecret, 403);
    expect((await app.call(s.f.admin2, 'GET', `/drafts/${s.dSecret.id}`)).json.canEdit).toBe(true);
    expect((await app.call(s.f.admin2, 'PUT', `/drafts/${s.dSecret.id}`, body('Secret v2', s.secret.title))).status).toBe(200);
    // admin (not on it) still can't.
    expect((await app.call(s.f.admin, 'DELETE', `/drafts/${s.dSecret.id}`)).status).toBe(404);
  });
});

describe('"Advocates see only their own cases"', () => {
  it('an advocate sees drafts only on their own cases; admins see every non-private one', async () => {
    const s = await setup('DraftOwn');
    await setOwnCasesOnly(s.f.firm.id);
    expect((await app.call(s.f.advB, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(404);
    await expectNoChange(s.f.advB, s.dShared, 404);
    expect((await listedDrafts(s.f.advB)).map((d) => d.id)).not.toContain(s.dShared.id);
    for (const u of [s.f.admin, s.f.admin2]) {
      const r = await app.call(u, 'GET', `/drafts/${s.dShared.id}`);
      expect(r.status).toBe(200);
      expect(r.json.canEdit).toBe(true);
    }
    await addToCase(s.shared.id, s.f.advB.id);
    expect((await app.call(s.f.advB, 'GET', `/drafts/${s.dShared.id}`)).status).toBe(200);
    expect((await app.call(s.f.advB, 'GET', `/drafts/${s.dSecret.id}`)).status).toBe(404);
  });
});

describe('the Word copy and "Make a copy"', () => {
  it("a teammate can download the shared draft's Word copy", async () => {
    const s = await setup('DraftWord');
    const filed = await app.call(s.f.advA, 'POST', '/documents', {
      name: 'Shared notice', type: 'Legal Notice', updated: 'just now', case: s.shared.title, caseId: s.shared.id,
      fromDraftId: s.dShared.id, fileName: 'Shared notice.docx', fileMime: DOCX_MIME, fileSize: 4,
      fileBase64: Buffer.from('word').toString('base64'),
    });
    expect(filed.status).toBe(201);
    const r = await app.call(s.f.advB, 'GET', `/drafts/${s.dShared.id}`);
    expect(r.json.wordDocumentId).toBe(filed.json.id);
    expect((await app.call(s.f.advB, 'GET', `/documents/${filed.json.id}`)).status).toBe(200);
    // Saving again replaces that one Word copy (fileFromDraft), still one row.
    const again = await app.call(s.f.advA, 'POST', '/documents', {
      name: 'Shared notice', type: 'Legal Notice', updated: 'just now', case: s.shared.title, caseId: s.shared.id,
      fromDraftId: s.dShared.id, fileName: 'Shared notice.docx', fileMime: DOCX_MIME, fileSize: 5,
      fileBase64: Buffer.from('word2').toString('base64'),
    });
    expect(again.json.id).toBe(filed.json.id);
    const docs = await asUser(s.f.advB.id, () => documentsService.list(s.f.firm.id));
    expect(docs.filter((d) => d.parentDraftId === s.dShared.id)).toHaveLength(1);
  });

  it('makes the teammate their own draft in the same case, charging no AI credits', async () => {
    const s = await setup('DraftCopy');
    const sql = getIntegrationSql();
    const counts = async () => (await sql<Array<{ n: number }>>`
      select ((select count(*) from credit_ledger where firm_id = ${s.f.firm.id}::uuid)
            + (select count(*) from ai_generations where firm_id = ${s.f.firm.id}::uuid)
            + (select count(*) from metered_drafts where firm_id = ${s.f.firm.id}::uuid))::int as n`)[0]!.n;
    const before = await counts();
    const balanceBefore = await creditService.balance(s.f.firm.id);

    const r = await app.call(s.f.advB, 'POST', `/drafts/${s.dShared.id}/copy`, {});
    expect(r.status).toBe(201);
    expect(r.json.id).not.toBe(s.dShared.id);
    expect(r.json.matter).toBe(s.shared.title);
    expect(r.json.bodyText).toBe('Shared notice');

    expect(await counts()).toBe(before);
    expect(await creditService.balance(s.f.firm.id)).toEqual(balanceBefore);

    // The copy is advB's own: editable by them, read-only to the author.
    const mine = await app.call(s.f.advB, 'GET', `/drafts/${r.json.id}`);
    expect(mine.json).toMatchObject({ mine: true, canEdit: true, authorId: s.f.advB.id });
    expect((await app.call(s.f.advB, 'PUT', `/drafts/${r.json.id}`, body('My version', s.shared.title))).status).toBe(200);
    expect((await app.call(s.f.advA, 'GET', `/drafts/${r.json.id}`)).json.canEdit).toBe(false);
    // The original is untouched.
    expect((await app.call(s.f.advA, 'GET', `/drafts/${s.dShared.id}`)).json.title).toBe('Shared notice');
    // Listed in advB's "My drafts".
    expect((await app.call(s.f.advB, 'GET', '/drafts')).json.items.map((d: SavedDraft) => d.id)).toContain(r.json.id);
  });
});

// ---- 0152: drafts.case_id ------------------------------------------------------

const caseIdOf = async (draftId: string) =>
  (await getIntegrationSql()<Array<{ case_id: string | null; matter: string }>>`
    select case_id, matter from drafts where id = ${draftId}::uuid`)[0];

describe('drafts linked to their case by id (0152)', () => {
  it('a draft is linked by its title when exactly one case has it; unfiled drafts are not', async () => {
    const s = await setup('DraftLink');
    expect(await caseIdOf(s.dShared.id)).toEqual({ case_id: s.shared.id, matter: s.shared.title });
    expect((await caseIdOf(s.dLoose.id))!.case_id).toBeNull();
    expect((await app.call(s.f.advA, 'GET', `/drafts/${s.dShared.id}`)).json.caseId).toBe(s.shared.id);
    // The Documents list carries the id, so the case page matches by it.
    const row = (await app.call(s.f.advB, 'GET', '/documents')).json.items.find((d: { id: string }) => d.id === s.dShared.id);
    expect(row).toMatchObject({ caseId: s.shared.id, case: s.shared.title });
  });

  it('a rename keeps the link, even onto a title a private case has', async () => {
    const s = await setup('DraftRename');
    const newTitle = `DraftRename Renamed v State ${Date.now()}`;
    const hidden = await newCase(s.f, newTitle, s.f.admin);
    await setPrivate(hidden.id);
    const renamed = await asUser(s.f.advA.id, () => casesService.update(s.shared.id, { title: newTitle }, s.f.firm.id));
    expect(renamed?.title).toBe(newTitle);
    expect(await caseIdOf(s.dShared.id)).toEqual({ case_id: s.shared.id, matter: newTitle });
    // Still shared with everyone who sees the renamed case, though a hidden case
    // has the same title (by title alone it would now be hidden from them).
    for (const u of [s.f.advB, s.f.admin2]) {
      const r = await app.call(u, 'GET', `/drafts/${s.dShared.id}`);
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ matter: newTitle, caseId: s.shared.id });
      expect((await listedDrafts(u)).map((d) => d.id)).toContain(s.dShared.id);
    }
    // A content save that sends the title again keeps it on the same case.
    const put = await app.call(s.f.advA, 'PUT', `/drafts/${s.dShared.id}`, body('Shared notice v2', newTitle));
    expect(put.status).toBe(200);
    expect(put.json.caseId).toBe(s.shared.id);
    // The private case's own drafts are untouched by the rename.
    expect((await caseIdOf(s.dSecret.id))!.case_id).toBe(s.secret.id);
  });

  it('two cases with the same title: each draft stays with its own case', async () => {
    const f = await seedAccessFirm('DraftTwin');
    const title = `DraftTwin Same v State ${Date.now()}`;
    const open = await newCase(f, title, f.advA);
    const closed = await newCase(f, title, f.admin);
    await setPrivate(closed.id);

    // Picked by id on save: the title is the case's.
    const a = await app.call(f.advA, 'POST', '/drafts', { ...body('Twin open notice', 'typo'), caseId: open.id });
    expect(a.status).toBe(201);
    expect(a.json).toMatchObject({ caseId: open.id, matter: title });
    const b = await app.call(f.admin, 'POST', '/drafts', { ...body('Twin closed notice', title), caseId: closed.id });
    expect(b.status).toBe(201);
    expect(b.json.caseId).toBe(closed.id);
    // By title alone the trigger can't tell them apart: no link, the title rule.
    const t = await app.call(f.advA, 'POST', '/drafts', body('Twin title notice', title));
    expect(t.status).toBe(201);
    expect((await caseIdOf(t.json.id))!.case_id).toBeNull();

    for (const u of [f.advB, f.admin2]) {
      expect((await app.call(u, 'GET', `/drafts/${a.json.id}`)).status).toBe(200);
      expect((await app.call(u, 'GET', `/drafts/${b.json.id}`)).status).toBe(404);
      await expectNoChange(u, b.json, 404);
      // Title-only draft: the hidden case has the title, so hidden (as before 0152).
      expect((await app.call(u, 'GET', `/drafts/${t.json.id}`)).status).toBe(404);
      const listed = (await listedDrafts(u)).map((d) => d.id);
      expect(listed).toContain(a.json.id);
      expect(listed).not.toContain(b.json.id);
      expect(listed).not.toContain(t.json.id);
      const found = await asUser(u.id, () => searchService.search(u.id, 'twin'));
      expect(found.drafts.map((d) => d.id)).toEqual([a.json.id]);
      expect(found.drafts[0]!.caseId).toBe(open.id);
    }
    expect((await app.call(f.advB, 'GET', `/drafts/${a.json.id}`)).json.canEdit).toBe(false);
    expect((await app.call(f.admin2, 'GET', `/drafts/${a.json.id}`)).json.canEdit).toBe(true);
    // The private case's lead (its creator) still has theirs.
    expect((await app.call(f.admin, 'GET', `/drafts/${b.json.id}`)).json.caseId).toBe(closed.id);

    // A hidden case can't be picked: 404, nothing saved or moved.
    const before = (await getIntegrationSql()<Array<{ n: number }>>`
      select count(*)::int as n from drafts where firm_id = ${f.firm.id}::uuid`)[0]!.n;
    const sneak = await app.call(f.advB, 'POST', '/drafts', { ...body('Sneak', title), caseId: closed.id });
    expect(sneak).toMatchObject({ status: 404, json: { error: 'case_not_found' } });
    expect((await getIntegrationSql()<Array<{ n: number }>>`
      select count(*)::int as n from drafts where firm_id = ${f.firm.id}::uuid`)[0]!.n).toBe(before);
    expect((await app.call(f.advA, 'PATCH', `/drafts/${a.json.id}/matter`, { matter: title, caseId: closed.id })).status).toBe(404);
    expect((await app.call(f.advA, 'PUT', `/drafts/${a.json.id}`, { ...body('Moved', title), caseId: closed.id })).status).toBe(404);
    expect(await caseIdOf(a.json.id)).toEqual({ case_id: open.id, matter: title });

    // "Make a copy" stays in the same case by id (the shared title no longer blocks it).
    const copy = await app.call(f.advB, 'POST', `/drafts/${a.json.id}/copy`, {});
    expect(copy.status).toBe(201);
    expect(copy.json).toMatchObject({ caseId: open.id, matter: title });

    // Unfile, then re-file by id.
    const off = await app.call(f.advA, 'PATCH', `/drafts/${a.json.id}/matter`, { matter: '' });
    expect(off.status).toBe(200);
    expect(await caseIdOf(a.json.id)).toEqual({ case_id: null, matter: '' });
    expect((await app.call(f.advB, 'GET', `/drafts/${a.json.id}`)).status).toBe(404);
    const on = await app.call(f.advA, 'PATCH', `/drafts/${a.json.id}/matter`, { matter: title, caseId: open.id });
    expect(on.status).toBe(200);
    expect(on.json.caseId).toBe(open.id);
    expect((await app.call(f.advB, 'GET', `/drafts/${a.json.id}`)).status).toBe(200);
  });

  it("the author's own draft on a case they were taken off shows no case id", async () => {
    const s = await setup('DraftOffCase');
    await setPrivate(s.secret.id);
    await getIntegrationSql()`delete from case_assignments where case_id = ${s.secret.id}::uuid`;
    await getIntegrationSql()`update cases set created_by_user_id = ${s.f.admin.id}::uuid where id = ${s.secret.id}::uuid`;
    const r = await app.call(s.f.advA, 'GET', `/drafts/${s.dSecret.id}`);
    expect(r.status).toBe(200);
    expect(r.json.caseId).toBeNull();
  });

  it("a link to another firm's case is never kept", async () => {
    const s = await setup('DraftXFirm');
    const other = await seedAccessFirm('DraftXFirmOther');
    const theirs = await newCase(other, s.shared.title, other.advA);
    await getIntegrationSql()`update drafts set case_id = ${theirs.id}::uuid where id = ${s.dShared.id}::uuid`;
    // Re-resolved within the draft's own firm instead.
    expect((await caseIdOf(s.dShared.id))!.case_id).toBe(s.shared.id);
    await getIntegrationSql()`update drafts set case_id = ${theirs.id}::uuid where id = ${s.dLoose.id}::uuid`;
    expect((await caseIdOf(s.dLoose.id))!.case_id).toBeNull();
  });

  it('the migration backfills old drafts (unambiguous titles only, timestamps kept) and re-runs safely', async () => {
    const s = await setup('DraftBackfill');
    const twin = `DraftBackfill Twin v State ${Date.now()}`;
    await newCase(s.f, twin, s.f.advA);
    await newCase(s.f, twin, s.f.advB);
    const sql = getIntegrationSql();
    const dTwin = await draftsService.create(body('Twin notice', twin), { userId: s.f.advA.id });
    // Make them look like drafts saved before 0152.
    await sql`alter table drafts disable trigger trg_drafts_case_link`;
    await sql`alter table drafts disable trigger trg_drafts_updated`;
    await sql`update drafts set case_id = null, updated_at = '2026-01-02T03:04:05Z'
              where id in (${s.dShared.id}::uuid, ${s.dSecret.id}::uuid, ${dTwin.id}::uuid, ${s.dLoose.id}::uuid)`;
    await sql`alter table drafts enable trigger trg_drafts_updated`;
    await sql`alter table drafts enable trigger trg_drafts_case_link`;
    const file = await readFile(resolve(__dirname, '../../../migrations/0152_drafts_case_link_share_link_backfill.sql'), 'utf8');
    await sql.unsafe(file);
    await sql.unsafe(file);
    const rows = await sql<Array<{ id: string; case_id: string | null; updated_at: Date }>>`
      select id, case_id, updated_at from drafts
      where id in (${s.dShared.id}::uuid, ${s.dSecret.id}::uuid, ${dTwin.id}::uuid, ${s.dLoose.id}::uuid)`;
    const by = new Map(rows.map((r) => [r.id, r]));
    expect(by.get(s.dShared.id)!.case_id).toBe(s.shared.id);
    expect(by.get(s.dSecret.id)!.case_id).toBe(s.secret.id);
    expect(by.get(dTwin.id)!.case_id).toBeNull();
    expect(by.get(s.dLoose.id)!.case_id).toBeNull();
    for (const r of rows) expect(r.updated_at.toISOString()).toBe('2026-01-02T03:04:05.000Z');
  });
});
