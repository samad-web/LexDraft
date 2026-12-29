/**
 * Code review follow-ups, 2026-12-29 (migration 0141):
 *  - item 25: an eCourts result can be added to an existing case that has no
 *    CNR yet (firm-scoped, audited); a case with another CNR, or a CNR already
 *    on another case, is refused
 *  - Court Mode's next date records the day's hearing as adjourned (the
 *    "Adjourned to" service), also when the phone sends it days later, and a
 *    repeat changes nothing
 *  - binning a document revokes the secure links made from it
 *  - profitability counts expenses by expenses.case_id, not by case name
 */

import { vi } from 'vitest';

// One connection: the in-memory test Postgres mixes up parallel queries
// (see billing-fixes.integration.test.ts).
vi.mock('../../db/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../db/client')>();
  const postgres = (await import('postgres')).default;
  let client: ReturnType<typeof postgres> | null = null;
  return {
    ...actual,
    db: () => {
      if (!client) {
        client = postgres(process.env['DATABASE_URL']!, { max: 1, prepare: false, idle_timeout: 1, onnotice: () => undefined });
      }
      return client;
    },
  };
});

const eco = vi.hoisted(() => ({ history: null as unknown, lookups: [] as string[] }));
vi.mock('../ecourts.service', async (orig) => ({
  ...(await orig<typeof import('../ecourts.service')>()),
  lookupByCnr: vi.fn(async (cnr: string) => { eco.lookups.push(cnr); return eco.history; }),
  fetchOrderPdf: vi.fn(async () => { throw new Error('no order PDFs in this test'); }),
}));
const audit = vi.hoisted(() => ({ writes: [] as Array<Record<string, unknown>> }));
vi.mock('../audit.service', () => ({
  auditService: { write: vi.fn(async (e: Record<string, unknown>) => { audit.writes.push(e); }) },
}));
vi.mock('../whatsapp.service', () => ({
  whatsappService: { sendTemplate: vi.fn(async () => undefined), sendText: vi.fn(async () => undefined) },
}));

import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';
import { casesRouter } from '../../routes/cases.routes';
import { hearingsRouter } from '../../routes/hearings.routes';
import { errorHandler } from '../../middleware/error';
import { casesService } from '../cases.service';
import { hearingsService } from '../hearings.service';
import { documentsService } from '../documents.service';
import { shareLinksService } from '../share-links.service';
import { practiceAnalyticsService } from '../practice-analytics.service';

let firm: SeededFirm;
let other: SeededFirm;
let me: SeededUser;
let outsider: SeededUser;
let server: Server;
let base = '';
let seq = 0;

const matter = (title: string, over: Record<string, unknown> = {}) => ({
  cnr: `TEMP-${Date.now()}${++seq}`, title, court: '', stage: 'Pleadings', client: 'Client',
  status: 'Active' as const, next: '', type: 'civil', visibleToClient: false, ...over,
});
/** A 16-character CNR unique to this run. */
const newCnr = () => `TSTF01${String(Date.now() % 1e6).padStart(6, '0')}${String(++seq).padStart(4, '0')}`;
const history = (cnr: string) => ({
  cino: cnr, court_name: 'Principal District Court, Testpur', purpose_name: 'Evidence',
  petName: 'Asha', resName: 'Bimal', historyOfCaseHearing: [], interimOrder: [], finalOrder: [],
});

