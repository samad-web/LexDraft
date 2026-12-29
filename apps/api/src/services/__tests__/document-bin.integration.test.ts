/**
 * Code review fixes, 2026-12-29 (migration 0139):
 *  - item 19b: deleting a document moves it to the Bin; every read leaves it
 *    out; Restore; Delete forever removes the file; 30-day purge
 *  - item 19a: a Munshi can't delete cases (matter.delete)
 *  - item 16: a Matter Intelligence upload shows in the case's Documents, on
 *    the same stored file, once
 *  - item 10: eCourts orders are filed into the case's Documents, once each
 */

import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const eco = vi.hoisted(() => ({
  history: null as unknown,
  pdfCalls: [] as string[],
  failFor: new Set<string>(),
}));
vi.mock('../ecourts.service', async (orig) => ({
  ...(await orig<typeof import('../ecourts.service')>()),
  lookupByCnr: vi.fn(async () => eco.history),
  fetchOrderPdf: vi.fn(async (input: { filename: string; cino: string }) => {
    eco.pdfCalls.push(input.filename);
    if (eco.failFor.has(input.filename)) throw new Error('eCourts did not return an order PDF (test)');
    return { bytes: Buffer.from(`%PDF-1.4 order ${input.filename}`), suggestedFilename: `${input.cino}_order.pdf` };
  }),
}));
// Audit writes are fire-and-forget; on the in-memory test Postgres they race
// the next query. They are not what these tests are about.
vi.mock('../audit.service', () => ({ auditService: { write: vi.fn(async () => undefined) } }));
vi.mock('../whatsapp.service', () => ({
  whatsappService: { sendTemplate: vi.fn(async () => undefined), sendText: vi.fn(async () => undefined) },
}));

import { casesService } from '../cases.service';
import { documentsService } from '../documents.service';
import { storage } from '../storage.service';
import { searchService } from '../search.service';
import { matterIntelService } from '../matter-intel.service';
import { syncCaseFromEcourts } from '../case-sync.service';
import { MAX_ORDER_ATTEMPTS } from '../ecourts-order-docs.service';
import { invalidatePermissionsCache, resolveFeatures } from '../permissions.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';

let firm: SeededFirm;
let user: SeededUser;
/** No role: only baseline features, so search runs just its documents query. */
let reader: SeededUser;
let seq = 0;
const matter = (title: string, cnr = `TEST/BIN/${++seq}`) => ({
  cnr, title, court: 'City Civil Court', stage: 'Pleadings', client: 'Client', status: 'Active' as const,
  next: '', type: 'civil', visibleToClient: false,
});
const withFile = (name: string, caseId: string, text = `${name} ${Math.random()}`) => ({
  name, type: 'Notice', updated: 'just now', case: '', caseId,
  fileName: `${name}.txt`, fileMime: 'text/plain', fileSize: Buffer.byteLength(text), fileBase64: Buffer.from(text).toString('base64'),
});
const fileExists = async (key: string) => !!(await storage().getObject(key).catch(() => null));

beforeAll(async () => {
  firm = await seedFirm('Bin Firm');
  user = await seedUser(firm.id, { role: 'Associate', systemRole: 'Associate' });
  reader = await seedUser(firm.id, { role: 'Reader' });
});

