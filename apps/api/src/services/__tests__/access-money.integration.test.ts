/**
 * Case visibility (migration 0144) on tasks, money, clients, analytics, team,
 * search, exports and conflicts: rows linked to a case hidden from the
 * viewer are left out of lists and counts, and direct writes by id find
 * nothing (404).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tasksRouter } from '../../routes/tasks.routes';
import { invoicesRouter } from '../../routes/invoices.routes';
import { invoicesService } from '../invoices.service';
import { expensesService } from '../expenses.service';
import { clientsService } from '../clients.service';
import { firmService } from '../firm.service';
import { analyticsService } from '../analytics.service';
import { practiceAnalyticsService } from '../practice-analytics.service';
import { teamWorkload } from '../team-work.service';
import { searchService } from '../search.service';
import { exportsService } from '../exports.service';
import { conflictsService, RESTRICTED_MATTER } from '../conflicts.service';
import { archiveService } from '../archive.service';
import { dpdpService } from '../dpdp.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import {
  addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp,
  type AccessFirm, type TestApp,
} from '../../__tests__/access-harness';

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/tasks', tasksRouter], ['/invoices', invoicesRouter]]);
});
afterAll(() => app.close());

let seq = 0;

async function insertTask(f: AccessFirm, o: { caseId?: string | null; label: string; assignee: string; createdBy: string; title: string }) {
  await getIntegrationSql()`
    insert into tasks (firm_id, case_label, title, assignee, case_id, assignee_user_id, created_by_user_id)
    values (${f.firm.id}::uuid, ${o.label}, ${o.title}, 'someone', ${o.caseId ?? null}, ${o.assignee}::uuid, ${o.createdBy}::uuid)`;
}

async function newInvoice(f: AccessFirm, caseId: string | null) {
  return invoicesService.create({
    invoiceNo: `INV-ACC-${Date.now()}-${++seq}`, client: 'Access Client', amountInr: 1000,
    issuedDate: new Date().toISOString().slice(0, 10), dueDate: new Date().toISOString().slice(0, 10),
    status: 'pending', caseId,
  }, f.firm.id);
}

async function newExpense(f: AccessFirm, caseLabel: string) {
  return expensesService.create({
    expenseNo: `EXP-ACC-${Date.now()}-${++seq}`, date: new Date().toISOString().slice(0, 10),
    description: 'Court fee', category: 'Court fees', caseLabel, amountInr: 500,
    status: 'pending', reimbursable: false, billable: true,
  }, f.firm.id);
}

const taskTitles = (board: Record<string, Array<{ title: string }>>) =>
  Object.values(board).flat().map((t) => t.title).sort();
const idsOf = (xs: Array<{ id: string }>) => xs.map((x) => x.id).sort();

/** A firm with a private case (advA leads it) and an open case (advB). */
async function setup(label: string) {
  const f = await seedAccessFirm(label);
  const secret = await newCase(f, `Secret ${label} v State`, f.advA, { client: `Acme ${label}` });
  const open = await newCase(f, `Open ${label} v X`, f.advB, { client: `Acme ${label}` });
  // The admin who will mark it private stays on it (as the Private switch does).
  await addToCase(secret.id, f.admin.id);
  await insertTask(f, { caseId: secret.id, label: secret.title, assignee: f.advA.id, createdBy: f.advA.id, title: 'secret task' });
  await insertTask(f, { label: secret.title, assignee: f.advA.id, createdBy: f.advA.id, title: 'secret label task' });
  await insertTask(f, { caseId: open.id, label: open.title, assignee: f.advB.id, createdBy: f.advB.id, title: 'open task' });
  await insertTask(f, { label: '', assignee: f.advB.id, createdBy: f.advB.id, title: 'no case task' });
  const invSecret = await newInvoice(f, secret.id);
  const invOpen = await newInvoice(f, open.id);
  const invNone = await newInvoice(f, null);
  const expSecret = await newExpense(f, secret.title);
  const expOpen = await newExpense(f, open.title);
  return { f, secret, open, invSecret, invOpen, invNone, expSecret, expOpen };
}

