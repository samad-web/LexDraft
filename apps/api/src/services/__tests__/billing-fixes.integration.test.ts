/**
 * Billing fixes (code review items 14 + 22, 2026-12-29):
 *  - invoices carry the case they bill (invoices.case_id, migration 0137),
 *    backfilled only where the client has exactly one live case
 *  - create / edit check the case is a live case of the same firm
 *  - per-case and per-practice-area revenue count each invoice once
 *  - invoices can be edited, marked paid and deleted; a pending invoice past
 *    its due date reads as overdue; a duplicate number is a clear 409
 *  - expenses and deadlines (limitations) can be edited and deleted
 * All routes are firm-scoped.
 */

import { vi } from 'vitest';

// The in-memory test Postgres (PGlite behind a socket server) mixes up
// queries sent at the same moment on different connections ("bind message
// supplies 3 parameters, but prepared statement requires 1"). The analytics
// services fire their queries with Promise.all, so give the app one
// connection here; a real Postgres handles the normal pool of 4.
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

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';
import { invoicesRouter } from '../../routes/invoices.routes';
import { expensesRouter } from '../../routes/expenses.routes';
import { limitationsRouter } from '../../routes/limitations.routes';
import { errorHandler } from '../../middleware/error';
import { casesService } from '../cases.service';
import { invoicesService } from '../invoices.service';
import { practiceAnalyticsService } from '../practice-analytics.service';
import { firmService, inrLabel } from '../firm.service';
import { caseloadHealthService } from '../caseload-health.service';

let firm: SeededFirm;
let other: SeededFirm;
let me: SeededUser;
let outsider: SeededUser;
let server: Server;
let base = '';
let cnrSeq = 0;
let invSeq = 0;

const matter = (title: string, client: string, over: Record<string, unknown> = {}) => ({
  cnr: `TEST/BILL/${++cnrSeq}`, title, court: 'City Civil Court', stage: 'Pleadings', client,
  status: 'Active' as const, next: '', type: 'civil', visibleToClient: false, ...over,
});

