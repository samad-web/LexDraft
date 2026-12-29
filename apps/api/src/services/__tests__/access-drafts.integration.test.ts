/**
 * Review item 11 (owner decision 2026-12-29): a draft filed to a case is
 * visible to everyone who can see that case (case-access.ts, migration 0144).
 * Teammates read it (and its Word copy) and change it only by "Make a copy";
 * editing, renaming, deleting and re-filing stay with the author plus firm
 * admins who can see the case. Unfiled drafts stay private. Someone who can't
 * see the draft always gets 404, never 403.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SavedDraft } from '@lexdraft/types';
import { documentsRouter } from '../../routes/documents.routes';
import { draftsRouter } from '../../routes/drafts.routes';
import { documentsService } from '../documents.service';
import { draftsService } from '../drafts.service';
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