describe('both controls off (the default)', () => {
  it('every member sees every task, invoice, expense and count', async () => {
    const s = await setup('MoneyDefault');
    const { f } = s;
    for (const u of [f.admin, f.admin2, f.advA, f.advB]) {
      const board = await app.call(u, 'GET', '/tasks');
      expect(board.status).toBe(200);
      expect(taskTitles(board.json)).toEqual(['no case task', 'open task', 'secret label task', 'secret task']);
      const inv = await asUser(u.id, () => invoicesService.list(f.firm.id));
      expect(idsOf(inv)).toEqual(idsOf([s.invSecret, s.invOpen, s.invNone]));
      expect(await asUser(u.id, () => invoicesService.get(s.invSecret.id, f.firm.id))).toBeDefined();
      const exp = await asUser(u.id, () => expensesService.list(f.firm.id));
      expect(idsOf(exp)).toEqual(idsOf([s.expSecret, s.expOpen]));
      const clients = await asUser(u.id, () => clientsService.list(f.firm.id));
      expect(clients.find((c) => c.name === 'Acme MoneyDefault')?.mattersOpen).toBe(2);
      const dash = await asUser(u.id, () => firmService.dashboard(u.id));
      expect(dash.stats.totalMatters).toBe(2);
      const team = await asUser(u.id, () => teamWorkload(f.firm.id));
      expect(team.find((m) => m.userId === f.advA.id)?.leadCases).toBe(1);
      expect(team.find((m) => m.userId === f.advA.id)?.openTasks).toBe(2);
    }
    // No request (a job) is not filtered either.
    expect((await invoicesService.list(f.firm.id)).length).toBe(3);
  });
});