describe('the documents Bin', () => {
  it('a deleted document leaves every list, the case tab, search and file access, and comes back on Restore', async () => {
    const c = await casesService.create(matter('Binfold v. State'), firm.id);
    const d = await documentsService.create(withFile('Zygomatic notice', c.id), firm.id);
    const keep = await documentsService.create(withFile('Kept notice', c.id), firm.id);

    expect(await documentsService.remove(d.id!, firm.id)).toBe(true);
    expect(await documentsService.remove(d.id!, firm.id)).toBe(false); // already binned

    const listed = (await documentsService.list(firm.id)).map((x) => x.id);
    expect(listed).toContain(keep.id);
    expect(listed).not.toContain(d.id);
    expect(await documentsService.get(d.id!, firm.id)).toBeUndefined();
    expect(await documentsService.getStorageKey(d.id!, firm.id)).toBeNull();
    expect(await documentsService.update(d.id!, firm.id, { name: 'renamed' })).toBeUndefined();
    const text = await documentsService.caseDocumentText(c.title, firm.id, c.id);
    expect(text.items.map((i) => i.name)).toEqual(['Kept notice']);
    expect((await searchService.search(reader.id, 'Zygomatic')).documents).toHaveLength(0);

    const bin = await documentsService.listBin(firm.id);
    expect(bin.map((x) => x.id)).toContain(d.id);
    expect(bin.find((x) => x.id === d.id)?.deletedAt).toBeTruthy();

    expect(await documentsService.restore(d.id!, firm.id)).toBe(true);
    expect((await documentsService.list(firm.id)).map((x) => x.id)).toContain(d.id);
    expect((await searchService.search(reader.id, 'Zygomatic')).documents).toHaveLength(1);
    expect((await documentsService.listBin(firm.id)).map((x) => x.id)).not.toContain(d.id);
  });

  it('Delete forever works only from the Bin and removes the stored file', async () => {
    const c = await casesService.create(matter('Forever Matter'), firm.id);
    const d = await documentsService.create(withFile('Forever doc', c.id), firm.id);
    const key = d.storageKey!;
    expect(await fileExists(key)).toBe(true);

    expect(await documentsService.purge(d.id!, firm.id)).toBe(false); // live: refuse
    await documentsService.remove(d.id!, firm.id);
    expect(await fileExists(key)).toBe(true); // binned: file kept
    expect(await documentsService.purge(d.id!, firm.id)).toBe(true);
    expect(await fileExists(key)).toBe(false);
    const [row] = await getIntegrationSql()`select 1 from documents where id = ${d.id!}::uuid`;
    expect(row).toBeUndefined();
  });

  it('keeps a file another document still points at', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Shared File Matter'), firm.id);
    const a = await documentsService.create(withFile('Shared A', c.id), firm.id);
    const b = await documentsService.create({ name: 'Shared B', type: 'Notice', updated: 'just now', case: '', caseId: c.id }, firm.id);
    await sql`update documents set storage_key = ${a.storageKey!} where id = ${b.id!}::uuid`;
    await documentsService.remove(a.id!, firm.id);
    await documentsService.purge(a.id!, firm.id);
    expect(await fileExists(a.storageKey!)).toBe(true);
  });

  it('the daily sweep deletes forever what has been in the Bin for more than 30 days', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Sweep Matter'), firm.id);
    const old = await documentsService.create(withFile('Old binned', c.id), firm.id);
    const recent = await documentsService.create(withFile('Recent binned', c.id), firm.id);
    const live = await documentsService.create(withFile('Live doc', c.id), firm.id);
    await documentsService.remove(old.id!, firm.id);
    await documentsService.remove(recent.id!, firm.id);
    await sql`update documents set deleted_at = now() - interval '31 days' where id = ${old.id!}::uuid`;
    await sql`update documents set deleted_at = now() - interval '29 days' where id = ${recent.id!}::uuid`;

    expect(await documentsService.purgeExpired()).toBeGreaterThanOrEqual(1);
    const left = (await sql<Array<{ id: string }>>`
      select id from documents where id in (${old.id!}::uuid, ${recent.id!}::uuid, ${live.id!}::uuid)`).map((r) => r.id);
    expect(left).not.toContain(old.id);
    expect(left).toEqual(expect.arrayContaining([recent.id, live.id]));
    expect(await fileExists(old.storageKey!)).toBe(false);
    expect(await fileExists(recent.storageKey!)).toBe(true);
  });
});

