/**
 * /api/sales against real Postgres (build-docs/features/sales-team.md).
 * The gate (requireAuth + requireSalesAccess) has its own tests; here a stub
 * sets the caller, and every check is about what the router lets them see
 * and do: reps see only their own work (404 for anything else), managers
 * the whole team, the accept / return / assign hand-overs, the outcome form
 * and the accept timeout job.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const wa = vi.hoisted(() => ({ consent: [] as Array<{ phone: string; status: string }> }));
vi.mock('../../services/whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.${Math.random()}` }),
    listTemplates: async () => [],
    setConsent: async (phone: string, status: string) => { wa.consent.push({ phone, status }); },
  },
}));
vi.mock('../../services/email.service', () => ({ emailService: { send: async () => true } }));

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SalesMeeting, SalesTeamLeadCard, SalesTeamLeadDetail, SalesTeamLeadList } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { errorHandler } from '../../middleware/error';
import { addWorkingMinutes } from '../../lib/sales/working-hours';
import { salesRouter } from '../sales.routes';
import { runSalesTeamJobs } from '../../services/sales-team/jobs';

const sql = () => getIntegrationSql();
const MIN = 60_000, HOUR = 60 * MIN;
type Role = 'rep' | 'manager' | 'owner';
const roles = new Map<string, Role>();

let server: Server;
let base = '';
let owner: string, manager: string, repA: string, repB: string, outsider: string;

async function staff(name: string, role: 'rep' | 'manager'): Promise<string> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x') returning id`;
  await sql()`insert into sales_staff (user_id, available, password_set_at) values (${u!.id}::uuid, true, now())`;
  roles.set(u!.id, role);
  return u!.id;
}

let n = 0;
const phone = () => `+9198${String(20_000_000 + ++n).slice(-8)}`;
async function lead(data: Record<string, unknown> = {}): Promise<{ id: string; phone: string }> {
  const row = { name: `Adv. Lead ${++n}`, phone: phone(), source: 'MANUAL', stage: 'NEW', temperature: 'COLD', message_opt_in: true, ...data };
  const [r] = await sql()<{ id: string; phone: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, phone`;
  return r!;
}
/** A lead already given to (and accepted by) someone. */
const leadOf = (userId: string, data: Record<string, unknown> = {}) =>
  lead({ assigned_to_id: userId, assigned_at: new Date(), accepted_at: new Date(), ...data });
async function meeting(leadId: string, userId: string | null, data: Record<string, unknown> = {}): Promise<string> {
  const row = { lead_id: leadId, assigned_to_id: userId, mode: 'VIDEO', starts_at: new Date(Date.now() + 2 * HOUR), duration_min: 45, ...data };
  const [r] = await sql()<{ id: string }[]>`insert into crm_meetings ${sql()(row as never, Object.keys(row) as never)} returning id`;
  return r!.id;
}