/** Local YYYY-MM-DD `days` from today (IST-safe for +-2 days and more). */
function day(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}
function istToday(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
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

const invoice = (over: Record<string, unknown> = {}) => ({
  invoiceNo: `INV-T-${++invSeq}`, client: 'Walk-in Client', amountInr: 10_000,
  issuedDate: day(-10), dueDate: day(20), status: 'pending', ...over,
});

beforeAll(async () => {
  firm = await seedFirm('Billing Fix Firm');
  other = await seedFirm('Other Billing Firm');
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
  app.use('/invoices', invoicesRouter);
  app.use('/expenses', expensesRouter);
  app.use('/limitations', limitationsRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

describe('item 14: invoices link to a case', () => {
  it('backfills case_id only where the client has exactly one live case in the firm', async () => {
    const sql = getIntegrationSql();
    const solo = await casesService.create(matter('Backfill Solo Case', 'Backfill Solo Client'), firm.id);
    await casesService.create(matter('Backfill Multi A', 'Backfill Multi Client'), firm.id);
    await casesService.create(matter('Backfill Multi B', 'Backfill Multi Client'), firm.id);
    const live = await casesService.create(matter('Backfill Live', 'Backfill Mixed Client'), firm.id);
    const gone = await casesService.create(matter('Backfill Gone', 'Backfill Mixed Client'), firm.id);
    await casesService.remove(gone.id, firm.id);
    // Same client name in another firm must not count toward this firm.
    await casesService.create(matter('Backfill Other Firm', 'Backfill Solo Client'), other.id);

    const ins = async (firmId: string, no: string, client: string) => {
      const [r] = await sql<Array<{ id: string }>>`
        insert into invoices (firm_id, invoice_no, client, amount_inr, issued_date, due_date, status, case_id)
        values (${firmId}::uuid, ${no}, ${client}, 1000, ${day(-5)}, ${day(5)}, 'pending', null)
        returning id`;
      return r!.id;
    };
    const iSolo = await ins(firm.id, 'BF-1', ' backfill solo client ');
    const iMulti = await ins(firm.id, 'BF-2', 'Backfill Multi Client');
    const iMixed = await ins(firm.id, 'BF-3', 'Backfill Mixed Client');
    const iNone = await ins(firm.id, 'BF-4', 'Backfill Nobody');
    const iOther = await ins(other.id, 'BF-5', 'Backfill Solo Client');

    // Re-run the migration over these rows (it is written to be re-runnable).
    const body = await readFile(resolve(__dirname, '../../../migrations/0137_invoice_case_link.sql'), 'utf8');
    await sql.unsafe(body);

    const rows = await sql<Array<{ id: string; case_id: string | null }>>`
      select id, case_id from invoices where id in (${iSolo}::uuid, ${iMulti}::uuid, ${iMixed}::uuid, ${iNone}::uuid, ${iOther}::uuid)`;
    const by = Object.fromEntries(rows.map((r) => [r.id, r.case_id]));
    expect(by[iSolo]).toBe(solo.id);
    expect(by[iMulti]).toBeNull();
    expect(by[iMixed]).toBe(live.id);
    expect(by[iNone]).toBeNull();
    const [otherCase] = await sql<Array<{ id: string }>>`select id from cases where firm_id = ${other.id}::uuid and title = 'Backfill Other Firm'`;
    expect(by[iOther]).toBe(otherCase!.id);
  });

  it('create and edit accept a caseId, only a live case of the same firm', async () => {
    const mine = await casesService.create(matter('Link Case A', 'Link Client'), firm.id);
    const mine2 = await casesService.create(matter('Link Case B', 'Link Client'), firm.id);
    const deleted = await casesService.create(matter('Link Deleted', 'Link Client'), firm.id);
    await casesService.remove(deleted.id, firm.id);
    const theirs = await casesService.create(matter('Their Case', 'Link Client'), other.id);

    const ok = await call(me, 'POST', '/invoices', invoice({ client: 'Link Client', caseId: mine.id }));
    expect(ok.status).toBe(201);
    expect(ok.body.caseId).toBe(mine.id);

    for (const bad of [theirs.id, deleted.id]) {
      const r = await call(me, 'POST', '/invoices', invoice({ client: 'Link Client', caseId: bad }));
      expect(r.status).toBe(400);
      expect(r.body.code ?? r.body.error).toBeTruthy();
    }

    const moved = await call(me, 'PATCH', `/invoices/${ok.body.id}`, { caseId: mine2.id });
    expect(moved.status).toBe(200);
    expect(moved.body.caseId).toBe(mine2.id);
    expect((await call(me, 'PATCH', `/invoices/${ok.body.id}`, { caseId: theirs.id })).status).toBe(400);
    const unlinked = await call(me, 'PATCH', `/invoices/${ok.body.id}`, { amountInr: 12_000 });
    expect(unlinked.body.caseId).toBe(mine2.id); // left out = kept
    const cleared = await call(me, 'PATCH', `/invoices/${ok.body.id}`, { caseId: null });
    expect(cleared.body.caseId).toBeNull();
  });

  it('per-case and per-practice-area revenue count each invoice once', async () => {
    const sql = getIntegrationSql();
    const a = await casesService.create(matter('Revenue Case Crim', 'Revenue Two-Case Client'), firm.id);
    const b = await casesService.create(matter('Revenue Case Tax', 'Revenue Two-Case Client'), firm.id);
    await sql`update cases set practice_area = 'Criminal' where id = ${a.id}::uuid`;
    await sql`update cases set practice_area = 'Taxation' where id = ${b.id}::uuid`;
    const today = istToday();
    await invoicesService.create(
      { invoiceNo: 'REV-1', client: 'Revenue Two-Case Client', amountInr: 77_000, issuedDate: today, dueDate: today, status: 'paid', caseId: a.id },
      firm.id,
    );

    const prof = await practiceAnalyticsService.profitability(firm.id);
    const pa = prof.matters.find((m) => m.caseId === a.id)!;
    const pb = prof.matters.find((m) => m.caseId === b.id)!;
    expect(pa.invoicedInr).toBe(77_000);
    expect(pa.paidInr).toBe(77_000);
    expect(pb.invoicedInr).toBe(0); // was 77,000 too: matched by client name

    const dash = await firmService.dashboard(me.id);
    const area = (n: string) => dash.practiceAreas.find((x) => x.name === n);
    expect(area('Criminal')?.revenue).toBe(inrLabel(77_000));
    expect(area('Taxation')?.revenue ?? '-').toBe('-');
  });
});

describe('item 22: invoices can be edited, marked paid and deleted', () => {
  it('a pending invoice past its due date reads as overdue, everywhere', async () => {
    const created = await call(me, 'POST', '/invoices', invoice({ issuedDate: day(-40), dueDate: day(-3) }));
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('overdue');
    const list = await call(me, 'GET', '/invoices');
    expect(list.body.items.find((i: { id: string }) => i.id === created.body.id).status).toBe('overdue');

    // The caseload-health signal shows from 3 overdue invoices (none stored
    // as 'overdue' - all pending and past due).
    for (let k = 0; k < 2; k++) {
      await invoicesService.create({ ...invoice({ issuedDate: day(-40), dueDate: day(-2) }), status: 'pending' } as never, firm.id);
    }
    const health = await caseloadHealthService.assess(me.id, firm.id);
    const sig = health.signals.find((s) => s.key === 'invoice_overdue');
    expect(sig?.value ?? 0).toBeGreaterThanOrEqual(3);

    // Moving the due date forward makes it pending again - nothing stored.
    const moved = await call(me, 'PATCH', `/invoices/${created.body.id}`, { dueDate: day(10) });
    expect(moved.body.status).toBe('pending');
  });

  it('mark paid records the day; moving back to pending clears it', async () => {
    const created = await call(me, 'POST', '/invoices', invoice());
    const paid = await call(me, 'POST', `/invoices/${created.body.id}/mark-paid`, {});
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('paid');
    expect(paid.body.paidDate).toBe(istToday());

    const back = await call(me, 'PATCH', `/invoices/${created.body.id}`, { status: 'pending' });
    expect(back.body.status).toBe('pending');
    expect(back.body.paidDate).toBeNull();

    const onDay = await call(me, 'POST', `/invoices/${created.body.id}/mark-paid`, { paidDate: '2026-12-01' });
    expect(onDay.body.paidDate).toBe('2026-12-01');

    // Audited (written after the response; poll briefly).
    const sql = getIntegrationSql();
    let n = 0;
    for (let i = 0; i < 20 && n === 0; i++) {
      const [r] = await sql<Array<{ n: number }>>`
        select count(*)::int as n from audit_log where action = 'invoice.mark_paid' and target_id = ${created.body.id}`;
      n = r!.n;
      if (!n) await new Promise((res) => setTimeout(res, 50));
    }
    expect(n).toBeGreaterThan(0);
  });

  it('edits, rejects a duplicate number with 409, and is firm-scoped', async () => {
    const a = await call(me, 'POST', '/invoices', invoice({ invoiceNo: 'DUP-A' }));
    await call(me, 'POST', '/invoices', invoice({ invoiceNo: 'DUP-B' }));

    const edited = await call(me, 'PATCH', `/invoices/${a.body.id}`, { client: 'Renamed Client', amountInr: 55_500 });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ invoiceNo: 'DUP-A', client: 'Renamed Client', amountInr: 55_500 });

    const dup = await call(me, 'PATCH', `/invoices/${a.body.id}`, { invoiceNo: 'DUP-B' });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toContain('DUP-B');

    const badDates = await call(me, 'PATCH', `/invoices/${a.body.id}`, { dueDate: day(-400) });
    expect(badDates.status).toBe(400);

    expect((await call(outsider, 'PATCH', `/invoices/${a.body.id}`, { amountInr: 1 })).status).toBe(404);
    expect((await call(outsider, 'POST', `/invoices/${a.body.id}/mark-paid`, {})).status).toBe(404);
    expect((await call(outsider, 'DELETE', `/invoices/${a.body.id}`)).status).toBe(404);

    expect((await call(me, 'DELETE', `/invoices/${a.body.id}`)).status).toBe(204);
    expect((await invoicesService.get(a.body.id, firm.id))).toBeUndefined();
    expect((await call(me, 'DELETE', `/invoices/${a.body.id}`)).status).toBe(404);
  });
});

describe('item 22: expenses can be edited and deleted', () => {
  it('edits (relinking the case by name), 409 on a duplicate reference, firm-scoped delete', async () => {
    const c1 = await casesService.create(matter('Expense Case One', 'Expense Client'), firm.id);
    const c2 = await casesService.create(matter('Expense Case Two', 'Expense Client'), firm.id);
    const base1 = { date: day(0), description: 'Court fee', category: 'Court fees', amountInr: 500, status: 'pending', reimbursable: false, billable: true };
    const e1 = await call(me, 'POST', '/expenses', { ...base1, expenseNo: 'EXP-T-1', caseLabel: 'Expense Case One' });
    await call(me, 'POST', '/expenses', { ...base1, expenseNo: 'EXP-T-2', caseLabel: '' });
    expect(e1.status).toBe(201);
    expect(e1.body.caseId).toBe(c1.id);

    const ed = await call(me, 'PATCH', `/expenses/${e1.body.id}`, { amountInr: 750, caseLabel: 'Expense Case Two', status: 'approved' });
    expect(ed.status).toBe(200);
    expect(ed.body).toMatchObject({ amountInr: 750, caseLabel: 'Expense Case Two', status: 'approved', description: 'Court fee' });
    expect(ed.body.caseId).toBe(c2.id);

    const dup = await call(me, 'PATCH', `/expenses/${e1.body.id}`, { expenseNo: 'EXP-T-2' });
    expect(dup.status).toBe(409);

    expect((await call(outsider, 'PATCH', `/expenses/${e1.body.id}`, { amountInr: 1 })).status).toBe(404);
    expect((await call(outsider, 'DELETE', `/expenses/${e1.body.id}`)).status).toBe(404);
    expect((await call(me, 'DELETE', `/expenses/${e1.body.id}`)).status).toBe(204);
    const list = await call(me, 'GET', '/expenses');
    expect(list.body.items.some((x: { id: string }) => x.id === e1.body.id)).toBe(false);
  });
});

describe('item 22: deadlines can be edited and deleted', () => {
  it('edits the deadline (days left follow), clears a statute field, firm-scoped delete', async () => {
    const created = await call(me, 'POST', '/limitations', {
      caseLabel: 'Deadline Case', cnr: '', filingType: 'Appeal', forum: 'High Court',
      deadline: day(30), filedBy: 'RM', basisStatute: 'Limitation Act, 1963', basisSection: 'Art. 116',
    });
    expect(created.status).toBe(201);

    const ed = await call(me, 'PATCH', `/limitations/${created.body.id}`, { deadline: day(5), basisStatute: null, forum: 'District Court' });
    expect(ed.status).toBe(200);
    expect(ed.body).toMatchObject({ deadline: day(5), forum: 'District Court', basisStatute: null, basisSection: 'Art. 116', filingType: 'Appeal' });
    expect(Math.abs(ed.body.daysRemaining - 5)).toBeLessThanOrEqual(1);

    expect((await call(outsider, 'PATCH', `/limitations/${created.body.id}`, { forum: 'x' })).status).toBe(404);
    expect((await call(outsider, 'DELETE', `/limitations/${created.body.id}`)).status).toBe(404);
    expect((await call(me, 'DELETE', `/limitations/${created.body.id}`)).status).toBe(204);
    expect((await call(me, 'DELETE', `/limitations/${created.body.id}`)).status).toBe(404);
  });
});