describe('deleting a case (matter.delete)', () => {
  it('advocates and admins can, a Munshi (and a firm role built on Munshi) cannot, though all can open cases', async () => {
    const sql = getIntegrationSql();
    const f = await seedFirm('Delete Gate Firm', 'Practice');
    await sql`update firms set plan_status = 'active', selected_plan = 'associates', seats = 4, munshi_seats = 2 where id = ${f.id}::uuid`;
    const munshi = await seedUser(f.id, { role: 'Munshi', systemRole: 'Munshi' });
    const partner = await seedUser(f.id, { role: 'Partner', systemRole: 'Partner' });
    const associate = await seedUser(f.id, { role: 'Associate', systemRole: 'Associate' });
    const admin = await seedUser(f.id, { role: 'Managing Partner', systemRole: 'Firm Admin' });
    const clerk2 = await seedUser(f.id, { role: 'Office clerk' });
    const [custom] = await sql<Array<{ id: string }>>`
      insert into roles (firm_id, name, description, is_system, base_role_id)
      select ${f.id}::uuid, 'Office clerk', 'built on Munshi', false, id from roles where firm_id is null and name = 'Munshi'
      returning id`;
    await sql`update users set role_id = ${custom!.id}::uuid where id = ${clerk2.id}::uuid`;
    invalidatePermissionsCache();

    const has = async (id: string, k: string) => (await resolveFeatures(id)).features.includes(k as never);
    expect(await has(munshi.id, 'matter.create')).toBe(true);
    expect(await has(munshi.id, 'matter.delete')).toBe(false);
    expect(await has(clerk2.id, 'matter.delete')).toBe(false);
    expect(await has(partner.id, 'matter.delete')).toBe(true);
    // matter.delete follows matter.create for everyone else (an Associate has neither today).
    expect(await has(associate.id, 'matter.delete')).toBe(await has(associate.id, 'matter.create'));
    expect(await has(admin.id, 'matter.delete')).toBe(true);

    const solo = await seedFirm('Delete Gate Solo', 'Solo');
    const soloUser = await seedUser(solo.id, { role: 'Solo Advocate', systemRole: 'Solo Advocate' });
    invalidatePermissionsCache();
    expect(await has(soloUser.id, 'matter.delete')).toBe(true);
  });
});