async function api<T = Record<string, unknown>>(as: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-as': as }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}
const leadRow = async (id: string) => (await sql()<Record<string, unknown>[]>`select * from crm_leads where id = ${id}::uuid`)[0]!;
const history = async (id: string) => (await sql()<{ reason: string; from_user_id: string | null; to_user_id: string | null; by_user_id: string | null; note: string | null }[]>`
  select reason, from_user_id, to_user_id, by_user_id, note from crm_lead_assignments where lead_id = ${id}::uuid order by created_at, id`);
const alertsOf = async (userId: string, leadId: string) => sql()<{ kind: string; title: string; ack_required: boolean; acked_at: Date | null; read: boolean }[]>`
  select kind, title, ack_required, acked_at, read from crm_notifications where user_id = ${userId}::uuid and lead_id = ${leadId}::uuid order by created_at`;

beforeAll(async () => {
  // Staff have no firm. A fresh database has users.firm_id NOT NULL (0043); the
  // sales-alerts branch drops that in 0170. Until the branches meet, do it here.
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  roles.set(owner, 'owner');
  outsider = (await seedUser(f.id, { name: 'Customer User' })).id;
  manager = await staff('Meena Manager', 'manager');
  repA = await staff('Arun Rep', 'rep');
  repB = await staff('Bala Rep', 'rep');

  const app = express();
  app.use(express.json());
  // Stands in for requireAuth + requireSalesAccess.
  app.use((req, res, next) => {
    const id = String(req.header('x-as') ?? '');
    const role = roles.get(id);
    if (!role) { res.status(403).json({ code: 'sales_access_required' }); return; }
    (req as unknown as { user: unknown }).user = { id, email: `${id}@sales.test` };
    (req as unknown as { salesViewer: unknown }).salesViewer = { id, role };
    next();
  });
  app.use('/api/sales', salesRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/sales`;
});
afterAll(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

describe('scoping: a rep sees only their own work', () => {
  it("lists only the rep's leads, with masked phones; another rep's lead, meeting and task answer 404", async () => {
    const mine = await leadOf(repA, { phone: '+919876543210' });
    const theirs = await leadOf(repB);
    const theirMeeting = await meeting(theirs.id, repB);
    const [theirTask] = await sql()<{ id: string }[]>`
      insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${theirs.id}::uuid, ${repB}::uuid, 'Call', now()) returning id`;

    const list = await api<SalesTeamLeadList>(repA, 'GET', '/leads?stage=all&pageSize=200');
    expect(list.status).toBe(200);
    const ids = list.body.leads.map((l) => l.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
    expect(list.body.leads.every((l) => l.assignedToId === repA)).toBe(true);
    // Even asking for someone else's leads gives your own.
    const asked = await api<SalesTeamLeadList>(repA, 'GET', `/leads?assigned=${repB}&stage=all`);
    expect(asked.body.leads.every((l) => l.assignedToId === repA)).toBe(true);

    const card = list.body.leads.find((l) => l.id === mine.id)!;
    expect(card.phoneMasked).toBe('+91 98•••••210');
    expect(JSON.stringify(list.body)).not.toContain('9876543210');
    expect(card).not.toHaveProperty('phone');
    expect(card).not.toHaveProperty('firmId');
    expect(card).not.toHaveProperty('userId');
    expect(card.value).toBeNull();

    const board = await api<Array<{ stage: string; leads: SalesTeamLeadCard[] }>>(repA, 'GET', '/board');
    expect(board.body.flatMap((c) => c.leads).every((l) => l.assignedToId === repA)).toBe(true);
    expect(board.body.map((c) => c.stage)).toEqual(['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN']);

    expect((await api(repA, 'GET', `/leads/${theirs.id}`)).status).toBe(404);
    expect((await api(repA, 'POST', `/leads/${theirs.id}/reveal-phone`)).status).toBe(404);
    expect((await api(repA, 'GET', `/leads/${theirs.id}/thread`)).status).toBe(404);
    expect((await api(repA, 'POST', `/leads/${theirs.id}/notes`, { body: 'hi' })).status).toBe(404);
    expect((await api(repA, 'PATCH', `/meetings/${theirMeeting}`, { note: 'x' })).status).toBe(404);
    expect((await api(repA, 'PATCH', `/tasks/${theirTask!.id}`, { done: true })).status).toBe(404);
    expect((await sql()<{ done: boolean }[]>`select done from crm_tasks where id = ${theirTask!.id}::uuid`)[0]!.done).toBe(false);
    const meetings = await api<SalesMeeting[]>(repA, 'GET', `/meetings?from=${new Date(Date.now() - HOUR).toISOString()}`);
    expect(meetings.body.map((m) => m.id)).not.toContain(theirMeeting);
    expect((await api<unknown[]>(repA, 'GET', '/tasks')).body.map((t) => (t as { id: string }).id)).not.toContain(theirTask!.id);

    // A manager sees the whole team.
    const all = await api<SalesTeamLeadList>(manager, 'GET', '/leads?stage=all&pageSize=200');
    expect(all.body.leads.map((l) => l.id)).toEqual(expect.arrayContaining([mine.id, theirs.id]));
    expect((await api(manager, 'GET', `/leads/${theirs.id}`)).status).toBe(200);
  });

  it('refuses /missed, /team and assign to a rep (403)', async () => {
    const mine = await leadOf(repA);
    expect((await api(repA, 'GET', '/missed')).status).toBe(403);
    expect((await api(repA, 'GET', '/team')).status).toBe(403);
    expect((await api(repA, 'POST', `/leads/${mine.id}/assign`, { userId: repB })).status).toBe(403);
    expect((await api(manager, 'GET', '/missed')).status).toBe(200);
    const team = await api<Array<{ id: string; status: string }>>(owner, 'GET', '/team');
    expect(team.status).toBe(200);
    expect(team.body.map((s) => s.id)).toEqual(expect.arrayContaining([manager, repA, repB]));
    expect(team.body.find((s) => s.id === repA)!.status).toBe('active');
  });

  it('logs every phone reveal on the timeline and in the audit log', async () => {
    const mine = await leadOf(repA);
    const r = await api<{ phone: string }>(repA, 'POST', `/leads/${mine.id}/reveal-phone`);
    expect(r.body).toEqual({ phone: mine.phone });
    const acts = await sql()<{ type: string; user_id: string }[]>`
      select type, user_id from crm_activities where lead_id = ${mine.id}::uuid and title = 'Phone number viewed'`;
    expect(acts).toEqual([{ type: 'SYSTEM', user_id: repA }]);
    const audit = await sql()<{ n: number }[]>`
      select count(*)::int as n from audit_log where action = 'sales.phone.reveal' and target_id = ${mine.id} and actor_user_id = ${repA}::uuid`;
    expect(audit[0]!.n).toBe(1);
  });

  it("a duplicate number answers 409 lead_exists, with the lead's id only when the caller may see it", async () => {
    const mine = await leadOf(repA);
    const theirs = await leadOf(repB);
    const a = await api(repA, 'POST', '/leads', { name: 'Someone', phone: theirs.phone, source: 'MANUAL' });
    expect(a.status).toBe(409);
    expect(a.body).toMatchObject({ code: 'lead_exists' });
    expect(a.body).not.toHaveProperty('leadId');
    const b = await api(repA, 'POST', '/leads', { name: 'Someone', phone: mine.phone, source: 'MANUAL' });
    expect(b.body).toMatchObject({ code: 'lead_exists', leadId: mine.id });
    const c = await api(manager, 'POST', '/leads', { name: 'Someone', phone: theirs.phone, source: 'MANUAL' });
    expect(c.body).toMatchObject({ code: 'lead_exists', leadId: theirs.id });

    // A rep's own new lead is theirs, accepted.
    const made = await api<SalesTeamLeadDetail>(repA, 'POST', '/leads', { name: 'Adv. Walk In', phone: phone(), source: 'OTHER', origin: 'walk_in' });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ assignedToId: repA, acceptDueAt: null });
    expect(made.body.acceptedAt).not.toBeNull();
    expect(made.body.activities.map((x) => x.title)).toContain('Where they came from: Walked in');
  });
});

describe('hand-overs', () => {
  it('assign → the rep must accept within 10 working minutes; accept clears the pop-up', async () => {
    const l = await lead();
    const before = new Date();
    const r = await api<SalesTeamLeadDetail>(manager, 'POST', `/leads/${l.id}/assign`, { userId: repA });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ assignedToId: repA, acceptedAt: null, assignedToName: 'Arun Rep' });
    const due = new Date(r.body.acceptDueAt!).getTime();
    const want = addWorkingMinutes(before, 10).getTime();
    expect(Math.abs(due - want)).toBeLessThan(10_000);
    expect(await history(l.id)).toEqual([{ reason: 'manual', from_user_id: null, to_user_id: repA, by_user_id: manager, note: null }]);
    expect(await alertsOf(repA, l.id)).toEqual([expect.objectContaining({ kind: 'assigned', ack_required: true, acked_at: null })]);

    // Only the assignee accepts: another rep gets 404, the manager 403.
    expect((await api(repB, 'POST', `/leads/${l.id}/accept`)).status).toBe(404);
    expect((await api(manager, 'POST', `/leads/${l.id}/accept`)).status).toBe(403);

    const today = await api<{ items: Array<{ kind: string; leadId: string }> }>(repA, 'GET', '/today');
    expect(today.body.items).toContainEqual(expect.objectContaining({ kind: 'accept', leadId: l.id }));

    const ok = await api<SalesTeamLeadDetail>(repA, 'POST', `/leads/${l.id}/accept`);
    expect(ok.status).toBe(200);
    expect(ok.body.acceptedAt).not.toBeNull();
    expect(ok.body.acceptDueAt).toBeNull();
    expect((await leadRow(l.id)).accept_due_at).toBeNull();
    expect((await history(l.id)).map((h) => h.reason)).toEqual(['manual', 'accepted']);
    const [alert] = await alertsOf(repA, l.id);
    expect(alert!.acked_at).not.toBeNull();
    expect(alert!.read).toBe(true);
    // Twice is harmless.
    expect((await api(repA, 'POST', `/leads/${l.id}/accept`)).status).toBe(200);
    expect((await history(l.id)).map((h) => h.reason)).toEqual(['manual', 'accepted']);
  });

  it('return → Unassigned, history, and the managers are alerted', async () => {
    const l = await leadOf(repA);
    const [task] = await sql()<{ id: string }[]>`
      insert into crm_tasks (lead_id, assigned_to_id, title, due_at) values (${l.id}::uuid, ${repA}::uuid, 'Call', now() + interval '1 day') returning id`;
    const r = await api(repA, 'POST', `/leads/${l.id}/return`, { reason: 'too_far', note: 'Lives in Madurai' });
    expect(r.status).toBe(204);
    expect(await leadRow(l.id)).toMatchObject({ assigned_to_id: null, accepted_at: null, accept_due_at: null });
    expect(await history(l.id)).toEqual([expect.objectContaining({ reason: 'returned', from_user_id: repA, to_user_id: null, note: 'Too far from me: Lives in Madurai' })]);
    expect(await alertsOf(manager, l.id)).toEqual([expect.objectContaining({ kind: 'returned', title: `Arun Rep gave back ${(await leadRow(l.id)).name}` })]);
    // The open task went with the lead.
    expect((await sql()<{ assigned_to_id: string | null }[]>`select assigned_to_id from crm_tasks where id = ${task!.id}::uuid`)[0]!.assigned_to_id).toBeNull();
    expect((await api(repA, 'GET', `/leads/${l.id}`)).status).toBe(404);
    expect((await api(repA, 'POST', `/leads/${l.id}/return`, { reason: 'bad' })).status).toBe(400);
  });

  it('a manager taking it themselves has it at once; only team members can be given leads', async () => {
    const l = await lead();
    const r = await api<SalesTeamLeadDetail>(manager, 'POST', `/leads/${l.id}/assign`, { userId: manager });
    expect(r.body.acceptedAt).not.toBeNull();
    expect(r.body.acceptDueAt).toBeNull();
    expect((await api(manager, 'POST', `/leads/${l.id}/assign`, { userId: outsider })).status).toBe(400);
    const back = await api<SalesTeamLeadDetail>(owner, 'POST', `/leads/${l.id}/assign`, { userId: null });
    expect(back.body.assignedToId).toBeNull();
    expect((await history(l.id)).map((h) => [h.reason, h.to_user_id])).toEqual([['manual', manager], ['manual', null]]);
  });

  it('accept timeout job: back to Unassigned, managers alerted, never passed to another rep', async () => {
    const l = await lead();
    await api(manager, 'POST', `/leads/${l.id}/assign`, { userId: repA });
    await sql()`update crm_leads set accept_due_at = now() - interval '1 minute' where id = ${l.id}::uuid`;
    const out = await runSalesTeamJobs();
    expect(out.acceptTimeouts).toBeGreaterThanOrEqual(1);
    const row = await leadRow(l.id);
    expect(row).toMatchObject({ assigned_to_id: null, accept_due_at: null });
    expect((await history(l.id)).map((h) => h.reason)).toEqual(['manual', 'accept_timeout']);
    const alerts = await alertsOf(manager, l.id);
    expect(alerts).toContainEqual(expect.objectContaining({ kind: 'accept_timeout', title: `Arun Rep did not accept ${row.name} in time` }));
    expect(await alertsOf(repB, l.id)).toEqual([]);
    // Nothing more on the next run.
    await runSalesTeamJobs();
    expect((await history(l.id)).length).toBe(2);
    const missed = await api<{ unassigned: Array<{ id: string }> }>(manager, 'GET', '/missed');
    expect(missed.body.unassigned.map((x) => x.id)).toContain(l.id);
  });
});

const form = (over: Record<string, unknown> = {}) => ({
  held: 'held', mode: 'VIDEO', interest: 'HOT', nextStep: 'Send the plan link', nextStepAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
  officeSize: { advocates: 2, juniors: 1, clerks: 1 }, objection: 'price', consentAsked: true, consentGiven: true, ...over,
});

describe('meetings and the outcome form', () => {
  it('a deal cannot close while an ended meeting has no form (409 outcome_required)', async () => {
    const l = await leadOf(repA);
    const m = await meeting(l.id, repA, { starts_at: new Date(Date.now() - 2 * HOUR) });
    for (const stage of ['DEMO_DONE', 'WON', 'DISQUALIFIED']) {
      const r = await api(repA, 'POST', `/leads/${l.id}/stage`, { stage });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'outcome_required', meetingId: m });
    }
    expect((await api(repA, 'POST', `/leads/${l.id}/stage`, { stage: 'LOST' })).status).toBe(400);
    expect((await api(repA, 'POST', `/leads/${l.id}/stage`, { stage: 'QUALIFIED' })).status).toBe(200);
    const detail = await api<SalesTeamLeadDetail>(repA, 'GET', `/leads/${l.id}`);
    expect(detail.body.outcomeMissing).toBe(true);
    expect(detail.body.meetings[0]).toMatchObject({ id: m, outcomeMissing: true });
  });

  it('checks the required fields', async () => {
    const l = await leadOf(repA);
    const m = await meeting(l.id, repA, { starts_at: new Date(Date.now() - 2 * HOUR) });
    const post = (body: unknown) => api(repA, 'POST', `/meetings/${m}/outcome`, body);
    expect((await post({ outcome: form({ nextStepAt: null }) })).status).toBe(400);
    expect((await post({ outcome: form({ held: 'rescheduled' }) })).status).toBe(400);
    expect((await post({ outcome: form({ objection: 'not-a-key' }) })).status).toBe(400);
    expect((await post({ outcome: form({ consentAsked: false, consentGiven: true }) })).status).toBe(400);
    const { officeSize: _o, ...noOffice } = form();
    expect((await post({ outcome: noOffice })).status).toBe(400);
    expect((await post({ outcome: form({ nextStepAt: null }), stage: 'LOST' })).status).toBe(400); // lost reason
    // Closing the deal with the form: no next step time needed.
    const closed = await post({ outcome: form({ nextStepAt: null, interest: 'COLD', consentGiven: false }), stage: 'LOST', lostReason: 'Price' });
    expect(closed.status).toBe(200);
    expect((await leadRow(l.id)).stage).toBe('LOST');
    // Once only.
    expect((await post({ outcome: form() })).status).toBe(409);
  });

  it('held: meeting HELD, temperature, next follow-up, tips consent, Demo done; then the deal can close', async () => {
    const l = await leadOf(repA);
    const m = await meeting(l.id, repA, { starts_at: new Date(Date.now() - 2 * HOUR) });
    const f = form({ trialRequested: true });
    const r = await api<SalesMeeting>(repA, 'POST', `/meetings/${m}/outcome`, { outcome: f });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'HELD', outcomeMissing: false, outcome: expect.objectContaining({ nextStep: 'Send the plan link', interest: 'HOT' }) });
    const row = await leadRow(l.id);
    expect(row).toMatchObject({ temperature: 'HOT', stage: 'DEMO_DONE' });
    expect((row.next_follow_up_at as Date).toISOString()).toBe(new Date(f.nextStepAt as string).toISOString());
    expect(row.whatsapp_consent_at).not.toBeNull();
    expect(wa.consent).toContainEqual(expect.objectContaining({ phone: l.phone, status: 'opted_in' }));
    const acts = await sql()<{ type: string; title: string }[]>`select type, title from crm_activities where lead_id = ${l.id}::uuid`;
    expect(acts).toContainEqual({ type: 'CALL', title: 'Meeting outcome: held (Video call)' });
    expect(await alertsOf(manager, l.id)).toContainEqual(expect.objectContaining({ kind: 'info', title: `Trial requested: ${row.name}` }));
    expect((await api(repA, 'POST', `/leads/${l.id}/stage`, { stage: 'WON' })).status).toBe(200);
  });

  it('rescheduled makes a new meeting; a demo no-show takes the missed path', async () => {
    const l = await leadOf(repA);
    const m = await meeting(l.id, repA, { starts_at: new Date(Date.now() - 2 * HOUR) });
    const to = new Date(Date.now() + 3 * 86_400_000);
    to.setUTCSeconds(0, 0);
    const r = await api<SalesMeeting>(repA, 'POST', `/meetings/${m}/outcome`, { outcome: form({ held: 'rescheduled', consentGiven: false }), rescheduleTo: to.toISOString() });
    expect(r.body.status).toBe('RESCHEDULED');
    const next = await sql()<{ status: string; starts_at: Date; assigned_to_id: string }[]>`
      select status, starts_at, assigned_to_id from crm_meetings where lead_id = ${l.id}::uuid and id <> ${m}::uuid`;
    expect(next).toEqual([{ status: 'SCHEDULED', starts_at: to, assigned_to_id: repA }]);

    const [d] = await sql()<{ id: string }[]>`
      insert into demo_requests (name, email, phone, demo_type, scheduled_at, status)
      values ('Adv. Demo', 'demo@example.in', ${phone()}, 'schedule', now() - interval '2 hours', 'new') returning id`;
    const dl = await leadOf(repA, { demo_request_id: d!.id, stage: 'DEMO_BOOKED' });
    const dm = await meeting(dl.id, repA, { starts_at: new Date(Date.now() - 2 * HOUR), demo_request_id: d!.id });
    const ns = await api<SalesMeeting>(repA, 'POST', `/meetings/${dm}/outcome`, { outcome: form({ held: 'no_show', consentGiven: false }) });
    expect(ns.body.status).toBe('NO_SHOW');
    expect((await sql()<{ status: string }[]>`select status from demo_requests where id = ${d!.id}::uuid`)[0]!.status).toBe('missed');
    const acts = await sql()<{ title: string }[]>`select title from crm_activities where lead_id = ${dl.id}::uuid`;
    expect(acts.map((a) => a.title)).toContain('Demo call missed');
    expect((await leadRow(dl.id)).stage).toBe('DEMO_BOOKED');
  });

  it('one meeting per person per start time (409 slot_taken); a rep books only for themselves', async () => {
    const a = await leadOf(repA);
    const b = await leadOf(repA);
    const at = new Date(Date.now() + 5 * 86_400_000);
    // 11:00 IST on a working day: Phase 2 refuses times outside the person's hours (409 rep_away).
    at.setUTCHours(5, 30, 0, 0);
    if (at.getUTCDay() === 0) at.setUTCDate(at.getUTCDate() + 1);
    const first = await api<SalesMeeting>(repA, 'POST', '/meetings', { leadId: a.id, mode: 'VISIT', startsAt: at.toISOString(), address: 'High Court, Chennai' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ assignedToId: repA, mode: 'VISIT', status: 'SCHEDULED', durationMin: 45 });
    const again = await api(repA, 'POST', '/meetings', { leadId: b.id, mode: 'PHONE', startsAt: at.toISOString() });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ code: 'slot_taken' });
    expect((await api(repA, 'POST', '/meetings', { leadId: b.id, mode: 'PHONE', startsAt: at.toISOString(), assignedToId: repB })).status).toBe(403);
    const theirs = await leadOf(repB);
    expect((await api(repA, 'POST', '/meetings', { leadId: theirs.id, mode: 'PHONE', startsAt: at.toISOString() })).status).toBe(404);
    // A manager may give it to someone else at that time.
    const given = await api<SalesMeeting>(manager, 'POST', '/meetings', { leadId: b.id, mode: 'PHONE', startsAt: at.toISOString(), assignedToId: repB });
    expect(given.status).toBe(201);
    expect(await alertsOf(repB, b.id)).toContainEqual(expect.objectContaining({ kind: 'info' }));
    // Reps can't reassign; cancelling works.
    expect((await api(repA, 'PATCH', `/meetings/${first.body.id}`, { assignedToId: repB })).status).toBe(403);
    const cancelled = await api<SalesMeeting>(repA, 'PATCH', `/meetings/${first.body.id}`, { status: 'CANCELLED' });
    expect(cancelled.body.status).toBe('CANCELLED');
  });

  it('tasks: a rep creates their own, ticks them, and a call-back makes a reminder 15 minutes before', async () => {
    const l = await leadOf(repA);
    const t = await api<{ id: string; assignedToId: string; leadPhone: string }>(repA, 'POST', '/tasks', { leadId: l.id, title: 'Send brochure', dueAt: new Date(Date.now() + HOUR).toISOString() });
    expect(t.status).toBe(201);
    expect(t.body.assignedToId).toBe(repA);
    expect(t.body.leadPhone).not.toBe(l.phone);
    expect((await api<{ done: boolean }>(repA, 'PATCH', `/tasks/${t.body.id}`, { done: true })).body.done).toBe(true);
    const callBack = new Date(Date.now() + 26 * HOUR);
    const c = await api<SalesTeamLeadDetail>(repA, 'POST', `/leads/${l.id}/contact`, { outcome: 'call_back', note: 'After court', callBackAt: callBack.toISOString() });
    expect(c.status).toBe(200);
    const reminder = c.body.tasks.find((x) => x.title.startsWith('Call back'))!;
    expect(new Date(reminder.dueAt).getTime()).toBe(callBack.getTime() - 15 * MIN);
    expect(new Date(c.body.nextFollowUpAt!).getTime()).toBe(callBack.getTime());
  });
});