describe('a private case', () => {
  it('hides its tasks, invoices and expenses from advB and admin2; the people on it still see them', async () => {
    const s = await setup('MoneyPrivate');
    const { f } = s;
    await setPrivate(s.secret.id);

    for (const u of [f.admin2, f.advB]) {
      const board = await app.call(u, 'GET', '/tasks');
      expect(taskTitles(board.json)).toEqual(['no case task', 'open task']);
      const inv = await asUser(u.id, () => invoicesService.list(f.firm.id));
      expect(idsOf(inv)).toEqual(idsOf([s.invOpen, s.invNone]));
      expect(await asUser(u.id, () => invoicesService.get(s.invSecret.id, f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => invoicesService.update(s.invSecret.id, { client: 'Hacked' }, f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => invoicesService.markPaid(s.invSecret.id, f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => invoicesService.remove(s.invSecret.id, f.firm.id))).toBe(false);
      // Can't bill a hidden case either.
      await expect(asUser(u.id, () => invoicesService.update(s.invOpen.id, { caseId: s.secret.id }, f.firm.id)))
        .rejects.toThrow(/not found/i);
      const exp = await asUser(u.id, () => expensesService.list(f.firm.id));
      expect(idsOf(exp)).toEqual(idsOf([s.expOpen]));
      expect(await asUser(u.id, () => expensesService.update(s.expSecret.id, { description: 'Hacked' }, f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => expensesService.remove(s.expSecret.id, f.firm.id))).toBe(false);
    }
    // HTTP: admin2 (a Firm Admin) gets 404 on the hidden invoice.
    const list = await app.call(f.admin2, 'GET', '/invoices');
    expect(list.status).toBe(200);
    expect(idsOf(list.json.items)).toEqual(idsOf([s.invOpen, s.invNone]));
    expect((await app.call(f.admin2, 'PATCH', `/invoices/${s.invSecret.id}`, { client: 'Hacked' })).status).toBe(404);
    expect((await app.call(f.admin2, 'POST', `/invoices/${s.invSecret.id}/mark-paid`, {})).status).toBe(404);
    expect((await app.call(f.admin2, 'DELETE', `/invoices/${s.invSecret.id}`)).status).toBe(404);
    // Nothing was changed by the refused calls.
    const still = await asUser(f.advA.id, () => invoicesService.get(s.invSecret.id, f.firm.id));
    expect(still?.client).toBe('Access Client');
    expect(still?.status).toBe('pending');

    for (const u of [f.admin, f.advA]) {
      const board = await app.call(u, 'GET', '/tasks');
      expect(taskTitles(board.json)).toEqual(['no case task', 'open task', 'secret label task', 'secret task']);
      const inv = await asUser(u.id, () => invoicesService.list(f.firm.id));
      expect(idsOf(inv)).toEqual(idsOf([s.invSecret, s.invOpen, s.invNone]));
      expect(await asUser(u.id, () => invoicesService.get(s.invSecret.id, f.firm.id))).toBeDefined();
      expect(idsOf(await asUser(u.id, () => expensesService.list(f.firm.id)))).toEqual(idsOf([s.expSecret, s.expOpen]));
    }
  });

  it('clients stay, but count only visible cases', async () => {
    const s = await setup('MoneyClients');
    const { f } = s;
    await setPrivate(s.secret.id);
    const sql = getIntegrationSql();
    await sql`
      insert into clients (firm_id, name, type, status)
      select ${f.firm.id}::uuid, 'Acme MoneyClients', 'Corporate', 'active'
      where not exists (select 1 from clients where firm_id = ${f.firm.id}::uuid and name = 'Acme MoneyClients')`;
    const [row] = await sql<Array<{ id: string }>>`
      select id from clients where firm_id = ${f.firm.id}::uuid and name = 'Acme MoneyClients' limit 1`;
    for (const [u, n] of [[f.advA, 2], [f.admin, 2], [f.advB, 1], [f.admin2, 1]] as const) {
      const list = await asUser(u.id, () => clientsService.list(f.firm.id));
      const mine = list.find((c) => c.id === row!.id);
      expect(mine?.mattersOpen).toBe(n);
      const one = await asUser(u.id, () => clientsService.findById(row!.id, f.firm.id));
      expect(one?.mattersOpen).toBe(n);
    }
  });

  it('dashboards, analytics, team workload, search, exports and the data export leave it out', async () => {
    const s = await setup('MoneyAgg');
    const { f } = s;
    await setPrivate(s.secret.id);

    const dash = async (u: { id: string }) => asUser(u.id, () => firmService.dashboard(u.id));
    expect((await dash(f.advA)).stats.totalMatters).toBe(2);
    expect((await dash(f.admin)).stats.totalMatters).toBe(2);
    expect((await dash(f.admin2)).stats.totalMatters).toBe(1);
    expect((await dash(f.advB)).stats.totalMatters).toBe(1);

    // Firm analytics: the views count the whole firm; with a rule on, live counts.
    expect((await asUser(f.advA.id, () => analyticsService.summary(f.firm.id))).kpis.activeMatters).toBe(2);
    const a2 = await asUser(f.admin2.id, () => analyticsService.summary(f.firm.id));
    expect(a2.kpis.activeMatters).toBe(1);
    expect(a2.stages.reduce((n, x) => n + x.count, 0)).toBe(1);

    expect((await asUser(f.advB.id, () => practiceAnalyticsService.workload(f.firm.id))).totals.activeMatters).toBe(1);
    expect((await asUser(f.advA.id, () => practiceAnalyticsService.workload(f.firm.id))).totals.activeMatters).toBe(2);
    const prof = await asUser(f.admin2.id, () => practiceAnalyticsService.profitability(f.firm.id));
    expect(prof.matters.map((m) => m.caseId)).toEqual([s.open.id]);

    const teamFor = async (u: { id: string }) =>
      (await asUser(u.id, () => teamWorkload(f.firm.id))).find((m) => m.userId === f.advA.id)!;
    expect((await teamFor(f.advA)).leadCases).toBe(1);
    expect((await teamFor(f.advA)).openTasks).toBe(2);
    expect((await teamFor(f.admin2)).leadCases).toBe(0);
    expect((await teamFor(f.admin2)).openTasks).toBe(0);

    const found = async (u: { id: string }) => (await asUser(u.id, () => searchService.search(u.id, 'MoneyAgg'))).cases.map((c) => c.id).sort();
    expect(await found(f.advA)).toEqual([s.open.id, s.secret.id].sort());
    expect(await found(f.admin2)).toEqual([s.open.id]);

    const csvA = await asUser(f.advA.id, () => exportsService.invoicesCsv({ firmId: f.firm.id }));
    const csv2 = await asUser(f.admin2.id, () => exportsService.invoicesCsv({ firmId: f.firm.id }));
    expect(csvA).toContain(s.invSecret.invoiceNo);
    expect(csv2).not.toContain(s.invSecret.invoiceNo);
    expect(csv2).toContain(s.invOpen.invoiceNo);
    const expCsv2 = await asUser(f.admin2.id, () => exportsService.expensesCsv({ firmId: f.firm.id }));
    expect(expCsv2).not.toContain(s.expSecret.expenseNo);
    expect(expCsv2).toContain(s.expOpen.expenseNo);

    const dumpB = await asUser(f.advB.id, () => dpdpService.exportUser(f.advB.id));
    expect((dumpB.cases as Array<{ id: string }>).map((c) => c.id)).toEqual([s.open.id]);
    expect((dumpB.invoices as Array<{ id: string }>).map((i) => i.id)).not.toContain(s.invSecret.id);
  });

  it('archive hides it', async () => {
    const f = await seedAccessFirm('MoneyArchive');
    const closed = await newCase(f, 'Closed Secret v Y', f.advA, { status: 'Closed' });
    await getIntegrationSql()`update cases set outcome = 'Won', closed_at = current_date where id = ${closed.id}::uuid`;
    expect((await asUser(f.advB.id, () => archiveService.list(f.firm.id))).map((x) => x.id)).toEqual([closed.id]);
    await setPrivate(closed.id);
    expect((await asUser(f.advB.id, () => archiveService.list(f.firm.id))).map((x) => x.id)).toEqual([]);
    expect((await asUser(f.advA.id, () => archiveService.list(f.firm.id))).map((x) => x.id)).toEqual([closed.id]);
  });

  it('conflict checks still find it, as a "Restricted matter"', async () => {
    const f = await seedAccessFirm('MoneyConflict');
    const secret = await newCase(f, 'Zephyr Holdings v State', f.advA);
    await setPrivate(secret.id);
    const forA = await asUser(f.advA.id, () => conflictsService.check({ firmId: f.firm.id, opposingNames: ['Zephyr Holdings'], partyNames: [] }));
    expect(forA.severity).toBe('amber');
    expect(forA.hits.some((h) => h.matterId === secret.id && h.matterTitle === secret.title)).toBe(true);
    const forB = await asUser(f.advB.id, () => conflictsService.check({ firmId: f.firm.id, opposingNames: ['Zephyr Holdings'], partyNames: [] }));
    expect(forB.severity).toBe('amber');
    expect(forB.hits.length).toBeGreaterThan(0);
    for (const h of forB.hits) {
      expect(h.matterId).toBeUndefined();
      expect(h.matterTitle).toBe(RESTRICTED_MATTER);
      expect(JSON.stringify(h)).not.toContain('State');
    }
  });
});

describe('"Advocates see only their own cases"', () => {
  it('advocates see only their cases\' tasks, invoices and expenses; admins see all non-private', async () => {
    const s = await setup('MoneyOwn');
    const { f } = s;
    const nobody = await newCase(f, 'Nobody MoneyOwn v Z', null);
    const invNobody = await newInvoice(f, nobody.id);
    await setOwnCasesOnly(f.firm.id);

    const b = await app.call(f.advB, 'GET', '/tasks');
    expect(taskTitles(b.json)).toEqual(['no case task', 'open task']);
    const a = await app.call(f.advA, 'GET', '/tasks');
    expect(taskTitles(a.json)).toEqual(['no case task', 'secret label task', 'secret task']);

    expect(idsOf(await asUser(f.advB.id, () => invoicesService.list(f.firm.id)))).toEqual(idsOf([s.invOpen, s.invNone]));
    expect(await asUser(f.advB.id, () => invoicesService.get(invNobody.id, f.firm.id))).toBeUndefined();
    expect(idsOf(await asUser(f.admin.id, () => invoicesService.list(f.firm.id))))
      .toEqual(idsOf([s.invSecret, s.invOpen, s.invNone, invNobody]));
    expect(idsOf(await asUser(f.advB.id, () => expensesService.list(f.firm.id)))).toEqual(idsOf([s.expOpen]));
    expect(idsOf(await asUser(f.admin2.id, () => expensesService.list(f.firm.id)))).toEqual(idsOf([s.expSecret, s.expOpen]));

    expect((await asUser(f.advB.id, () => firmService.dashboard(f.advB.id))).stats.totalMatters).toBe(1);
    expect((await asUser(f.admin2.id, () => firmService.dashboard(f.admin2.id))).stats.totalMatters).toBe(3);
    expect((await asUser(f.advB.id, () => practiceAnalyticsService.workload(f.firm.id))).totals.activeMatters).toBe(1);
    expect((await asUser(f.advB.id, () => analyticsService.summary(f.firm.id))).kpis.activeMatters).toBe(1);

    const csvB = await asUser(f.advB.id, () => exportsService.invoicesCsv({ firmId: f.firm.id }));
    expect(csvB).not.toContain(s.invSecret.invoiceNo);
    expect(csvB).not.toContain(invNobody.invoiceNo);
    expect(csvB).toContain(s.invOpen.invoiceNo);

    const found = (await asUser(f.advB.id, () => searchService.search(f.advB.id, 'MoneyOwn'))).cases.map((c) => c.id);
    expect(found).toEqual([s.open.id]);
  });
});