describe('Matter Intelligence uploads in Documents', () => {
  const upload = (caseId: string, text: string, fileName = 'brief.txt') => matterIntelService.ingestUpload({
    firmId: firm.id, caseId, userId: user.id, userEmail: user.email,
    file: { buffer: Buffer.from(text), fileName, mimeType: 'text/plain' },
  });

  it('files the upload under the case, on the same stored file, once', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Intel Upload Matter'), firm.id);
    const text = `The agreement was signed on 3 March 2024 ${Math.random()}`;
    const md = await upload(c.id, text);

    const docs = await sql<Array<{ id: string; storage_key: string; case_id: string; created_by: string }>>`
      select id, storage_key, case_id, created_by from documents where case_id = ${c.id}::uuid`;
    expect(docs).toHaveLength(1);
    expect(docs[0]!.created_by).toBe(user.id);
    const [row] = await sql<Array<{ source_type: string; source_document_id: string; storage_ref: string }>>`
      select source_type::text, source_document_id, storage_ref from matter_documents where id = ${md.id}::uuid`;
    expect(row).toMatchObject({ source_type: 'matter_document', source_document_id: docs[0]!.id, storage_ref: docs[0]!.storage_key });
    expect((await documentsService.list(firm.id)).find((d) => d.id === docs[0]!.id)?.caseId).toBe(c.id);

    // Uploading the same bytes again adds nothing.
    await upload(c.id, text, 'brief-again.txt');
    expect((await sql`select 1 from documents where case_id = ${c.id}::uuid`).length).toBe(1);
    expect((await sql`select 1 from matter_documents where case_id = ${c.id}::uuid`).length).toBe(1);

    // Removing it from Intelligence keeps the document and its file.
    await matterIntelService.removeMatterDocument({ firmId: firm.id, id: md.id, userId: user.id, userEmail: user.email });
    expect(await documentsService.get(docs[0]!.id, firm.id)).toBeDefined();
    expect(await fileExists(docs[0]!.storage_key)).toBe(true);
  });

  it('a file already in the case Documents is reused, not stored again', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Intel Existing Matter'), firm.id);
    const text = `Legal notice dated 1 April 2024 ${Math.random()}`;
    const existing = await documentsService.create(withFile('Notice', c.id, text), firm.id);
    const md = await upload(c.id, text, 'notice.txt');
    expect((await sql`select 1 from documents where case_id = ${c.id}::uuid`).length).toBe(1);
    const [row] = await sql<Array<{ source_document_id: string }>>`select source_document_id from matter_documents where id = ${md.id}::uuid`;
    expect(row!.source_document_id).toBe(existing.id);
  });

  it('a quick study stays out of Documents', async () => {
    const sql = getIntegrationSql();
    const qs = await matterIntelService.createQuickStudy({ firmId: firm.id, userId: user.id, title: 'Scratch study' });
    await upload(qs.id, `scratch ${Math.random()}`);
    expect((await sql`select 1 from documents where case_id = ${qs.id}::uuid`).length).toBe(0);
    const [row] = await sql<Array<{ source_type: string }>>`select source_type::text from matter_documents where case_id = ${qs.id}::uuid`;
    expect(row!.source_type).toBe('upload');
  });

  it('migration 0139 backfills older uploads once, and is safe to re-run', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Intel Backfill Matter'), firm.id);
    const key = `matter-intel/${firm.id}/${c.id}/old-upload.txt`;
    await storage().putObject({ key, body: Buffer.from('old upload'), contentType: 'text/plain' });
    const [md] = await sql<Array<{ id: string }>>`
      insert into matter_documents (firm_id, case_id, ingested_by, source_type, file_name, file_size_bytes, mime_type, storage_ref, content_hash, status)
      values (${firm.id}::uuid, ${c.id}::uuid, ${user.id}::uuid, 'upload', 'old-upload.txt', 10, 'text/plain', ${key}, ${`hash-${Math.random()}`}, 'ready')
      returning id`;
    const migration = fs.readFileSync(path.resolve(__dirname, '../../../migrations/0139_document_bin.sql'), 'utf8');
    await sql.unsafe(migration);
    await sql.unsafe(migration);
    const docs = await sql<Array<{ id: string; storage_key: string; name: string }>>`
      select id, storage_key, name from documents where case_id = ${c.id}::uuid`;
    expect(docs).toEqual([expect.objectContaining({ storage_key: key, name: 'old-upload.txt' })]);
    const [row] = await sql<Array<{ source_type: string; source_document_id: string }>>`
      select source_type::text, source_document_id from matter_documents where id = ${md!.id}::uuid`;
    expect(row).toEqual({ source_type: 'matter_document', source_document_id: docs[0]!.id });
  });
});