/** A local YYYY-MM-DD `days` from today. */
function day(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function call(user: SeededUser, method: string, path: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-test-user': user.id },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const caseRow = async (id: string) => {
  const [r] = await getIntegrationSql()<Array<{ cnr: string; court: string; title: string; ecourts_link_status: string }>>`
    select cnr, court, title, ecourts_link_status from cases where id = ${id}::uuid`;
  return r!;
};

beforeAll(async () => {
  firm = await seedFirm('Follow-up Firm');
  other = await seedFirm('Follow-up Elsewhere');
  me = await seedUser(firm.id, { role: 'Managing Partner', systemRole: 'Firm Admin' });
  outsider = await seedUser(other.id, { role: 'Managing Partner', systemRole: 'Firm Admin' });

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const id = req.header('x-test-user');
    const u = [me, outsider].find((x) => x.id === id);
    if (u) (req as unknown as { user: unknown }).user = { id: u.id, email: u.email, role: u.role };
    next();
  });
  app.use('/cases', casesRouter);
  app.use('/hearings', hearingsRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

beforeEach(() => { eco.lookups = []; audit.writes = []; });

describe('item 25: add an eCourts result to an existing case', () => {
  it('a case without a CNR gets the CNR and the court details, and is linked; audited', async () => {
    const c = await casesService.create(matter('Typed In By Hand'), firm.id);
    const cnr = newCnr();
    eco.history = history(cnr);

    const res = await call(me, 'POST', `/cases/${c.id}/ecourts/attach`, { cnr: cnr.toLowerCase(), court: 'DC' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'linked', cnr });
    const row = await caseRow(c.id);
    expect(row.cnr).toBe(cnr);
    expect(row.court).toBe('Principal District Court, Testpur');
    expect(row.title).toBe('Typed In By Hand'); // the advocate's title is kept
    expect(row.ecourts_link_status).toBe('linked');
    expect(eco.lookups).toContain(cnr);

    await new Promise((r) => setTimeout(r, 50));
    expect(audit.writes).toContainEqual(expect.objectContaining({
      action: 'case.ecourts_attach', targetType: 'case', targetId: c.id,
    }));
  });

  it('refuses a case already connected to another CNR, and does not touch it', async () => {
    const mine = newCnr();
    const c = await casesService.create(matter('Already Connected', { cnr: mine }), firm.id);
    const res = await call(me, 'POST', `/cases/${c.id}/ecourts/attach`, { cnr: newCnr() });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('case_has_cnr');
    expect((await caseRow(c.id)).cnr).toBe(mine);
    expect(eco.lookups).toEqual([]);
  });

  it('refuses a CNR already on another live case, or on a deleted one (with where to restore it)', async () => {
    const taken = newCnr();
    await casesService.create(matter('Holder Of The CNR', { cnr: taken }), firm.id);
    const c = await casesService.create(matter('Wants The CNR'), firm.id);
    const dup = await call(me, 'POST', `/cases/${c.id}/ecourts/attach`, { cnr: taken });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('duplicate_cnr');

    const binned = newCnr();
    const gone = await casesService.create(matter('Deleted Holder', { cnr: binned }), firm.id);
    await casesService.remove(gone.id, firm.id);
    const del = await call(me, 'POST', `/cases/${c.id}/ecourts/attach`, { cnr: binned });
    expect(del.status).toBe(409);
    expect(del.body.code).toBe('duplicate_cnr_deleted');
    expect(del.body.error).toMatch(/Recently deleted/);
    expect((await caseRow(c.id)).cnr).toMatch(/^TEMP-/);
  });

  it('is firm-scoped: another firm cannot attach to this case', async () => {
    const c = await casesService.create(matter('Private Case'), firm.id);
    eco.history = history('X');
    const res = await call(outsider, 'POST', `/cases/${c.id}/ecourts/attach`, { cnr: newCnr() });
    expect(res.status).toBe(404);
    expect((await caseRow(c.id)).cnr).toMatch(/^TEMP-/);
  });
});

describe("Court Mode's next date is an adjournment", () => {
  it("marks the day's hearing adjourned, adds the next one, moves the next date and writes the diary", async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Court Mode Case', { next: day(0) }), firm.id);
    const h = await hearingsService.create({ case: c.title, caseId: c.id, time: '11:00', court: 'Hall 3', purpose: 'Evidence', status: 'today', date: day(0) }, firm.id);

    const res = await call(me, 'POST', '/hearings/next-date', {
      caseId: c.id, to: day(14), heardOn: day(0), time: '10:30', court: 'Court', purpose: 'Arguments', note: 'Respondent sought time',
    });
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('adjourned');
    expect(res.body.hearing).toMatchObject({ id: h.id, outcome: 'adjourned', adjournedTo: day(14), outcomeNote: 'Respondent sought time' });
    // The next hearing keeps the hearing's court, not Court Mode's placeholder.
    expect(res.body.next).toMatchObject({ date: day(14), purpose: 'Arguments', time: '10:30', court: 'Hall 3' });

    const [cs] = await sql<Array<{ d: string }>>`select to_char(next_hearing, 'YYYY-MM-DD') as d from cases where id = ${c.id}::uuid`;
    expect(cs!.d).toBe(day(14));
    const diary = await sql<Array<{ detail: string }>>`select detail from diary_entries where case_id = ${c.id}::uuid`;
    expect(diary).toHaveLength(1);
    expect(diary[0]!.detail).toMatch(/^Adjourned to .*Reason: Respondent sought time$/);

    // The outbox sends it again (no answer reached the phone): nothing changes.
    const again = await call(me, 'POST', '/hearings/next-date', { caseId: c.id, to: day(14), heardOn: day(0) });
    expect(again.status).toBe(200);
    expect(again.body.mode).toBe('already');
    const rows = await sql<Array<{ n: number }>>`select count(*)::int as n from hearings where case_id = ${c.id}::uuid`;
    expect(rows[0]!.n).toBe(2);
    expect(await sql`select 1 from diary_entries where case_id = ${c.id}::uuid`).toHaveLength(1);
  });

  it('sent days later: the next date has passed, and it is still recorded', async () => {
    const sql = getIntegrationSql();
    const c = await casesService.create(matter('Sent Late Case'), firm.id);
    const [h] = await sql<Array<{ id: string }>>`
      insert into hearings (case_id, firm_id, case_label, hearing_time, court, purpose, status, hearing_date, source)
      values (${c.id}::uuid, ${firm.id}::uuid, ${c.title}, '10:30', 'Hall 1', 'Evidence', 'past', ${day(-10)}::date, 'manual')
      returning id`;
    const res = await hearingsService.recordNextDate(c.id, { to: day(-3), heardOn: day(-10), hearingId: h!.id }, firm.id);
    expect(res.mode).toBe('adjourned');
    expect(res.hearing).toMatchObject({ outcome: 'adjourned', adjournedTo: day(-3) });
    expect(res.next).toMatchObject({ date: day(-3), status: 'past' });
  });

  it('no hearing that day: the next hearing is added, as before', async () => {
    const c = await casesService.create(matter('No Hearing Today Case'), firm.id);
    const res = await hearingsService.recordNextDate(c.id, { to: day(7), heardOn: day(0), purpose: 'Orders' }, firm.id);
    expect(res.mode).toBe('added');
    expect(res.next).toMatchObject({ date: day(7), purpose: 'Orders' });
  });

  it('is firm-scoped', async () => {
    const c = await casesService.create(matter('Other Firm Court Case'), firm.id);
    await expect(hearingsService.recordNextDate(c.id, { to: day(7), heardOn: day(0) }, other.id))
      .rejects.toMatchObject({ status: 404 });
  });
});

describe('binning a document revokes its secure links', () => {
  const file = (name: string, caseId: string) => ({
    name, type: 'Notice', updated: 'just now', case: '', caseId,
    fileName: `${name}.txt`, fileMime: 'text/plain', fileSize: 5, fileBase64: Buffer.from('hello').toString('base64'),
  });

  it('a link made from the document stops opening when it is binned, and stays revoked on restore', async () => {
    const c = await casesService.create(matter('Shared Doc Case'), firm.id);
    const d = await documentsService.create(file('Shared notice', c.id), firm.id);
    const link = await shareLinksService.create({
      firmId: firm.id, userId: me.id, body: Buffer.from('hello'), fileName: 'Shared notice.txt',
      contentType: 'text/plain', days: 7, documentId: d.id!,
    });
    const loose = await shareLinksService.create({
      firmId: firm.id, userId: me.id, body: Buffer.from('draft'), fileName: 'draft.pdf', contentType: 'text/plain', days: 7,
    });
    expect((await shareLinksService.open(link.token, undefined)).fileName).toBe('Shared notice.txt');

    expect(await documentsService.remove(d.id!, firm.id)).toBe(true);
    await expect(shareLinksService.open(link.token, undefined)).rejects.toMatchObject({ status: 404 });
    await expect(shareLinksService.meta(link.token)).rejects.toMatchObject({ status: 404 });
    const listed = await shareLinksService.list(firm.id);
    expect(listed.find((l) => l.id === link.id)).toMatchObject({ revoked_reason: 'document_binned' });
    // A link not made from this document is untouched.
    expect((await shareLinksService.open(loose.token, undefined)).fileName).toBe('draft.pdf');

    expect(await documentsService.restore(d.id!, firm.id)).toBe(true);
    await expect(shareLinksService.open(link.token, undefined)).rejects.toMatchObject({ status: 404 });
  });

  it('no new link for a binned document, or for another firm\'s document', async () => {
    const c = await casesService.create(matter('Binned Doc Case'), firm.id);
    const d = await documentsService.create(file('Binned notice', c.id), firm.id);
    const input = { firmId: firm.id, userId: me.id, body: Buffer.from('x'), fileName: 'a.txt', contentType: 'text/plain', days: 7 };
    await expect(shareLinksService.create({ ...input, firmId: other.id, documentId: d.id! })).rejects.toMatchObject({ status: 400 });
    await documentsService.remove(d.id!, firm.id);
    await expect(shareLinksService.create({ ...input, documentId: d.id! })).rejects.toThrow(/in the Bin/);
  });
});

describe('item 4: profitability counts expenses by case_id', () => {
  it('two cases with the same title each count only their own expenses', async () => {
    const sql = getIntegrationSql();
    const a = await casesService.create(matter('Twin Profit v. State'), firm.id);
    const b = await casesService.create(matter('Twin Profit v. State'), firm.id);
    const solo = await casesService.create(matter('Solo Profit v. State'), firm.id);
    const ins = (caseId: string | null, label: string, amount: number, no: string) => sql`
      insert into expenses (firm_id, expense_no, expense_date, description, category, case_label, amount_inr, status, case_id)
      values (${firm.id}::uuid, ${no}, current_date, 'Court fee', 'Court fee', ${label}, ${amount}, 'pending', ${caseId}::uuid)`;
    await ins(a.id, a.title, 1_000, 'EXP-FU-1');
    await ins(b.id, b.title, 2_500, 'EXP-FU-2');
    // Same title as both: the trigger cannot tell which, so it stays unlinked.
    await ins(null, 'Twin Profit v. State', 9_000, 'EXP-FU-3');
    await ins(null, 'solo profit v. state', 400, 'EXP-FU-4'); // unique name: linked by the trigger

    const prof = await practiceAnalyticsService.profitability(firm.id);
    const of = (id: string) => prof.matters.find((m) => m.caseId === id)!;
    expect(of(a.id).expensesInr).toBe(1_000); // was 12,500: every expense named "Twin Profit v. State"
    expect(of(b.id).expensesInr).toBe(2_500);
    expect(of(solo.id).expensesInr).toBe(400);
  });
});
