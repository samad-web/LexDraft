/**
 * doc-sync: documents are filed under a matter by id, not only by its title.
 *
 * Before this, a document showed in a case only while its free-text label
 * equalled the case's current title: a typo, a rename, or a matter picked by
 * a different spelling hid it. These cover the link on create / edit, the
 * rename carrying documents + drafts along, and a saved draft's Word file
 * being replaced on each save instead of piling up copies.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { casesService } from '../cases.service';
import { documentsService } from '../documents.service';
import { draftsService } from '../drafts.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';

let firm: SeededFirm;
let other: SeededFirm;
let user: SeededUser;

let cnrSeq = 0;
const matter = (title: string, cnr = `TEST/DOC/${++cnrSeq}`) => ({
  cnr, title, court: 'City Civil Court', stage: 'Pleadings', client: 'Client', status: 'Active' as const,
  next: '', type: 'civil', visibleToClient: false,
});
const doc = (over: Record<string, unknown>) => ({ name: 'Plaint', type: 'Plaint', updated: 'just now', case: '', ...over });

beforeAll(async () => {
  firm = await seedFirm('Doc Link Firm');
  other = await seedFirm('Doc Link Other Firm');
  user = await seedUser(firm.id);
});

describe('documents carry their matter id', () => {
  it('a picked matter files the document under its id and title, whatever label was sent', async () => {
    const c = await casesService.create(matter('Mehta v. Skyline Developers'), firm.id);
    const d = await documentsService.create(doc({ case: 'mehta vs skyline', caseId: c.id }), firm.id);
    expect(d.caseId).toBe(c.id);
    expect(d.case).toBe('Mehta v. Skyline Developers');
  });

  it("another firm's matter id is ignored (falls back to the label)", async () => {
    const theirs = await casesService.create(matter('Their Matter'), other.id);
    const d = await documentsService.create(doc({ case: 'Loose label', caseId: theirs.id }), firm.id);
    expect(d.caseId).toBeNull();
    expect(d.case).toBe('Loose label');
  });

  it('a label alone links when exactly one live matter has that title', async () => {
    const c = await casesService.create(matter('Ravi v. State'), firm.id);
    const d = await documentsService.create(doc({ case: '  ravi V. STATE ' }), firm.id);
    expect(d.caseId).toBe(c.id);
  });

  it('editing the matter re-files the document; unfiling clears the link', async () => {
    const a = await casesService.create(matter('Edit From Matter'), firm.id);
    const b = await casesService.create(matter('Edit To Matter'), firm.id);
    const d = await documentsService.create(doc({ caseId: a.id }), firm.id);
    const moved = await documentsService.update(d.id!, firm.id, { case: 'whatever', caseId: b.id });
    expect(moved).toMatchObject({ caseId: b.id, case: 'Edit To Matter' });
    const unfiled = await documentsService.update(d.id!, firm.id, { case: '-' });
    expect(unfiled).toMatchObject({ caseId: null, case: '-' });
  });

  it('the list resolves old unlinked rows by title', async () => {
    const c = await casesService.create(matter('Old Unlinked Matter'), firm.id);
    const sql = getIntegrationSql();
    const [row] = await sql<Array<{ id: string }>>`
      insert into documents (firm_id, case_label, name, type, updated_label)
      values (${firm.id}::uuid, 'Old Unlinked Matter', 'Old file', 'Order', '-') returning id`;
    const listed = (await documentsService.list(firm.id)).find((x) => x.id === row!.id);
    expect(listed?.caseId).toBe(c.id);
  });
});

describe('renaming a matter carries its papers along', () => {
  it('moves linked + unlinked documents and drafts to the new title', async () => {
    const c = await casesService.create(matter('Sharma v. Union'), firm.id);
    const linked = await documentsService.create(doc({ caseId: c.id }), firm.id);
    const sql = getIntegrationSql();
    const [loose] = await sql<Array<{ id: string }>>`
      insert into documents (firm_id, case_label, name, type, updated_label)
      values (${firm.id}::uuid, 'sharma v. union', 'Loose', 'Notice', '-') returning id`;
    const draft = await draftsService.create({
      docType: 'Legal Notice', language: 'EN', tone: 'Professional', fields: {}, editedHtml: '', bodyText: 'x',
      matter: 'Sharma v. Union',
    } as never, { userId: user.id });

    await casesService.update(c.id, { title: 'Sharma v. Union of India' }, firm.id);

    const list = await documentsService.list(firm.id);
    expect(list.find((x) => x.id === linked.id)).toMatchObject({ case: 'Sharma v. Union of India', caseId: c.id });
    expect(list.find((x) => x.id === loose!.id)).toMatchObject({ case: 'Sharma v. Union of India', caseId: c.id });
    expect((await draftsService.get(draft.id, { userId: user.id }))?.matter).toBe('Sharma v. Union of India');
  });

  it('leaves unlinked papers alone when two matters shared the old title', async () => {
    const a = await casesService.create(matter('Twin Title'), firm.id);
    await casesService.create(matter('Twin Title'), firm.id);
    const sql = getIntegrationSql();
    const [loose] = await sql<Array<{ id: string }>>`
      insert into documents (firm_id, case_label, name, type, updated_label)
      values (${firm.id}::uuid, 'Twin Title', 'Ambiguous', 'Notice', '-') returning id`;
    await casesService.update(a.id, { title: 'Twin Title (Appeal)' }, firm.id);
    const [row] = await sql<Array<{ case_label: string; case_id: string | null }>>`
      select case_label, case_id from documents where id = ${loose!.id}::uuid`;
    expect(row).toEqual({ case_label: 'Twin Title', case_id: null });
  });

  it('an edit that does not touch the title moves nothing', async () => {
    const c = await casesService.create(matter('Stage Only Matter'), firm.id);
    const d = await documentsService.create(doc({ caseId: c.id }), firm.id);
    await casesService.update(c.id, { stage: 'Evidence' }, firm.id);
    expect((await documentsService.get(d.id!, firm.id))?.case).toBe('Stage Only Matter');
  });
});

describe("a saved draft's Word file", () => {
  it('is replaced on each save instead of adding a copy', async () => {
    const c = await casesService.create(matter('Draft Filing Matter'), firm.id);
    const draft = await draftsService.create({
      docType: 'Complaint', language: 'EN', tone: 'Professional', fields: {}, editedHtml: '', bodyText: 'x',
      matter: 'Draft Filing Matter',
    } as never, { userId: user.id });
    const file = (text: string) => ({
      name: 'Complaint', type: 'Complaint', updated: 'just now', case: c.title, caseId: c.id,
      fileName: 'Complaint.docx', fileMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileSize: text.length, fileBase64: Buffer.from(text).toString('base64'),
      createdBy: user.id, parentDocumentId: null, parentDraftId: draft.id,
    });
    const first = await documentsService.fileFromDraft(file('version one'), firm.id);
    const second = await documentsService.fileFromDraft(file('version two!'), firm.id);
    expect(second.id).toBe(first.id);
    const rows = (await documentsService.list(firm.id)).filter((x) => x.parentDraftId === draft.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ caseId: c.id, fileSize: 'version two!'.length });
  });
});