describe('eCourts orders in the case Documents', () => {
  const order = (filename: string, date: string, over: Record<string, unknown> = {}) => ({
    order_id: '1', order_date1f: date, order_details: 'Order', filename, caseno: '200100001232024', cCode: 1,
    appFlag: '', state_cd: 10, dist_cd: 1, court_code: 2, bilingual_flag: '0', ...over,
  });
  const historyWith = (orders: { interim?: unknown[]; final?: unknown[] }) => ({
    cino: 'X', court_name: 'City Civil Court', purpose_name: 'Hearing', historyOfCaseHearing: [],
    interimOrder: orders.interim ?? [], finalOrder: orders.final ?? [],
  });
  let cnrSeq = 0;
  const newCase = async (title: string) =>
    casesService.create(matter(title, `TNCH01${String(Date.now() % 1e6).padStart(6, '0')}${String(++cnrSeq).padStart(4, '0')}`), firm.id);
  const orderDocs = (caseId: string) => getIntegrationSql()<Array<{ id: string; name: string; type: string; file_mime: string }>>`
    select id, name, type, file_mime from documents where case_id = ${caseId}::uuid and type = 'Court Order' order by name`;

  beforeEach(() => { eco.pdfCalls = []; eco.failFor = new Set(); });

  it('files each order with a file once; a re-sync adds no copies', async () => {
    const c = await newCase('Order Filing Matter');
    eco.history = historyWith({
      interim: [order('/orders/2024/a_1.pdf', '09-01-2024'), order('', '10-02-2024')],
      final: [order('/orders/2024/a_2.pdf', '2024-03-15')],
    });
    const first = await syncCaseFromEcourts(c.id, firm.id);
    expect(first.ordersFiled).toBe(2);
    const docs = await orderDocs(c.id);
    expect(docs.map((d) => d.name)).toEqual(['Final order dated 15-03-2024', 'Interim order dated 09-01-2024']);
    expect(docs.every((d) => d.file_mime === 'application/pdf')).toBe(true);
    const full = await documentsService.get(docs[0]!.id, firm.id);
    expect(full?.caseId).toBe(c.id);
    expect(full?.storageKey).toBeTruthy();

    eco.pdfCalls = [];
    const again = await syncCaseFromEcourts(c.id, firm.id);
    expect(again.ordersFiled).toBe(0);
    expect(eco.pdfCalls).toEqual([]);
    expect(await orderDocs(c.id)).toHaveLength(2);
  });

  it('an order deleted from Documents (even forever) is not filed again', async () => {
    const c = await newCase('Order Deleted Matter');
    eco.history = historyWith({ interim: [order('/orders/2024/b_1.pdf', '09-01-2024')] });
    await syncCaseFromEcourts(c.id, firm.id);
    const [d] = await orderDocs(c.id);
    await documentsService.remove(d!.id, firm.id);
    await documentsService.purge(d!.id, firm.id);
    await syncCaseFromEcourts(c.id, firm.id);
    expect(await orderDocs(c.id)).toHaveLength(0);
  });

  it('downloads at most 3 per sync, newest first, the rest next time', async () => {
    const c = await newCase('Order Cap Matter');
    eco.history = historyWith({
      interim: [1, 2, 3, 4, 5].map((n) => order(`/orders/2024/c_${n}.pdf`, `2024-0${n}-01`)),
    });
    expect((await syncCaseFromEcourts(c.id, firm.id)).ordersFiled).toBe(3);
    expect(eco.pdfCalls).toEqual(['/orders/2024/c_5.pdf', '/orders/2024/c_4.pdf', '/orders/2024/c_3.pdf']);
    expect((await syncCaseFromEcourts(c.id, firm.id)).ordersFiled).toBe(2);
    expect(await orderDocs(c.id)).toHaveLength(5);
  });

  it('the 09:00 / 19:00 batch runs download one new order per case', async () => {
    const c = await newCase('Order Batch Matter');
    eco.history = historyWith({ interim: [1, 2].map((n) => order(`/orders/2024/e_${n}.pdf`, `2024-0${n}-01`)) });
    expect((await syncCaseFromEcourts(c.id, firm.id, { maxNewOrders: 1 })).ordersFiled).toBe(1);
    expect(eco.pdfCalls).toEqual(['/orders/2024/e_2.pdf']);
  });

  it('a failed download never fails the sync, is retried, and given up after a few tries', async () => {
    const c = await newCase('Order Failing Matter');
    eco.history = historyWith({ interim: [order('/orders/2024/d_1.pdf', '2024-01-01')] });
    eco.failFor = new Set(['/orders/2024/d_1.pdf']);
    for (let i = 0; i < MAX_ORDER_ATTEMPTS + 2; i++) {
      const r = await syncCaseFromEcourts(c.id, firm.id);
      expect(r.ordersFiled).toBe(0);
    }
    expect(eco.pdfCalls).toHaveLength(MAX_ORDER_ATTEMPTS);
    const [led] = await getIntegrationSql()<Array<{ attempts: number; last_error: string }>>`
      select attempts, last_error from ecourts_order_documents where case_id = ${c.id}::uuid`;
    expect(led!.attempts).toBe(MAX_ORDER_ATTEMPTS);
    expect(led!.last_error).toContain('order PDF');
    expect(await orderDocs(c.id)).toHaveLength(0);
  });
});
